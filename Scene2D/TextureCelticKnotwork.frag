#version 330 core
/*****************************************************************************\
 *                              TextureCelticKnotwork.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CELTIC KNOTWORK: an endless Celtic knot -- broad ribbons weave diagonally over and under each other,
 *  turning at the borders of a grid of cells so they form one continuous interlace, each ribbon cut from the
 *  photograph and outlined in dark ink, shaded where it dips under its crossing partner; light pulses travel along
 *  the ribbons, and the knot pattern slowly re-routes as crossing points open and close.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the pulses travel along the ribbons (integrated)
 *    audioSpread     -> ribbon width
 *    audioKick       -> the pulses flare (light)
 *    audioMode       -> the ink: black in minor, gold in major
 *    audioHarmAdvance -> the knot re-routes with every chord change
 *    audioSwell      -> the ground between ribbons glows (slow)
 *
 *  Knobs: cellP (knot scale), breakP (open crossings), photoP (photo on the ribbons), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP;  ///< Cell size knob, 0..1.
uniform float breakP; ///< Break knob: open crossings, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float S = 4.0 + 5.0 * ( 1.0 - clamp( cellP, 0.0, 1.0 ) );
    vec2  q = p * S;
    // Two diagonal ribbon families on a rotated grid.
    vec2  d = vec2( q.x + q.y, q.x - q.y ) * 0.70710678;
    vec2  fd = fract( d ) - 0.5;
    vec2  id = floor( d );
    float w = 0.16 + 0.1 * clamp( audioSpread, 0.0, 1.0 );
    float px = fwidth( d.x ) * 1.2 + 1e-4;
    float r1 = abs( fd.x ), r2 = abs( fd.y );
    float on_a = smoothstep( w + px, w - px, r1 ); // ribbon family A (along d.y)
    float on_b = smoothstep( w + px, w - px, r2 ); // ribbon family B (along d.x)
    // Over/under alternates at each crossing.
    vec2  cc = floor( d + 0.5 );
    float over = mod( cc.x + cc.y, 2.0 );
    // Some crossings open into turns (breaks), slowly changing.
    float br = 0.15 + 0.35 * clamp( breakP, 0.0, 1.0 );
    float change = 0.02 * sceneTime + 0.15 * audioHarmAdvance;
    float is_break = smoothstep( br + 0.05, br - 0.05, valueNoise2( cc * 0.7 + change ) );
    // At a break, cut the ribbons near the crossing and round them into turns (approx.).
    vec2  cr = d - cc;
    float near_x = smoothstep( 0.35, 0.2, max( abs( cr.x ), abs( cr.y ) ) );
    float turn_r = abs( length( abs( cr ) - vec2( 0.5 ) ) - 0.5 );
    float turn = smoothstep( w + px, w - px, turn_r ) * near_x * is_break;
    on_a *= 1.0 - near_x * is_break;
    on_b *= 1.0 - near_x * is_break;
    // Photo along the ribbons.
    vec3 ph_a = imgLod( vec2( d.y * 0.1, fd.x * 0.3 ) + 0.5 + id.x * 0.13, 1.0 );
    vec3 ph_b = imgLod( vec2( d.x * 0.1, fd.y * 0.3 ) + 0.2 + id.y * 0.17, 1.0 );
    vec3 gc = glowColour( imgLod( p * 0.5 + 0.5, 5.0 ), p, hueP * 0.159 );
    vec3 rib_a = mix( gc * 0.9, ph_a * 1.2, clamp( photoP, 0.0, 1.0 ) );
    vec3 rib_b = mix( gc.gbr * 0.9, ph_b * 1.2, clamp( photoP, 0.0, 1.0 ) );
    // Pulses travelling along.
    float T = 0.5 * sceneTime + 3.0 * audioAdvance;
    float pa = pow( 0.5 + 0.5 * sin( d.y * 2.0 - T + id.x ), 10.0 );
    float pb = pow( 0.5 + 0.5 * sin( d.x * 2.0 + T + id.y ), 10.0 );
    rib_a += gc * pa * ( 0.4 + 1.5 * kick );
    rib_b += gc * pb * ( 0.4 + 1.5 * kick );
    // Shade: the under ribbon darkens near the crossing.
    float under_shade = 1.0 - 0.45 * smoothstep( w * 2.5, w, min( r1, r2 ) );
    vec3  ink_c = mix( vec3( 0.02 ), vec3( 0.9, 0.7, 0.3 ), mode );
    vec3  col = mix( vec3( 0.02, 0.02, 0.03 ), gc * 0.15, 0.3 + 0.7 * swell );
    vec3  first = over > 0.5 ? rib_b * under_shade : rib_a * under_shade;
    vec3  second = over > 0.5 ? rib_a : rib_b;
    float f_on = over > 0.5 ? on_b : on_a, s_on = over > 0.5 ? on_a : on_b;
    // Ink outlines.
    float out_a = smoothstep( w + px * 2.5, w + px * 0.5, r1 ) * ( 1.0 - smoothstep( w - px * 0.5, w - px * 2.5, r1 ) );
    float out_b = smoothstep( w + px * 2.5, w + px * 0.5, r2 ) * ( 1.0 - smoothstep( w - px * 0.5, w - px * 2.5, r2 ) );
    col = mix( col, first, f_on );
    col = mix( col, ink_c, ( over > 0.5 ? out_b : out_a ) * ( 1.0 - near_x * is_break ) );
    col = mix( col, second, s_on );
    col = mix( col, ink_c,
               ( over > 0.5 ? out_a : out_b ) * ( 1.0 - near_x * is_break ) * ( 1.0 - f_on * ( 1.0 - s_on ) ) );
    col = mix( col, mix( rib_a, rib_b, 0.5 ), turn );
    finish( col );
}
