#version 330 core
/*****************************************************************************\
 *                              SchillerOverTexture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCHILLER OVER TEXTURE: the photograph turned into labradorite -- a dark polished stone in which, where the light
 *  catches the hidden crystal lamellae, sheets of electric blue, teal, gold and violet flash up out of the dark and
 *  slide across the surface as the light wanders.
 *
 *  The lamellae follow the photo's own structure: its bands and grain become the planes that light up, so every
 *  photo gives a different stone.  The whole surface stays in motion because the light never stops moving; endless,
 *  mirroring without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light's path across the stone (integrated, jump-free)
 *    audioMode       -> the flash colours: blue-teal in minor, gold-orange in major (slow blend)
 *    audioSpread     -> how narrow the flash angle is (wide spectrum = broader sheets)
 *    audioRoughness  -> the lamellae break into finer domains
 *    audioHigh       -> sparkle in the flashes (light)
 *    audioSwell      -> overall schiller strength (slow)
 *
 *  Knobs: scaleP (how close), domainP (size of the crystal domains),
 *  darkP (how dark the host stone), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float scaleP;  ///< Scale knob.
uniform float domainP; ///< Domain knob: size of the crystal domains, 0..1.
uniform float darkP;   ///< Dark knob: how dark the host stone, 0..1.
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

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float sc = 0.7 + 0.8 * clamp( scaleP, 0.0, 1.0 );
    vec2  uv = p * sc + 0.5 + vec2( 0.004, -0.003 ) * sceneTime;

    // Host stone: the photo, darkened and cooled.
    vec3  photo = img( mirrorUV( uv ) );
    float dk = 0.25 + 0.35 * ( 1.0 - clamp( darkP, 0.0, 1.0 ) );
    vec3  host = mix( vec3( luma( photo ) ), photo, 0.5 ) * dk;

    // Lamella orientation: a smooth field (large sheets that bend), broken
    // into finer domains by the roughness, bent further by the photo's own
    // gradient -- no hard cell edges.
    float dsz = 1.2 + 2.0 * clamp( domainP, 0.0, 1.0 ) + 2.5 * clamp( audioRoughness, 0.0, 1.0 );
    // The domains drift in their own units: the photo's drift scaled by the domain size would move them by the
    // clock times every change of the roughness (03.12.2026).
    vec2 ud = ( p * sc + 0.5 ) * dsz + vec2( 0.004, -0.003 ) * 2.45 * sceneTime;
    vec2 tilt = vec2( fbm( ud + 3.0 ), fbm( ud + 11.0 ) ) * 1.6 - 0.8;
    vec2 g = texGrad( uv, 3.5 ) * 0.02;
    vec3 n = normalize( vec3( tilt + g, 1.0 ) );
    vec2 bid = floor( ud * 2.0 );
    // The wandering light: it moves on a slow Lissajous path.
    float lp = 0.05 * sceneTime + 0.25 * audioPhase;
    vec3  L = normalize( vec3( 0.7 * sin( lp ), 0.6 * cos( lp * 0.83 ), 1.0 ) );
    vec3  H = normalize( L + vec3( 0.0, 0.0, 1.0 ) );
    float ang = dot( n, H );
    float width = mix( 40.0, 16.0, clamp( audioSpread, 0.0, 1.0 ) );
    float flash = pow( max( ang, 0.0 ), width );
    // Interference colour: the lamella spacing varies with the photo and the
    // domain, so each sheet flashes its own spectral colour.
    float spacing = 0.55 + 0.35 * fbm3( ud * 1.3 + 7.0 ) + 0.25 * luma( imgLod( uv, 2.0 ) );
    float mode = clamp( audioMode, 0.0, 1.0 );
    // Labradorite runs blue -> teal -> green -> gold -> orange with lamella
    // spacing; minor sits on the blue end, major on the gold end.
    float band = clamp( ( spacing - 0.55 ) * 1.4 + ( 1.0 - ang ) * 3.0, 0.0, 1.0 );
    float hue_s = fract( mix( 0.62, 0.3, mode ) - band * 0.55 + hueP * 0.04 );
    vec3  sch_c = hsv2rgb( vec3( hue_s, 0.85, 1.0 ) );
    // Fine striation inside each flash (the lamellae themselves).
    float stri = 0.8 + 0.2 * sin( fbm3( uv * 18.0 ) * 30.0 );
    vec3  col = host * ( 1.0 - 0.5 * flash ) + sch_c * flash * stri * ( 1.3 + 1.0 * swell );
    // Sparkle at the brightest points of the flashes.
    vec2  sq = uv * 260.0, si = floor( sq );
    float sp = step( 0.93, hash21( si ) ) * smoothstep( 0.35, 0.0, length( fract( sq ) - 0.5 ) );
    col += vec3( 1.0 ) * sp * flash * ( 0.3 + 1.2 * hi );
    // Polish: a faint broad reflection of the room light.
    col += vec3( 0.9, 0.95, 1.0 ) * 0.05 * pow( max( dot( vec3( g, 1.0 ) / length( vec3( g, 1.0 ) ), H ), 0.0 ), 8.0 );
    finish( col );
}
