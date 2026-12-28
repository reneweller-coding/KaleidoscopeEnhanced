#version 330 core
/*****************************************************************************\
 *                              OneSidedLand.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of OneSidedLand.frag: the band turning, the camera, once upon it and once far from it (see there).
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

/**  A place over the band of the model (Tools/shipyard/grand.py, band): the same circle, the same three half turns.
 *
 * @param u     How far along the band, radians. (in)
 * @param h     How high over its middle plane, tens of metres. (in)
 * @param side  How far from its middle line, tens of metres. (in)
 *
 * @return
 *   The place in the scene; the file is mirrored in x.
 **/
vec3 over( float u, float h, float side )
{
    vec3 p = vec3( 365.0 * cos( u ), 52.0 * sin( 2.0 * u + 0.6 ), 305.0 * sin( u ) );
    vec3 d = normalize( vec3( -365.0 * sin( u ), 104.0 * cos( 2.0 * u + 0.6 ), 305.0 * cos( u ) ) );
    vec3 o = p * vec3( 1.0, 0.0, 1.0 );
    o = normalize( o - d * dot( o, d ) );
    vec3  s = cross( d, o );
    float a = 1.5 * u + 0.35;
    p += ( o * cos( a ) + s * sin( a ) ) * side + ( s * cos( a ) - o * sin( a ) ) * h;
    return vec3( -p.x, p.yz );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    w = q = q * 920.0;
    float a = viewP > 0.5 && viewP < 1.5 ? 0.0 : 0.011 * t;
    w = turnAbout( w, up, a );
    n = turnAbout( n, up, a );
    if ( viewP > 1.5 )
    {
        eye = vec3( -40.0, 190.0 - 0.3 * t, -760.0 );
        look = normalize( vec3( 0.06, -0.24, 1.0 ) );
        up = vec3( 0.5, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        // Above the lawn at the band's own height, along with it; the place is worked out in the yard (grand.py, band).
        float u = 2.35 + 0.0032 * t;
        eye = over( u, 62.0, 22.0 );
        vec3 to = over( u + 0.26, 34.0, -6.0 );
        look = normalize( to - eye );
        up = normalize( over( u, 60.0, 0.0 ) - over( u, 40.0, 0.0 ) );
    }
    else
    {
        eye = vec3( 250.0 - 0.3 * t, 430.0, -640.0 );
        look = normalize( vec3( -0.28, -0.60, 1.0 ) );
        up = vec3( 0.16, 1.0, 0.0 );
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
