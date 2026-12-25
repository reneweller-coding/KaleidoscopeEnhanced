#version 330 core
/*****************************************************************************\
 *                              BesselRingWeave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BESSEL RING WEAVE: Bessel beams -- non-diffracting light whose cross-section is a bright core in rings, or, at
 *  higher order, a dark core in rings with a twisting phase -- several of them overlapping, so their ring systems
 *  weave a moire of arcs and knots.
 *
 *  The beams drift and their phases turn; the rings carry the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony raises or lowers the beams' order (gliding)
 *    audioPhase      -> the twisting phases turn (integrated)
 *    audioSwell      -> the rings' spacing breathes
 *    audioKick       -> the cores flash (light)
 *
 *  Knobs: beamsP (how many beams), ringP (the ring spacing), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float beamsP; ///< Beams knob: how many beams, 0..1.
uniform float ringP;  ///< Ring knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/**  The Bessel function J_n: near zero by its integral (24 midpoint samples, (1 / pi) int_0^pi cos(n t - x sin t)
 * dt), further out by the asymptotic form sqrt(2 / (pi x)) cos(x - n pi / 2 - pi / 4), blended between 7 and 9.
 *
 * @param n  The order. (in)
 * @param x  The argument, >= 0. (in)
 *
 * @return
 *   J_n(x).
 **/
float besselJ( float n, float x )
{
    float far = sqrt( 2.0 / ( 3.14159265 * max( x, 1e-3 ) ) ) * cos( x - n * 1.5707963 - 0.7853982 );
    if ( x > 9.0 )
        return far;
    float s = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        float t = 3.14159265 * ( float( i ) + 0.5 ) / 24.0;
        s += cos( n * t - x * sin( t ) );
    }
    return mix( s / 24.0, far, smoothstep( 7.0, 9.0, x ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   nb = 2 + int( 3.0 * clamp( beamsP, 0.0, 1.0 ) );
    float h = max( audioHarmAdvance, 0.0 );
    // the order now, the one the harmony glides to (after the third the zeroth again), and how far it has come
    float n0 = mod( floor( h ), 4.0 ), n1 = mod( n0 + 1.0, 4.0 ), f = smoothstep( 0.2, 0.8, fract( h ) );
    float k = ( 25.0 + 30.0 * clamp( ringP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  s = vec2( 0.0 );
    for ( int i = 0; i < 5; ++i )
    {
        if ( i >= nb )
            break;
        float fi = float( i );
        vec2  c = 0.45 * vec2( sin( 0.03 * sceneTime + fi * 2.1 ), cos( 0.025 * sceneTime + fi * 1.3 ) )
                  * vec2( 1.4, 0.8 );
        vec2  d = p - c;
        float r = length( d ), th = atan( d.y, d.x );
        // two waves of whole orders, the one fading into the other: an order in between would not close round its
        // centre
        float ph = 0.1 * audioPhase * ( 1.0 + fi * 0.3 ), pa = n0 * th + ph, pb = n1 * th + ph;
        s += ( 1.0 - f ) * besselJ( n0, k * r ) * vec2( cos( pa ), sin( pa ) )
             + f * besselJ( n1, k * r ) * vec2( cos( pb ), sin( pb ) );
    }
    float I = dot( s, s );
    float lit = 1.0 - exp( -I * 4.0 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( atan( s.y, s.x ) / 6.2831853 + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.4, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit + photo * 0.06;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.85, 1.0, lit ) * 0.3 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
