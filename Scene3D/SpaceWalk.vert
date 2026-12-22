#version 330 core
/*****************************************************************************\
 *                               SpaceWalk.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SpaceWalk.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.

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

/**  Where the eight are at work, metres in the site's own frame.
 *
 * @param i    Which of them. (in)
 * @param yaw  Which way they face, radians round the vertical from +z to +x. (out)
 * @param tip  How far they lean forwards, radians. (out)
 *
 * @return
 *   The place.
 **/
vec3 post( int i, out float yaw, out float tip )
{
    vec4  at[8] = vec4[8]( vec4( -7.0, 10.6, 24.0, 1.4 ), vec4( 9.0, 8.2, 5.0, 0.35 ), vec4( 0.2, 4.7, 1.2, 0.0 ),
                           vec4( -1.2, 11.4, 26.6, 4.3 ), vec4( -17.6, 3.4, 23.0, 4.6 ), vec4( 1.9, 4.3, -19.0, 4.4 ),
                           vec4( 15.0, 3.6, 27.0, 3.6 ), vec4( 3.2, 10.4, -5.0, 2.2 ) );
    float lean[8] = float[8]( 0.15, -0.25, 0.75, 0.10, 0.55, 0.45, 0.60, 0.20 );
    yaw = at[i].w;
    tip = lean[i];
    return at[i].xyz;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    bool  second = gl_VertexID >= meshVertexCount, here = second || gl_InstanceID == 0;
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  n = attrB.xyz, local = attrA.xyz, w = attrA.xyz * 60.0, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // over the wing, the girder running away
    {
        eye = vec3( -15.0 + 9.0 * p, 13.0 - 3.0 * p, 41.0 - 9.0 * p );
        look = normalize( vec3( 0.5, 5.0, 2.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // near the one who has let go
    {
        float a = 0.62 - 0.024 * t;
        eye = vec3( 9.0, 8.4, 5.0 ) + vec3( 3.3 * sin( a ), 0.7 + 0.7 * p, 3.3 * cos( a ) );
        look = normalize( vec3( 8.3, 8.2, 4.4 ) - eye );
        up = normalize( vec3( 0.10, 1.0, 0.05 ) );
    }
    else // the site
    {
        float a = 0.55 + 0.024 * t;
        eye = vec3( 0.0, 6.0, 8.0 ) + vec3( 40.0 * sin( a ), 27.0 + 8.0 * p, 40.0 * cos( a ) ) * ( 1.0 - 0.28 * p );
        look = normalize( vec3( 0.0, 5.0, 9.0 ) - eye );
        up = normalize( vec3( 0.12, 1.0, 0.0 ) );
    }
    if ( second )
    {
        float cell, yaw, tip;
        vec3  q = piece( attrA.xyz, 2.0, cell ) * 3.0;
        vec3  h = dice( cell + 8.0 * float( gl_InstanceID % meshInstances ) + 1.9 );
        vec3  at = post( int( cell + 0.5 ), yaw, tip );
        float loose = cell > 0.5 && cell < 1.5 ? 1.0 : 0.35;
        if ( gl_InstanceID > 0 ) // the second shift, further out along the girder and the wing
        {
            at = vec3( -at.x * 1.25, at.y * ( h.x > 0.5 ? 1.0 : 1.35 ), at.z - 30.0 + 18.0 * h.y );
            yaw += 3.14 * h.z;
        }
        at += loose
              * vec3( 0.40 * sin( 0.17 * time + 6.28 * h.x ), 0.30 * sin( 0.21 * time + 6.28 * h.y ),
                      0.35 * sin( 0.14 * time + 6.28 * h.z ) );
        yaw += loose * 0.45 * sin( 0.11 * time + 6.28 * h.y );
        tip += loose * 0.22 * sin( 0.13 * time + 6.28 * h.z );
        n = attrB.xyz;
        q = turnAbout( turnAbout( q, vec3( 1.0, 0.0, 0.0 ), tip ), vec3( 0.0, 1.0, 0.0 ), yaw );
        n = turnAbout( turnAbout( n, vec3( 1.0, 0.0, 0.0 ), tip ), vec3( 0.0, 1.0, 0.0 ), yaw );
        w = at + q;
        local = attrA.xyz;
    }
    if ( !here )
        w = eye - look * 50.0;
    vEye = eye;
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
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
