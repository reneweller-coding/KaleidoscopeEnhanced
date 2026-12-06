#version 330 core
/*****************************************************************************\
 *                              TextureFlowFieldHair.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE FLOW FIELD HAIR: the photograph combed into hair -- countless fine strands follow a flowing field that
 *  curls around the picture's forms, each strand taking the colour of the photo where it grows, with a silky sheen
 *  band running across the strands like light on real hair; the field sways slowly as if in a breeze.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the sway (integrated, jump-free)
 *    audioSpread     -> the curls tighten
 *    audioKick       -> the sheen flares (light)
 *    audioMode       -> the sheen: cool in minor, warm in major
 *    audioRoughness  -> the strands frizz
 *    audioSwell      -> strand length (slow)
 *
 *  Knobs: strandP (strand density), curlP (curl scale), sheenP, hueP.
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

uniform float strandP; ///< Strand knob: strand density, 0..1.
uniform float curlP;   ///< Curl knob: curl scale, 0..1.
uniform float sheenP;  ///< Sheen knob, 0..1.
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
float gT, gC, gS; ///< gT: The chain's (or scene's) time this frame; gC: Strength of the curl this frame; gS: Scale of
                  ///< the hair's flow field (from curlP).
/** @} */
/**  The hair's direction field at a point (from noise).
 *
 * @param x  The point. (in)
 *
 * @return
 *   The unit direction.
 **/
vec2 fieldAt( vec2 x )
{
    float a = 6.2831853 * fbm3( x * gS + vec2( 0.0, gT ) ) * gC;
    return vec2( cos( a ), sin( a ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    gT = 0.02 * sceneTime + 0.15 * audioAdvance;
    gC = 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    gS = 0.8 + 1.5 * clamp( curlP, 0.0, 1.0 );
    // Line integral convolution of noise along the field: strands.
    float fine = 150.0 + 250.0 * clamp( strandP, 0.0, 1.0 );
    float step_l = 0.004 + 0.004 * swell;
    float acc = 0.0, wsum = 0.0;
    vec2  xf = p, xb = p;
    for ( int i = 0; i < 14; ++i )
    {
        float w = 1.0 - float( i ) / 14.0;
        xf += fieldAt( xf ) * step_l;
        xb -= fieldAt( xb ) * step_l;
        acc += ( valueNoise2( xf * fine ) + valueNoise2( xb * fine ) ) * w;
        wsum += 2.0 * w;
    }
    float strand = acc / wsum;
    strand = clamp( ( strand - 0.5 ) * ( 3.0 + 2.0 * ( 1.0 - rough ) ) + 0.5, 0.0, 1.0 );
    vec2 uv = p * 0.5 + 0.5;
    vec3 ph = imgLod( uv, 2.0 );
    vec3 col = ph * ( 0.45 + 0.75 * strand );
    // Sheen: a band where the strands lie across a light direction.
    vec2  v = fieldAt( p );
    float across = abs( dot( v, normalize( vec2( 0.6, 0.8 ) ) ) );
    float band = exp( -pow( dot( p, vec2( 0.8, -0.6 ) ) - 0.5 * sin( 0.03 * sceneTime ), 2.0 ) * 6.0 );
    vec3  sc = mix( vec3( 0.85, 0.9, 1.0 ), vec3( 1.0, 0.9, 0.75 ), mode );
    col += sc * pow( across, 8.0 ) * band * strand * ( 0.2 + 0.4 * clamp( sheenP, 0.0, 1.0 ) ) * ( 1.0 + 1.5 * kick );
    col = mix( col, col * glowColour( ph, p, hueP * 0.159 ) * 1.2, 0.06 );
    finish( col );
}
