#version 330 core
/*****************************************************************************\
 *                              NoirTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOIR TUNNEL: flying through a black tunnel lit only by slits of light -- narrow rings of light rush towards the
 *  viewer, each showing a strip of the photograph in silver where it falls on the wall, the louvres between them
 *  throw the wall into darkness, and far ahead a single lamp burns at the end of the bore, against which everything
 *  stands as a silhouette.
 *
 *  The endless polar field of the Tunnel scene, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the bore turns (integrated)
 *    audioSwell      -> throat depth (the spread until 04.12.2026: a fast value, V7d)
 *    audioRoughness  -> the rings waver (stetig)
 *    audioMode       -> the light's temperature: cold in minor, warm in major (slow blend)
 *    audioHarmChange -> the slits open wider (slow envelope)
 *    audioBassSlow   -> the lamp at the end and the slits glow (light; a fifth of it the fast band)
 *
 *  Knobs: ringsP (slits along the bore), louvreP (louvres around it), photoP (how
 *  much the wall shows the photo), lampP (the lamp at the end), hueP (tint).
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
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioRoughness;  ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;       ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.
uniform float audioBass;       ///< Bass band level, 0..1.
uniform float audioBassSlow;   ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float ringsP;  ///< Rings knob: slits along the bore, 0..1.
uniform float louvreP; ///< Louvre knob: louvres around it, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float lampP;   ///< Lamp knob: the lamp at the end, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2 p = screenP() * 2.4;
    // (Since 04.12.2026: the light of the bass mostly from the slowed band, the throat on the swell, the slits opening
    // by a third of what they did.  The throat on the spectral spread moved every ring with each change of the sound,
    // the fast bass lit the whole bore by up to 60 % within frames, and on a chord change the slits widened at
    // once -- 22 frames of a blinking tile in 22 s at the frame's sides on the bench with the event piece.)
    float bass = clamp( 0.8 * audioBassSlow + 0.2 * audioBass, 0.0, 1.0 );
    float r = max( length( p ), 1e-3 );
    float a = atan( p.y, p.x ) + 0.012 * sceneTime + 0.2 * audioPhase;
    float throat = 0.45 * ( 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float z = throat / r;
    float u = z + 0.35 * sceneTime + 1.2 * audioAdvance;
    // Rings of light along the bore; they waver a little with the roughness.
    float nr = 1.2 + 2.2 * clamp( ringsP, 0.0, 1.0 );
    float wav = 0.06 * clamp( audioRoughness, 0.0, 1.0 ) * sin( a * 3.0 + 0.7 * sceneTime );
    float ru = u * nr + wav;
    float open = 0.07 + 0.027 * clamp( audioHarmChange, 0.0, 1.0 );
    float rt = abs( fract( ru ) - 0.5 ); // 0 on a ring's middle (continuous)
    float fw = fwidth( ru ) * 1.5;
    float ring = smoothstep( open + fw, open - fw, rt ) + 0.25 * exp( -rt * 18.0 );
    // Louvres around the bore: the light comes in stripes (an even count hides the atan cut).
    float nl = 2.0 * floor( 6.0 + 10.0 * clamp( louvreP, 0.0, 1.0 ) );
    float lu = a / 6.2831853 * nl;
    float la = abs( fract( lu ) - 0.5 );
    float louvre = smoothstep( 0.12, 0.30, la + 0.08 * smoothstep( 0.0, 0.5, rt ) );
    louvre = mix( louvre, 0.55, smoothstep( 0.15, 0.5, fwidth( lu ) ) ); // too fine to show near the end: their mean
    // The wall: the photo wrapped round the bore, in silver.
    float lod = clamp( log2( max( fwidth( u ) * 1024.0 * 0.4, 1.0 ) ), 0.0, 8.0 );
    vec3  wall = imgLod( vec2( a / 3.14159265 * 2.0, u * 0.4 ), lod ); // a jump of 4 at the cut: two mirror periods
    float m = luma( imgLod( vec2( 0.5 ), 9.0 ) );
    float silver = mix( 0.7, smoothstep( 0.3 * m, min( 1.8 * m + 0.1, 1.0 ), luma( wall ) ),
                        clamp( photoP, 0.0, 1.0 ) );
    vec3  cold = vec3( 0.75, 0.84, 1.0 ), warm = vec3( 1.0, 0.84, 0.62 );
    vec3  light_c = mix( mix( cold, warm, clamp( audioMode, 0.0, 1.0 ) ), hsv2rgb( vec3( hueP, 0.35, 1.0 ) ), 0.1 );
    // Depth: the far rings thin out into darkness, the nearest burn brightest.
    // (and the nearest rings fade out since 04.12.2026: at the frame's sides, a depth of about 0.2, a ring rushed past
    // within three or four frames, once a second -- 22 frames of a blinking tile in 22 s on the bench)
    float near = exp( -z * 0.22 ) * smoothstep( 0.12, 0.45, z );
    ring *= 1.0 - smoothstep( 0.3, 0.8, fw ); // rings finer than a pixel fade out
    vec3 col = light_c * ring * louvre * ( 0.25 + 1.1 * silver ) * ( 0.4 + 0.9 * near ) * ( 0.8 + 0.5 * bass );
    // The lamp at the end of the bore, and the faint light it throws down the walls.
    float lamp = ( 0.15 + 0.85 * clamp( lampP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * bass );
    col += light_c * lamp * ( 0.035 / ( r * r + 0.02 ) * 0.25 + 0.08 * exp( -r * 1.2 ) * silver );
    finish( col * 1.3 );
}
