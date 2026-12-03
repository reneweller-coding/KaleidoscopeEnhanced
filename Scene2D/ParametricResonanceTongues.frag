#version 330 core
/*****************************************************************************\
 *                              ParametricResonanceTongues.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARAMETRIC RESONANCE TONGUES: the Mathieu equation x'' + (a - 2 q cos 2t) x = 0, the swing pumped by standing up
 *  and squatting -- over the plane of a and q its stability chart shows tongues of resonance rising from a = 1, 4,
 *  9 ...: inside them the motion grows, outside it stays bounded.
 *
 *  Every pixel integrates one period and reads the Floquet trace; inside the tongues the field swings, faster the
 *  deeper it lies, and the photo swings with it; outside it rests.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass       -> the drive: inside the tongues the field swings harder
 *    audioAdvance    -> the window slides along a (integrated)
 *    audioBeatPhase  -> the swinging's phase (continuous)
 *    audioKick       -> the tongue edges flash (light)
 *
 *  Knobs: rangeP (how much of the chart), swingP (how far the photo swings), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float rangeP; ///< Range knob: how much of the chart, 0..1.
uniform float swingP; ///< Swing knob: how far the photo swings, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    float range = 6.0 + 10.0 * clamp( rangeP, 0.0, 1.0 );
    float a = ( p.x / 1.7777778 + 0.5 ) * range + 4.0 * ( 0.5 + 0.5 * sin( 0.01 * sceneTime + 0.002 * audioAdvance ) )
              - 1.0;
    float q = abs( p.y ) * 2.0 * range * 0.6; // mirrored about the middle: q from 0 outward
    // one period (pi) of two solutions: (1, 0) and (0, 1), velocity Verlet
    vec2  x = vec2( 1.0, 0.0 ), v = vec2( 0.0, 1.0 );
    float dt = 3.14159265 / 64.0, t = 0.0;
    for ( int i = 0; i < 64; ++i )
    {
        float w2 = a - 2.0 * q * cos( 2.0 * t );
        v -= 0.5 * dt * w2 * x;
        x += dt * v;
        t += dt;
        w2 = a - 2.0 * q * cos( 2.0 * t );
        v -= 0.5 * dt * w2 * x;
    }
    float tr = x.x + v.y; // the monodromy matrix's trace
    float unstable = smoothstep( 2.0, 2.2, abs( tr ) );
    float growth = log( max( abs( tr ), 1.0 ) + 1e-3 );
    float drive = 0.5 + 0.8 * clamp( audioBassSlow, 0.0, 1.0 );
    float swing = unstable * sin( 6.2831853 * audioBeatPhase + growth * 3.0 ) * drive;
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.0, 0.02 + 0.06 * clamp( swingP, 0.0, 1.0 ) ) * swing;
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( 0.1 + 0.15 * growth + 0.03 * audioPhase );
    vec3  col = mix( photo * 0.35 + tone * 0.05,
                     mix( tone * 1.2, photo * 1.3, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.7 + 0.3 * swing ),
                     unstable );
    float edge = abs( dFdx( unstable ) ) + abs( dFdy( unstable ) );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * min( edge * 3.0, 1.0 ) * ( 0.4 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
