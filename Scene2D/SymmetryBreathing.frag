#version 330 core
/*****************************************************************************\
 *                              SymmetryBreathing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SYMMETRY BREATHING: a kaleidoscope whose symmetry itself breathes -- the photograph folded into a rosette that
 *  grows smoothly from 3-fold to 12-fold and back, each count blending continuously into the next (the mirrors
 *  slide apart as a new wedge opens between them), while the rosette rotates and the window into the photo drifts.
 *
 *  Rings of the rosette carry different symmetries at once, so the pattern is a stack of concentric kaleidoscopes,
 *  each breathing at its own pace.  Endless, mirrorable, like the original Kaleidoscope.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> rotation (integrated, jump-free)
 *    audioAdvance    -> the window drifts through the photo (integrated)
 *    audioSwell      -> the symmetry grows toward more folds (slow)
 *    audioMode       -> round petals in major, pointed star in minor (superellipse)
 *    audioHarmAdvance -> the ring layers shift against each other with every chord change
 *    audioHigh       -> the mirror seams glint (light)
 *
 *  Knobs: minFoldP, maxFoldP (the breathing range), ringsP (how many ring
 *  layers), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioHigh;        ///< High band level, 0..1.

uniform float minFoldP; ///< Min fold knob, 0..1.
uniform float maxFoldP; ///< Max fold knob: the breathing range, 0..1.
uniform float ringsP;   ///< Rings knob: how many ring layers, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo through an n-mirror kaleidoscope cell: the folded point samples a window of it.
 *
 * @param p     The coordinate (centred). (in)
 * @param n     Number of mirrors. (in)
 * @param win   Window of the photo the cell reads. (in)
 * @param seam  Receives the distance to the nearest mirror. (out)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 kaleido( vec2 p, float n, vec2 win, out float seam )
{
    float r = length( p );
    float a = atan( p.y, p.x );
    float sec = 3.14159265 / n;
    float fa = mod( a, 2.0 * sec );
    fa = abs( fa - sec );
    seam = min( fa, sec - fa ) * r;
    vec2 f = vec2( cos( fa ), sin( fa ) ) * r;
    return imgLod( win + f * 0.35, 0.3 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * 2.0;
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    // Superellipse metric (like the original Kaleidoscope's power knob).
    float pow_v = mix( 0.75, 1.4, clamp( audioMode, 0.0, 1.0 ) );
    float r0 = pow( pow( abs( p.x ), 2.0 * pow_v ) + pow( abs( p.y ), 2.0 * pow_v ), 1.0 / ( 2.0 * pow_v ) );
    p = normalize( p + 1e-5 ) * r0;
    p = rot2( 0.02 * sceneTime + 0.3 * audioPhase ) * p;
    vec2  win = vec2( 0.5 )
                + 0.3
                      * vec2( sin( 0.012 * sceneTime + 0.2 * audioAdvance ),
                              cos( 0.01 * sceneTime + 0.15 * audioAdvance ) );
    float mn = 3.0 + 3.0 * clamp( minFoldP, 0.0, 1.0 );
    float mx = mn + 3.0 + 6.0 * clamp( maxFoldP, 0.0, 1.0 );
    // Ring layers: each ring has its own breathing phase.
    float n_r = 1.0 + floor( clamp( ringsP, 0.0, 1.0 ) * 3.0 );
    float ring_w = 1.4 / n_r;
    // Ring index as a continuous value; the colour is a blend of the two
    // nearest rings, so ring borders are soft.
    float rc = clamp( r0 / ring_w - 0.5, 0.0, n_r - 1.0 );
    float r0i = floor( rc ), rt = smoothstep( 0.35, 0.65, rc - r0i );
    vec3  col = vec3( 0.0 );
    float seam = 0.0;
    for ( int k = 0; k < 2; ++k )
    {
        float rr = min( r0i + float( k ), n_r - 1.0 );
        float w = ( k == 0 ) ? 1.0 - rt : rt;
        float breath = 0.5 - 0.5 * cos( sceneTime * ( 0.05 + 0.02 * rr ) + rr * 1.7 + 0.4 * audioHarmAdvance );
        breath = clamp( breath + 0.3 * clamp( audioSwell, 0.0, 1.0 ), 0.0, 1.0 );
        float n_f = mix( mn, mx, breath );
        float n0 = floor( n_f ), f = smoothstep( 0.0, 1.0, n_f - n0 );
        float s0, s1;
        vec2  pr = rot2( rr * 0.4 ) * p;
        vec3  c0 = kaleido( pr, n0, win + rr * 0.07, s0 );
        vec3  c1 = kaleido( pr, n0 + 1.0, win + rr * 0.07, s1 );
        col += w * mix( c0, c1, f );
        seam += w * mix( s0, s1, f );
    }
    float m = luma( imgLod( win, 8.0 ) );
    col = ( col - m ) * 1.5 + m;
    vec3 hue_f = hsv2rgb( vec3( fract( hueP * 0.159 + 0.2 * r0 + 0.02 * audioAdvance ), 0.7, 1.0 ) );
    col *= mix( vec3( 1.0 ), mix( glowColour( imgLod( win, 5.0 ), p * 0.5, hueP * 0.159 ), hue_f, 0.5 ) * 1.4, 0.4 );
    col += vec3( 1.0, 0.97, 0.92 ) * exp( -seam / ( 2.5 / resolution.y * 2.0 ) ) * ( 0.04 + 0.25 * hi );
    finish( col * 1.05 );
}
