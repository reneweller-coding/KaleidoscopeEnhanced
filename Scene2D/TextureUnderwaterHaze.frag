#version 330 core
/*****************************************************************************\
 *                              TextureUnderwaterHaze.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE UNDERWATER HAZE: drifting through open water beneath the surface -- shafts of sunlight slant down
 *  through blue-green haze and sway with the waves above, the rippled surface shimmering far overhead, floating
 *  particles and tiny bubbles rising through the beams, and the photograph looming faintly out of the haze as a
 *  reef or wreck in the distance.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drift and the rising bubbles (integrated, jump-free)
 *    audioSpread     -> the beams widen
 *    audioBass       -> the beams brighten (light)
 *    audioMode       -> the water: deep blue in minor, tropical turquoise in major
 *    audioHigh       -> the bubbles sparkle (light)
 *    audioSwell      -> the haze thickens (slow)
 *
 *  Knobs: beamP (number of beams), particleP (particle density), reefP (photo in the haze), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float beamP;     ///< Beam knob: number of beams, 0..1.
uniform float particleP; ///< Particle knob: particle density, 0..1.
uniform float reefP;     ///< Reef knob: photo in the haze, 0..1.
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  water = mix( vec3( 0.02, 0.12, 0.3 ), vec3( 0.03, 0.35, 0.4 ), mode );
    vec3  light_c = mix( vec3( 0.6, 0.85, 1.0 ), vec3( 0.7, 1.0, 0.9 ), mode );
    // Depth gradient (repeating softly so the plane is endless vertically).
    float depth_g = 0.5 + 0.5 * sin( p.y * 1.2 + 1.0 );
    vec3  col = water * ( 0.5 + 0.7 * depth_g );
    // The reef in the haze.
    vec2 uv = p * 0.5 + 0.5 + vec2( 0.005, 0.0 ) * sceneTime + vec2( 0.03, 0.0 ) * audioAdvance;
    vec3 reef = imgLod( uv, 2.5 );
    col = mix( col, reef * water * 3.0,
               ( 0.15 + 0.35 * clamp( reefP, 0.0, 1.0 ) ) * ( 1.0 - 0.5 * swell )
                   * smoothstep( 0.2, 0.6, luma( reef ) ) );
    // God rays: slanted beams swaying with the waves.
    float nb = 3.0 + 5.0 * clamp( beamP, 0.0, 1.0 );
    float slant = 0.25;
    float x = p.x + p.y * slant;
    float sway = 0.05 * sin( 0.4 * sceneTime + x * 2.0 );
    float bw = 0.3 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float beams = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float f = fbm3( vec2( ( x + sway ) * nb * ( 1.0 + 0.5 * fk ) + fk * 3.0, 0.2 * sceneTime + fk ) );
        beams += smoothstep( 1.0 - bw * 0.5, 1.0, f + 0.35 ) / ( 1.0 + fk );
    }
    beams *= 0.5 + 0.5 * smoothstep( -0.6, 0.6, p.y ); // stronger near the surface
    col += light_c * beams * ( 0.25 + 0.4 * bass ) * ( 1.0 - 0.4 * swell );
    // Surface shimmer at the top (repeats with the depth gradient).
    float surf = smoothstep( 0.85, 1.0, depth_g )
                 * pow( max( 0.0, fbm3( vec2( p.x * 6.0, 0.3 * sceneTime ) ) * 1.4 - 0.2 ), 3.0 );
    col += light_c * surf * 0.5;
    // Haze.
    col = mix( col, water * 1.3, 0.2 + 0.3 * swell );
    // Particles and bubbles.
    float T = 0.1 * sceneTime + 0.6 * audioAdvance;
    for ( int L = 0; L < 2; ++L )
    {
        float fl = float( L );
        vec2  g = p * ( 25.0 + 20.0 * fl ) + vec2( 0.3 * sin( T + fl ), -T * ( 2.0 + fl ) ) + fl * 7.0;
        vec2  gi = floor( g );
        vec2  c = 0.2 + 0.6 * hash22( gi + fl );
        float d = length( fract( g ) - c );
        float on = step( hash21( gi + 5.0 + fl ), 0.1 + 0.3 * clamp( particleP, 0.0, 1.0 ) );
        float bubble = step( 0.7, hash21( gi + 9.0 ) );
        vec3  pc = bubble > 0.5 ? light_c
                                      * ( smoothstep( 0.18, 0.12, d ) * smoothstep( 0.06, 0.12, d ) * 1.2
                                          + smoothstep( 0.08, 0.02, length( fract( g ) - c - vec2( -0.04, 0.04 ) ) )
                                                * ( 0.4 + 1.2 * hi ) )
                                : light_c * 0.4 * smoothstep( 0.1, 0.02, d );
        col += pc * on * ( 0.5 + beams ) / ( 1.0 + fl * 0.5 );
    }
    col = mix( col, col * glowColour( reef, p, hueP * 0.159 ) * 1.3, 0.05 );
    finish( col );
}
