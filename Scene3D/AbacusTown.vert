#version 330 core
/*****************************************************************************\
 *                              AbacusTown.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of AbacusTown.frag: the houses sliding on their wires, the camera (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vWire;   ///< On which wire this house slides, from below; -1 the frame.

/**  Projects a world position through a camera that looks from an eye towards a target.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position.  Its depth is that of a projection without a far plane: hulls and halls run on for
 *   more than the engine's 220 units, and what lies behind stays behind.
 *
 * The world is left-handed: x to the right, y up, z away from the camera.
 **/
vec4 project( vec3 w, vec3 eye, vec3 look, vec3 up )
{
    vec3 right = normalize( cross( up, look ) );
    vec3 top = cross( look, right );
    vec3 d = w - eye;
    vec3 vp = vec3( dot( right, d ), dot( top, d ), dot( look, d ) );
    vp.x -= eyeOff;
    vec4 clip = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    clip.x += eyeOff * 0.045 * clip.w;
    clip.z = clip.w - 1.0;
    return clip;
}

/**  Takes a piece out of a kit (Tools/shipyard/kits.py): which cell of the raster this vertex lies in, and where in
 * it.
 *
 * @param p     Position in the file. (in)
 * @param n     Cells along each edge of the raster. (in)
 * @param cell  The number of the piece, x fastest. (out)
 *
 * @return
 *   The place in its cell, -0.5 .. 0.5.
 **/
vec3 piece( vec3 p, float n, out float cell )
{
    vec3 g = ( vec3( -p.x, p.yz ) + 0.5 ) * n, id = clamp( floor( g ), 0.0, n - 1.0 ); // the files are mirrored in x
    cell = id.x + n * ( id.y + n * id.z );
    vec3 q = g - id - 0.5;
    return vec3( -q.x, q.yz );
}

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float cell;
    w = q = piece( attrA.xyz, 2.0, cell ) * 262.0;
    cell = floor( cell + 0.5 );
    vWire = -1.0;
    if ( cell < 0.5 )
    {
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    else
    {
        float who = 7.0 * float( gl_InstanceID ) + cell - 1.0, wire = mod( who, 12.0 ), slot = floor( who / 12.0 );
        float many = wire < 7.5 ? 5.0 : 4.0;
        vec3  d = dice( wire + 2.5 );
        // A whole wire opens and closes and wanders; two houses never come closer than fifteen.
        float gap = 15.0 + 5.0 * audioSwell + 9.0 * ( 0.5 + 0.5 * sin( ( 0.05 + 0.03 * d.x ) * t + 6.2831853 * d.y ) );
        float room = max( 96.0 - 0.5 * ( many - 1.0 ) * gap - 7.0, 0.0 );
        float x = ( slot - 0.5 * ( many - 1.0 ) ) * gap
                  + min( room, 40.0 ) * sin( ( 0.040 + 0.022 * d.z ) * t + 6.2831853 * d.x );
        w += vec3( x, ( wire - 5.5 ) * 15.0, 0.0 );
        vWire = wire;
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( 150.0, 46.0 - 0.05 * t, -96.0 );
        look = normalize( vec3( -1.0, -0.30, 0.66 ) );
        up = vec3( 0.05, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -58.0 + 0.10 * t, -16.0, -44.0 );
        look = normalize( vec3( 0.90, 0.16, 0.72 ) );
    }
    else
    {
        eye = vec3( -64.0 + 0.08 * t, 22.0, -168.0 );
        look = normalize( vec3( 0.38, -0.12, 1.0 ) );
        up = vec3( -0.06, 1.0, 0.0 );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
