#version 330 core
/*****************************************************************************\
 *                              TextureAmberSubsurface.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE AMBER SUBSURFACE: looking into a great slab of amber held against the light -- warm golden resin glowing
 *  from within, deeper where it is thick, full of the photograph's forms like flow lines and inclusions frozen in
 *  the honey-coloured depth, tiny air bubbles and crackled sun spangles catching the light; a light source moves
 *  slowly behind the slab so the glow wanders and the inner layers shift by parallax.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the light wanders behind (integrated, jump-free)
 *    audioBass       -> the inner glow (light)
 *    audioSpread     -> the depth of the parallax layers
 *    audioMode       -> the resin: cherry-dark in minor, clear honey in major
 *    audioHigh       -> the spangles sparkle (light)
 *    audioSwell      -> the slab's thickness (slow)
 *
 *  Knobs: layerP (inner layers), spangleP (sun spangles), bubbleP (air bubbles), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float layerP;   ///< Layer knob, 0..1.
uniform float spangleP; ///< Spangle knob: sun spangles, 0..1.
uniform float bubbleP;  ///< Bubble knob: air bubbles, 0..1.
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
/**  Other channels than RGB: the photo's structure, read through the kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 *
 * Gradient / edges / Laplacian are rotation invariant in magnitude, so they stay seamless across the mirror folds
 * (direction-based colours would not).
 **/
vec2 imgKGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0 + 0.001;
    return vec2( luma( imgK( uv + vec2( e, 0.0 ), lod ) ) - luma( imgK( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgK( uv + vec2( 0.0, e ), lod ) ) - luma( imgK( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
}
/**  Edge strength of the kaleidoscoped photo.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The edge strength.
 **/
float imgKEdge( vec2 uv, float lod )
{
    return length( imgKGrad( uv, lod ) ) * ( exp2( lod ) / 1024.0 + 0.001 ) * 6.0;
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
    float bass = clamp( audioBass, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    vec2  L = 0.5 * vec2( sin( T ), 0.6 * cos( T * 0.8 ) ); // the light behind
    float thick = 0.6 + 0.6 * swell + 0.3 * fbm3( p * 1.2 );
    vec3  honey = mix( vec3( 0.55, 0.12, 0.03 ), vec3( 1.0, 0.62, 0.15 ), mode );
    // Transmitted light: brighter near the light, attenuated by thickness.
    float light_f = exp( -length( p - L ) * 1.2 ) * ( 0.6 + 0.8 * bass );
    vec3  col = honey * light_f * exp( -thick * 0.6 ) * 1.8;
    // Inner layers: the photo at several depths, shifted by parallax from the light.
    float n_l = 2.0 + 3.0 * clamp( layerP, 0.0, 1.0 );
    float par = 0.04 + 0.08 * clamp( audioSpread, 0.0, 1.0 );
    for ( int k = 0; k < 5; ++k )
    {
        float fk = float( k );
        float on = smoothstep( fk - 0.5, fk + 0.5, n_l - 0.5 );
        if ( on <= 0.0 )
            break;
        float depth = ( fk + 1.0 ) / 5.0;
        vec2  uv = ( p - L * par * depth ) * ( 0.5 + 0.2 * fk ) + 0.5 + fk * 0.17;
        vec3  ph = imgK( uv, 1.5 + fk * 0.5 );
        float flow = luma( ph );
        float edg = imgKEdge( uv, 2.0 + fk * 0.5 ); // structure lines of the kaleidoscoped photo
        // Inclusions: darker forms and flow lines absorb.
        float inc = smoothstep( 0.35, 0.15, flow ) * 0.5 + 0.3 * exp( -abs( fract( flow * 6.0 ) - 0.5 ) * 20.0 );
        inc += 0.7 * smoothstep( 0.15, 0.6, edg );
        col *= 1.0 - inc * 0.6 * on * ( 1.0 - depth * 0.5 );
        col += honey * glowColour( ph, uv, hueP * 0.159 ) * 0.04 * on * light_f;
    }
    // Sun spangles: round crackled discs catching the light.
    vec2  sg = p * 8.0;
    vec2  si = floor( sg );
    vec2  sd = fract( sg ) - 0.5 - 0.3 * ( hash22( si ) - 0.5 );
    float sr = 0.15 + 0.15 * hash21( si + 2.0 );
    float is_sp = step( 1.0 - 0.18 * clamp( spangleP, 0.0, 1.0 ), hash21( si + 5.0 ) );
    float sp = smoothstep( sr, sr * 0.8, length( sd ) ) * is_sp;
    float crack = 0.5 + 0.5 * sin( atan( sd.y, sd.x ) * 7.0 + hash21( si ) * 6.0 );
    float tw = 0.6 + 0.4 * sin( sceneTime * ( 1.0 + hash21( si + 3.0 ) ) + hash21( si ) * 30.0 );
    // Spangles lie at an angle: only a glint when the light catches them, flat otherwise.
    float catch_l = pow( max( 0.0, sin( T * 3.0 + hash21( si + 9.0 ) * 6.28 ) ), 6.0 );
    col += honey * vec3( 1.2, 1.1, 0.9 ) * sp * ( 0.15 + 0.15 * crack ) * ( 0.2 + catch_l * ( 0.8 + 1.2 * hi * tw ) )
           * ( 0.4 + light_f );
    // Air bubbles: small round bright-rimmed dots.
    vec2  bg = p * 40.0 + 3.0;
    vec2  bi = floor( bg );
    vec2  bd = fract( bg ) - 0.25 - 0.5 * hash22( bi );
    float br = 0.08 + 0.1 * hash21( bi + 1.0 );
    float bub = step( 1.0 - 0.15 * clamp( bubbleP + 0.2, 0.0, 1.2 ), hash21( bi + 7.0 ) );
    float rim = smoothstep( br * 0.6, br, length( bd ) ) * smoothstep( br * 1.2, br, length( bd ) );
    col += vec3( 1.0, 0.95, 0.8 ) * rim * bub * 0.3 * ( 0.5 + light_f );
    finish( col );
}
