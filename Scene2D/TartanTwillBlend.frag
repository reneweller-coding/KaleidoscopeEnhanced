#version 330 core
/*****************************************************************************\
 *                              TartanTwillBlend.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TARTAN TWILL BLEND: tartan: striped warp and weft threads in twill, whose crossings give the mixed colours; the
 *  photo is the source of the stripe colours, and the twill structure runs diagonally over the surface.
 *
 *  The warp threads take their colours from one line of the photo, the weft threads from another, runs of several
 *  threads share a colour, and at every crossing the twill decides which thread lies on top.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the widths of the stripes
 *    audioAdvance     -> the twill steps along (integrated; the two steps are cross-faded)
 *
 *  Knobs: sizeP (the thread thickness), hueP.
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

/**  The colour of a warp or a weft thread of the tartan, read from a line of the photo.
 *
 * @param idx         The thread's number. (in)
 * @param horizontal  1 for a weft thread, 0 for a warp thread. (in)
 * @param run         The number of threads of one colour. (in)
 * @param seed        The seed of the colours. (in)
 *
 * @return
 *   The colour.
 **/
vec3 thread( float idx, float horizontal, float run, float seed )
{
    float k = floor( idx / run );
    // the place on the photo on a circle, not by fract(): the modulation moves the seed, and a group of threads whose
    // fract() wrapped took its colour from the other side of the photo in one frame (03.12.2026)
    float u = 6.2831853 * ( 0.137 * k + seed );
    vec2  uv = horizontal > 0.5 ? vec2( 0.5 + 0.4 * sin( u ), 0.5 + 0.2 * sin( k ) )
                                : vec2( 0.5 + 0.2 * sin( 2.0 * k ), 0.5 + 0.4 * sin( u ) );
    vec3  c = imgLod( uv, 2.3 );
    return mix( vec3( luma( c ) ), c, 1.3 ) * 0.9;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float T = ( 2.5 + 3.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    vec2  g = fc / T;
    vec2  ci = floor( g );
    vec2  f = fract( g ) - 0.5;
    // The run of one colour, 3 to 6 threads with the swell, between two whole runs: by floor() alone every group of
    // threads took another colour in the frame the swell crossed a sixth (a jump at 18 times its neighbourhood on the
    // catalogue bench, 03.12.2026).  3 to 6 since 04.12.2026: over 3 to 9 a fast rise of the swell recoloured the
    // whole cloth within ten frames (a jump of 5.1 on the bench with the event piece).
    float rs = 3.0 * clamp( audioSwell, 0.0, 1.0 );
    float run = 3.0 + floor( rs ), wr = smoothstep( 0.0, 1.0, fract( rs ) );
    float sh = 0.03 * audioAdvance + 0.04 * sceneTime;
    float s0 = floor( sh );
    float fs = smoothstep( 0.0, 1.0, fract( sh ) );
    vec3  warp = mix( thread( ci.x, 1.0, run, 0.31 ), thread( ci.x, 1.0, run + 1.0, 0.31 ), wr );
    vec3  weft = mix( thread( ci.y, 0.0, run, 0.73 ), thread( ci.y, 0.0, run + 1.0, 0.73 ), wr );
    float up0 = mod( ci.x - ci.y + s0, 4.0 ) < 2.0 ? 1.0 : 0.0;
    float up1 = mod( ci.x - ci.y + s0 + 1.0, 4.0 ) < 2.0 ? 1.0 : 0.0;
    float up = mix( up0, up1, fs );
    float shade = up > 0.5 ? ( 0.6 + 0.5 * cos( f.y * 3.1416 ) ) : ( 0.6 + 0.5 * cos( f.x * 3.1416 ) );
    vec3  col = mix( weft * ( 0.6 + 0.5 * cos( f.x * 3.1416 ) ), warp * ( 0.6 + 0.5 * cos( f.y * 3.1416 ) ), up );
    finish( col * 1.2 );
}
