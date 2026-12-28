#version 330 core
/*****************************************************************************\
 *                              TrilobiteEyeLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRILOBITE EYE LATTICE: trilobite eyes: a lattice of calcite lenses, each its own picture point, in a curved eye;
 *  the photo is reduced many times through the lenses and seen as a mosaic.
 *
 *  A hexagonal lens array lies on a dome (the cells shrink towards the rim), every lens shows the whole photo
 *  upside down and small, and the dome turns slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the vaulting of the eye
 *    audioAdvance -> the dome turns (integrated)
 *
 *  Knobs: sizeP (the number of lenses), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float vault = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float R = 0.98;
    float r = length( p );
    vec2  d = p / R;
    float z = sqrt( max( 1.0 - dot( d, d ) * vault * 0.9, 0.0 ) );
    vec2  sph = d / max( z, 0.25 );
    vec2  rt = rot2( 0.02 * audioAdvance + 0.02 * sceneTime ) * sph;
    float S = ( 0.55 / ( 2.4 + 3.2 * clamp( sizeP, 0.0, 1.0 ) ) );
    vec2  q = rt / S * 0.5;
    vec2  r2 = vec2( 1.0, 1.7320508 );
    vec2  h = r2 * 0.5;
    vec2  a = mod( q, r2 ) - h;
    vec2  b = mod( q - h, r2 ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    float hd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) ) * 2.0;
    vec2  uv = 0.5 - gv * 0.9 + 0.11 * ( q - gv ); // every lens sees its own piece
    vec3  c = imgLod( uv * 0.9 + 0.05, 0.8 );
    float inside = 1.0 - smoothstep( 0.97, 1.02, r / R * 1.0 * ( 0.9 + 0.1 * z ) );
    float lens = smoothstep( 1.0, 0.84, hd );
    vec3  col = c * ( 0.35 + 0.8 * z ) * ( 0.4 + 0.6 * lens ) * 1.25;
    col += vec3( 1.0, 0.95, 0.8 )
           * pow( max( dot( normalize( vec3( gv, 1.0 ) ), normalize( vec3( -0.3, 0.4, 0.8 ) ) ), 0.0 ), 20.0 ) * 0.25
           * lens;
    vec3 bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.14;
    finish( mix( bg, col, inside ) );
}
