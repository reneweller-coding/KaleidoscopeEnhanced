#version 330 core
/*****************************************************************************\
 *                              TexturePineConeSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE PINE CONE SPIRALS: looking down onto an endless pine cone (or the heart of a sunflower) -- scales
 *  arranged in the golden Fibonacci spirals, 8 winding one way and 13 the other, growing from the tiny centre
 *  outward forever; each scale is a small cushion cut from the photograph, lit at its tip and shadowed at its base
 *  where the next scale overlaps it; the cone grows slowly toward us and turns.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the cone grows outward (integrated, jump-free)
 *    audioPhase      -> the cone turns (integrated)
 *    audioSpread     -> the scales swell (gaps close)
 *    audioKick       -> the scale tips glint (light)
 *    audioMode       -> light: cool in minor, warm in major
 *    audioSwell      -> the glow at the centre (slow)
 *
 *  Knobs: gapP (gap between scales), photoP (photo inside each scale), bulgeP (scale relief), hueP.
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

uniform float gapP;   ///< Gap knob: gap between scales, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float bulgeP; ///< Bulge knob: scale relief, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float r = max( length( p ), 1e-4 );
    float th = atan( p.y, p.x ) + 0.03 * sceneTime + 0.3 * audioPhase;
    float lr = log( r ) - ( 0.05 * sceneTime + 0.35 * audioAdvance );
    // Orthogonal Fibonacci lattice in (theta, log r): 2pi in theta advances
    // (8, 13) -> seamless; the log-r coefficients make the cells square.
    vec2 uv = vec2( 8.0 * th + 13.0 * lr, 13.0 * th - 8.0 * lr ) / 6.2831853;
    vec2 cid = floor( uv );
    vec2 f = fract( uv ) - 0.5;
    // Rotate the cell frame so "outward" (increasing log r) points along +y.
    vec2 out_d = normalize( vec2( 13.0, -8.0 ) );
    vec2 lf = vec2( dot( f, vec2( out_d.y, -out_d.x ) ), dot( f, out_d ) );
    // Scale shape: a rounded shield, tip outward.
    float gap = 0.04 + 0.12 * clamp( gapP, 0.0, 1.0 ) - 0.05 * clamp( audioSpread, 0.0, 1.0 );
    // Rounded rhombus filling the lattice cell (the cell itself is the scale).
    vec2  bq = abs( f ) - ( 0.5 - gap - 0.12 );
    float shield = length( max( bq, 0.0 ) ) + min( max( bq.x, bq.y ), 0.0 ) - 0.12;
    // Footprint without the atan-cut spike: angular part from cos/sin.
    float fw_a = length( fwidth( vec2( cos( th ), sin( th ) ) ) );
    float px = ( fw_a * 13.0 + fwidth( lr ) * 13.0 ) / 6.2831853 + 1e-4;
    float inside = smoothstep( px, -px, shield );
    // Relief: rises from base to a ridge near the tip.
    float t = clamp( lf.y + 0.5, 0.0, 1.0 );
    float bulge = 0.5 + 0.8 * clamp( bulgeP, 0.0, 1.0 );
    float hgt = sqrt( max( 0.0, -shield ) ) * bulge + t * 0.3;
    // Photo: the colour of the place, and a fine texture inside the scale.
    float cth = ( 8.0 * ( cid.x + 0.5 ) + 13.0 * ( cid.y + 0.5 ) ) / 233.0 * 6.2831853;
    float clr = ( 13.0 * ( cid.x + 0.5 ) - 8.0 * ( cid.y + 0.5 ) ) / 233.0 * 6.2831853;
    vec2  cpos = exp( clr ) * vec2( cos( cth ), sin( cth ) );
    vec3  base = imgLod( cpos * 0.8 + 0.5, 3.0 );
    float kid = 13.0 * cid.x - 8.0 * cid.y; // same for cells that wrap onto each other
    vec3  fine = imgLod( lf * 0.3 + vec2( hash11( kid * 0.123 ), hash11( kid * 0.371 + 1.0 ) ), 1.0 );
    vec3  sc = mix( base, base * ( 0.5 + luma( fine ) ), clamp( photoP, 0.0, 1.0 ) );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  lc = mix( vec3( 0.8, 0.9, 1.1 ), vec3( 1.15, 0.9, 0.7 ), mode );
    // Lighting: tip bright, base shadowed by the overlapping outer scale.
    float lit = 0.35 + 0.75 * smoothstep( 0.0, 0.9, t ) * ( 0.6 + 0.4 * hgt );
    vec3  col = sc * lc * lit * 1.3;
    float tip = exp( -pow( ( lf.y - 0.3 ) / 0.08, 2.0 ) ) * exp( -lf.x * lf.x / 0.02 );
    col += lc * tip * ( 0.1 + 0.6 * kick );
    col = mix( sc * 0.05, col, inside );
    // Dissolve into a glow toward the tiny centre.
    vec3  gc = glowColour( imgLod( vec2( 0.5 ), 6.0 ), vec2( lr * 0.1, 0.0 ), hueP * 0.159 );
    float haze = smoothstep( 0.25, 0.6, px );
    col = mix( col, gc * 0.3, haze );
    col += gc * exp( -r * 25.0 ) * ( 0.5 + swell );
    finish( col );
}
