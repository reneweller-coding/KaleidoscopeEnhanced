#version 330 core
/*****************************************************************************\
 *                              QamConstellationDust.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QAM CONSTELLATION DUST: a constellation diagram: the symbols of a 16, 64 or 256 QAM signal scatter as clouds of
 *  dust around their lattice points, and the photo stands there as a pattern of dots from lattice clouds (each
 *  cloud carries the colour of the photo at its own place).
 *
 *  The number of lattice points glides between two orders, the noise smears the clouds, and the lattice turns
 *  slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the order of the lattice glides: a chord change carries it a good way (integrated)
 *    audioSwell       -> the scatter of the clouds breathes (slow)
 *    audioRoughness   -> the scatter of the clouds
 *    sceneAdvance     -> the turn of the lattice (integrated)
 *    audioKick        -> the dust flares (light only)
 *
 *  Knobs: sizeP (the size of the dust), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  One order of the constellation: dust clouds round the points of an M x M lattice, coloured by the photo.
 *
 * @param p     The point. (in)
 * @param M     The lattice order. (in)
 * @param rot   The turn. (in)
 * @param sg    The spread of the clouds. (in)
 * @param dust  The size of the dust. (in)
 *
 * @return
 *   The layer's colour.
 **/
vec3 qamLayer( vec2 p, float M, float rot, float sg, float dust )
{
    vec2  q = rot2( rot ) * p * M / 0.95 + 0.5 * M;
    vec2  ci = floor( q );
    vec2  d = q - ( ci + 0.5 );
    float cloud = exp( -dot( d, d ) / ( 2.0 * sg * sg ) );
    vec2  pcen = rot2( -rot ) * ( ( ci + 0.5 - 0.5 * M ) * 0.95 / M );
    vec3  c = imgLod( pcen * 0.85 + 0.5, 1.5 + log2( M / 8.0 ) * -0.5 + 1.0 );
    vec2  g = floor( q * 28.0 / dust );
    float h = hash21( g );
    float on = smoothstep( h - 0.15, h + 0.15, cloud * 1.1 );
    return c * on * ( 0.5 + 0.7 * cloud );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float rot = 0.012 * sceneTime + 0.15 * sceneAdvance;
    float e = 0.5 + 0.5 * sin( 0.9 * audioHarmAdvance + 0.015 * sceneTime );
    float sg = 0.1 + 0.14 * clamp( audioSwell, 0.0, 1.0 ) + 0.12 * clamp( audioRoughness, 0.0, 1.0 );
    float dust = 0.8 + 1.6 * clamp( sizeP, 0.0, 1.0 );
    float M0 = 8.0;
    float M1 = 16.0;
    vec3  a = qamLayer( p, M0, rot, sg, dust );
    vec3  b = qamLayer( p, M1, rot, sg * 1.3, dust );
    vec3  col = mix( a, b, smoothstep( 0.2, 0.8, e ) ) * ( 1.6 + 0.35 * clamp( audioKick, 0.0, 1.0 ) );
    col += imgLod( p * 0.85 + 0.5, 2.5 ) * 0.06;
    finish( col );
}
