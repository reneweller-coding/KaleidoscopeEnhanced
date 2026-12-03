#version 330 core
/*****************************************************************************\
 *                              StrawMarqueteryHerringbone.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STRAW MARQUETRY HERRINGBONE: straw marquetry: split stalks, ironed flat and glued in a herringbone, shimmer as
 *  bands; the photo sets colour and direction of every stalk, and the light glides over the bands.
 *
 *  The stalks run diagonally in rows that change direction row by row, every stalk has its own tone from the photo,
 *  and a broad highlight moves over them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the light glides over the bands (integrated)
 *    audioSwell   -> the strength of the sheen
 *
 *  Knobs: sizeP (the width of the stalks), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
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
    float W = 0.025 + 0.03 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / W;
    float row = floor( q.y );
    float fy = fract( q.y );
    float sg = mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float L = 5.0;
    float s = q.x * sg + q.y * 0.0 + row * 0.5 * sg;
    float k = floor( s / L );
    float fk = fract( s / L );
    vec2  cen = vec2( ( k + 0.5 ) * L * sg - row * 0.5, row + 0.5 ) * W;
    vec3  c = imgLod( cen * 0.85 + 0.5, 1.4 );
    float l = luma( c );
    vec3  straw = mix( vec3( 0.5, 0.38, 0.16 ), vec3( 1.0, 0.9, 0.55 ), l );
    straw = mix( straw, straw * ( 0.7 + c ), 0.4 );
    float lightx = 0.5 * sin( 0.04 * audioAdvance + 0.05 * sceneTime );
    float sheen = pow( 0.5 + 0.5 * cos( 10.0 * ( p.x - lightx ) + 6.0 * sg * fy ), 4.0 );
    float lf = 0.5 + 0.5 * cos( 3.0 * ( p.x - lightx ) );
    float gloss = 0.25 + 0.9 * clamp( audioSwell, 0.0, 1.0 );
    float joint = smoothstep( 0.0, 0.08, fy ) * ( 1.0 - smoothstep( 0.92, 1.0, fy ) ) * smoothstep( 0.0, 0.03, fk )
                  * ( 1.0 - smoothstep( 0.97, 1.0, fk ) );
    vec3  col = straw * ( 0.65 + 0.35 * lf ) + vec3( 1.0, 0.95, 0.75 ) * sheen * gloss * 0.5 * lf;
    finish( col * ( 0.35 + 0.65 * joint ) * 1.1 );
}
