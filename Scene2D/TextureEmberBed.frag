#version 330 core
/*****************************************************************************\
 *                              TextureEmberBed.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE EMBER BED: looking down into a bed of glowing embers -- the photograph becomes the coals: its bright
 *  parts glow orange-white hot, its dark parts are black charred crust with fine glowing cracks, and waves of heat
 *  breathe across the bed so the glow swells and ebbs region by region, while round sparks rise and drift away, and
 *  heat shimmer wavers above.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the heat waves roll across the bed (integrated, jump-free)
 *    audioBass       -> the glow swells (light)
 *    audioSpread     -> how much of the bed is hot
 *    audioRoughness  -> the heat shimmer
 *    audioHigh       -> sparks (light)
 *    audioMode       -> temperature: deep red in minor, yellow-white in major (slow blend)
 *
 *  Knobs: heatP (overall heat), crackP (crack network), sparksP, hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHighSlow;  ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float heatP;   ///< Heat knob: overall heat, 0..1.
uniform float crackP;  ///< Crack knob: crack network, 0..1.
uniform float sparksP; ///< Sparks knob, 0..1.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
}
/**  Edge strength of the photo (0..1-ish) at a mip level.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The edge strength, about 0..1.
 **/
float texEdge( vec2 uv, float lod )
{
    return length( texGrad( uv, lod ) ) * exp2( lod ) / 1024.0 * 6.0;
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
    // (a slow twin for what places things: rule V7d, 03.12.2026)
    float hi_s = clamp( audioHighSlow * 1.5, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  sh = 0.004 * rough * vec2( sin( p.y * 50.0 + sceneTime * 3.0 ), cos( p.x * 45.0 - sceneTime * 2.6 ) );
    vec2  uv = p * 0.8 + 0.5 + vec2( 0.003, -0.002 ) * sceneTime + sh;
    float lum = luma( imgLod( uv, 1.5 ) );
    float avg = luma( imgLod( uv, 6.0 ) );
    // Heat waves breathing across the bed.
    float wave = 0.5
                 + 0.5
                       * sin( dot( p, vec2( 2.1, 1.3 ) ) + fbm3( p * 2.0 ) * 3.0 - 0.3 * sceneTime
                              - 2.0 * audioAdvance );
    // Coals: lumps (a soft noise of pieces) whose hot cores follow the photo's
    // bright parts; between the lumps black ash.
    float lumps = smoothstep( 0.35, 0.7, fbm( p * 5.0 + 3.0 ) );
    float heat = clamp( ( lum - avg ) * 1.5 + lumps * 0.7 - 0.25 + 0.2 * clamp( heatP, 0.0, 1.0 )
                            + 0.15 * clamp( audioSpread, 0.0, 1.0 ),
                        0.0, 1.0 );
    heat *= 0.6 + 0.6 * wave;
    heat *= 0.8 + 0.5 * bass;
    // Cracks in the crust glow even where it is dark.
    float e = texEdge( uv, 2.0 );
    float crack = smoothstep( 0.4, 0.9, e ) * clamp( crackP, 0.0, 1.0 ) * ( 0.5 + 0.5 * wave );
    // Blackbody-ish ramp.
    float mode = clamp( audioMode, 0.0, 1.0 );
    float t = clamp( heat * ( 0.8 + 0.4 * mode ) + crack * 0.5, 0.0, 1.3 );
    vec3  col = mix( vec3( 0.02, 0.012, 0.01 ), vec3( 0.55, 0.05, 0.0 ), smoothstep( 0.1, 0.35, t ) );
    col = mix( col, vec3( 1.0, 0.35, 0.03 ), smoothstep( 0.35, 0.65, t ) );
    col = mix( col, vec3( 1.0, 0.8, 0.35 ), smoothstep( 0.65, 0.95, t ) );
    col = mix( col, vec3( 1.0, 0.97, 0.85 ), smoothstep( 0.95, 1.25, t ) );
    col = mix( col, col * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.5, 0.08 );
    // The charred crust shows the photo's texture where cool.
    col += imgLod( uv, 0.5 ) * 0.05 * ( 1.0 - smoothstep( 0.1, 0.4, t ) );
    col *= 1.3;
    // Sparks: round, rising and drifting, fading as they cool.
    for ( int L = 0; L < 2; ++L )
    {
        float fl = float( L );
        vec2  g = p * ( 18.0 + 10.0 * fl ) + vec2( sin( sceneTime * 0.3 + fl ) * 0.5, -sceneTime * ( 1.5 + fl ) );
        vec2  gi = floor( g ), gf = fract( g );
        vec2  gc = 0.3 + 0.4 * hash22( gi + fl );
        float has = step( 1.0 - 0.1 * clamp( sparksP, 0.0, 1.0 ) - 0.04 * hi_s, hash21( gi + fl * 7.0 ) );
        float life = fract( hash21( gi + 3.0 ) + sceneTime * 0.2 );
        col += vec3( 1.0, 0.6, 0.2 ) * smoothstep( 0.12, 0.0, length( gf - gc ) ) * has * ( 1.0 - life )
               * smoothstep( 0.0, 0.08, life ) * ( 0.8 + 1.2 * hi ); // (04.12.2026: the phase starts over at full
                                                                     // strength -- in one frame at every turn; it rises
                                                                     // over some frames now)
    }
    finish( col );
}
