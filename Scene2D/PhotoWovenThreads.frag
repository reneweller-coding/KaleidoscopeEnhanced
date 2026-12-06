#version 330 core
/*****************************************************************************\
 *                              PhotoWovenThreads.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO WOVEN THREADS: the photograph woven into cloth -- the warp threads carry the picture, the weft threads
 *  carry a second, shifted view of it, and they pass over and under each other in a twill, each thread round and
 *  shaded like real yarn with a fine fibre texture; the cloth billows in slow waves, the threads ripple, and the
 *  picture emerges from the interlacing.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the pictures drift through the cloth (integrated)
 *    audioSpread     -> the billowing waves
 *    audioKick       -> the silk sheen flares (light)
 *    audioMode       -> the weft: complementary colours in minor, the same photo in major (blend)
 *    audioRoughness  -> the fibre fuzz
 *    audioSwell      -> the threads' sheen (slow)
 *
 *  Knobs: threadP (thread count), twillP (twill step), gapP (gaps between threads), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float threadP; ///< Thread knob: thread count, 0..1.
uniform float twillP;  ///< Twill knob: twill step, 0..1.
uniform float gapP;    ///< Gap knob: gaps between threads, 0..1.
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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    // Billowing cloth.
    float bill = ( 0.01 + 0.03 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  wv = vec2( sin( p.y * 3.0 + 0.3 * sceneTime ), sin( p.x * 2.5 - 0.25 * sceneTime ) );
    vec2  q = p + bill * wv;
    float shade_b = 1.0
                    + 3.0 * bill * ( cos( p.y * 3.0 + 0.3 * sceneTime ) + cos( p.x * 2.5 - 0.25 * sceneTime ) ) * 0.5;
    float N = 18.0 + 30.0 * clamp( threadP, 0.0, 1.0 );
    vec2  g = q * N;
    vec2  gi = floor( g );
    vec2  f = fract( g ) - 0.5;
    // Twill: warp over weft when (x + y * step) mod 4 < 2.
    float st = floor( 1.0 + 2.0 * clamp( twillP, 0.0, 1.0 ) );
    float warp_over = step( mod( gi.x + gi.y * st, 4.0 ), 1.5 );
    float gap = 0.05 + 0.2 * clamp( gapP, 0.0, 1.0 );
    // Thread profiles: round across, with fuzz.
    float warp_w = smoothstep( 0.5, 0.5 - gap, abs( f.x ) );
    float weft_w = smoothstep( 0.5, 0.5 - gap, abs( f.y ) );
    float warp_prof = sqrt( max( 0.0, 1.0 - ( f.x * 2.0 ) * ( f.x * 2.0 ) ) );
    float weft_prof = sqrt( max( 0.0, 1.0 - ( f.y * 2.0 ) * ( f.y * 2.0 ) ) );
    // Where the thread dips under, it darkens toward the crossing edges.
    float dip_warp = 0.6 + 0.4 * sqrt( max( 0.0, 1.0 - ( f.y * 2.0 ) * ( f.y * 2.0 ) ) );
    float dip_weft = 0.6 + 0.4 * sqrt( max( 0.0, 1.0 - ( f.x * 2.0 ) * ( f.x * 2.0 ) ) );
    float T = 0.01 * sceneTime + 0.08 * audioAdvance;
    vec2  cw = ( gi + 0.5 ) / N;
    vec3  warp_c = imgK( cw * 0.6 + 0.5 + vec2( T, 0.3 * T ), 1.5 );
    vec3  weft_same = imgK( cw * 0.6 + 0.5 + vec2( 0.13 - 0.5 * T, 0.07 + T ), 1.5 );
    vec3  weft_c = mix( vec3( 1.0 ) - weft_same * 0.8, weft_same, mode );
    weft_c = mix( weft_c, glowColour( weft_same, cw, hueP * 0.159 ) * 0.8, 0.25 );
    float fuzz = 1.0 - ( 0.08 + 0.2 * rough ) * valueNoise2( g * vec2( 1.0, 8.0 ) + gi.y );
    float fuzz2 = 1.0 - ( 0.08 + 0.2 * rough ) * valueNoise2( g * vec2( 8.0, 1.0 ) + gi.x );
    vec3  warp = warp_c * ( 0.35 + 0.75 * warp_prof ) * fuzz * ( warp_over > 0.5 ? 1.0 : dip_warp );
    vec3  weft = weft_c * ( 0.35 + 0.75 * weft_prof ) * fuzz2 * ( warp_over > 0.5 ? dip_weft : 1.0 );
    // Sheen along each thread.
    float sheen_a = pow( warp_prof, 8.0 ), sheen_b = pow( weft_prof, 8.0 );
    warp += vec3( 1.0 ) * sheen_a * ( 0.05 + 0.2 * swell + 0.4 * kick );
    weft += vec3( 1.0 ) * sheen_b * ( 0.05 + 0.2 * swell + 0.4 * kick );
    vec3  top = warp_over > 0.5 ? warp : weft;
    float top_w = warp_over > 0.5 ? warp_w : weft_w;
    vec3  bot = warp_over > 0.5 ? weft * 0.55 : warp * 0.55;
    float bot_w = warp_over > 0.5 ? weft_w : warp_w;
    vec3  col = vec3( 0.02 );
    col = mix( col, bot, bot_w );
    col = mix( col, top, top_w );
    // Where threads are finer than pixels, blend to the mean.
    float fine = smoothstep( 0.25, 0.5, fwidth( g.x ) );
    col = mix( col, mix( warp_c, weft_c, 0.5 ) * 0.6, fine );
    finish( col * shade_b );
}
