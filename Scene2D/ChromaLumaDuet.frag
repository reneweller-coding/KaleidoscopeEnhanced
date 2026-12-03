#version 330 core
/*****************************************************************************\
 *                              ChromaLumaDuet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHROMA LUMA DUET: the brightness of the first photo carries the colours of the second, and the other way round,
 *  in diagonal bands that wander over the picture: within a band the first photo wears the second's colours,
 *  outside it the second wears the first's -- no blend, each photo keeps its own brightness and is dressed in the
 *  other's hues.
 *
 *  The bands wander with the phase of the music and widen with the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the bands wander (integrated)
 *    audioSwell      -> the width of the bands
 *
 *  Knobs: bandP (how many bands), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float     bandP;      ///< Band knob, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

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


// ---- the second photo ----
/**  The second photo at a mip level: the photo shown before the current one, gliding over to the next when the photos
 * change (the app's two slots, mixed by photoBMix).
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param lod  The mip level: 0 full detail, ~4 a soft field. (in)
 *
 * @return
 *   The colour.
 **/
vec3 imgB( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    float m = smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) );
    return mix( textureLod( texPhotoB0, uv, lod ), textureLod( texPhotoB1, uv, lod ), m ).rgb;
}

/**  A colour from the brightness of one photo and the hue of another.
 *
 * @param lumaFrom  The photo giving the brightness. (in)
 * @param hueFrom   The photo giving the chroma. (in)
 *
 * @return
 *   The colour.
 **/
vec3 dress( vec3 lumaFrom, vec3 hueFrom )
{
    float y = luma( lumaFrom );
    float yb = max( luma( hueFrom ), 0.05 );
    vec3  ch = hueFrom / yb;
    ch = mix( vec3( 1.0 ), ch, 0.85 );
    return clamp( ch * y, 0.0, 1.5 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    vec3  a = imgLod( uv, 0.7 ), b = imgB( uv, 0.7 );
    float N = 1.5 + 2.5 * clamp( bandP, 0.0, 1.0 );
    float s = dot( p, vec2( 0.8, 0.6 ) ) * N + 0.08 * audioPhase + 0.01 * sceneTime;
    float w = 0.5 + 0.2 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 );
    float m = smoothstep( w + 0.05, w - 0.05, abs( fract( s ) - 0.5 ) * 2.0 );
    finish( mix( dress( b, a ), dress( a, b ), m ) * 1.1 );
}
