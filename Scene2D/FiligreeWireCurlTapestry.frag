#version 330 core
/*****************************************************************************\
 *                              FiligreeWireCurlTapestry.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FILIGREE WIRE CURL TAPESTRY: filigree: thin wires twisted into tendrils and scrolls and soldered into a lattice;
 *  the photo appears through the gaps of the lattice and in the wires as reflections.
 *
 *  Every cell holds a spiral scroll, the handedness changes from cell to cell, the number of turns glides, and the
 *  cells turn slowly; the wire is gold and carries the photo's light in glints.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the scrolls turn (integrated)
 *    audioSwell   -> the number of turns and the wire's gloss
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
    float S = 0.16 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  r2 = vec2( 1.0, 1.7320508 );
    vec2  h = r2 * 0.5;
    vec2  a = mod( q, r2 ) - h;
    vec2  b = mod( q - h, r2 ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  id = q - gv;
    float hnd = mod( floor( id.x * 2.0 + id.y * 1.1547 ), 2.0 ) < 0.5 ? 1.0 : -1.0;
    float rr = length( gv );
    float th = atan( gv.y, gv.x );
    float turns = 2.0 + 2.0 * clamp( audioSwell, 0.0, 1.0 );
    float s = rr * turns * 2.0 - hnd * th / 6.2831853 - hnd * ( 0.02 * audioAdvance + 0.03 * sceneTime );
    float wd = abs( fract( s ) - 0.5 );
    float wire = 1.0 - smoothstep( 0.06, 0.13, wd );
    float hexd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) );
    float frame = 1.0 - smoothstep( 0.0, 0.05, abs( hexd - 0.5 ) );
    float cut = smoothstep( 0.52, 0.46, hexd );
    float wiremask = max( wire * cut, frame );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  gap = c * 0.5;
    float glint = pow( 0.5 + 0.5 * cos( 6.0 * s + 3.0 * th ), 6.0 ) * ( 0.3 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  gold = vec3( 1.0, 0.78, 0.35 ) * ( 0.55 + 0.4 * luma( imgLod( p * 0.85 + 0.5, 1.5 ) ) )
                 + vec3( 1.0, 0.95, 0.8 ) * glint * 0.6;
    finish( mix( gap, gold, wiremask ) * 1.15 );
}
