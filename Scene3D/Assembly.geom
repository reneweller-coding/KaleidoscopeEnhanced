#version 330 core
/*****************************************************************************\
 *                              Assembly.geom
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The reverse of a shatter: the object arrives in pieces from far out and assembles itself, timed so the last
 *  chunk seats near the end of the scene's own screen time.
 *
 *  The emotional shape is the opposite of ShatterSculpture's and that is the
 *  point of having both. A shatter is a release -- everything happens at once
 *  and then disperses. An assembly is an ANTICIPATION: for most of its length
 *  the object is not there yet, and the eye spends the whole time working out
 *  what it is going to be.
 *
 *  Chunking follows ShatterSculpture's lesson exactly: fracture identity has to
 *  be SPATIAL, not per-primitive. These meshes carry 150k triangles, so giving
 *  each its own flight turns the object into a dust cloud with no silhouette.
 *  The triangle's centre is quantised onto a grid and the whole cell flies as
 *  one rigid slab.
 *
 *  Chunks do NOT all arrive together. Each cell gets its own arrival time from
 *  its hash, spread over the first half of the scene, so the object accretes
 *  rather than snapping into place -- and finishes early enough to be seen
 *  standing complete, which is the payoff the whole family builds toward.
 *
 *  @author René Weller
 */

/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangles ) in;
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangle_strip, max_vertices = 3 ) out;

in vec3  gPos[];    ///< Positions of the four magnets.
in vec3  gNormal[]; ///< Normal (from the geometry stage).
in vec2  gUV[];     ///< UV (from the geometry stage).
in float gBg[];     ///< Bg (from the geometry stage).

out vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vPos;    ///< Position (from the vertex stage).
out float vBg;     ///< Background flag (from the vertex stage).
out float vSeat;   ///< 0 = still flying, 1 = seated; the frag stage glows the arrival
out float vLand;   ///< the landing flash: a short window BEFORE the seat, 0 once seated

uniform mat4  projM;         ///< Projection matrix.
uniform float eyeOff;        ///< Stereo eye offset (0 in mono).
uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneProgress; ///< Progress through this scene's solo time, 0..1.
uniform vec3  meshExtent;    ///< Half size of the scene's mesh bounding box.
uniform vec3  meshCenter;    ///< Centre of the scene's mesh bounding box.

uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP;   ///< Size knob, 0..1.
uniform float chunkP;  ///< grid density: small = few big slabs, large = gravel
uniform float spreadP; ///< how far out the pieces start

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 12.9898 ) * 43758.5453 );
}
/**  Three pseudo-random numbers 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   Three pseudo-random numbers 0..1.
 **/
vec3 hash31( float n )
{
    return vec3( hash11( n ), hash11( n + 17.3 ), hash11( n + 41.7 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // The sky shell passes through untouched. Displacing it would take the
    // backdrop apart along with the object.
    if ( gBg[0] > 0.5 )
    {
        for ( int i = 0; i < 3; ++i )
        {
            vUV = gUV[i];
            vNormal = gNormal[i];
            vPos = gPos[i];
            vBg = 1.0;
            vSeat = 1.0;
            vLand = 0.0;
            vec3 vp = vec3( gPos[i].x - eyeOff, gPos[i].y, gPos[i].z );
            gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
            gl_Position.z = gl_Position.w * 0.999999; // pin the shell inside the far plane
            EmitVertex();
        }
        EndPrimitive();
        return;
    }

    float sz = ( sizeP > 0.01 ? sizeP : 1.0 );
    // Cells per unit of OBJECT space. Assets are normalised to about 1.0 on
    // their longest axis, so a value of 5 gives roughly five cells across the
    // whole model -- slabs the size of a limb, which read as coloured
    // cardboard rather than as fragments. Useful range is 12..28.
    float chunk = ( chunkP > 0.5 ? chunkP : 16.0 );
    float spread = ( spreadP > 0.01 ? spreadP : 1.0 );
    float fit = 0.5 / max( max( meshExtent.x, meshExtent.y ), meshExtent.z );

    // The model shows its front (+Z), a little from the side, and sways slowly: until 24.12.2026 it stood still with
    // its back to the viewer, a bust seen by its hair and a ship by its stern.  And it is as large as sizeP says, but
    // no larger than fits: the frame shows 0.52 of the height at distance 1, the model takes 0.46, and a corner of it
    // that turns towards the viewer looks larger by the depth of the model.
    float yaw = 3.1416 + 0.6 + 0.4 * sin( time * 0.11 );
    float cy = cos( yaw ), sy = sin( yaw );
    mat3  turn = mat3( cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy );
    float size = min( 78.0 * sz * fit, 0.46 * 78.0 / ( meshExtent.y + 0.42 * length( meshExtent.xz ) ) );

    // Spatial chunk identity: quantise the triangle's centre onto a grid, hash
    // the CELL, and pivot on the cell's own centre so the slab rotates about
    // itself instead of about the origin.
    vec3  mid = ( gPos[0] + gPos[1] + gPos[2] ) / 3.0;
    vec3  cell_idx = floor( mid * chunk );
    vec3  cell_mid = ( cell_idx + 0.5 ) / chunk;
    float id = dot( cell_idx, vec3( 1.0, 37.0, 991.0 ) );

    // Arrivals spread over the first half, each taking 0.3 of the scene, so
    // the object is complete by about 0.8 and gets to be SEEN finished --
    // an assembly that is still landing when the scene cuts has no payoff.
    float t0 = hash11( id * 0.731 ) * 0.50;
    float k = clamp( ( sceneProgress - t0 ) / 0.30, 0.0, 1.0 );
    // Ease out hard: a piece decelerates into its seat rather than arriving at
    // full speed, which is what makes it look placed instead of thrown.
    float seat = 1.0 - pow( 1.0 - k, 3.0 );

    // The landing flash is defined on k, the flight's own clock, and it is
    // ZERO at k = 1 and stays zero.  The frag stage used to derive it from
    // seat as a "narrow window around seat = 1" whose closing edge lay at
    // 1.02 -- a value the clamped seat never reaches -- so the flash never
    // ended and every finished object stood as a flat orange silhouette
    // (measured RGB 0.67 / 0.36 / 0.17, no shading at all).
    float land = smoothstep( 0.85, 0.97, k ) * ( 1.0 - smoothstep( 0.97, 1.0, k ) );

    vec3  dir = normalize( hash31( id ) * 2.0 - 1.0 + vec3( 0.0, 0.0001, 0.0 ) );
    float dist = ( 18.0 + 46.0 * hash11( id * 2.17 ) ) * spread;
    vec3  offset = dir * dist * ( 1.0 - seat );

    // Tumbling that stops exactly when the piece seats, so nothing is left
    // rotating inside the finished object.
    float ang = ( 1.0 - seat ) * ( 5.5 + 9.0 * hash11( id * 5.11 ) )
                + ( 1.0 - seat ) * audioAdvance * 0.25;
    vec3  ax = normalize( hash31( id + 3.3 ) * 2.0 - 1.0 + vec3( 0.0001 ) );
    float c = cos( ang ), s = sin( ang ), ic = 1.0 - c;
    mat3  spin = mat3(
        c + ax.x * ax.x * ic, ax.x * ax.y * ic + ax.z * s, ax.x * ax.z * ic - ax.y * s,
        ax.y * ax.x * ic - ax.z * s, c + ax.y * ax.y * ic, ax.y * ax.z * ic + ax.x * s,
        ax.z * ax.x * ic + ax.y * s, ax.z * ax.y * ic - ax.x * s, c + ax.z * ax.z * ic );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // A seated piece jolts on the beat -- the object is assembled but still
    // being struck, so it never goes completely still.
    vec3 jolt = dir * audioSwell * 0.012 * seat;

    // A chunk whose way leads past the eye is nothing there and grows as it gets clear of it: the chunks start up to
    // 64 model sizes out in every direction, also behind the eye, and one that came through the near plane stood in
    // the frame at once, a patch a sixth of the picture wide (7 times the neighbourhood on the rechecks of the
    // catalogue bench, 03.12.2026).
    float near_k = smoothstep( 8.0, 42.0, ( turn * ( cell_mid + offset - meshCenter ) ).z * size + 78.0 );

    for ( int i = 0; i < 3; ++i )
    {
        vec3 p = cell_mid + spin * ( gPos[i] - cell_mid ) * near_k + offset + jolt;
        vec3 world = turn * ( p - meshCenter ) * size;
        world.z += 78.0;

        vUV = gUV[i];
        vNormal = turn * spin * gNormal[i]; // not normalised: its length is the shade (MeshImport.cpp)
        vPos = world;
        vBg = 0.0;
        vSeat = seat;
        vLand = land;

        vec3 vp = vec3( world.x - eyeOff, world.y, world.z );
        gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
        EmitVertex();
    }
    EndPrimitive();
}
