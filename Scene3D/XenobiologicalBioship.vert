#version 330 core
/*****************************************************************************\
 *                         XenobiologicalBioship.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of XenobiologicalBioship.frag: the camera's path and where the craft stand (see there).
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
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float sizeP;  ///< Size of the craft, 1 = as staged.
uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float coilP;  ///< 0 the long swimmer, 1 the coiled shell.
uniform float guestP; ///< 1: a freighter of ours stands before it (the second model).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount;
    vec3  q = attrA.xyz, n = attrB.xyz, local = attrA.xyz;
    float t = sceneTime;
    if ( second )
    {
        n = n2;
        local = q2;
    }
    else if ( coilP > 0.5 ) // the arms grope about, the shell rocks a little
    {
        float k = smoothstep( 0.12, 0.50, q.z );
        q.xy += 0.030 * k
                * vec2( sin( 0.55 * time + 9.0 * q.y + 5.0 * q.z ), cos( 0.47 * time + 8.0 * q.x - 6.0 * q.z ) );
        q = turnAbout( q, vec3( 1.0, 0.0, 0.0 ), 0.10 * sin( 0.21 * time ) );
        n = turnAbout( n, vec3( 1.0, 0.0, 0.0 ), 0.10 * sin( 0.21 * time ) );
    }
    else // a wave runs down the body, the wings follow it
    {
        float tail = 1.0 - smoothstep( -0.42, 0.12, q.z ), wing = smoothstep( 0.09, 0.36, abs( q.x ) );
        q.x += 0.022 * tail * sin( 0.62 * time + 8.0 * q.z );
        q.y += 0.030 * tail * sin( 0.50 * time + 6.5 * q.z );
        q.y += 0.085 * wing * sin( 0.55 * time - 3.2 * abs( q.x ) + 3.0 * q.z );
    }
    float len = 62.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    vec3  w = q * len, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float p = sceneProgress - 0.5 + 0.0006 * t;
    if ( viewP > 1.5 ) // before it: petals or arms open towards us
    {
        eye = len * vec3( 0.50 - 0.16 * p, 0.14 + 0.05 * p, 0.94 - 0.16 * p );
        look = normalize( len * vec3( 0.02, coilP > 0.5 ? -0.02 : 0.0, 0.08 ) - eye );
        up = normalize( vec3( 0.12, 1.0, 0.0 ) );
    }
    else if ( viewP > 0.5 ) // close along the flank
    {
        eye = coilP > 0.5 ? len * vec3( 0.62, 0.10 + 0.20 * p, -0.24 + 0.30 * p )
                          : len * vec3( 0.30, 0.17, 0.36 - 0.44 * p );
        look = normalize( len * ( coilP > 0.5 ? vec3( 0.0, 0.05, 0.05 ) : vec3( -0.02, 0.0, 0.12 - 0.44 * p ) ) - eye );
        up = normalize( vec3( -0.16, 1.0, 0.0 ) );
    }
    else // it passes: seen from its own height, going by
    {
        eye = len * vec3( coilP > 0.5 ? 0.92 : 0.72, 0.20 - 0.10 * p, 0.36 - 0.50 * p );
        look = normalize( len * vec3( 0.0, 0.0, ( guestP > 0.5 ? 0.12 : 0.02 ) - 0.10 * p ) - eye );
        up = normalize( vec3( 0.08, 1.0, 0.0 ) );
    }
    if ( second )
    {
        float yaw = 2.7 + 0.004 * t; // the freighter: a finger long beside it
        vec3  s = turnAbout( q2 * 5.0, vec3( 0.0, 1.0, 0.0 ), yaw );
        n = turnAbout( n2, vec3( 0.0, 1.0, 0.0 ), yaw );
        w = s + len * vec3( 0.20 - 0.03 * p, coilP > 0.5 ? 0.36 : 0.13, 0.66 );
        if ( guestP < 0.5 )
            w = eye - look * 50.0;
    }
    if ( sky )
    {
        w = eye + attrA.xyz;
        ;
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
