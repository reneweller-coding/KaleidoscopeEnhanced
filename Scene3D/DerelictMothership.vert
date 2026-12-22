#version 330 core
/*****************************************************************************\
 *                          DerelictMothership.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DerelictMothership.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.

uniform float sizeP;  ///< Size of the craft, 1 = as staged.
uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float breakP; ///< Where along the hull it broke, -0.4 .. 0.4 ship lengths.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vBreach; ///< Distance along the hull from the breach, ship lengths (+ forward of it).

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

/**  Jagged edge of the breach.
 *
 * @param q  Position in the ship's frame. (in)
 *
 * @return
 *   How far the breach lies forward of its middle there, in ship lengths.
 **/
float tear( vec3 q )
{
    float a = atan( q.y, q.x );
    return 0.022 * sin( 3.0 * a + 1.0 ) + 0.014 * sin( 7.0 * a + 2.6 ) + 0.009 * sin( 17.0 * a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    float len = 112.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    vec3  local = q;
    float edge = breakP + tear( q ), fore = step( edge, q.z );
    vBreach = q.z - edge;
    // Each half turns about its own middle; the fore part has drifted off.
    vec3  mid = vec3( 0.0, 0.0, 0.5 * ( breakP + ( fore > 0.5 ? 0.5 : -0.5 ) ) );
    vec3  axis = fore > 0.5 ? normalize( vec3( 0.35, 1.0, 0.25 ) ) : normalize( vec3( 1.0, 0.25, -0.30 ) );
    float a = fore > 0.5 ? 0.42 + 0.0190 * sceneTime : -0.13 - 0.0140 * sceneTime;
    vec3  p = turnAbout( q - mid, axis, a ) + mid;
    n = turnAbout( n, axis, a );
    p += fore > 0.5 ? vec3( 0.045, 0.035, 0.10 + 0.0011 * sceneTime ) : vec3( -0.02, -0.02, -0.03 );
    vec3 w = p.zyx * vec3( 1.0, 1.0, -1.0 ) * len; // broadside on: the bow to the right
    n = n.zyx * vec3( 1.0, 1.0, -1.0 );
    // The camera goes along the wreck: from the engines past the breach to the bow, or in over the stern.
    float s = sceneProgress, x = -46.0 + 88.0 * s + 0.12 * sceneTime;
    vec3  eye = viewP > 0.5 ? vec3( -84.0 + 34.0 * s + 0.10 * sceneTime, 12.0 + 14.0 * s, -30.0 - 26.0 * s )
                            : vec3( x, 13.0 - 8.0 * s, -62.0 - 10.0 * s );
    vec3  up = normalize( vec3( -0.12, 1.0, 0.0 ) );
    vec3  look = normalize( ( viewP > 0.5 ? vec3( 18.0 - 6.0 * s, 1.0, 2.0 ) : vec3( 0.42 * x + 2.0, -4.0, 0.0 ) )
                            - eye );
    if ( sky )
    {
        w = eye + attrA.xyz;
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
