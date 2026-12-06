#version 330 core
/*****************************************************************************\
 *                              TextureAccretionStreams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE ACCRETION STREAMS: looking down onto a vast glowing disc of matter spiralling inward -- many rings of
 *  hot streams circling a bright centre, inner rings faster than outer ones (Kepler shear), so the streams are
 *  drawn out into fine spiral filaments; the streams are made of the photograph, sheared along the orbits, glowing
 *  hot white-gold near the centre and cooling to red and violet outward, with dark lanes between.
 *
 *  The disc fills the frame and continues beyond it.  Endless polar field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the orbiting (integrated, jump-free)
 *    audioSpread     -> shear: how far the inner rings run ahead of the outer ones
 *    audioRoughness  -> turbulence in the streams
 *    audioMode       -> the colour ramp warms in major
 *    audioBass       -> the centre's glow (light)
 *    audioSwell      -> the brightness of the streams (slow)
 *
 *  Knobs: tiltP (view tilt), laneP (dark lane contrast), photoP, hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float tiltP;  ///< Tilt knob, 0..1.
uniform float laneP;  ///< Lane knob: dark lane contrast, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    // Tilted disc: squash the y axis.
    float tilt = 1.0 + 1.2 * clamp( tiltP, 0.0, 1.0 );
    vec2  q = vec2( p.x, p.y * tilt );
    float r = length( q );
    float a = atan( q.y, q.x );
    float T = 0.12 * sceneTime + 1.0 * audioAdvance;
    // Kepler shear: angular speed ~ r^-1.5 (clamped at the centre).  The disc turns as a whole at the pace of its
    // middle ring; what the inner rings run ahead of it (and the outer ones fall behind) is drawn in two layers that
    // start over in turn, half a period apart, and cross-fade -- the streams wind for four units of the clock at
    // most.  (Wound by the whole clock the filaments grew finer without end, finer than a pixel after some
    // minutes; and with the spread as a factor of the speed every change of it turned the rings by the clock
    // times the change -- 03.12.2026.)
    float shear = 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    float omega = pow( max( r, 0.08 ), -1.5 ) * 0.25;
    float lr = log( max( r, 0.02 ) );
    float wl[2];
    wl[0] = fract( T / 4.0 );
    wl[1] = fract( T / 4.0 + 0.5 );
    float xf = smoothstep( 0.0, 1.0, abs( 2.0 * wl[0] - 1.0 ) ); // 1 where layer 0 starts over: layer 1 alone
    vec3  ph = vec3( 0.0 );
    float lanes = 0.0;
    vec2  dir = vec2( 0.0 );
    for ( int l = 0; l < 2; ++l )
    {
        float ao = a - T * 0.707 - ( omega - 0.707 ) * shear * 4.0 * wl[l] - 1.7 * float( l );
        vec2  dl = vec2( cos( ao ), sin( ao ) );
        // Streams: the photo sampled along the orbit (seamless: on the unit circle).
        vec2 uv = dl * 0.25 + vec2( lr * 0.35, 0.0 ) + 0.5;
        uv += 0.03 * clamp( audioRoughness, 0.0, 1.0 )
              * vec2( valueNoise2( dl * 5.0 + lr * 8.0 ), valueNoise2( dl * 5.0 - lr * 8.0 ) );
        float wk = l == 0 ? 1.0 - xf : xf;
        ph += wk * imgLod( uv, 2.0 );
        // Dark lanes: rings of lower density.
        lanes += wk * ( 0.5 + 0.5 * sin( lr * 18.0 + fbm3( dl * 2.0 + lr ) * 3.0 ) );
        dir += wk * dl;
    }
    float lum = luma( ph );
    float dens = mix( 1.0, smoothstep( 0.2, 0.8, lanes ), clamp( laneP, 0.0, 1.0 ) ) * ( 0.5 + 0.8 * lum );
    // Temperature ramp by radius.
    float mode = clamp( audioMode, 0.0, 1.0 );
    float t = clamp( 1.0 - r * 1.1, 0.0, 1.0 );
    vec3  hot = mix( vec3( 1.0, 0.95, 0.85 ), vec3( 1.0, 0.8, 0.45 ), 1.0 - t );
    vec3  warm = mix( vec3( 0.9, 0.35, 0.15 ), vec3( 1.0, 0.5, 0.2 ), mode );
    vec3  cool = mix( vec3( 0.45, 0.2, 0.7 ), vec3( 0.8, 0.3, 0.45 ), mode );
    vec3  ramp = mix( cool, warm, smoothstep( 0.0, 0.5, t ) );
    ramp = mix( ramp, hot, smoothstep( 0.5, 0.95, t ) );
    vec3 photo_tint = glowColour( ph, dir + lr, hueP * 0.159 );
    vec3 c = mix( ramp, ramp * photo_tint * 1.5, 0.35 * clamp( photoP, 0.0, 1.0 ) );
    vec3 col = c * dens * ( 0.5 + 0.7 * swell ) * ( 0.6 + 1.4 * t );
    // The bright centre.
    col += vec3( 1.0, 0.9, 0.75 ) * exp( -r * 9.0 ) * ( 0.8 + 1.2 * bass );
    col += warm * exp( -r * 3.0 ) * 0.2 * ( 0.6 + 0.8 * bass );
    finish( col );
}
