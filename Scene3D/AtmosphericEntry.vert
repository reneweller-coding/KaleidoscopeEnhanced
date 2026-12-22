#version 330 core
/*****************************************************************************\
 *                              AtmosphericEntry.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to AtmosphericEntry.frag -- see that file's header.
 *
 *  Staged on `sceneProgress`: the ship starts high and far, pitches over into the descent, and by the end is deep
 *  in the glow with the planet filling the frame. That arc has to complete exactly once per scene, which is what
 *  sceneProgress gives and `time` cannot.
 *
 *  The planet is painted on the sky shell rather than being real geometry
 *  (see the .frag): a body big enough to fly INTO would have to be modelled
 *  at a scale that breaks the depth range, and none of it would be visible
 *  except the bit under the ship anyway.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform int   meshVertexCount; ///< Vertices of the scene's mesh.
uniform vec3  meshExtent;      ///< half-extents of the loaded model, object space
uniform float sceneProgress;   ///< Progress through this scene's solo time, 0..1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float shakeP; ///< how hard the airframe judders once it bites

out vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;   ///< Surface normal (from the vertex stage).
out vec3  vPos;      ///< Position (from the vertex stage).
out vec3  vLocalPos; ///< Object-space position (from the vertex stage).
out float vBg;       ///< Background flag (from the vertex stage).
out float vEntry;    ///< 0 before contact, 1 deep in the glow -- drives the heating

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 world, n;
    bool is_bg = gl_VertexID >= meshVertexCount;

    float t = sceneProgress;
    // Nothing happens for the first fifth: the ship is still in vacuum, and
    // the shot needs that beat of calm or the entry has nothing to contrast
    // against.
    float entry = smoothstep( 0.20, 0.95, t );
    vEntry = entry;

    if ( !is_bg )
    {
        float sz = ( sizeP > 0.01 ? sizeP : 1.0 );
        // Put the hull's LONGEST axis on +Z, which is the nose direction the
        // attitude matrices below are written for: with the nose on +Z, a
        // rotation about X is pitch and a rotation about Z is roll. The
        // comment here used to CLAIM the nose was +Z without doing anything
        // to make it so -- true of the asset set it was written against, and
        // false for the one that replaced it. On a hull that measures longest
        // on X, "pitch" would have rotated the ship about its own length, i.e.
        // rolled it, and the entry attitude would have been meaningless.
        //
        // Rotations, never axis swaps: a swap mirrors the hull and reverses
        // its winding.
        vec3 e = meshExtent;
        vec3 p = attrA.xyz, nrm = attrB.xyz;
        if ( e.x >= e.y && e.x >= e.z ) // longest on X: rotate about Y
        {
            p = vec3( -p.z, p.y, p.x );
            nrm = vec3( -nrm.z, nrm.y, nrm.x );
        }
        else if ( e.y >= e.x && e.y >= e.z ) // longest on Y: rotate about X
        {
            p = vec3( p.x, -p.z, p.y );
            nrm = vec3( nrm.x, -nrm.z, nrm.y );
        }
        // longest already on Z: already nose-forward.

        // It comes toward us, nose first, on the course the offsets below give it (+x, -y, -z).  The nose is held
        // well above that course -- from a little under the horizon to a little over it, the course runs 31 degrees
        // down --: the classic entry attitude, belly and nose to the airflow.  (Until 22.12.2026 it flew this way
        // tail first.)
        float lift = -0.12 + 0.26 * entry + 0.08 * smoothstep( 0.75, 1.0, t );
        vec3  fore = normalize( vec3( 0.38, lift, -0.92 ) );
        vec3  side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fore ) );
        mat3  pitch_m = mat3( side, cross( fore, side ), fore );

        // A slow roll, so we see the lit belly rather than a flat profile.
        float roll = 0.35 + 0.25 * sin( t * 3.0 );
        float cr = cos( roll ), sr = sin( roll );
        mat3  roll_m = mat3( cr, sr, 0.0, -sr, cr, 0.0, 0.0, 0.0, 1.0 );
        mat3  rot_m = pitch_m * roll_m;

        vec3 local = rot_m * ( p * ( 46.0 * sz ) );

        // Airframe judder once the atmosphere bites: high frequency, small
        // amplitude, and gated on `entry` so the vacuum part stays glassy.
        float shake = 0.0; // airframe judder removed (V7d): the buffeting is light and heat now
        // Three mutually prime rates so the shake never settles into a buzz.
        // They were 47/53/41, which put the fastest at 8.44 Hz -- past the hard
        // 8 Hz ceiling, and this displaces the WHOLE airframe rather than a
        // detail, so the 4 Hz geometry limit is the one it is really pushing.
        vec3 jitter = vec3( sin( time * 37.0 ), sin( time * 43.0 + 1.7 ), sin( time * 31.0 + 3.1 ) )
                      * 0.55 * shake * ( 0.6 + 0.8 * audioKick );

        world = local + jitter;
        // Comes down and toward us as it descends.
        world.x += -18.0 + 26.0 * entry;
        world.y += 26.0 - 40.0 * entry;
        world.z += 140.0 - 62.0 * entry;
        n = rot_m * nrm; // not normalised: its length is the shade (MeshImport.cpp)
        vUV = vec2( attrA.w, attrB.w );
        vLocalPos = p;
    }
    else
    {
        world = attrA.xyz;
        n = attrB.xyz;
        vUV = vec2( 0.0 );
        vLocalPos = vec3( 0.0 );
    }

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    if ( is_bg )
        gl_Position.z = gl_Position.w * 0.999999;

    vNormal = n;
    vPos = world;
    vBg = is_bg ? 1.0 : 0.0;
}
