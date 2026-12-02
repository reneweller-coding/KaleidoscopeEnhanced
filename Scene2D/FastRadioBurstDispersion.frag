#version 330 core
/*****************************************************************************\
 *                              FastRadioBurstDispersion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FAST RADIO BURST DISPERSION: a radio telescope under a sky that is the dynamic spectrum -- frequency up the sky,
 *  time across it, the live spectrogram scrolling steadily.
 *
 *  Fast radio bursts arrive as dispersed chirps: a burst that left its galaxy at one instant reaches us high
 *  frequencies first, low last, so it draws a sweeping curve (delay ~ DM / f^2) across the sky.  Bursts are
 *  launched on the scene clock (each with its own dispersion measure), the kick flashes the dish, the bass hums the
 *  receiver glow.  Camera still.
 *
 *  Audio Reactivity:
 *    texSpectro   -> the sky itself (live history)
 *    sceneAdvance -> burst launches, scroll (continuous)
 *    audioKick    -> dish flash (light)
 *    audioBass    -> receiver glow (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: dmP (dispersion strength), rateP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2D texSpectro;    ///< 32 bands across (x), history down (y), ring
uniform float     spectroHead;   ///< T coordinate of "now", continuous
uniform float     spectroFill;   ///< 0..1 how much history exists yet

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float dmP;   ///< Dm knob: dispersion strength, 0..1.
uniform float rateP; ///< Rate knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

/**  The spectrogram ring at a band and an age.
 *
 * @param b    Band, 0..1. (in)
 * @param age  Age, 0 = now .. 1 = oldest. (in)
 *
 * @return
 *   The band's level then, 0..1.
 **/
float spec( float b, float age )
{
    float x = clamp( b, 0.0, 1.0 ) * ( 31.0 / 32.0 ) + 0.5 / 32.0;
    float y = fract( spectroHead - age );
    return texture( texSpectro, vec2( x, y ) ).r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );
    vec2  uv = gl_FragCoord.xy / resolution;

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float dm = 0.35 + 0.65 * clamp( dmP, 0.0, 1.0 );
    float rate = 0.6 + 0.8 * clamp( rateP, 0.0, 1.0 );
    float clock = sceneAdvance * 0.5 + sceneTime * 0.1;
    float horizon = -0.34;

    // The sky: dynamic spectrum -- frequency up (band by height), time
    // across (right edge = now, left = the past), scrolling with the head.
    float sky_t = clamp( ( p.y - horizon ) / ( 0.5 - horizon ), 0.0, 1.0 ); // 0 bottom .. 1 top
    float band = sky_t;                                                     // low frequencies low in the sky
    float age = ( 1.0 - uv.x ) * 0.9 * max( spectroFill, 0.05 );
    float e = spec( band, age );
    vec3  sky_col = mix( vec3( 0.02, 0.03, 0.08 ), imgPalette( hue * 0.159 + 0.55 ) * 0.9, clamp( e * 1.6, 0.0, 1.0 ) );
    sky_col += imgPalette( hue * 0.159 + 0.9 ) * pow( clamp( e * 1.6, 0.0, 1.0 ), 3.0 ) * 0.6;
    // Round stars through the spectrum where it is quiet.
    vec2 su = p * 90.0;
    vec2 sc = floor( su );
    vec2 sf = fract( su ) - 0.5;
    vec2 so = vec2( hash21( sc + 1.3 ), hash21( sc + 5.9 ) ) - 0.5;
    sky_col += vec3( 0.7 ) * smoothstep( 0.14, 0.03, length( sf - so * 0.6 ) ) * step( 0.985, hash21( sc ) )
               * ( 1.0 - clamp( e * 2.0, 0.0, 1.0 ) );

    // Bursts: each launched on the clock; its arrival time at frequency f
    // (f = 0.3 + band) is t0 + dm/f^2 ; the sky x axis is time, so the
    // burst is the curve x(band) = xNow - (clockAge(t0) + dm/f^2)*speed.
    vec3 burst = vec3( 0.0 );
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float period = ( 1.6 + 0.9 * hash11( fk * 3.1 ) ) / rate;
        float ph = fract( clock / period + hash11( fk * 5.3 ) ); // 0 = just launched
        float idx = floor( clock / period + hash11( fk * 5.3 ) );
        float dmk = dm * ( 0.5 + 0.8 * hash11( fk * 7.7 + idx ) );
        float f = 0.35 + band;
        float delay = dmk / ( f * f ) * 0.12;                                    // seconds of sky per unit
        float x_arr = 1.0 - ( ph * 1.4 + delay - dmk * 0.12 / ( 1.35 * 1.35 ) ); // top of the sky arrives at x = 1 when
                                                                                 // ph = 0
        float w = 0.006 + 0.004 * band;
        float line = exp( -pow( ( uv.x - x_arr ) / w, 2.0 ) );
        float fade = 1.0 - smoothstep( 0.55, 0.95, ph );
        vec3  bc = mix( vec3( 1.0, 0.9, 0.7 ), imgPalette( hue * 0.159 + 0.1 + fk * 0.2 ), 0.5 );
        burst += bc * line * fade * ( 1.2 - 0.5 * band );
    }
    vec3 col = sky_col + burst * step( horizon, p.y ) * 1.6;

    // The dish: a parabolic silhouette on the horizon, its feed glowing
    // with the bass, flashing on the kick; the ground is the photo dark.
    float ground = step( p.y, horizon );
    vec3  land = img( vec2( uv.x, ( p.y + 0.5 ) * 0.5 ) ) * ( imgPalette( hue * 0.159 + 0.55 ) * 0.3 + 0.04 );
    col = mix( col, land, ground );
    vec2  dc = vec2( 0.2, horizon + 0.02 );
    vec2  dq = p - dc;
    float dish = step( dq.y, 0.32 * dq.x * dq.x + 0.02 ) * step( 0.0, dq.y - 0.32 * dq.x * dq.x + 0.03 )
                 * step( abs( dq.x ), 0.36 );
    float mast = step( abs( dq.x ), 0.006 ) * step( 0.0, dq.y ) * step( dq.y, 0.22 );
    float feed = exp( -length( dq - vec2( 0.0, 0.2 ) ) * 30.0 );
    vec3  dish_col = vec3( 0.12, 0.13, 0.15 ) * ( 0.6 + 0.4 * ( dq.x + 0.36 ) );
    col = mix( col, dish_col, max( dish, mast ) );
    col += imgPalette( hue * 0.159 + 0.1 ) * feed * ( 0.3 + 0.9 * clamp( audioBass, 0.0, 1.0 ) + 2.0 * audioKick );
    // Pedestal.
    col = mix( col, vec3( 0.08 ), step( abs( dq.x ), 0.03 ) * step( dq.y, -0.03 ) * step( -0.3, dq.y ) );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
