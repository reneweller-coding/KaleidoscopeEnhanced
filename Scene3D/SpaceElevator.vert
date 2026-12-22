#version 330 core
/*****************************************************************************\
 *                             SpaceElevator.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SpaceElevator.frag: the camera's path and where the craft stand (see there).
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
    float drift = 52.0 * sceneTime / ( sceneTime + 48.0 ); // the camera's way along the tower, ever slower
    if ( cell < 0.5 )                                      // a section
    {
        w.y = reach( m.y + Joint * ( id - mid ) );
        local.y += 400.0 * id;
    }
    else if ( cell < 1.5 ) // the collar: one near by, one far above, one far below
    {
        here = gl_InstanceID < 3;
        w.y = reach( m.y + ( id < 0.5 ? 60.0 : id < 1.5 ? -330.0
                                                        : 520.0 ) );
        local.y += 700.0 * id;
    }
    else // the cars, on four rails, up on two and down on two
    {
        bool  can = cell > 2.5;
        float lane = mod( id, 4.0 );
        here = gl_InstanceID < 20 && can == ( mod( floor( id * 0.25 ) + lane, 2.0 ) > 0.5 ) && cell < 3.5;
        float way = mod( lane, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float y = mod( 197.0 * floor( id * 0.25 ) + 61.0 * lane + way * ( 9.0 + 1.1 * lane ) * time, 985.0 ) - 492.0;
        float a = 1.5707963 * lane;
        w.x += 2.2;
        w = turnAbout( w, vec3( 0.0, 1.0, 0.0 ), a );
        n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
        w.y = reach( w.y + y );
        local.y += 900.0 * id;
    }
    float o = ( viewP > 1.5 ? 0.022 : viewP > 0.5 ? 0.014
                                                  : 0.034 )
                  * sceneTime
              + 0.10 * sin( 0.03 * time );
    vec3  eye, look, up;
    if ( viewP > 1.5 ) // the collar from a little above, the world's edge under it
    {
        eye = 47.0 * vec3( -cos( 0.25 + o ), 0.0, -sin( 0.25 + o ) ) + vec3( 0.0, 80.0 - 0.45 * drift, 0.0 );
        look = normalize( vec3( 2.0, 57.0 - 0.3 * drift, -5.0 ) - eye );
        up = normalize( vec3( 0.16, 1.0, 0.05 ) );
    }
    else if ( viewP > 0.5 ) // up: the tower runs to its station and beyond
    {
        float a = 3.0 + o; // on the tower's sunny side
        eye = vec3( 12.0 * cos( a ), -8.0 + drift, -12.0 * sin( a ) );
        look = normalize( vec3( 3.0 * sin( a ), 62.0, 3.0 * cos( a ) ) - eye );
        up = normalize( vec3( -cos( a - 0.7 ), 0.25, sin( a - 0.7 ) ) );
    }
    else // down: past the frames to the world
    {
        eye = vec3( 11.0 * cos( 2.2 + o ), 24.0 - drift, 11.0 * sin( 2.2 + o ) );
        look = normalize( vec3( 5.0 * cos( 2.2 + o ), -30.0 - drift, 5.0 * sin( 2.2 + o ) )
                          + 3.0 * vec3( sin( 2.2 + o ), 0.0, -cos( 2.2 + o ) ) - eye );
        up = normalize( vec3( -0.65 * cos( 2.2 + o ), 0.75, -0.65 * sin( 2.2 + o ) )
                        + 0.35 * vec3( sin( 2.2 + o ), 0.0, -cos( 2.2 + o ) ) );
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
