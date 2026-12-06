#version 330 core
/*****************************************************************************\
 *                              TextureBurrow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE BURROW: crawling through an organic burrow -- a tunnel with soft, irregular, breathing walls, its
 *  cross-section a wobbling blob rather than a circle, the walls ribbed with rings like a gullet and lined with the
 *  photograph, glistening wet in a light that we carry with us; the passage winds and narrows and widens as we
 *  move.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the crawl (integrated, jump-free)
 *    audioSpread     -> the walls breathe wider
 *    audioBass       -> the wet glisten (light)
 *    audioMode       -> the light: cold blue in minor, warm red in major
 *    audioRoughness  -> the ribs deepen
 *    audioSwell      -> depth darkness (slow)
 *
 *  Knobs: ribP (rib spacing), wobbleP (cross-section wobble), wallZoomP, hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float ribP;      ///< Rib knob: rib spacing, 0..1.
uniform float wobbleP;   ///< Wobble knob: cross-section wobble, 0..1.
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

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float travel = 0.35 * sceneTime + 2.5 * audioAdvance;
    // The passage winds: shift the centre with depth-dependent offset (approx.).
    vec2  bend = 0.12 * vec2( sin( travel * 0.4 ), cos( travel * 0.33 ) );
    vec2  q = p - bend * 0.5;
    float a = atan( q.y, q.x );
    vec2  cs = vec2( cos( a ), sin( a ) );
    float r = max( length( q ), 1e-4 );
    // Wobbling cross-section: radius varies with angle (on the unit circle, no seam) and depth.
    float wob = 0.15 + 0.35 * clamp( wobbleP, 0.0, 1.0 );
    float z = 0.5 / r;
    for ( int i = 0; i < 3; ++i )
    {
        float wz0 = z + travel;
        float R = 1.0 + wob * ( fbm3( cs * 1.5 + vec2( wz0 * 0.2, 0.0 ) ) - 0.5 ) * 2.0;
        R *= 1.0 + ( 0.1 + 0.15 * clamp( audioSpread, 0.0, 1.0 ) ) * sin( 0.8 * sceneTime + wz0 * 0.5 );
        z = 0.5 * R / r;
    }
    float wz = z + travel;
    // Ribs: rings along the depth.
    float rf = 2.0 + 3.0 * clamp( ribP, 0.0, 1.0 );
    float rib = 0.5 + 0.5 * cos( wz * rf * 6.2831853 / 3.0 );
    float rib_d = ( 0.3 + 0.5 * rough ) * pow( rib, 3.0 );
    float zoom = 0.3 + 0.4 * clamp( wallZoomP, 0.0, 1.0 );
    vec2  uv = vec2( a / 3.14159265, wz * zoom * 0.3 );
    float fw = max( length( fwidth( cs ) ) / 3.14159265, fwidth( z ) * zoom * 0.3 ) * 1024.0;
    vec3  wall = imgLod( uv, clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) );
    vec3  flesh = mix( vec3( 0.55, 0.65, 0.85 ), vec3( 0.95, 0.55, 0.5 ), mode );
    vec3  col = mix( wall, wall * flesh * 1.3, 0.5 );
    // Headlamp we carry: the near wall bright, ribs shading.
    float lamp = exp( -z * ( 0.12 + 0.15 * swell ) );
    col *= ( 0.35 + 0.8 * lamp ) * ( 1.0 - rib_d * 0.6 );
    // Wet glisten on the rib crests.
    float wet = pow( rib, 12.0 )
                * ( 0.3
                    + 0.7
                          * mix( valueNoise2( vec2( a * 6.0, wz * 3.0 ) ),
                                 valueNoise2( vec2( ( a - 6.2831853 ) * 6.0, wz * 3.0 ) ), seamW( a ) ) );
    col += mix( flesh, vec3( 1.0 ), 0.6 ) * wet * lamp * ( 0.25 + 0.8 * bass );
    // Darkness in the depth, a faint glow where the passage continues.
    vec3 gc = glowColour( imgLod( vec2( 0.5 ), 6.0 ), vec2( travel * 0.03, 0.0 ), hueP * 0.159 );
    col = mix( gc * 0.05, col, exp( -z * 0.08 ) );
    col += gc * exp( -r * 12.0 ) * 0.3;
    finish( col );
}
