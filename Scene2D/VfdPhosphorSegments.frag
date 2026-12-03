#version 330 core
/*****************************************************************************\
 *                              VfdPhosphorSegments.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VFD PHOSPHOR SEGMENTS: a vacuum fluorescent display: the photo is mapped onto a few segments per cell, glowing
 *  in cold green-blue with an afterglow; each cell draws a stroke along the edge that runs through it, so the
 *  picture becomes a field of small strokes and its edges stand as lines of strokes.
 *
 *  The cell size glides.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRolloff  -> the afterglow's length
 *    audioAdvance  -> the cell size and the photo's drift (integrated)
 *
 *  Knobs: sizeP (the largest cell), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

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

/**  The stroke of one cell of the display: a bar along the edge through the cell, glowing, with a dim dot.
 *
 * @param fc  The pixel coordinate. (in)
 * @param C   The cell size in pixels. (in)
 * @param sh  The shift of the photo. (in)
 *
 * @return
 *   The brightness.
 **/
vec3 strokeAt( vec2 fc, float C, vec2 sh )
{
    vec2  cell = floor( fc / C );
    vec2  cc = ( cell + 0.5 ) * C;
    vec2  f = fc - cc;
    vec2  pc = ( cc - 0.5 * resolution ) / resolution.y * 0.8 + 0.5 + sh;
    float lod = log2( C * 270.0 / resolution.y ) - 0.3;
    float e = 1.5 / resolution.y * C;
    float gx = luma( imgLod( pc + vec2( e, 0.0 ), lod ) ) - luma( imgLod( pc - vec2( e, 0.0 ), lod ) );
    float gy = luma( imgLod( pc + vec2( 0.0, e ), lod ) ) - luma( imgLod( pc - vec2( 0.0, e ), lod ) );
    float mag = clamp( length( vec2( gx, gy ) ) * 6.0, 0.0, 1.0 );
    float l = luma( imgLod( pc, lod ) );
    vec2  t = normalize( vec2( -gy, gx ) + vec2( 1e-4 ) );
    float along = dot( f, t );
    float across = dot( f, vec2( -t.y, t.x ) );
    float len = C * ( 0.15 + 0.35 * mag );
    float seg = ( 1.0 - smoothstep( len - 0.5, len + 0.5, abs( along ) ) )
                * ( 1.0 - smoothstep( 0.08 * C, 0.16 * C, abs( across ) ) );
    float fill = ( 1.0 - smoothstep( 0.06 * C, 0.14 * C, length( f ) ) ) * l * l * 0.45;
    return vec3( seg * smoothstep( 0.08, 0.55, mag ) * ( 0.3 + 0.9 * l ) + fill );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float C = exp( mix( log( 8.0 ), log( 14.0 + 22.0 * clamp( sizeP, 0.0, 1.0 ) ),
                        0.5 + 0.5 * sin( 0.04 * audioAdvance + 0.04 * sceneTime ) ) )
              * resolution.y / 270.0;
    vec2  sh = 0.02 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    float a = strokeAt( fc, C, sh ).x;
    float b = strokeAt( fc, C, sh + 0.02 * vec2( cos( 0.05 * sceneTime ), sin( 0.04 * sceneTime ) ) ).x;
    float ag = 0.35 + 0.5 * clamp( audioRolloff, 0.0, 1.0 );
    float v = max( a, ag * b );
    vec3  col = vec3( 0.2, 1.0, 0.8 ) * v;
    col += vec3( 0.0, 0.05, 0.08 );
    finish( col * 1.2 );
}
