#version 330 core
/*****************************************************************************\
 *                              FidenzaStrokes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIDENZA STROKES: fat curving ribbons of paint laid side by side along a flow field, in the manner of generative
 *  flow-field art -- each ribbon follows the field's curves, broken into strokes of different lengths with rounded
 *  ends, the strokes coloured from the photograph's palette, with a thin dark gap between neighbours and a subtle
 *  painted texture inside each stroke.
 *
 *  The field slowly bends, so the whole composition flows, ribbons are born and fade where the field turns.
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the strokes slide along their ribbons (integrated)
 *    audioSpread     -> ribbon width (few fat ones or many thin ones)
 *    audioRoughness  -> the painted texture inside the strokes
 *    audioMode       -> the palette: muted in minor, vivid in major
 *    audioKick       -> the strokes brighten (light)
 *    audioHarmAdvance -> the field bends on with every chord change
 *
 *  Knobs: curlP (how much the field curls), strokeP (stroke length), gapP (gap width), hueP.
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
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float curlP;   ///< Curl knob: how much the field curls, 0..1.
uniform float strokeP; ///< Stroke knob: stroke length, 0..1.
uniform float gapP;    ///< Gap knob: gap width, 0..1.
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

/**  Stroke width factor from a colour's luma (bright strokes wider).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The factor, 0.4..1.2.
 **/
float lcOf( vec3 c )
{
    return 0.4 + 0.8 * luma( c );
}
/**  The flow field's stream function: its level lines are the strokes' paths.
 *
 * @param p     The point. (in)
 * @param t     Phase of the field. (in)
 * @param curl  Strength of the curl. (in)
 *
 * @return
 *   The stream function's value.
 **/
float streamFn( vec2 p, float t, float curl )
{
    return p.y + curl * ( fbm3( p * 0.7 + vec2( t, 0.3 * t ) ) - 0.5 ) * 2.2 + 0.3 * sin( p.x * 0.8 + t * 0.7 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * 3.0;
    float kick = clamp( audioKick, 0.0, 1.0 );
    float t = 0.02 * sceneTime + 0.05 * audioHarmAdvance;
    float curl = 0.7 + 1.1 * clamp( curlP, 0.0, 1.0 );
    float psi = streamFn( p, t, curl );
    float e = 0.01;
    vec2  gpsi = vec2( streamFn( p + vec2( e, 0.0 ), t, curl ) - psi, streamFn( p + vec2( 0.0, e ), t, curl ) - psi )
                 / e;
    float N = 4.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    float band_f = psi * N;
    float band = floor( band_f );
    float across = fract( band_f ); // 0..1 across the ribbon
    // Along-ribbon coordinate: x warped slightly by the band's curve.
    vec2  tang = normalize( vec2( gpsi.y, -gpsi.x ) );
    float along = p.x + 0.3 * psi * tang.y + 0.15 * sceneTime * ( 0.5 + hash11( band ) )
                  + 0.6 * audioAdvance * ( 0.5 + hash11( band + 3.0 ) );
    float seg_l = 0.35 + 1.2 * clamp( strokeP, 0.0, 1.0 );
    float sa = along / seg_l + hash11( band * 1.7 ) * 7.0;
    float seg = floor( sa );
    float fs = fract( sa );
    // Pixel sizes for antialiasing.
    float px_a = length( gpsi ) * N * 3.0 / resolution.y; // across units per pixel
    float px_l = 3.0 / resolution.y / seg_l;              // along units per pixel
    float gap = 0.06 + 0.12 * clamp( gapP, 0.0, 1.0 );
    // Rounded stroke ends: an ellipse-ish cap in (along, across) space.
    float half_w = 0.5 - gap * 0.5;
    float ca = ( across - 0.5 );
    float cap_l = min( 0.2, half_w * seg_l * 0.9 / seg_l );
    float ex = max( 0.0, max( cap_l - fs, fs - ( 1.0 - cap_l ) ) ) / cap_l; // 0 in the body, 0..1 in the caps
    float r = sqrt( ex * ex + ( ca / half_w ) * ( ca / half_w ) );
    float in_stroke = smoothstep( 1.0 + px_a / half_w * 1.5, 1.0 - px_a / half_w * 1.5, r );
    // Some strokes are missing (the field shows through).
    float present = step( 0.12, hash21( vec2( band, seg ) + 0.3 ) );
    // Colour from the photo's palette.
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  cuv = vec2( hash21( vec2( band, seg ) ), hash21( vec2( seg, band ) + 2.0 ) );
    vec3  c = imgLod( cuv, 4.0 );
    c = mix( c, glowColour( c, vec2( band, seg ) * 0.3, hueP * 0.159 ), 0.35 + 0.3 * mode );
    c = mix( c,
             hsv2rgb( vec3( fract( hueP * 0.159 + 0.5 * hash21( vec2( band * 0.37, 1.0 ) ) ), 0.75, 1.0 ) ) * lcOf( c ),
             step( 0.8, hash21( vec2( seg, band ) + 9.0 ) ) );
    float lc = luma( c );
    c = max( mix( vec3( lc ), c, 0.9 + 0.8 * mode ), 0.0 );
    c = c / max( max( c.r, max( c.g, c.b ) ), 0.25 ) * ( 0.55 + 0.4 * hash21( vec2( band, seg ) + 5.0 ) );
    // Painted texture: bristle streaks along the stroke.
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float bristle = valueNoise2( vec2( fs * 3.0 * seg_l, across * 40.0 ) + vec2( seg, band ) * 3.7 );
    c *= 0.85 + ( 0.12 + 0.25 * rough ) * ( bristle - 0.5 ) * 2.0;
    c *= 0.85 + 0.3 * smoothstep( 1.0, 0.0, r ); // a little body shading
    vec2 uv = p / 3.0 * 0.8 + 0.5;
    vec3 ground = mix( vec3( 0.93, 0.9, 0.84 ), imgLod( uv, 3.0 ), 0.25 ) * ( 0.35 + 0.25 * ( 1.0 - mode ) );
    vec3 col = mix( ground, c * ( 1.0 + 0.4 * kick ), in_stroke * present );
    finish( col );
}
