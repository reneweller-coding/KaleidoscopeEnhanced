#version 330 core
/*****************************************************************************\
 *                              SunspotPenumbraFilaments.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUNSPOT PENUMBRA FILAMENTS: sunspots: a dark core (umbra) with a halo of fibres (penumbra) that run radially,
 *  surrounded by granulation; the photo lies as the photosphere, and the spots wander and grow.
 *
 *  Granules are small convection cells with bright centres and dark lanes, every spot is a dark disc wrapped in a
 *  ring of radial streaks, and the number and size of the spots swell with the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the growth of the spots (their radius)
 *    audioAdvance -> the spots wander (integrated)
 *
 *  Knobs: sizeP (the size of the granules), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float G = 0.022 + 0.02 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / G + 0.4 * sceneTime * vec2( 0.1, -0.05 );
    vec2  gi = floor( g );
    float d1 = 1e3;
    float d2 = 1e3;
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.38 * ( h - 0.5 ) * 2.0
                       + 0.1 * vec2( sin( 0.3 * sceneTime + 6.28 * h.x ), cos( 0.27 * sceneTime + 6.28 * h.y ) );
            float d = length( g - pt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
            }
            else if ( d < d2 )
                d2 = d;
        }
    float gran = smoothstep( 0.0, 0.5, d1 ) * 0.0 + smoothstep( 0.0, 0.25, d2 - d1 );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.2 );
    vec3  sun = mix( vec3( 1.0, 0.7, 0.3 ), c * 1.3, 0.4 ) * ( 0.65 + 0.4 * gran )
                * ( 0.9 + 0.2 * ( 1.0 - smoothstep( 0.0, 0.5, d1 ) ) );
    float t = 0.02 * audioAdvance + 0.015 * sceneTime;
    float umb = 0.0;
    float pen = 0.0;
    float fib = 0.0;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 7.0 ) );
        vec2  cen = vec2( 0.7 * ( h.x - 0.5 ) * 1.78 + 0.1 * sin( t * ( 0.6 + h.y ) + 6.28 * h.x ),
                          0.7 * ( h.y - 0.5 ) + 0.08 * cos( t * ( 0.5 + h.x ) + 6.28 * h.y ) );
        float R = ( 0.07 + 0.08 * h.x ) * ( 0.8 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
        vec2  d = p - cen;
        float r = length( d ) / R;
        vec2  way = d / max( length( d ), 1e-4 ); // (read on circles, so the fibres close round the spot)
        float fb = valueNoise2( way * ( 14.0 + 3.0 * r ) + 3.0 * fk ) * 0.6
                   + valueNoise2( way * ( 40.0 + 6.0 * r ) + 2.0 ) * 0.4;
        umb = max( umb, 1.0 - smoothstep( 0.35, 0.45, r ) );
        float pn = smoothstep( 1.55, 1.2, r ) * smoothstep( 0.3, 0.5, r );
        pen = max( pen, pn );
        fib = max( fib, pn * fb );
    }
    vec3 pcol = sun * ( 0.2 + 0.8 * fib ) * vec3( 0.95, 0.75, 0.55 );
    vec3 col = mix( sun, pcol, pen );
    col = mix( col, vec3( 0.02, 0.01, 0.01 ) + sun * 0.05, umb );
    finish( col * 1.15 );
}
