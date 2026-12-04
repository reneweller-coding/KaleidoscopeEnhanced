#version 330 core
/*****************************************************************************\
 *                              TeslaLightningTree.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  attrA.xyz = world pos, attrA.w = heat attrB.x = per-segment gain (1 = main stroke .. ~0.2 = surface
 *  creep/corona), attrB.w = boltSeed (GEOM_INDIRECT, 8-float layout)
 *
 *  Audio Reactivity (geometry; see the .frag header for the plasma shading):
 *    audioAdvance -> camera orbit around the trunk (pre-integrated)
 *    audioKick    -> bolt heat and thickness (in the .comp generator)
 *    audioHigh    -> stepped-leader jitter (in the .comp generator)
 *    audioSnare   -> RETURN STROKE: snares, claps and vocal hits are the
 *                    discharge.  Each one both flares the bolt tree outward
 *                    and drives its ionisation heat up, so the tree fires on
 *                    the backbeat instead of only on the kick
 *    audioTrebRel -> STEPPED-LEADER WANDER: the treble register's instant /
 *                    slow-average ratio (MilkDrop's treb_att idiom, ~1.0 =
 *                    "as loud as usual") pushes the arcs off their straight
 *                    path through a smooth spatial field.  Self-normalising,
 *                    so a quiet acoustic track wanders as much as a loud one
 *
 *  NOTE: the compute generator (TeslaLightningTree.comp) is a SEPARATE program
 *  and only receives the small hand-picked uniform set in
 *  Scene3DShader::runGenerator(), so audioSnare / audioTrebRel have to be
 *  applied here on the baked geometry instead.
 *
 *  @author René Weller
 */
in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;         ///< Projection matrix.
uniform float eyeOff;        ///< Stereo eye offset (0 in mono).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;    ///< Snare envelope, 0..1.
uniform float audioTrebRel;  ///< Treble now relative to its slow average (1 = as usual).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

out vec3  vPos;    ///< Position (from the vertex stage).
out float vHeat;   ///< Heat (from the vertex stage).
out float vBoltID; ///< Bolt ID (from the vertex stage).
out float vGain;   ///< Gain (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 world_p = attrA.xyz;
    // Generator-side brightness class: the draw is opaque, so the faint
    // families (surface creep, corona) have to be dimmed here rather than by
    // drawing less of them.  Old bakes carried 0 in this slot -- treat that as
    // a full-strength stroke so a stale buffer never renders black.
    vGain = ( attrB.x > 0.001 ) ? attrB.x : 1.0;

    // RETURN STROKE on the backbeat: a snare/clap flares the whole discharge
    // tree outward as its channel ionises.
    float sn = clamp( audioSnare, 0.0, 1.0 );
    // (the tree's width on the swell; the flare of its light keeps the snare (03.12.2026, rule V7d: the shape on the
    // slow signal, the light on the fast one))
    world_p.xz *= 1.0 + 0.30 * clamp( audioSwell, 0.0, 1.0 );

    // STEPPED-LEADER WANDER driven by the treble register's instant/slow
    // ratio (~1.0 = as loud as usual, so this self-normalises to any mix).
    // A SMOOTH spatial field, not a per-vertex hash -- a hash here would tear
    // the two-triangle bolt ribbons apart.
    float tp = clamp( 2.0 * audioHighSlow - 1.0, -1.0, 1.0 ); // (the slow highs: it moves the branches)
    vec3  wob = vec3( sin( world_p.y * 5.3 + world_p.z * 3.1 ),
                      sin( world_p.z * 4.7 + world_p.x * 5.9 ),
                      sin( world_p.x * 4.1 + world_p.y * 6.3 ) );
    world_p += wob * ( 0.22 * tp );

    vPos = world_p;
    // The stroke also drives the channel's ionisation heat.  Bounded, and the
    // .frag's tonemap still caps whatever comes out of it.
    vHeat = attrA.w * ( 1.0 + 0.55 * sn );
    vBoltID = attrB.w;

    // Stereoscopic 3D camera projection
    // ORBIT (user feedback): the camera circles the structure
    vec3  vp = world_p;
    float oyaw = time * 0.15 + audioAdvance * 0.07;
    float ocy = cos( oyaw ), osy = sin( oyaw );
    vp.xz = mat2( ocy, -osy, osy, ocy ) * vp.xz;
    float opit = -0.12 + 0.10 * sin( time * 0.11 );
    float opc = cos( opit ), ops = sin( opit );
    vp.yz = mat2( opc, -ops, ops, opc ) * vp.yz;
    vp.z += 6.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
