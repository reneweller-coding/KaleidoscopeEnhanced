#version 330 core
/*****************************************************************************\
 *                              TextureWeaveSymmetry.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE WEAVE SYMMETRY: a kaleidoscope woven from ribbons -- the photograph is folded into a square mirror
 *  symmetry (p4m), and the folded image is then cut into ribbons that weave over and under each other in a basket
 *  weave, each ribbon shaded round and dipping at the crossings; the weave slowly slides along its ribbons and the
 *  fold window drifts through the picture.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the ribbons slide and the window drifts (integrated, jump-free)
 *    audioSpread     -> ribbon width (gaps between ribbons)
 *    audioKick       -> the ribbon crowns flash (light)
 *    audioMode       -> warp and weft tinted apart (cool vs. warm)
 *    audioPhase      -> the weave turns (integrated)
 *    audioSwell      -> the gap glow (slow)
 *
 *  Knobs: ribbonP (ribbon count), foldP (fold cell size), photoZoomP, hueP.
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

uniform float ribbonP;    ///< Ribbon knob: ribbon count, 0..1.
uniform float foldP;      ///< Fold knob, 0..1.
uniform float photoZoomP; ///< Photo zoom knob, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  q = rot2( 0.01 * sceneTime + 0.1 * audioPhase + 0.785 ) * p;
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    // p4m fold of the photo.
    float fc = 0.3 + 0.3 * clamp( foldP, 0.0, 1.0 );
    vec2  fq = abs( fract( q / fc + 0.5 ) - 0.5 ) * 2.0; // 0..1, mirrored
    if ( fq.y > fq.x )
        fq = fq.yx; // diagonal mirror
    float z = 0.3 + 0.4 * clamp( photoZoomP, 0.0, 1.0 );
    vec2  win = vec2( 0.5 ) + 0.25 * vec2( sin( T * 0.7 ), cos( T * 0.5 ) );
    vec3  photo = imgLod( win + fq * z, 0.5 );
    // Basket weave.
    float N = 5.0 + 8.0 * clamp( ribbonP, 0.0, 1.0 );
    vec2  g = q * N + vec2( T * 2.0, 0.0 );
    vec2  gi = floor( g ), f = fract( g ) - 0.5;
    float over = mod( gi.x + gi.y, 2.0 ); // warp over weft on a checker
    float gap = 0.04 + 0.2 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) );
    float px = fwidth( g.x ) * 1.2;
    float warp = smoothstep( 0.5 - gap + px, 0.5 - gap - px, abs( f.x ) );
    float weft = smoothstep( 0.5 - gap + px, 0.5 - gap - px, abs( f.y ) );
    float prof_w = sqrt( max( 0.0, 1.0 - pow( abs( f.x ) / ( 0.5 - gap ), 2.0 ) ) );
    float prof_f = sqrt( max( 0.0, 1.0 - pow( abs( f.y ) / ( 0.5 - gap ), 2.0 ) ) );
    float dip_w = 0.65 + 0.35 * sqrt( max( 0.0, 1.0 - 4.0 * f.y * f.y ) );
    float dip_f = 0.65 + 0.35 * sqrt( max( 0.0, 1.0 - 4.0 * f.x * f.x ) );
    vec3  t_w = mix( vec3( 1.0 ), mix( vec3( 0.8, 0.9, 1.1 ), vec3( 1.1, 0.9, 0.75 ), mode ), 0.5 );
    vec3  t_f = mix( vec3( 1.0 ), mix( vec3( 1.1, 0.9, 0.75 ), vec3( 0.8, 0.9, 1.1 ), mode ), 0.5 );
    vec3  c_w = photo * t_w * ( 0.45 + 0.65 * prof_w ) * ( over > 0.5 ? 1.0 : dip_w );
    vec3  c_f = photo * t_f * ( 0.45 + 0.65 * prof_f ) * ( over > 0.5 ? dip_f : 1.0 );
    c_w += vec3( 1.0 ) * pow( prof_w, 10.0 ) * ( 0.05 + 0.4 * kick );
    c_f += vec3( 1.0 ) * pow( prof_f, 10.0 ) * ( 0.05 + 0.4 * kick );
    vec3  gap_c = glowColour( photo, q, hueP * 0.159 ) * ( 0.03 + 0.2 * swell );
    vec3  col = gap_c;
    vec3  top = over > 0.5 ? c_w : c_f, bot = over > 0.5 ? c_f * 0.7 : c_w * 0.7;
    float top_a = over > 0.5 ? warp : weft, bot_a = over > 0.5 ? weft : warp;
    col = mix( col, bot, bot_a );
    col = mix( col, top, top_a );
    finish( col );
}
