#version 330 core
/*****************************************************************************\
 *                              SeamCarvingBreath.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SEAM CARVING BREATH: the photo breathing content-aware, in the manner of seam carving -- the picture is squeezed
 *  and stretched where it matters least: its empty, even stretches give way while its edges and details keep their
 *  size.
 *
 *  Along every row and every column the picture's own unimportance is summed and the frame is shared out anew by
 *  it, so the photo swells and shrinks unevenly, like a living thing, around its firm parts.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how deeply it breathes
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: breathP (the base breath), rateP (the breath's pace), photoP (how sharp the picture stays), hueP.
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

uniform float breathP; ///< Breath knob: the base breath, 0..1.
uniform float rateP;   ///< Rate knob: the breath's pace, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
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

/**  Maps a position across the frame to where the picture comes from, by sharing the frame out along one line in
 * proportion to a weight that is low where the picture is busy.
 *
 * @param s      The position across the frame (0..1). (in)
 * @param uv0    The line's start in the photo. (in)
 * @param dirv   The line's direction and length in the photo. (in)
 * @param kappa  How strongly the even parts give way (signed: swell or shrink). (in)
 *
 * @return
 *   The position along the line in the photo (0..1).
 **/
float carveMap( float s, vec2 uv0, vec2 dirv, float kappa )
{
    float cum[25];
    cum[0] = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        vec2  u = uv0 + dirv * ( ( float( i ) + 0.5 ) / 24.0 );
        float e = clamp( abs( luma( imgLod( u, 4.5 ) ) - luma( imgLod( u, 7.0 ) ) ) * 7.0, 0.0, 1.0 ); // how busy the
                                                                                                       // picture is
                                                                                                       // here
        float w = max( 1.0 + kappa * ( 0.5 - e ), 0.15 ); // even parts weigh more (or less) than busy ones
        cum[i + 1] = cum[i] + w;
    }
    float target = s * cum[24];
    float r = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        if ( cum[i + 1] >= target )
        {
            r = ( float( i ) + ( target - cum[i] ) / max( cum[i + 1] - cum[i], 1e-5 ) ) / 24.0;
            break;
        }
    }
    return r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  sp = gl_FragCoord.xy / resolution;
    float breath = sin( ( 0.25 + 0.4 * clamp( rateP, 0.0, 1.0 ) ) * sceneTime );
    float kappa = breath * ( 0.5 + 1.2 * clamp( breathP, 0.0, 1.0 ) ) * ( 0.6 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  drift = 0.05 * vec2( sin( 0.017 * sceneTime + 0.01 * audioAdvance ), cos( 0.013 * sceneTime ) );
    vec2  base = vec2( 0.5 ) - vec2( 0.45 * resolution.x / resolution.y, 0.45 ) * 0.62 + drift;
    vec2  span = vec2( 0.9 * resolution.x / resolution.y, 0.9 ) * 0.62;
    float u = carveMap( sp.x, base + vec2( 0.0, span.y * sp.y ), vec2( span.x, 0.0 ), kappa );
    float v = carveMap( sp.y, base + vec2( span.x * u, 0.0 ), vec2( 0.0, span.y ), -kappa );
    vec2  uv = base + span * vec2( u, v );
    vec3  col = imgLod( uv, 0.4 * ( 1.0 - clamp( photoP, 0.0, 1.0 ) ) );
    finish( col * 1.05 );
}
