#version 330 core
/*****************************************************************************\
 *                              KleinBlueSponge.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KLEIN BLUE SPONGE: Yves Klein's sponge reliefs in motion -- a wall covered with natural sea sponges soaked in
 *  pure ultramarine pigment, their porous bodies catching light and swallowing it in that deep, velvety blue; the
 *  sponges are round lumpy forms of every size with holes and pores, casting soft shadows; a slow light moves over
 *  the relief, and the photograph lends faint undertones to the pigment.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the light moves (integrated, jump-free)
 *    audioSpread     -> the sponges swell
 *    audioKick       -> the pigment glows (light)
 *    audioMode       -> in major some sponges turn Klein gold or pink (IKB stays the ground)
 *    audioRoughness  -> the pores get coarser
 *    audioSwell      -> the relief shadows deepen (slow)
 *
 *  Knobs: spongeP (sponge density), poreP (pore size), undertoneP (photo undertone), hueP.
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

uniform float spongeP;    ///< Sponge knob: sponge density, 0..1.
uniform float poreP;      ///< Pore knob: pore size, 0..1.
uniform float undertoneP; ///< Undertone knob: photo undertone, 0..1.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/** @{ */
float gS, gGrow; ///< gS: Scale of the pattern this frame (from its knob); gGrow: Growth of the sponge cells this frame.
/** @} */
/**  Height of the sponge relief (0 wall .. 1 top), with pores.
 *
 * @param p          The point. (in)
 * @param poreScale  Size of the pores. (in)
 *
 * @return
 *   The relief height, 0..1.
 **/
float spongeH( vec2 p, float poreScale )
{
    vec2  g = p * gS;
    vec2  gi = floor( g );
    float h = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            vec2  c = id + 0.5 + 0.3 * ( hash22( id ) - 0.5 );
            float R = ( 0.35 + 0.25 * hash21( id + 2.0 ) ) * gGrow;
            vec2  d = g - c;
            float lump = 1.0 + 0.2 * ( fbm3( d * 3.0 + id * 5.0 ) - 0.5 );
            float r = length( d ) / ( R * lump );
            h = max( h, sqrt( max( 0.0, 1.0 - r * r ) ) );
        }
    // Pores: round holes, smaller and denser at a finer scale.
    vec2  q = p * poreScale;
    vec2  qi = floor( q );
    float pore = length( fract( q ) - 0.25 - 0.5 * hash22( qi ) ) / ( 0.18 + 0.2 * hash21( qi + 3.0 ) );
    h -= smoothstep( 1.0, 0.3, pore ) * 0.35 * step( 0.01, h );
    h -= 0.08 * fbm3( p * poreScale * 0.4 );
    return max( h, 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    gS = 2.5 + 3.0 * clamp( spongeP, 0.0, 1.0 );
    gGrow = 0.85 + 0.35 * clamp( audioSpread, 0.0, 1.0 );
    float poreScale = ( 60.0 - 30.0 * clamp( poreP, 0.0, 1.0 ) ) * ( 1.0 - 0.3 * rough );
    float e = 0.002;
    float h = spongeH( p, poreScale );
    float hx = spongeH( p + vec2( e, 0.0 ), poreScale ), hy = spongeH( p + vec2( 0.0, e ), poreScale );
    vec3  n = normalize( vec3( -( hx - h ) / e * 0.02, -( hy - h ) / e * 0.02, 1.0 ) );
    float la = 0.05 * sceneTime + 0.35 * audioAdvance;
    vec3  L = normalize( vec3( cos( la ), sin( la ), 0.7 - 0.3 * swell ) );
    float diff = max( dot( n, L ), 0.0 );
    // Pigment: matte, velvety (rim light), deep where the pores are.
    vec3 ikb = vec3( 0.0, 0.18, 0.66 );
    vec3 gold = vec3( 0.85, 0.62, 0.2 );
    vec3 pig = mix( ikb, mix( gold, vec3( 0.9, 0.45, 0.55 ), smoothstep( 0.45, 0.6, fbm3( p * 1.5 + 3.0 ) ) ),
                    smoothstep( 0.55, 0.95, mode ) * smoothstep( 0.4, 0.6, fbm3( p * 1.1 + 7.0 ) ) );
    vec2 uv = p * 0.6 + 0.5;
    pig = mix( pig, pig * ( 0.6 + 0.8 * imgLod( uv, 3.0 ) ), 0.3 * clamp( undertoneP, 0.0, 1.0 ) );
    pig = mix( pig, pig * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.4, 0.06 );
    float velvet = pow( 1.0 - n.z, 1.5 ) * 0.4;
    vec3  col = pig * ( 0.25 + 0.95 * diff + velvet ) * ( 0.35 + 0.65 * smoothstep( 0.0, 0.3, h ) );
    col *= 1.0 + 0.5 * kick;
    // Shadow cast by neighbouring lumps onto the wall.
    float sh = spongeH( p + L.xy * 0.02, poreScale );
    col *= 1.0 - ( 0.3 + 0.3 * swell ) * smoothstep( 0.0, 0.3, sh - h - 0.05 );
    finish( col );
}
