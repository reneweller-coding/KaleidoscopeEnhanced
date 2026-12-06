#version 330 core
/*****************************************************************************\
 *                              CrossHatchPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CROSS HATCH PHOTO: the photograph as a living copperplate engraving -- its tones are cut in layers of fine
 *  parallel lines: light areas get a single sparse layer, darker ones a second layer across it, the darkest three
 *  and four, each line swelling and thinning with the tone like an engraver's burin; the lines bend gently along
 *  the picture's forms, and the hatching directions slowly turn while the photo drifts.
 *
 *  Ink on paper.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the photo drifts (integrated, jump-free)
 *    audioPhase      -> the hatch directions turn (integrated)
 *    audioSpread     -> contrast (how deep the dark layers go)
 *    audioKick       -> the lines brighten (light)
 *    audioMode       -> the paper: cool grey in minor, warm cream in major
 *    audioSwell      -> the photo's colour in the ink (slow)
 *
 *  Knobs: lineP (line spacing), bendP (lines follow forms), zoomP, hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float lineP; ///< Line knob: line spacing, 0..1.
uniform float bendP; ///< Bend knob: lines follow forms, 0..1.
uniform float zoomP; ///< Zoom knob, 0..1.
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
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = smoothstep( 0.2, 0.8, clamp( audioMode, 0.0, 1.0 ) );
    float z = 0.5 + 0.5 * clamp( zoomP, 0.0, 1.0 );
    vec2  uv = p * z + 0.5 + vec2( 0.004, 0.003 ) * sceneTime + vec2( 0.02, 0.0 ) * audioAdvance;
    vec3  ph = imgLod( uv, 1.5 );
    float tone = luma( ph );
    float contrast = 0.7 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    float dark = clamp( ( 0.55 - tone ) * contrast + 0.45, 0.0, 1.0 );
    float N = 90.0 + 90.0 * ( 1.0 - clamp( lineP, 0.0, 1.0 ) );
    // Lines bend along the forms: a phase offset from the broad photo.
    float bend = 0.02 * clamp( bendP, 0.0, 1.0 );
    float hb = luma( imgLod( uv, 4.5 ) );
    float rot = 0.02 * sceneTime + 0.2 * audioPhase;
    float ink = 0.0;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float ang = rot + fk * 0.785398 + ( k > 1 ? 0.39 : 0.0 );
        vec2  d = vec2( cos( ang ), sin( ang ) );
        float x = ( dot( p, d ) + bend * hb * ( 1.0 + fk ) ) * N;
        float f = abs( fract( x ) - 0.5 ) * 2.0;
        float px = fwidth( x ) * 2.0 + 1e-4;
        // Layer k is active once the tone is dark enough; its lines swell with the darkness.
        float act = smoothstep( fk * 0.22, fk * 0.22 + 0.18, dark );
        float w = act * ( 0.15 + 0.55 * clamp( ( dark - fk * 0.22 ) / 0.4, 0.0, 1.0 ) );
        float line = smoothstep( w + px, w - px, f ) * step( 0.001, w );
        // Break the lines slightly, like a hand-cut plate.
        line *= 0.85 + 0.15 * valueNoise2( vec2( x * 0.05, dot( p, vec2( -d.y, d.x ) ) * 40.0 ) );
        ink = max( ink, line );
    }
    // Where lines are finer than pixels, keep the tone instead of aliasing.
    float fine = smoothstep( 0.4, 0.9, fwidth( dot( p, vec2( 1.0, 0.0 ) ) * N ) * 2.0 );
    ink = mix( ink, dark * 0.9, fine );
    vec3 lc = mix( vec3( 1.0 ), glowColour( ph, p, hueP * 0.159 ), 0.2 + 0.6 * swell );
    vec3 paper = vec3( 0.95, 0.93, 0.87 ) * ( 0.97 + 0.03 * valueNoise2( p * 350.0 ) );
    vec3 ink_c = mix( vec3( 0.06, 0.05, 0.08 ), lc * 0.3, 0.4 * swell );
    vec3 on_paper = mix( paper, ink_c, ink );
    on_paper *= mix( vec3( 0.9, 0.95, 1.05 ), vec3( 1.04, 1.0, 0.94 ), mode );
    finish( on_paper );
}
