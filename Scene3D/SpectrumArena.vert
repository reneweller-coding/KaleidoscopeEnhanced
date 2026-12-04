#version 330 core
/*****************************************************************************\
 *                              SpectrumArena.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SpectrumArena.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// SpectrumArena.vert — the camera stands INSIDE a circular equalizer arena:
// 98 columns of 50 stacked cubes wrap around; each column belongs to a
// spectrum band (mirrored left/right), cubes light bottom-up with the
// band's level.  The whole arena breathes with the bass and slowly turns.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float cubeBudget; ///< FPS detail budget gliding 1..0.5: every 2nd cube shrinks with it, gone at 0.5

uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioBass;             ///< Bass band level, 0..1.
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioDrop;             ///< Drop envelope: high after a detected drop, decaying.
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioDownbeat;         ///< Downbeat accent: a decaying pulse on the bar's 1, 0..1.
uniform float audioBeatPhase;        ///< Position within the current beat, 0..1.

out vec4 vCol;    ///< Colour (from the vertex stage).
out vec3 vCorner; ///< Corner (from the vertex stage).

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float idx = attrA.w;

    // FPS budget (gliding 1 -> 0.5): every 2nd cube shrinks away with it and is not drawn once gone (vertical
    // pairing keeps every meter column alive, just half as dense).
    float budget_k = ( mod( floor( idx / 98.0 ), 2.0 ) > 0.5 ) ? smoothstep( 0.5, 1.0, cubeBudget ) : 1.0;
    if ( budget_k <= 0.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    float col_i = mod( idx, 98.0 );  // column around the arena
    float row = floor( idx / 98.0 ); // 0..49 stacked upward

    // Column angle; the arena revolves slowly with the music.
    float ang = ( col_i / 98.0 ) * 6.2831853
                + time * 0.05 + audioAdvance * 0.10;

    // Mirrored band layout: bass at the front, highs behind you.
    float frac_ = col_i / 98.0;
    float m = abs( frac_ * 2.0 - 1.0 ); // 0 front .. 1 back
    int   band = int( min( m * 31.0, 31.0 ) );
    float lvl = audioSpectrumSlow[band];

    // The arena breathes with the swell.  On the bass its whole wall moved in and out around the camera with every
    // note (02.12.2026: nothing of the frame on fast audio).
    float R = 30.0 * ( 1.0 + 0.05 * clamp( audioSwell, 0.0, 1.0 ) );
    // KICK SHOCKWAVE: every kick sends a ring of columns bulging outward,
    // rolling around the arena once per beat — the wall itself dances.
    float ring_ph = fract( col_i / 98.0 * 2.0 - audioBeatPhase );
    // (03.12.2026: the frame follows the slow swell, V7d)
    // (the front rises over a tenth of the pulse: where fract() wraps it stood at full from nothing -- found with
    // QuantumHallEdgeCurrents on the bench with the event piece, 03.12.2026)
    R += 3.5 * audioSwell * exp( -ring_ph * 6.0 ) * smoothstep( 0.0, 0.1, ring_ph );
    float y = ( row - 6.0 ) * 1.75;
    // (Until 02.12.2026 the whole arena jumped most of a row upward on every downbeat and settled: the camera
    // stands inside it, so that was the whole frame shaking once a bar.)

    // Meter: a cube is LIT while its row sits below the band level; dead
    // cubes stay as a faint skeleton so the arena always reads as a space.
    float meter = sqrt( lvl ) * 50.0;
    float lit = step( row, meter );
    float head = step( abs( row - meter ), 1.2 ); // the meter head

    vec3 centre = vec3( cos( ang ) * R, y, sin( ang ) * R );
    // CAMERA: instead of standing still, it flies a slow figure inside the
    // arena — near the wall, back through the middle (object-space motion:
    // the arena shifts around the camera, always continuous).
    centre.x += sin( time * 0.13 ) * 10.0;
    centre.z += cos( time * 0.09 ) * 7.0;
    centre.y -= sin( time * 0.07 ) * 3.0;

    // Whole-cube cull only behind the camera.
    if ( centre.z < 1.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    // Cube corners tangent to the wall.
    vec3 tangent = vec3( -sin( ang ), 0.0, cos( ang ) );
    vec3 normal = vec3( -cos( ang ), 0.0, -sin( ang ) );
    vec3 c = attrA.xyz * budget_k;
    vec3 world = centre
                 + tangent * c.x * 1.55
                 + vec3( 0.0, c.y * 1.55, 0.0 )
                 + normal * c.z * 1.2;

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.05 * gl_Position.w;

    // Band hue sweeps around the arena; the meter head burns white-hot;
    // dead cubes are a dim blue-grey skeleton.
    // Band hue moves in a NARROW band around the arena's own colour rather
    // than sweeping the wheel: float(band) * 0.16 spanned 4.96 rad across the
    // 32 bands and audioChromaHue * 1.4 added more than a full extra turn on
    // top, so the arena was a running rainbow whose rotated colours fell out of
    // gamut, clipped, and came back as flat primaries -- 57% of the frame past
    // HSV saturation 0.8.  The base is also pulled off the ceiling.
    float band_hue = float( band ) / 31.0;
    vec3  hue = hueRot( vec3( 1.0, 0.42, 0.52 ),
                        0.55 * ( band_hue - 0.5 ) + 0.22 * sin( audioChromaHue ) );
    vec3  col = hue * ( 0.55 + 0.6 * ( row / 46.0 ) ) * lit
                + vec3( 0.075, 0.085, 0.115 ) * ( 1.0 - lit );
    col = mix( col, hue * 1.6 + vec3( 0.5 ), head );
    col *= 1.0 + 1.2 * audioDrop;
    col *= clamp( 1.0 - vp.z / 90.0, 0.15, 1.0 );

    vCol = vec4( col * 1.8, 1.0 );
    vCorner = attrA.xyz;
}
