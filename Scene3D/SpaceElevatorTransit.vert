#version 330 core
/*****************************************************************************\
 *                         SpaceElevatorTransit.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SpaceElevatorTransit.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float dirP;  ///< Which way the car goes: 1 up, -1 down.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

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

/**  Turns a vector about an axis.
 *
 * @param v  The vector. (in)
 * @param k  The axis (unit). (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 turnAbout( vec3 v, vec3 k, float a )
{
    float c = cos( a ), s = sin( a );
    return v * c + cross( k, v ) * s + k * dot( k, v ) * ( 1.0 - c );
}

const float Joint = 40.0; ///< Length of one section of the tower in world units (a unit is ten metres).

/**  How far up a place on the tower is drawn: true to scale near by, drawn out beyond, so that some dozens of
 * sections reach the ground.
 *
 * @param y  Height in units from the camera's part of the tower. (in)
 *
 * @return
 *   The height it is drawn at.
 **/
float reach( float y )
{
    float far = max( abs( y ) - 420.0, 0.0 );
    return y + sign( y ) * far * far * 0.022;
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float cell, id = float( gl_InstanceID ), mid = 0.5 * float( meshInstances );
    vec3  m = piece( attrA.xyz, 2.0, cell ) * 48.0, n = attrB.xyz, w = m, local = m * 10.0;
    bool  here = true;
    float go = dirP >= 0.0 ? 1.0 : -1.0, gone = go * 3.0 * sceneTime; // units the car has climbed
    if ( cell < 0.5 ) // a section; one that has fallen behind is set on ahead
    {
        float n0 = floor( gone / Joint );
        w.y = reach( m.y + Joint * ( id - mid ) - ( gone - Joint * n0 ) );
        local.y += 400.0 * ( id + n0 );
    }
    else if ( cell < 1.5 ) // the collar, met once on the way and seen from afar
    {
        here = gl_InstanceID < 2;
        w.y = reach( m.y + go * ( id < 0.5 ? 64.0 : 330.0 ) - gone );
        local.y += 700.0 * id;
    }
    else
    {
        bool  can = cell > 2.5;
        float lane = mod( id, 4.0 ), y = 0.0;
        here = gl_InstanceID < 16 && cell < 3.5 && can == ( id > 0.5 && mod( floor( id * 0.25 ) + lane, 2.0 ) > 0.5 );
        if ( gl_InstanceID > 0 ) // the others: two rails up, two down
        {
            float way = mod( lane, 2.0 ) < 0.5 ? go : -go;
            y = mod( 233.0 * floor( id * 0.25 ) + 71.0 * lane + ( way * ( lane < 0.5 ? 3.0 : 4.4 ) - go * 3.0 ) * time
                         + 480.0,
                     960.0 )
                - 480.0;
            y += lane < 0.5 ? sign( y + 0.001 ) * 30.0 : 0.0; // never nearer than thirty units on the car's own rail
        }
        float a = 1.5707963 * lane;
        w.x += 2.2;
        w = turnAbout( w, vec3( 0.0, 1.0, 0.0 ), a );
        n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
        w.y = reach( w.y + y );
        local.y += 900.0 * id;
    }
    float o = 0.30 * sin( 0.045 * time ), h = 0.5 * sin( 0.037 * time );
    vec3  eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // from under it, up the tower
    {
        eye = vec3( 6.6 + 0.5 * h, -5.2 + 0.4 * h, -4.4 - o );
        look = normalize( vec3( 2.2, 4.6, 0.2 ) - eye );
        up = normalize( vec3( 0.55, 1.0, -0.25 ) );
    }
    else if ( viewP > 0.5 ) // from above it, down the tower
    {
        eye = vec3( 7.4 + 0.5 * h, 6.6 + 0.4 * h, -5.0 - o );
        look = normalize( vec3( 2.9, -3.2, 0.4 ) - eye );
        up = normalize( vec3( -0.40, 1.0, 0.20 ) );
    }
    else // beside it, the horizon behind
    {
        eye = vec3( 9.1, 2.1 + h, -7.1 - o );
        look = normalize( vec3( 0.4, -0.7 + 0.4 * h, 1.0 ) - eye );
        up = normalize( vec3( 0.06, 1.0, 0.0 ) );
    }
    if ( !here )
        w = eye - look * 50.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0.0 : 1.0;
}
