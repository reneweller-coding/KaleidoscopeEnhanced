#version 330 core
/*****************************************************************************\
 *                              InterchangeLightTrails.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INTERCHANGE LIGHT TRAILS: a motorway interchange at night from straight above, as in a long exposure -- the
 *  ramps loop and cross in great curves over each other, a cloverleaf around the centre, and along every lane the
 *  traffic has left streams of light: white headlights on the lanes coming one way, red tail lights on the lanes
 *  going the other, pulses of brighter light travelling along the streams as the cars flow.
 *
 *  Orange sodium lamps glow on the verges; the dark land between.  The camera hangs still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> the brightness of the lanes, band by band (light)
 *    audioSwell        -> the sodium glow (slow)
 *    audioLevel        -> brightness
 *    sceneTime / sceneAdvance -> the traffic flowing (continuous)
 *
 *  Per-activation variety: loopsP (how many loops), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float loopsP; ///< Loops knob: how many loops, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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

/** @{ */
float gT, gPx; ///< gT: The chain's (or scene's) time this frame; gPx: Size of a pixel (1 / screen height).
/** @} */
float gBand[8]; ///< Eight band levels of the music this frame, 0..1.
vec3  gCol;     ///< The colour gathered so far for this pixel.

/**  The bunches of cars along a lane: a smooth noise that may close in a ring.
 *
 * @param x    The place along the lane. (in)
 * @param y    The lane's number. (in)
 * @param per  The ring's length (whole), 0 on an open road. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float bunches( float x, float y, float per )
{
    float i = floor( x ), f = x - i, j = i + 1.0;
    if ( per > 0.0 )
    {
        i = mod( i, per );
        j = mod( j, per );
    }
    return mix( hash21( vec2( i, y ) ), hash21( vec2( j, y ) ), f * f * ( 3.0 - 2.0 * f ) );
}

/**  One carriageway with two directions, given as a signed distance d across it and an arc length s along it.
 *
 * @param d    Signed distance across the carriageway. (in)
 * @param s    Arc length along it. (in)
 * @param id   Index of the road (seeds its traffic). (in)
 * @param per  How many bunches of cars a closed loop holds (s then runs over per / 6), 0 on an open road. (in)
 *
 * Lanes: 3 each way.
 **/
void road( float d, float s, float id, float per )
{
    float hw = 0.022; // half width of the carriageway
    if ( abs( d ) > hw + 0.03 )
        return;
    // Asphalt with verge.
    float on = smoothstep( hw + gPx, hw - gPx, abs( d ) );
    gCol = mix( gCol, vec3( 0.03, 0.03, 0.035 ), on );
    // Sodium lamps along the verge: warm pools.
    float lamp_s = fract( s * 12.0 );
    float lamp_glow = exp( -pow( ( abs( d ) - hw - 0.004 ) / 0.012, 2.0 ) )
                      * exp( -pow( ( lamp_s - 0.5 ) / 0.25, 2.0 ) );
    gCol += vec3( 1.0, 0.55, 0.15 ) * lamp_glow * 0.1;
    // The light streams: each lane a thin line, white one way, red the other.
    for ( int l = 0; l < 6; ++l )
    {
        float fl = float( l );
        float lane = -hw + ( fl + 0.5 ) * ( 2.0 * hw / 6.0 );
        float dd = abs( d - lane );
        float w = 0.0012 + gPx * 0.7;
        float line = exp( -dd * dd / ( w * w ) );
        bool  fwd = l >= 3;
        vec3  c = fwd ? vec3( 1.0, 0.95, 0.85 ) : vec3( 1.0, 0.12, 0.08 );
        // Pulses flowing along the lane: bunches of cars.
        float dir = fwd ? 1.0 : -1.0;
        float flow = s * 6.0 - dir * gT * 0.25 + fl * 1.7 + id * 3.1;
        float pulse = 0.5 + 0.5 * bunches( flow, fl + id * 7.0, per );
        float b = gBand[int( mod( fl + id * 3.0, 8.0 ) )];
        pulse = smoothstep( 0.3, 0.8, pulse );
        gCol += c * line * ( 0.12 + 1.1 * pulse * pulse ) * ( 0.6 + 0.9 * b );
    }
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    gT = sceneTime + sceneAdvance * 0.4;
    gPx = 1.0 / resolution.y;
    for ( int i = 0; i < 8; ++i )
        gBand[i] = clamp(
            ( audioSpectrum[i * 4] + audioSpectrum[i * 4 + 1] + audioSpectrum[i * 4 + 2] + audioSpectrum[i * 4 + 3] )
                * ( 0.35 + 0.1 * float( i ) ),
            0.0, 1.0 );

    // The land at night: dark fields, a faint sodium haze.
    gCol = vec3( 0.012, 0.014, 0.012 ) * ( 0.8 + 0.4 * valueNoise2( p * 8.0 ) );
    gCol += vec3( 0.25, 0.13, 0.04 ) * exp( -length( p ) * 2.5 ) * ( 0.08 + 0.1 * swell );

    // The two motorways crossing: one straight, one gently curving.
    road( p.y - 0.02 * sin( p.x * 1.5 ), p.x, 0.0, 0.0 );
    road( p.x * 0.97 + p.y * 0.24, p.y, 1.0, 0.0 );
    // Cloverleaf loops in the four quadrants between them.
    int n_l = 2 + int( clamp( loopsP, 0.0, 1.0 ) * 2.99 );
    for ( int q = 0; q < 4; ++q )
    {
        if ( q >= n_l + ( n_l == 2 ? 0 : 1 ) )
            break;
        float fq = float( q );
        vec2  sg = vec2( ( q == 0 || q == 3 ) ? 1.0 : -1.0, ( q < 2 ) ? 1.0 : -1.0 );
        vec2  c = sg * vec2( 0.16, 0.14 );
        float R = 0.1;
        vec2  dq = p - c;
        float a = atan( dq.y, dq.x );
        // eight lamps and four bunches of cars round a loop, so it closes
        road( length( dq ) - R, a * 0.10610330, 2.0 + fq, 4.0 );
    }
    // Slip roads: long gentle curves joining the carriageways.
    road( length( p - vec2( 0.7, -0.55 ) ) - 0.62, atan( p.y + 0.55, p.x - 0.7 ) * 0.62, 6.0, 0.0 );
    road( length( p - vec2( -0.72, 0.6 ) ) - 0.64, atan( p.y - 0.6, p.x + 0.72 ) * 0.64, 7.0, 0.0 );

    vec3 col = gCol;
    col = mix( col, col * imgPalette( 0.08 + hueP * 0.159 ) * 1.3, 0.06 );

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
