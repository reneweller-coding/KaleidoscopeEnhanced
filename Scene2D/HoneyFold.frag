#version 330 core
/*****************************************************************************\
 *                              HoneyFold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HONEY FOLD: a thick stream of honey falling onto itself, seen close and backlit -- the viscous rope coils and
 *  folds into loops on a growing mound, the golden light shining through it, bright where it is thin and deep amber
 *  where it is thick, with glossy highlights along every fold and tiny air bubbles caught inside.
 *
 *  Many ropes side by side fill the frame, each coiling at its own rhythm, so the whole picture is an endless
 *  golden weave in motion.  The honey's tint follows the photo's warm tones.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the coiling (integrated, jump-free)
 *    audioSpread     -> rope thickness
 *    audioRoughness  -> the coils wobble
 *    audioBass       -> the backlight (light)
 *    audioHigh       -> the glints on the folds (light)
 *    audioMode       -> pale acacia honey in major, dark buckwheat in minor
 *
 *  Knobs: ropesP (how many ropes), coilP (coil size), bubbleP, hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.

uniform float ropesP;  ///< Ropes knob: how many ropes, 0..1.
uniform float coilP;   ///< Coil knob: coil size, 0..1.
uniform float bubbleP; ///< Bubble knob, 0..1.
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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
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
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.12 * sceneTime + 0.4 * audioAdvance; // 0.12 (17.10.2026): at 0.05 the honey stood still
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  thin = mix( vec3( 1.0, 0.72, 0.22 ), vec3( 1.0, 0.88, 0.5 ), mode );
    vec3  thick = mix( vec3( 0.3, 0.09, 0.01 ), vec3( 0.6, 0.3, 0.04 ), mode );
    vec3  phc = imgLod( p * 0.3 + 0.5, 6.0 );
    // (the photo's tint comes in over a band of its saturation: switched at 0.25 it was on or off in one frame when a
    // photo's cross-fade carried the sample over the threshold -- 03.12.2026)
    thin = mix( thin, hsv2rgb( vec3( hueOf( phc ), 0.6, 1.0 ) ), 0.2 * smoothstep( 0.17, 0.33, satOf( phc ) ) );
    // Folds of a viscous sheet: a domain-warped field, folded over itself
    // (the absolute value makes the creases), creeping slowly.
    float sc = 1.2 + 1.5 * clamp( coilP, 0.0, 1.0 );
    vec2  q = p * sc;
    vec2  w = vec2( fbm3( q * 0.7 + vec2( T, 0.0 ) ), fbm3( q * 0.7 + vec2( 0.0, -T ) + 5.0 ) );
    q += ( 1.2 + 0.4 * rough ) * ( w - 0.5 );
    float n = fbm( q * ( 0.9 + 0.6 * clamp( ropesP, 0.0, 1.0 ) ) + vec2( 0.0, T * 0.5 ) );
    float fold = 1.0 - abs( n * 2.0 - 1.0 ); // creases where n = 0.5
    float thickness = ( 0.4 + 1.8 * pow( fold, 2.0 ) ) * ( 0.7 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
    // Slope of the surface for the gloss.
    float e = 0.01;
    float nx = fbm( ( ( p + vec2( e, 0.0 ) ) * sc + ( 1.2 + 0.4 * rough ) * ( w - 0.5 ) )
                        * ( 0.9 + 0.6 * clamp( ropesP, 0.0, 1.0 ) )
                    + vec2( 0.0, T * 0.5 ) );
    float ny = fbm( ( ( p + vec2( 0.0, e ) ) * sc + ( 1.2 + 0.4 * rough ) * ( w - 0.5 ) )
                        * ( 0.9 + 0.6 * clamp( ropesP, 0.0, 1.0 ) )
                    + vec2( 0.0, T * 0.5 ) );
    vec2  g = vec2( 1.0 - abs( nx * 2.0 - 1.0 ) - fold, 1.0 - abs( ny * 2.0 - 1.0 ) - fold ) / e;
    vec3  nrm = normalize( vec3( -g * 0.02, 1.0 ) );
    // Backlight through honey (Beer-Lambert), plus the gloss of the surface.
    vec3  col = mix( thin * 1.5, thick, 1.0 - exp( -thickness * 1.2 ) ) * ( 0.7 + 0.6 * bass );
    vec3  L = normalize( vec3( -0.4, 0.5, 1.0 ) );
    float spec = pow( max( dot( reflect( -L, nrm ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 40.0 );
    col += vec3( 1.0, 0.95, 0.85 ) * spec * ( 0.3 + 0.9 * hi );
    // Air bubbles caught in the honey: round, bright-rimmed.
    vec2  bq = q * 6.0, bi = floor( bq ), bf = fract( bq );
    vec2  bc = 0.3 + 0.4 * hash22( bi );
    float br = 0.06 + 0.1 * hash21( bi + 3.0 );
    float bub = step( 1.0 - 0.12 * clamp( bubbleP, 0.0, 1.0 ), hash21( bi + 7.0 ) );
    float bd = length( bf - bc );
    col = mix( col, col * 1.5 + 0.1, bub * smoothstep( br, br * 0.7, bd ) * 0.5 );
    col += vec3( 1.0 ) * bub * smoothstep( 0.02, 0.0, abs( bd - br * 0.85 ) ) * 0.3;
    finish( col );
}
