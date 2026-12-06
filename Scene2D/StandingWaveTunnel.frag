#version 330 core
/*****************************************************************************\
 *                              StandingWaveTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STANDING WAVE TUNNEL: flying through a tunnel that vibrates like the inside of an organ pipe -- its wall bulges
 *  and pinches in a standing wave along its length and around its circumference, nodes and antinodes breathing in
 *  and out, the photograph stretched over the moving wall and lit by how the wall faces us: bulges glow, pinches
 *  darken into rings.
 *
 *  Endless, mirrorable; the wall continues beyond the frame.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the wave's phase (integrated)
 *    audioSpread     -> wave amplitude (slow)
 *    audioMode       -> lobes around the tunnel: 4 in minor, 6 in major (blended)
 *    audioKick       -> the antinode rings glow (light)
 *    audioSwell      -> depth glow (slow)
 *
 *  Knobs: waveP (wavelength), ampP (base amplitude), wallZoomP, hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP;     ///< Wave knob.
uniform float ampP;      ///< Amp knob: base amplitude, 0..1.
uniform float wallZoomP; ///< Wall zoom knob, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
float gK, gA, gPh, gMix; ///< gK: Wave number of the standing waves this frame; gA: Amplitude of the standing waves this
                         ///< frame; gPh: Phase of the standing waves this frame; gMix: Mix toward the minor-mode lobes
                         ///< this frame, 0..1.
/** @} */
/**  Radius of the tunnel at depth z and angle a: standing waves and lobes.
 *
 * @param z  Depth. (in)
 * @param a  Angle (radians). (in)
 *
 * @return
 *   The radius.
 **/
float radiusAt( float z, float a )
{
    float lobes = mix( cos( 4.0 * a ), cos( 6.0 * a ), gMix );
    return 1.0 + gA * sin( gK * z ) * cos( gPh ) + 0.5 * gA * lobes * sin( gK * z * 0.5 + 1.0 ) * sin( gPh * 0.7 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float r = max( length( p ), 1e-4 );
    float a = atan( p.y, p.x );
    float travel = 0.5 * sceneTime + 3.0 * audioAdvance;
    gK = 1.2 + 2.0 * clamp( waveP, 0.0, 1.0 );
    gA = ( 0.08 + 0.15 * clamp( ampP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 ) );
    gPh = 0.3 * sceneTime + 1.5 * audioPhase;
    gMix = smoothstep( 0.2, 0.8, clamp( audioMode, 0.0, 1.0 ) );
    // Solve z = R(z) / r (the wall seen at screen radius r) by iteration.
    float z = 0.5 / r;
    for ( int i = 0; i < 6; ++i )
        z = 0.5 * radiusAt( z + travel, a ) / r;
    float wz = z + travel;
    float R = radiusAt( wz, a );
    float d_r = ( radiusAt( wz + 0.01, a ) - radiusAt( wz - 0.01, a ) ) / 0.02;
    // Wall facing: a bulge coming toward us (dR < 0 ahead) faces the camera.
    float facing = clamp( 0.55 - d_r * 1.2, 0.1, 1.3 );
    float zoom = 0.3 + 0.4 * clamp( wallZoomP, 0.0, 1.0 );
    vec2  uv = vec2( a / 3.14159265, wz * zoom * 0.5 );
    vec2  cfw = fwidth( vec2( cos( a ), sin( a ) ) );
    float fw = max( length( cfw ) / 3.14159265, fwidth( z ) * zoom * 0.5 ) * 1024.0;
    vec3  wall = imgLod( uv, clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) );
    vec3  gc = glowColour( imgLod( vec2( 0.5 + 0.1 * sin( 0.02 * sceneTime ), 0.5 ), 6.0 ), vec2( wz * 0.05, 0.0 ),
                           hueP * 0.159 );
    vec3  col = wall * facing * 1.2;
    // Antinode rings (where the radius is largest) glow.
    float anti = smoothstep( 0.6, 1.0, ( R - 1.0 ) / max( gA, 1e-3 ) );
    col += gc * anti * ( 0.15 + 0.7 * kick );
    // Pinches darken.
    col *= 0.6 + 0.4 * smoothstep( -1.0, 0.0, ( R - 1.0 ) / max( gA, 1e-3 ) );
    float fog = exp( -z * 0.12 );
    col = mix( gc * ( 0.15 + 0.5 * swell ), col, fog );
    col += gc * exp( -r * 14.0 ) * ( 0.5 + swell );
    finish( col );
}
