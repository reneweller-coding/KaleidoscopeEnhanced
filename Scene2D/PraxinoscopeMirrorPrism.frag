#version 330 core
/*****************************************************************************\
 *                              PraxinoscopeMirrorPrism.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRAXINOSCOPE MIRROR PRISM: the praxinoscope: a ring of mirrors in the middle of a drum shows the pictures of the
 *  drum's wall without slits; the photo appears as small, circling mirror images around the centre that flow into
 *  one another, and the number of mirrors glides between eight and twelve by two layers that fade into each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the fading between eight and twelve mirrors (integrated)
 *    audioAdvance     -> the turn of the drum
 *
 *  Knobs: sizeP (the size of the mirror images), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The ring of mirror images of the drum wall for n mirrors.
 *
 * @param p    The point. (in)
 * @param n    The number of mirrors. (in)
 * @param rot  The turn. (in)
 * @param sz   The size of the ring. (in)
 *
 * @return
 *   The colour.
 **/
vec3 prism( vec2 p, float n, float rot, float sz )
{
    float r = length( p );
    float a = atan( p.y, p.x ) - rot;
    float wedge = 6.2831853 / n;
    float k = floor( a / wedge );
    float ac = ( k + 0.5 ) * wedge;
    vec2  q = rot2( -( ac + rot ) ) * p;
    vec2  uv = vec2( q.y / ( 0.5 * r * wedge + 1e-3 ) * 0.25, 0.5 - ( q.x - 0.28 ) / sz * 0.5 ) * 0.9;
    float mirror = mod( k, n ); // the mirror the angle's jump runs through is one
    vec2  sh = 0.03 * vec2( cos( mirror * 1.9 ), sin( mirror * 1.9 ) );
    vec3  c = imgLod( uv * 0.9 + 0.5 + sh, 0.6 );
    float fk = fract( a / wedge );
    float edge = smoothstep( 0.0, 0.04, fk ) * ( 1.0 - smoothstep( 0.96, 1.0, fk ) );
    float ring = smoothstep( 0.1, 0.14, r ) * ( 1.0 - smoothstep( 0.1 + sz, 0.14 + sz, r ) );
    return c * edge * ring;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sz = 0.3 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float rot = 0.04 * audioAdvance + 0.03 * sceneTime;
    float m = smoothstep( 0.0, 1.0, 0.5 + 0.5 * sin( 0.12 * audioHarmAdvance + 0.04 * sceneTime ) );
    vec3  a = prism( p, 8.0, rot, sz );
    vec3  b = prism( p, 12.0, -0.8 * rot, sz );
    vec3  col = mix( a, b, m );
    vec3  bg = imgLod( p * 0.5 + 0.5, 4.0 ) * 0.28;
    float r = length( p );
    float disc = smoothstep( 0.1 + sz, 0.14 + sz, r );
    col += bg * ( 0.4 + 0.6 * disc );
    finish( col * 1.3 );
}
