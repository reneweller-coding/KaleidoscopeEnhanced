#version 330 core
/*****************************************************************************\
 *                              ChameleonIridophoreLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAMELEON IRIDOPHORE LATTICE: chameleon skin: nanocrystals in cells whose spacing determines the colour; the
 *  photo sets the spacing, and the lattice stretches and contracts so that the colours glide through the spectrum.
 *
 *  Every hexagonal cell takes a colour from a spectral palette at the position given by the photo's brightness plus
 *  the stretch of the lattice, and shimmers like a thin film.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the stretch of the lattice
 *    audioHarmAdvance -> the lattice glides through the spectrum with the key (integrated)
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
    float S = 0.05 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  r2 = vec2( 1.0, 1.7320508 );
    vec2  h = r2 * 0.5;
    vec2  a = mod( q, r2 ) - h;
    vec2  b = mod( q - h, r2 ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  id = q - gv;
    vec3  c = imgLod( ( id * S ) * 0.85 + 0.5, 1.5 );
    float l = luma( c );
    float st = 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float x = 0.6 * l + st * 0.5 * ( 0.5 + 0.5 * sin( 0.8 * id.x + 0.6 * id.y + 0.1 * sceneTime ) )
              + 0.03 * audioHarmAdvance;
    vec3  film = 0.5 + 0.5 * cos( 6.2831853 * ( vec3( 0.0, 0.33, 0.67 ) + x * 1.4 ) );
    float hd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) ) * 2.0;
    float dome = 0.7 + 0.5 * sqrt( max( 1.0 - hd * hd * 0.8, 0.0 ) );
    float gl = pow( max( dot( normalize( vec3( gv * 1.5, 1.0 ) ), normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0 ), 12.0 );
    vec3  col = mix( mix( vec3( luma( c ) ), film, 0.65 ), c * 1.15, 0.45 ) * dome + gl * 0.3;
    finish( col * smoothstep( 1.0, 0.86, hd ) * 1.2 + ( 1.0 - smoothstep( 1.0, 0.86, hd ) ) * 0.02 );
}
