#version 330 core
/*****************************************************************************\
 *                              ElasticPlateModesPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ELASTIC PLATE MODES PHOTO: the vibration modes of a plate (a Chladni figure): nodal lines on which the photo
 *  rests and antinodes where it swings; sand-bright lines mark the nodes as in Chladni's sand figures.
 *
 *  The mode glides from one to the next with the key (the two modes crossing over, never a jump), the plate
 *  vibrates at the frequency of its mode, and the swing follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mode glides from one to the next with the chords
 *    audioSwell      -> the swing of the plate
 *
 *  Knobs: lineP (how bright the sand lines are), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float lineP; ///< Line knob: how bright the sand lines are, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A plate mode: the product of two standing waves, with the frequency of the mode.
 *
 * @param q   The place on the plate, 0..1 each way. (in)
 * @param m   The first mode number. (in)
 * @param n   The second mode number. (in)
 * @param tt  The time. (in)
 *
 * @return
 *   The deflection.
 **/
float plateMode( vec2 q, float m, float n, float tt )
{
    float w = 0.12 * ( m * m + n * n );
    return sin( 3.1415927 * m * q.x ) * sin( 3.1415927 * n * q.y ) * cos( w * tt )
           + sin( 3.1415927 * n * q.x ) * sin( 3.1415927 * m * q.y ) * cos( w * tt + 1.0 ) * 0.6;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    vec2  q = vec2( p.x / asp * 0.9 + 0.5, p.y * 0.9 + 0.5 );
    float tt = 1.0 * sceneTime;
    float md = 0.5 + 2.5 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float mc = floor( md );
    float fr = smoothstep( 0.0, 1.0, fract( md ) );
    float w = 0.0;
    float e = 0.01;
    float ma = 2.0 + mc, na = 3.0 + mc * 0.0 + ( mod( mc, 2.0 ) );
    float mb = 2.0 + mc + 1.0, nb = 3.0 + ( mod( mc + 1.0, 2.0 ) );
    float wa = plateMode( q, ma, na, tt ), wb = plateMode( q, mb, nb, tt );
    w = mix( wa, wb, fr );
    vec2  g = vec2( mix( plateMode( q + vec2( e, 0.0 ), ma, na, tt ), plateMode( q + vec2( e, 0.0 ), mb, nb, tt ), fr )
                        - w,
                    mix( plateMode( q + vec2( 0.0, e ), ma, na, tt ), plateMode( q + vec2( 0.0, e ), mb, nb, tt ), fr )
                        - w )
              / e;
    float A = 0.08 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    vec3  c = imgLod( ( p + A * vec2( w, w * 0.7 ) ) * 0.8 + 0.5, 0.7 );
    float lam = clamp( 0.8 + 0.12 * dot( normalize( vec3( -g * 0.05, 1.0 ) ), vec3( -0.4, 0.5, 0.8 ) ), 0.5, 1.2 );
    // The nodal lines as wide as the plate swings now (since 04.12.2026): where its main mode passed through zero the
    // whole plate's swing was small, and a fixed width lit large parts of it as "node" twice in a period -- a flash
    // every 19 frames, 21 frames of a blinking tile in 22 s on the catalogue bench with the event piece.
    float wa2 = 0.12 * ( ma * ma + na * na ), wb2 = 0.12 * ( mb * mb + nb * nb );
    float amp_a = length( vec2( cos( wa2 * tt ), 0.6 * cos( wa2 * tt + 1.0 ) ) );
    float amp_b = length( vec2( cos( wb2 * tt ), 0.6 * cos( wb2 * tt + 1.0 ) ) );
    float node = smoothstep( 0.22 * max( mix( amp_a, amp_b, fr ), 0.15 ), 0.0, abs( w ) );
    finish( c * lam + node * ( 0.2 + 0.5 * clamp( lineP, 0.0, 1.0 ) ) * vec3( 1.0, 0.95, 0.85 ) );
}
