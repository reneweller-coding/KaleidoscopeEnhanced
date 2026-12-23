#version 330 core
/*****************************************************************************\
 *                              TextureVortexCloud.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE VORTEX CLOUD: looking up into the heart of a rotating storm -- a vast spiral of clouds winds around a
 *  clear eye, the cloud bands stretched by the rotation into long streaks that sweep inward faster near the centre,
 *  their undersides tinted by the photograph and lit from the eye's pale glow; lightning flickers within the bands.
 *
 *  Endless beyond the frame; mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the rotation (integrated, jump-free)
 *    audioSpread     -> the spiral winds tighter
 *    audioKick       -> lightning in the bands (light)
 *    audioMode       -> the light: steel blue in minor, sulphur-orange in major
 *    audioRoughness  -> the turbulence in the bands
 *    audioSwell      -> the eye's glow (slow)
 *
 *  Knobs: armP (spiral arms), eyeP (eye size), densityP (cloud density), hueP.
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

uniform float armP;     ///< Arm knob: spiral arms, 0..1.
uniform float eyeP;     ///< Eye knob: eye size, 0..1.
uniform float densityP; ///< Density knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float r = max( length( p ), 1e-4 );
    float a = atan( p.y, p.x );
    float lr = log( r );
    float T = 0.15 * sceneTime + 1.0 * audioAdvance;
    // The spiral: bands wound by twist * log r.
    float twist = ( 1.5 + 2.0 * clamp( audioSpread, 0.0, 1.0 ) );
    float arms = floor( 2.0 + 3.0 * clamp( armP, 0.0, 1.0 ) );
    // Rigid rotation of a fixed spiral (a radius-dependent speed would wind the
    // bands ever tighter over time); the inward drift lives in the noise phase.
    float rot_a = a + twist * lr + T * 0.6;
    lr += 0.25 * T;
    // Clouds on the unit circle of the rotated angle (seamless), stretched along the spiral.
    vec2  u = vec2( cos( rot_a ), sin( rot_a ) );
    vec2  ua = vec2( cos( rot_a * arms ), sin( rot_a * arms ) );
    float band = 0.5 + 0.5 * dot( ua, vec2( 1.0, 0.0 ) );
    // Cloud detail: noise in (spiral angle on the circle, log radius), several scales.
    float cl = fbm( u * 2.0 + vec2( lr * 3.0, 0.0 ) ) * 0.45
               + fbm( ua * 1.5 + vec2( lr * 5.0, 3.0 ) + rough * 0.5 * u ) * 0.35;
    cl += 0.3 * fbm( vec2( u * 6.0 ) + vec2( lr * 14.0, 7.0 ) )
          + 0.15 * valueNoise2( u * 18.0 + vec2( lr * 40.0, 1.0 ) );
    float dens = smoothstep( 0.35 - 0.2 * clamp( densityP, 0.0, 1.0 ), 0.8, cl * 0.7 + band * 0.45 );
    // The eye: clear and bright in the middle.
    float eye_r = 0.06 + 0.1 * clamp( eyeP, 0.0, 1.0 );
    float eye = smoothstep( eye_r * 1.4, eye_r * 0.7, r );
    dens *= 1.0 - eye;
    vec3 lc = mix( vec3( 0.55, 0.65, 0.85 ), vec3( 0.95, 0.7, 0.35 ), mode );
    vec2 uv = u * ( 0.25 + 0.2 * r ) + 0.5;
    vec3 ph = imgLod( uv, 1.5 );
    vec3 cloud_c = mix( lc * 0.35, ph * lc * 0.9, 0.5 ) * ( 0.4 + 0.8 * cl );
    // Lit from the eye: inner edges brighter.
    cloud_c *= 0.6 + 0.8 * exp( -r * 2.0 );
    vec3 sky_c = glowColour( imgLod( vec2( 0.5 ), 6.0 ), p, hueP * 0.159 ) * ( 0.4 + 0.8 * swell );
    vec3 col = mix( sky_c * ( 0.2 + 0.8 * exp( -r * 4.0 ) ), cloud_c, dens );
    col += sky_c * eye * 0.8;
    // Lightning: flickers in a wandering band sector.
    float sector = pow( 0.5 + 0.5 * cos( a - 0.7 * sceneTime ), 20.0 );
    col += vec3( 0.8, 0.85, 1.0 ) * kick * sector * dens * smoothstep( 0.55, 0.8, cl ) * 0.7;
    finish( col );
}
