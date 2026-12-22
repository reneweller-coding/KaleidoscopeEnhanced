#version 330 core
/*****************************************************************************\
 *                              MedusaShoal.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of MedusaShoal.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float sizeP; ///< Size of the craft, 1 = as staged.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vId;     ///< Which of the shoal this is.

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
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = !second || gl_InstanceID == 0;
    float id = float( gl_InstanceID ), t = sceneTime;
    vec3  h = dice( id + 2.9 ), g = dice( id + 57.3 );
    vec3  eye, look, up = vec3( 0.0, 1.0, 0.0 ), w, n, local;
    float p = sceneProgress - 0.5 + 0.0008 * t;
    if ( viewP > 1.5 )
    {
        eye = vec3( 34.0 - 26.0 * p, 7.0 + 12.0 * p, -52.0 - 8.0 * p );
        look = normalize( vec3( 1.0, 5.0 + 6.0 * p, 20.0 ) - eye );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 14.0 * p, -52.0, 2.0 + 16.0 * p );
        look = normalize( vec3( 0.22 * sin( 0.05 * time ), 1.0, 0.50 + 0.10 * sin( 0.041 * time ) ) );
        up = normalize( vec3( 0.1, 0.0, -1.0 ) );
    }
    else
    {
        eye = vec3( 46.0 * p, 8.0 * p, -30.0 );
        look = normalize( vec3( 0.20 - 0.30 * p, 0.05, 1.0 ) );
    }
    if ( second )
    {
        float yaw = 0.9 + 0.006 * t;
        n = turnAbout( n2, vec3( 0.0, 1.0, 0.0 ), yaw );
        w = turnAbout( q2 * 9.0, vec3( 0.0, 1.0, 0.0 ), yaw )
            + ( viewP > 1.5   ? vec3( -9.0, -6.0, -6.0 )
                : viewP > 0.5 ? vec3( -10.0, 14.0, 14.0 )
                              : vec3( 17.0, -7.0, 34.0 ) );
        local = q2;
    }
    else
    {
        // One stroke: quick to press, slow to fill; the hem leads, the arms and threads come after.
        vec3 q = attrA.xyz;
        q.z -= 0.300; // the hem at 0, the bell above it (the file's middle lies lower)
        float hem = q.z > 0.0 ? 1.0 - smoothstep( 0.0, 0.17, q.z ) : 1.0, down = max( -q.z, 0.0 );
        float beat = ( 0.52 + 0.24 * h.x ) * time + 6.2831853 * h.y;
        float s = sin( beat - 5.0 * down ), press = 0.5 + 0.5 * s + 0.16 * sin( 2.0 * ( beat - 5.0 * down ) );
        float wide = 1.0 - 0.26 * press * hem * ( 1.0 - smoothstep( 0.0, 0.5, down ) * 0.6 );
        q.xy *= wide;
        q.z = q.z > 0.0 ? q.z * ( 1.0 + 0.16 * press ) : q.z * ( 1.0 + 0.06 * s );
        q.xy += 0.055 * smoothstep( 0.02, 0.5, down )
                * vec2( sin( 0.43 * time + 7.0 * down + 6.28 * h.z ), cos( 0.37 * time + 6.0 * down + 6.28 * h.x ) );
        q.xy += 0.012 * smoothstep( 0.0, 0.2, down )
                * vec2( sin( 0.8 * time + 19.0 * down + 31.0 * attrA.y ),
                        cos( 0.7 * time + 17.0 * down + 29.0 * attrA.x ) );
        q.z += 0.010 * s;
        // It rises along an axis that leans; the shoal goes on for ever: who has left at the top comes in again below.
        vec3 axis = normalize(
            vec3( 0.55 * ( g.x - 0.5 ) + 0.10 * sin( 0.07 * time + 6.28 * h.x ), 1.0, 0.55 * ( g.y - 0.5 ) ) );
        vec3  side = normalize( cross( axis, vec3( 0.0, 0.0, 1.0 ) ) ), front = cross( side, axis );
        float len = 62.0 * ( sizeP > 0.01 ? sizeP : 1.0 ) * ( 0.62 + 0.70 * g.z * g.z );
        float deep = id < 0.5 ? 20.0 : 18.0 + 300.0 * ( id + h.z ) / float( meshInstances );
        float range = 135.0 + 1.25 * deep;
        vec3  at = vec3( ( h.x - 0.5 ) * range * 1.6, mod( h.y * range + ( 1.3 + 1.1 * g.x ) * t, range ) - 0.5 * range,
                         deep );
        if ( id < 0.5 ) // the greatest stays with the camera
        {
            len *= 1.25;
            at = vec3( -6.0, 6.0 + 1.5 * sin( 0.09 * time ), 20.0 );
        }
        else if ( abs( at.x ) < 34.0 && deep < 90.0 )
            at.x += at.x < 0.0 ? -34.0 : 34.0;
        w = at + ( side * q.x + front * q.y + axis * q.z ) * len;
        n = side * attrB.x + front * attrB.y + axis * attrB.z;
        local = vec3( attrA.xy, attrA.z - 0.300 );
    }
    vId = id;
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
