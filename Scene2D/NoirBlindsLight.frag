#version 330 core
/*****************************************************************************\
 *                              NoirBlindsLight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOIR BLINDS LIGHT: light falling through venetian blinds into a smoky room -- hard bars of light lie across
 *  drifting smoke, everything between them is black.
 *
 *  Where a bar meets the smoke the photograph shows through in silver tones, so the bars carry another picture
 *  every time; the blinds turn slowly, their bars bend over the smoke's folds, and the whole field drifts.  Endless
 *  and mirrorable: no floor, no up and down.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the smoke drifts (integrated, jump-free)
 *    audioPhase      -> the blinds turn (integrated)
 *    audioSpread     -> the slats open: wider bars of light
 *    audioRoughness  -> the smoke curls tighter
 *    audioMode       -> the light's temperature: moonlight in minor, tungsten in major (slow blend)
 *    audioHarmChange -> the bars breathe open (slow envelope)
 *    audioBass       -> the light's strength (light)
 *
 *  Knobs: slatsP (bars across the frame), smokeP (smoke density), silverP (how much
 *  of the photo the light shows), tiltP (the blinds' angle), hueP (the light's tint).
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

uniform float slatsP;  ///< Slats knob: bars across the frame, 0..1.
uniform float smokeP;  ///< Smoke knob: smoke density, 0..1.
uniform float silverP; ///< Silver knob: how much of the photo the light shows, 0..1.
uniform float tiltP;   ///< Tilt knob, 0..1.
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
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float spread = clamp( audioSpread, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    // Smoke: a slowly drifting, curling density field; the photo's broad masses steer it.
    vec2  q = p * ( 1.6 + 0.8 * rough ) + vec2( 0.05 * sceneTime + 0.3 * sceneAdvance, 0.013 * sceneTime );
    vec2  warp = vec2( fbm3( q + 1.7 ), fbm3( q.yx - 3.1 ) ) - 0.5;
    float mass = luma( imgLod( p * 0.35 + 0.5 + 0.1 * warp, 6.0 ) );
    float f = fbm( q + 1.8 * warp + 0.6 * mass );
    float wisp = 1.0 - abs( 2.0 * fbm( q * 1.7 + 2.4 * warp + 5.3 ) - 1.0 ); // ridges: the smoke's filaments
    float body = smoothstep( 0.36 - 0.18 * clamp( smokeP, 0.0, 1.0 ), 0.80, f );
    float smoke = clamp( 0.6 * body + 0.8 * pow( wisp, 5.0 ), 0.0, 1.0 );
    // Blinds: bars across a slowly turning direction, their phase bent by the smoke.
    float ang = 0.6 + 1.2 * clamp( tiltP, 0.0, 1.0 ) + 0.02 * sceneTime + 0.15 * audioPhase;
    vec2  dir = vec2( cos( ang ), sin( ang ) );
    float n = 7.0 + 14.0 * clamp( slatsP, 0.0, 1.0 );
    float u = dot( p, dir ) * n + 0.5 * body + 0.07 * sceneTime; // the bars bend over the smoke's body
    float open = 0.30 + 0.20 * spread + 0.08 * clamp( audioHarmChange, 0.0, 1.0 );
    float tri = abs( fract( u ) - 0.5 ) * 2.0; // 0 in a bar's middle, 1 at its edge (continuous)
    float fw = fwidth( u ) * 2.0;
    float hard = smoothstep( open + fw, open - fw, tri );
    float soft = smoothstep( open + 0.30, open - 0.30, tri );
    // The penumbra: across the frame the bars go from razor-sharp to soft (as if farther from the window).
    float pen = 0.5 + 0.5 * sin( dot( p, vec2( -dir.y, dir.x ) ) * 1.4 + 0.031 * sceneTime );
    float bar = mix( hard, soft, 0.7 * pen );
    // Light: moonlight to tungsten, a touch of hueP.
    vec3 moon = vec3( 0.70, 0.80, 1.00 ), tung = vec3( 1.00, 0.80, 0.56 );
    vec3 light_c = mix( moon, tung, clamp( audioMode, 0.0, 1.0 ) );
    light_c = mix( light_c, hsv2rgb( vec3( hueP, 0.35, 1.0 ) ), 0.15 );
    // The lit smoke shows the photo in silver tones.
    vec3  ph = imgLod( p * 0.6 + 0.5 + 0.06 * warp, 3.0 );
    float silver = mix( 0.6, smoothstep( 0.08, 0.92, luma( ph ) ), clamp( silverP, 0.0, 1.0 ) );
    // The light falls in broad pools that wander (the window's patch on the smoke), the rest stays dark.
    // (Deep between the pools: the app's exposure evens the mean out, and at a floor of 0.35 it lit the bars from
    // edge to edge -- stripes everywhere, the pools gone.)
    float pool = smoothstep( 0.26, 0.56,
                             fbm3( p * 0.55 + vec2( 0.011 * sceneTime, -0.017 * sceneTime ) + 0.2 * audioPhase ) );
    float lit = 2.3 * bar * ( 0.22 + 0.78 * smoke ) * ( 0.45 + 1.1 * silver ) * ( 0.10 + 0.90 * pool * pool );
    vec3  col = light_c * lit * ( 0.9 + 0.5 * bass );
    // Between the bars the smoke catches a trace of scattered light -- black, but not dead.
    col += light_c * 0.05 * smoke * pool;
    finish( col );
}
