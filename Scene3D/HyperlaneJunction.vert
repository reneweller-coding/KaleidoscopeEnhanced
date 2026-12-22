#version 330 core
/*****************************************************************************\
 *                           HyperlaneJunction.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of HyperlaneJunction.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.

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

/**  A place on one of the four lanes.
 *
 * @param r  The lane, 0..3. (in)
 * @param u  How far along it, 0..1. (in)
 *
 * @return
 *   The place (world).
 **/
vec3 lane( float r, float u )
{
    float a = 0.55 + 1.62 * r, b = a + 2.35 + 0.25 * r, h = 17.0 * ( r - 1.5 );
    vec3  p0 = vec3( 250.0 * cos( a ), h + 26.0 * sin( 2.0 * r ), 250.0 * sin( a ) );
    vec3  p1 = vec3( 250.0 * cos( b ), h - 22.0 * cos( 1.7 * r ), 250.0 * sin( b ) );
    vec3  c = vec3( -26.0 * cos( 0.5 * ( a + b ) ), h, -26.0 * sin( 0.5 * ( a + b ) ) );
    return mix( mix( p0, c, u ), mix( c, p1, u ), u );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    bool  second = gl_VertexID >= meshVertexCount;
    vec3  w, local = q, up = vec3( 0.0, 1.0, 0.0 );
    bool  here = true;
    if ( second ) // the relay in the middle, turning
    {
        here = gl_InstanceID == 0;
        n = turnAbout( attrB.xyz, up, 0.05 * time );
        w = turnAbout( attrA.xyz, up, 0.05 * time ) * 46.0;
        local = attrA.xyz;
    }
    else // a ship: on lane id mod 4, to the right of its thread
    {
        float id = float( gl_InstanceID ), r = mod( id, 4.0 ), k = floor( id * 0.25 ),
              per = max( ceil( float( meshInstances ) * 0.25 ), 1.0 );
        float back = mod( k, 2.0 ) < 0.5 ? 0.0 : 1.0; // every second one goes the other way
        float u = fract( ( k + 0.35 * fract( 0.618 * id ) ) / per + ( 0.0105 + 0.0022 * r ) * time );
        float s = back > 0.5 ? 1.0 - u : u;
        vec3  at = lane( r, s ),
              ahead = normalize( lane( r, s + 0.004 ) - lane( r, s - 0.004 ) ) * ( back > 0.5 ? -1.0 : 1.0 );
        vec3  side = normalize( cross( up, ahead ) ), top = cross( ahead, side );
        float grow = smoothstep( 0.0, 0.045, u ) * smoothstep( 1.0, 0.955, u ),
              len = 9.5 * ( 0.75 + 0.6 * fract( 0.381 * id ) );
        float drawn = 1.0 + 9.0 * ( 1.0 - smoothstep( 0.0, 0.07, u ) ) + 9.0 * smoothstep( 0.93, 1.0, u ); // coming out
                                                                                                           // of jump,
                                                                                                           // going in
        w = at + side * 6.0 + ( side * q.x + top * q.y ) * len * grow + ahead * q.z * len * grow * drawn;
        n = side * n.x + top * n.y + ahead * n.z;
        local += id;
    }
    float o = 0.35 + 0.013 * sceneTime + 0.12 * sin( 0.025 * time );
    vec3  eye = viewP > 0.5 ? vec3( 96.0 * cos( o + 1.9 ), 16.0 + 3.0 * sin( 0.04 * time ), 96.0 * sin( o + 1.9 ) )
                            : vec3( -96.0 * cos( o ), 50.0, -96.0 * sin( o ) );
    vec3  look = normalize( vec3( 0.0, viewP > 0.5 ? 1.0 : -4.0, 0.0 ) - eye );
    vEye = eye;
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
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
