#version 330 core
/*****************************************************************************\
 *                              GongShimmerBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GONG SHIMMER BLOOM: a gong: the metal swings in modes that build up non-linearly until a noise in the middle
 *  opens the sound; in the picture a disc of photo opens in glowing nodal lines that wander outwards.
 *
 *  The disc swells, its rim becomes ragged, and two neighbouring modes fade into one another so the lines keep
 *  rearranging themselves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the build-up: the disc opens and the lines flare (a slow signal)
 *    audioHarmAdvance -> the mode (the nodal lines) changes with the key: a chord change carries it on (integrated)
 *    audioPhase       -> the ripples run out over the plate with the music (integrated)
 *
 *  Knobs: sizeP (the size of the disc), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/**  The pattern of a gong mode: an angular cosine times a radial sine.
 *
 * @param p  The point. (in)
 * @param m  The number of angular nodes. (in)
 * @param k  The radial wave number. (in)
 * @param t  The time. (in)
 *
 * @return
 *   The signed mode value.
 **/
float nodal( vec2 p, float m, float k, float t )
{
    float r = length( p );
    float th = atan( p.y, p.x );
    return cos( m * th ) * sin( k * r - t );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float R = ( 0.4 + 0.1 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * sw );
    float ph = 0.3 * audioHarmAdvance + 0.008 * sceneTime;
    float m0 = 3.0 + mod( floor( ph ), 4.0 );
    float m1 = 3.0 + mod( floor( ph ) + 1.0, 4.0 );
    float f = smoothstep( 0.1, 0.9, fract( ph ) );
    float t = 0.8 * sceneTime + 4.0 * audioPhase;
    float v = mix( nodal( p, m0, 30.0, t ), nodal( p, m1, 30.0, t ), f );
    float line = exp( -v * v * 60.0 );
    float rag = R * ( 1.0 + 0.04 * ( valueNoise2( 3.0 * p / max( r, 1e-4 ) + vec2( 0.0, 0.1 * sceneTime ) ) - 0.5 ) );
    float disc = 1.0 - smoothstep( rag * 0.97, rag, r );
    float open = smoothstep( 0.0, 0.3 + 0.5 * R, R - r );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  plate = c * ( 0.45 + 0.2 * sin( 40.0 * r - t ) * 0.5 );
    vec3  glow = vec3( 1.0, 0.82, 0.5 ) * line * ( 0.4 + 0.9 * sw ) * disc;
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.14;
    float rim = smoothstep( rag * 0.97, rag, r ) * ( 1.0 - smoothstep( rag * 1.04, rag * 1.08, r ) );
    vec3  col = bg + plate * disc + glow + vec3( 0.8, 0.6, 0.3 ) * rim * 0.5;
    finish( col * 1.1 );
}
