#version 330 core
/*****************************************************************************\
 *                            AuroraCrossing.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of AuroraCrossing.frag: the camera's path and where the craft stand (see there).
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
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.

uniform float sizeP; ///< Size of the craft, 1 = as staged.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    float t = sceneTime, p = sceneProgress - 0.5, len = 13.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    float bank = 0.10 * sin( 0.13 * time );
    vec3  local = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vec3  w = turnAbout( q, vec3( 0.0, 0.0, 1.0 ), bank ) * len;
    n = turnAbout( n, vec3( 0.0, 0.0, 1.0 ), bank );
    // The camera hangs at the world's origin of the march; the ship keeps its place before it.
    if ( viewP > 1.5 )
    {
        eye = vec3( 0.0 );
        look = normalize( vec3( 0.10 * sin( 0.04 * time ), -0.55, 1.0 ) );
        w += vec3( 3.5 - 6.0 * p, -13.0, 21.0 + 4.0 * p );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 0.0 );
        look = normalize( vec3( 0.80 + 0.08 * sin( 0.04 * time ), -0.05, 0.75 ) );
        w += vec3( 15.0 + 2.0 * p, -2.4, 12.0 + 6.0 * p );
    }
    else
    {
        eye = vec3( 0.0 );
        look = normalize( vec3( 0.13 * sin( 0.04 * time ), -0.05, 1.0 ) );
        w += vec3( 4.0 * sin( 0.05 * time + 0.6 ), -3.6 + 0.8 * sin( 0.07 * time ), 22.0 + 6.0 * p );
    }
    up = normalize( vec3( 0.05 * sin( 0.05 * time ), 1.0, 0.0 ) );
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
    vPart = sky ? 0.0 : 1.0;
}
