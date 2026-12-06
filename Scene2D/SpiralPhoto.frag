#version 330 core
/*****************************************************************************\
 *                              SpiralPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPIRAL PHOTO: the photograph drawn with one single spiral line -- a groove winds out from the centre like a
 *  record, and its thickness swells where the picture is dark and thins where it is light, so the image appears out
 *  of the line itself; the spiral turns and flows slowly outward, the photo drifts beneath, and the line lies as
 *  ink on paper, tinted by the photo's colours.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the line flows outward (integrated, jump-free)
 *    audioPhase      -> the spiral turns (integrated)
 *    audioSpread     -> the line's range of thickness (contrast)
 *    audioKick       -> the line brightens (light)
 *    audioMode       -> the paper: cool grey in minor, warm cream in major
 *    audioSwell      -> the colour of the photo in the line (slow)
 *
 *  Knobs: pitchP (turn spacing), zoomP (photo scale), wobbleP (the line wavers), hueP.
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

uniform float pitchP;  ///< Pitch knob, 0..1.
uniform float zoomP;   ///< Zoom knob, 0..1.
uniform float wobbleP; ///< Wobble knob: the line wavers, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float r = length( p );
    float a = atan( p.y, p.x ) + 0.02 * sceneTime + 0.2 * audioPhase;
    // 28..60 turns (17.10.2026): at 40..100 the line was finer than a pixel at 720p and the spiral read as grey moire.
    float N = 28.0 + 32.0 * ( 1.0 - clamp( pitchP, 0.0, 1.0 ) ); // turns per unit radius
    float wob = 0.15 * clamp( wobbleP, 0.0, 1.0 ) * sin( a * 7.0 + r * 20.0 + 0.3 * sceneTime );
    float s = r * N - a / 6.2831853 - ( 0.4 * sceneTime + 3.0 * audioAdvance ) + wob;
    float f = abs( fract( s ) - 0.5 ) * 2.0; // 0 on the line's centre
    // Pixel footprint without the atan-cut spike.
    float px = fwidth( r ) * N + length( fwidth( vec2( cos( a ), sin( a ) ) ) ) / 6.2831853 + 1e-4;
    px *= 2.0;
    float z = 0.5 + 0.5 * clamp( zoomP, 0.0, 1.0 );
    vec2  uv = p * z + 0.5 + vec2( 0.004, 0.003 ) * sceneTime;
    vec3  ph = imgLod( uv, 1.2 );
    float dark = 1.0 - luma( ph );
    float contrast = 0.6 + 0.6 * clamp( audioSpread, 0.0, 1.0 );
    float w = clamp( 0.08 + 0.85 * pow( dark, 1.0 / contrast ), 0.05, 0.95 ); // line thickness (fraction of pitch)
    float line = smoothstep( w + px, w - px, f );
    // Fade to the average tone where the turns get finer than pixels (centre).
    float fine = smoothstep( 0.35, 0.8, px );
    line = mix( line, w, fine );
    vec3 lc = glowColour( ph, p, hueP * 0.159 );
    lc = mix( vec3( 1.0 ), lc, 0.3 + 0.6 * swell );
    vec3 paper = vec3( 0.94, 0.92, 0.87 ) * ( 0.97 + 0.03 * valueNoise2( p * 400.0 ) );
    vec3 ink = mix( vec3( 0.05, 0.05, 0.08 ), lc * 0.4, 0.5 * swell );
    vec3 on_paper = mix( paper, ink, line * ( 0.9 + 0.1 * kick ) );
    // Paper tint follows the mode (cool grey in minor, warm cream in major).
    on_paper *= mix( vec3( 0.9, 0.95, 1.05 ), vec3( 1.04, 1.0, 0.94 ), mode );
    finish( on_paper );
}
