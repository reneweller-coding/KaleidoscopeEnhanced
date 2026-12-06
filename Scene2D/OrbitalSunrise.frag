#version 330 core
/*****************************************************************************\
 *                              OrbitalSunrise.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ORBITAL SUNRISE: the view from low orbit as the sun comes over the limb.
 *
 *  The planet's curve fills the lower frame; its atmosphere is a stack of Rayleigh layers that go from deep blue
 *  through gold as the sun climbs; city lights on the night side (round, jittered) fade out with the dawn; clouds
 *  from the photo; stars above.  The sun rises over the scene's screen time (sceneProgress): every appearance is a
 *  sunrise, from the last of the night to full day.  The music is the weather and the light; the camera never
 *  moves.
 *
 *  Audio Reactivity:
 *    sceneProgress -> sun elevation (staged over the screen time, continuous)
 *    audioValence  -> cloud brightness / weather (light)
 *    audioSwell    -> atmosphere glow (slow)
 *    audioKick     -> city lights twinkle (light)
 *    audioLevel    -> overall
 *    sceneAdvance  -> the planet turns under us (continuous)
 *
 *  Per-activation variety: altP (orbit height), hazeP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float sceneProgress;  ///< 0 at activation, 1 at the end of the scene's screen time.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float altP;  ///< Alt knob: orbit height, 0..1.
uniform float hazeP; ///< Haze knob, 0..1.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = p * 2.03 + 3.0;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float haze = 0.6 + 0.6 * clamp( hazeP, 0.0, 1.0 );
    // The limb: a big circle whose top is the horizon.
    float R = 2.2 + 0.6 * clamp( altP, 0.0, 1.0 );
    vec2  pc = vec2( 0.0, -R - 0.25 );
    float d = length( p - pc ) - R; // < 0 on the planet
    // Sun elevation: a sunrise over the screen time, from just below the limb (city lights, the first gold) to well
    // above it.  Until 17.10.2026 it followed the engine's 280-s day cycle (dayPhase), which is night 42 % of the
    // time -- the screening found it at night in every seed, the frame near black (a structure of 0.006).
    float elev = mix( -0.3, 0.8, smoothstep( 0.0, 0.9, sceneProgress ) ); // -1 .. 1
    float dawn = smoothstep( -0.25, 0.35, elev );                         // 0 night .. 1 day
    vec2  sun_pos = vec2( 0.35, -0.25 + 0.55 * elev );

    // Sky colours through the dawn.
    vec3 night_sky = vec3( 0.005, 0.008, 0.02 );
    vec3 dawn_sky = mix( imgPalette( hue * 0.159 + 0.05 ), vec3( 1.0, 0.55, 0.2 ), 0.5 );
    vec3 day_sky = mix( imgPalette( hue * 0.159 + 0.6 ), vec3( 0.3, 0.55, 1.0 ), 0.5 );

    vec3 col;
    if ( d > 0.0 )
    {
        // Space above the limb: stars, the sun, and the atmosphere's glow
        // rising above the horizon.
        vec2  su = p * 60.0;
        vec2  cell = floor( su );
        vec2  f = fract( su ) - 0.5;
        vec2  off = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
        float star = smoothstep( 0.15, 0.02, length( f - off * 0.6 ) ) * step( 0.975, hash21( cell ) );
        col = night_sky + vec3( star ) * 0.7 * ( 1.0 - dawn * 0.8 );
        // Sun disc and glare, only when above the limb.
        float sd = length( p - sun_pos );
        float sun_up = smoothstep( -0.05, 0.05, elev );
        col += vec3( 1.0, 0.97, 0.9 ) * ( exp( -sd * sd * 900.0 ) * 6.0 + exp( -sd * 3.0 ) * 0.5 ) * sun_up;
        // Atmosphere layers above the limb: blue high, gold near the surface,
        // brighter on the sun's side.
        float side = exp( -abs( p.x - sun_pos.x ) * 1.2 );
        vec3  layer = mix( day_sky * 0.6, dawn_sky * 1.2, exp( -d * 8.0 ) * ( 0.5 + 0.5 * side ) );
        col += layer * exp( -d * 5.0 ) * haze * ( 0.15 + 0.85 * dawn + 0.3 * clamp( audioSwell, 0.0, 1.0 ) )
               * ( 0.4 + 0.6 * side + 0.3 * dawn );
    }
    else
    {
        // The planet: surface turning under us, clouds from the photo,
        // city lights on the night side.
        vec2  surf = ( p - pc ) / R;
        float lon = atan( surf.x, surf.y ) + sceneAdvance * 0.03 + sceneTime * 0.005;
        vec2  suv = vec2( lon * 1.2, -d * 2.0 );
        float land = fbm( suv * 3.0 );
        vec3  ocean = day_sky * 0.25;
        vec3  ground = imgPalette( hue * 0.159 + 0.25 ) * 0.5;
        vec3  surf_col = mix( ocean, ground, smoothstep( 0.45, 0.55, land ) );
        float cl = fbm( suv * 6.0 + vec2( sceneAdvance * 0.01, 0.0 ) );
        float clouds = smoothstep( 0.5, 0.75, cl );
        vec3  cloud_col = mix( vec3( 0.5 ), vec3( 1.0 ), clamp( audioValence, 0.0, 1.0 ) );
        surf_col = mix( surf_col, cloud_col, clouds * 0.8 );
        // Lit by the sun from its side; the terminator runs across.
        float lit = clamp( dawn * ( 0.4 + 0.6 * exp( -abs( p.x - sun_pos.x ) * 0.8 ) ), 0.0, 1.0 );
        col = surf_col * ( 0.03 + 0.9 * lit ) * ( 0.7 + 0.4 * audioLevel );
        // City lights: round jittered points where it is night and land.
        vec2  cu = suv * 40.0;
        vec2  cell = floor( cu );
        vec2  f = fract( cu ) - 0.5;
        vec2  off = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
        float city = smoothstep( 0.2, 0.04, length( f - off * 0.6 ) ) * step( 0.9, hash21( cell ) )
                     * smoothstep( 0.45, 0.6, land );
        float twinkle = 0.7 + 0.3 * hash21( cell + 5.5 ) * audioKick;
        col += vec3( 1.0, 0.8, 0.5 ) * city * ( 1.0 - lit ) * ( 1.0 - clouds ) * twinkle * 0.9;
        // Atmosphere seen against the surface near the limb.
        col += dawn_sky * exp( d * 10.0 ) * 0.5 * dawn * haze;
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( cat_tone, 0.0, 3.0 ), 1.0 );
}
