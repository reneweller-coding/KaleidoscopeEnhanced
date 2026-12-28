#version 330 core
/*****************************************************************************\
 *                              TreeShip.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TreeShip.frag: the ship with its tree under way, the crown stirring, the camera (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    w = q = q * 1560.0;
    // The crown stirs: one wave far longer than a bough.
    float high = smoothstep( -60.0, 640.0, w.y );
    w.xz += 7.0 * high
            * vec2( sin( 0.20 * t + 0.006 * w.y + 0.004 * w.x ), cos( 0.17 * t + 0.005 * w.y + 0.004 * w.z ) );
    w = turnAbout( w, up, 0.010 * t + ( viewP > 1.5 ? 2.8 : viewP > 0.5 ? 1.6
                                                                        : 0.0 ) );
    n = turnAbout( n, up, 0.010 * t + ( viewP > 1.5 ? 2.8 : viewP > 0.5 ? 1.6
                                                                        : 0.0 ) );
    if ( viewP > 1.5 )
    {
        eye = vec3( 520.0, 340.0 - 0.4 * t, -1160.0 );
        look = normalize( vec3( -0.40, -0.20, 1.0 ) );
        up = vec3( 0.08, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 220.0, -270.0 + 0.4 * t, -420.0 );
        look = normalize( vec3( -0.40, 0.62, 1.0 ) );
        up = vec3( 0.05, 1.0, 0.0 );
    }
    else
    {
        eye = vec3( -300.0 + 0.4 * t, -430.0, -800.0 );
        look = normalize( vec3( 0.26, 0.52, 1.0 ) );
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
    vLocal = q;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
