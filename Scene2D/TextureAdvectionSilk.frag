#version 330 core
/*****************************************************************************\
 *                              TextureAdvectionSilk.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE ADVECTION SILK: the photograph carried along by a slow, swirling current and drawn out into fine silk
 *  threads -- every point of the picture is smeared along the flow's streamlines (line integral convolution), so
 *  its colours become long glossy fibres that curl around the vortices; the flow itself slowly evolves, the fibres
 *  shimmer with a sheen that runs along them.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the silk streams along the flow (integrated, jump-free)
 *    audioSpread     -> the swirl strength
 *    audioKick       -> the sheen flares (light)
 *    audioMode       -> the silk: cool pearl in minor, warm gold in major (tint)
 *    audioRoughness  -> the fibres get finer
 *    audioSwell      -> how much of the photo's own colour shows (slow)
 *
 *  Knobs: fibreP (fibre length), vortexP (vortex size), sheenP, hueP.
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

uniform float fibreP;  ///< Fibre knob: fibre length, 0..1.
uniform float vortexP; ///< Vortex knob: vortex size, 0..1.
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

/** @{ */
float gT, gVS, gSw; ///< gT: The chain's (or scene's) time this frame; gVS: Scale of the vortex field this frame; gSw:
                    ///< Strength of the swirl this frame.
/** @} */
/**  The flow at a point: the curl of a noise potential.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 flowAt( vec2 x )
{
    // Curl of a noise potential: divergence-free swirls.
    float e = 0.02;
    vec2  q = x * gVS + vec2( 0.0, gT );
    float n0 = fbm3( q );
    float nx = fbm3( q + vec2( e, 0.0 ) );
    float ny = fbm3( q + vec2( 0.0, e ) );
    return vec2( ny - n0, -( nx - n0 ) ) / e * gSw + vec2( 0.15, 0.05 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    gT = 0.01 * sceneTime;
    gVS = 0.8 + 1.5 * ( 1.0 - clamp( vortexP, 0.0, 1.0 ) );
    gSw = 0.4 + 0.6 * clamp( audioSpread, 0.0, 1.0 );
    float step_l = ( 0.006 + 0.01 * clamp( fibreP, 0.0, 1.0 ) );
    float adv = 0.02 * sceneTime + 0.15 * audioAdvance;
    // Streaming noise texture along the flow (phase moves along the lines).
    vec3  acc = vec3( 0.0 );
    float nacc = 0.0, wsum = 0.0;
    vec2  xf = p, xb = p;
    float fine = 120.0 + 200.0 * rough;
    for ( int i = 0; i < 16; ++i )
    {
        float w = 1.0 - float( i ) / 16.0;
        vec2  vf = normalize( flowAt( xf ) + 1e-4 );
        vec2  vb = normalize( flowAt( xb ) + 1e-4 );
        xf += vf * step_l;
        xb -= vb * step_l;
        acc += ( imgLod( xf * 0.5 + 0.5 - vec2( adv, 0.0 ), 2.0 ) + imgLod( xb * 0.5 + 0.5 - vec2( adv, 0.0 ), 2.0 ) )
               * w;
        nacc += ( valueNoise2( xf * fine ) + valueNoise2( xb * fine ) ) * w; // smooth noise: no cell grid
        wsum += 2.0 * w;
    }
    vec3  photo = acc / wsum;
    float fibre = nacc / wsum; // LIC of white noise: threads along the flow
    fibre = ( fibre - 0.5 ) * 4.0 + 0.5;
    vec3 silk = mix( vec3( 0.85, 0.88, 0.95 ), vec3( 1.0, 0.85, 0.55 ), mode );
    vec3 col = mix( silk * luma( photo ) * 1.4, photo * 1.2, 0.35 + 0.5 * swell );
    col *= 0.6 + 0.6 * clamp( fibre, 0.0, 1.0 );
    // Sheen along the threads: brighter where the flow faces a light direction.
    vec2  v = normalize( flowAt( p ) + 1e-4 );
    float sheen = pow( abs( dot( v, normalize( vec2( 0.6, 0.8 ) ) ) ), 12.0 );
    vec3  gc = glowColour( photo, p, hueP * 0.159 );
    col += mix( vec3( 1.0 ), gc, 0.3 ) * sheen * ( 0.08 + 0.3 * clamp( sheenP, 0.0, 1.0 ) ) * ( 1.0 + 1.5 * kick )
           * ( 0.5 + fibre );
    finish( col );
}
