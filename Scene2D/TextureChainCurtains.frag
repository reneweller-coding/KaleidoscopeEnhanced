#version 330 core
/*****************************************************************************\
 *                              TextureChainCurtains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CHAIN CURTAINS: curtains of hanging beads and chains, like a glittering stage curtain -- thousands of
 *  small glass beads on vertical strings sway in slow waves, each bead a tiny lens showing the photograph behind
 *  the curtain (which glows in coloured light) upside down and bright, with a crisp highlight; the strings ripple
 *  as if someone just walked through, and several curtains hang one behind another.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the ripple travels (integrated, jump-free)
 *    audioSpread     -> the sway amplitude
 *    audioKick       -> the highlights flash (light)
 *    audioMode       -> light behind: cool in minor, warm in major
 *    audioHigh       -> sparkle on the beads (light)
 *    audioSwell      -> the light behind (slow)
 *
 *  Knobs: stringP (string spacing), beadP (bead size), layerP (curtain layers), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float stringP; ///< String knob: string spacing, 0..1.
uniform float beadP;   ///< Bead knob: bead size, 0..1.
uniform float layerP;  ///< Layer knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5;
    vec3  behind = imgK( uv, 3.0 ) * mix( vec3( 0.7, 0.85, 1.2 ), vec3( 1.2, 0.9, 0.65 ), mode )
                   * ( 0.25 + 0.4 * swell );
    vec3  col = behind * 0.5;
    float T = 0.5 * sceneTime + 3.0 * audioAdvance;
    float sway = 0.01 + 0.03 * clamp( audioSpread, 0.0, 1.0 );
    float n_l = 1.0 + 2.0 * clamp( layerP, 0.0, 1.0 );
    for ( int L = 2; L >= 0; --L )
    {
        float fl = float( L );
        float on = smoothstep( fl - 0.5, fl + 0.5, n_l - 0.5 );
        if ( on <= 0.0 )
            continue;
        float sc = 1.0 + fl * 0.5;
        float sw = ( 0.03 + 0.03 * clamp( stringP, 0.0, 1.0 ) ) / sc;
        // A ripple wave travelling along the curtain sideways.
        float ripple = sway * sin( p.x * 3.0 - T * 0.5 + fl ) * sin( p.y * 2.0 + T * 0.3 + fl * 2.0 ) / sc;
        float x = p.x + ripple + fl * 0.013;
        float si = floor( x / sw );
        float sx = ( x - ( si + 0.5 ) * sw ) / sw; // -0.5..0.5 across the string
        float bs = ( 0.28 + 0.15 * clamp( beadP, 0.0, 1.0 ) );
        float yb = ( p.y + hash11( si + fl * 7.0 ) * 3.0 ) / ( sw * 1.05 );
        float bi = floor( yb );
        vec2  bl = vec2( sx, fract( yb ) - 0.5 );
        float r = length( bl ) / bs;
        float px = fwidth( x ) / sw / bs * 1.5;
        float bead = smoothstep( 1.0 + px, 1.0 - px, r );
        float string = smoothstep( 0.04, 0.0, abs( sx ) ) * ( 1.0 - bead );
        // The bead lens: the view behind, flipped and bright.
        vec2 luv = uv - bl * sw * 4.0 * vec2( 1.0, 1.0 );
        vec3 lens = imgK( luv, 2.0 ) * mix( vec3( 0.7, 0.85, 1.2 ), vec3( 1.2, 0.9, 0.65 ), mode );
        vec3 gc = glowColour( lens, vec2( si, bi ), hueP * 0.159 );
        vec3 bc = mix( lens, gc, 0.3 ) * ( 0.6 + 0.6 * ( 1.0 - r * r ) ) * ( 0.8 + 0.4 * swell );
        // Crisp highlight and a sparkle.
        float hl = smoothstep( 0.35, 0.1, length( bl / bs - vec2( -0.3, 0.35 ) ) );
        bc += vec3( 1.0 ) * hl * ( 0.4 + 1.0 * kick );
        bc += vec3( 1.0 ) * hl * hi * step( 0.9, hash21( vec2( si, bi ) + fl ) );
        bc *= 1.0 / ( 1.0 + fl * 0.5 );
        col = mix( col, bc, bead * on );
        col = mix( col, vec3( 0.25, 0.23, 0.2 ) / ( 1.0 + fl ), string * on * 0.8 );
    }
    finish( col );
}
