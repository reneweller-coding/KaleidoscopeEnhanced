#version 330 core
/*****************************************************************************\
 *                              SupplyFall.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SupplyFall.frag: the camera's path and where the craft stand (see there).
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
out float vId;     ///< Which canopy this is.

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
    float t = sceneTime, p = sceneProgress - 0.5, id = float( gl_InstanceID );
    vec3  h = dice( id + 7.7 ), g = dice( id + 43.1 ), n, w, local, eye = vec3( 0.0 ), up = vec3( 0.0, 1.0, 0.0 );
    float tip = viewP > 1.5 ? 0.55 : viewP > 0.5 ? -0.62
                                                 : -0.03;
    vec3  look = normalize( vec3( 0.14 * sin( 0.037 * time ) + 0.10 * p, tip + 0.04 * sin( 0.031 * time ), 1.0 ) );
    if ( second ) // the freighter, far above, on its way
    {
        n = vec3( n2.z, n2.y, -n2.x );
        w = vec3( q2.z, q2.y, -q2.x ) * 210.0 + vec3( -150.0 + 26.0 * p + 0.35 * t, 255.0, 500.0 );
        local = q2;
        if ( viewP > 1.5 )
            w = vec3( q2.z, q2.y, -q2.x ) * 210.0 + vec3( -90.0 + 60.0 * p + 0.35 * t, 330.0, 420.0 );
    }
    else
    {
        float swing = 0.13 * sin( ( 0.42 + 0.2 * g.x ) * time + 6.28 * h.x ),
              roll = 0.11 * sin( ( 0.36 + 0.2 * g.y ) * time + 6.28 * h.y );
        float a = 6.28 * g.z + 0.05 * ( h.x - 0.5 ) * time;
        vec3  q = attrA.xyz - vec3( 0.0, 0.28, 0.0 ); // it swings about the middle of its cloth
        q = turnAbout( turnAbout( turnAbout( q, up, a ), vec3( 1.0, 0.0, 0.0 ), swing ), vec3( 0.0, 0.0, 1.0 ), roll );
        n = turnAbout( turnAbout( turnAbout( attrB.xyz, up, a ), vec3( 1.0, 0.0, 0.0 ), swing ), vec3( 0.0, 0.0, 1.0 ),
                       roll );
        float deep = 30.0 + 420.0 * pow( ( id + 0.6 * h.z ) / float( meshInstances ), 1.45 ),
              range = 60.0 + 1.35 * deep;
        vec3  at = vec3( ( h.x - 0.5 ) * range * 1.9 + 2.0 * sin( 0.05 * time + 6.28 * g.x ),
                         mod( h.y * range + ( g.y - 0.5 ) * 3.4 * t, range ) - 0.5 * range, deep );
        if ( id < 0.5 )
            at = vec3( -11.0 + 14.0 * p, 7.0 - 3.0 * p + 1.0 * sin( 0.06 * time ), 38.0 );
        else if ( abs( ( h.x - 0.5 ) * range * 1.9 + 6.0 ) < 34.0 && deep < 110.0 ) // by where it belongs, not where it
                                                                                    // swings: no step
            at.x += h.x < 0.36 ? -34.0 : 34.0;
        if ( viewP > 1.5 )
            at = vec3( at.x, at.y * 0.876 + at.z * 0.482, at.z * 0.876 - at.y * 0.482 );
        else if ( viewP > 0.5 )
            at = vec3( at.x, at.y * 0.850 - at.z * 0.527, at.z * 0.850 + at.y * 0.527 );
        w = at + q * 36.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
        local = attrA.xyz;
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
