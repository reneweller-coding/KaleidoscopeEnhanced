#version 330 core
/*****************************************************************************\
 *                              NoirSilverFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOIR SILVER FLOW: the photograph as liquid silver -- its texture becomes the relief of a slowly flowing metal
 *  surface, black in the hollows, catching a wandering light in hard white highlights on every crest, like mercury
 *  in a dark room.
 *
 *  The flow never stops and never tears (two phases of the same flow, cross-faded), endless and mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flow (integrated, jump-free)
 *    audioPhase      -> the light wanders (integrated)
 *    audioSpread     -> the flow's eddies grow
 *    audioRoughness  -> the surface gets finer (detail raised)
 *    audioMode       -> silver cold in minor, warm in major (slow blend)
 *    audioHarmChange -> the light swings round (slow envelope)
 *    audioBass       -> the highlights' strength (light)
 *
 *  Knobs: flowP (flow strength), shineP (how hard the highlights are), depthP
 *  (relief depth), scaleP (scale), hueP (tint).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;     ///< Spectral spread, 0..1.
uniform float audioRoughness;  ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;       ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.
uniform float audioBass;       ///< Bass band level, 0..1.

uniform float flowP;  ///< Flow knob: flow strength, 0..1.
uniform float shineP; ///< Shine knob: how hard the highlights are, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float scaleP; ///< Scale knob.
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

/**  The silver surface's height at a photo coordinate: the photo's brightness, levelled to its own mean.
 *
 * @param uv   Photo coordinate. (in)
 * @param lod  Mip level: higher is smoother. (in)
 *
 * @return
 *   Height 0..1.
 **/
float silverHeight( vec2 uv, float lod )
{
    float m = luma( imgLod( vec2( 0.5 ), 9.0 ) );
    return smoothstep( 0.25 * m, min( 1.9 * m + 0.1, 1.0 ), luma( imgLod( uv, lod ) ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bass = clamp( audioBass, 0.0, 1.0 );
    vec2  uv0 = p * ( 0.6 + 0.6 * clamp( scaleP, 0.0, 1.0 ) ) + 0.5;
    // The flow field: a slowly turning, eddying field (its own drift keeps it alive).
    vec2 fq = uv0 * ( 1.5 + 1.2 * clamp( audioSpread, 0.0, 1.0 ) ) + vec2( 0.013 * sceneTime, -0.009 * sceneTime );
    vec2 flow = ( vec2( fbm3( fq + 1.3 ), fbm3( fq.yx + 7.1 ) ) - 0.5 ) * ( 0.25 + 0.5 * clamp( flowP, 0.0, 1.0 ) );
    // Two phases of the same flow, cross-faded, so the texture never stretches without end.
    float T = 0.04 * sceneTime + 0.15 * audioAdvance;
    float t1 = fract( T ), t2 = fract( T + 0.5 );
    float wgt = abs( 2.0 * t1 - 1.0 );
    vec2  uv_a = uv0 - flow * t1, uv_b = uv0 - flow * t2 + 0.37;
    float lod = mix( 2.6, 1.2, clamp( audioRoughness, 0.0, 1.0 ) );
    float h = mix( silverHeight( uv_a, lod ), silverHeight( uv_b, lod ), wgt );
    // Normal from the height's slope (the same two phases).
    float e = exp2( lod ) / 1024.0 + 0.0015;
    vec2  g = vec2( mix( silverHeight( uv_a + vec2( e, 0.0 ), lod ), silverHeight( uv_b + vec2( e, 0.0 ), lod ), wgt )
                        - h,
                    mix( silverHeight( uv_a + vec2( 0.0, e ), lod ), silverHeight( uv_b + vec2( 0.0, e ), lod ), wgt )
                        - h )
              / e;
    vec3  n = normalize( vec3( -g * ( 0.004 + 0.012 * clamp( depthP, 0.0, 1.0 ) ), 1.0 ) );
    // A wandering light, low over the surface.
    float la = 0.4 + 0.015 * sceneTime + 0.1 * audioPhase + 0.8 * clamp( audioHarmChange, 0.0, 1.0 );
    vec3  L = normalize( vec3( cos( la ), sin( la ), 0.55 ) );
    vec3  V = vec3( 0.0, 0.0, 1.0 );
    float diff = max( dot( n, L ), 0.0 );
    float nh = max( dot( n, normalize( L + V ) ), 0.0 );
    float spec = pow( nh, 10.0 + 50.0 * clamp( shineP, 0.0, 1.0 ) ); // the hard glint
    float sheen = pow( nh, 2.5 );                                    // the broad reflection of the room's light
    vec3  cold = vec3( 0.80, 0.87, 1.0 ), warm = vec3( 1.0, 0.90, 0.76 );
    vec3  metal = mix( mix( cold, warm, clamp( audioMode, 0.0, 1.0 ) ), hsv2rgb( vec3( hueP, 0.3, 1.0 ) ), 0.1 );
    // Black hollows, dim body, hard highlights.
    vec3 col = 1.3 * metal
               * ( 0.10 * diff * h + 0.7 * sheen * h * h + 1.4 * spec * ( 0.6 + 0.8 * bass ) * ( 0.3 + 0.7 * h ) );
    finish( col );
}
