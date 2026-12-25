#version 330 core
/*****************************************************************************\
 *                          KaleidoShipChamber.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of KaleidoShipChamber.frag: the craft in the chamber and its images in the two mirrors (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the model; behind them stands the sky shell.
uniform int   meshInstances;    ///< Number of images: twice the number of petals (the entry's instances).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.

uniform float sizeP;  ///< Size of the craft, 1 = as staged.
uniform float poseP;  ///< How the craft lies in the chamber at first, 0..1.
uniform float placeP; ///< Where in the chamber it turns, 0..1.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal in the chamber; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position in the chamber, relative to the eye.
out vec3       vLocal;  ///< Position in the craft's own frame, its longest side 1.
out vec3       vCut;    ///< How far inside the two mirrors (xy), times z.
flat out float vImage;  ///< How many reflections made this image; -1 the sky.

/**  Turns the plane by an angle.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, s, -s, c );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= meshVertexCount;
    float aspect = projM[1][1] / projM[0][0], n = max( 0.5 * float( meshInstances ), 1.0 ), wedge = 3.14159265 / n;
    vec3  w = attrA.xyz, m = vec3( 0.0 ), q = vec3( 0.0 );
    if ( !sky )
    {
        float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
        q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit;
        m = meshOrient * attrB.xyz;
        // it rolls about its own length, yaws, and turns in the picture: constant speeds, nothing on the music
        float roll = 6.2831853 * poseP + 0.050 * sceneTime, yaw = 0.7 + 9.0 * poseP + 0.041 * sceneTime,
              spin = 21.0 * poseP - 0.033 * sceneTime;
        mat3  a = mat3( cos( roll ), sin( roll ), 0.0, -sin( roll ), cos( roll ), 0.0, 0.0, 0.0, 1.0 );
        mat3  b = mat3( cos( yaw ), 0.0, -sin( yaw ), 0.0, 1.0, 0.0, sin( yaw ), 0.0, cos( yaw ) );
        mat3  c = mat3( cos( spin ), sin( spin ), 0.0, -sin( spin ), cos( spin ), 0.0, 0.0, 0.0, 1.0 );
        a = c * b * a;
        w = a * q * 32.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
        m = a * m;
        // its middle wanders through the chamber
        float corner = 0.5 * length( vec2( aspect, 1.0 ) ), far = 30.0 + 6.0 * sin( 0.047 * sceneTime + 15.0 * placeP ),
              wide = 2.0 * far / projM[1][1];
        vec2  at = corner * mix( 0.24, 0.52, placeP ) * vec2( cos( 0.5 * wedge ), sin( 0.5 * wedge ) );
        at += 0.14 * corner * vec2( sin( 0.071 * sceneTime + 9.0 * placeP ), sin( 0.053 * sceneTime + 4.0 * poseP ) );
        w += vec3( at * wide, far );
    }
    vec4 clip = projM * vec4( w.x, w.y, -w.z, 1.0 );
    clip.z = clip.w - 1.0; // no far plane
    // The mirrors stand round the middle of the screen: one along the x axis, the other at the wedge's angle.  Image i
    // of the chamber lies in the i-th sector; every odd one is turned over.
    vec2 s = vec2( clip.x * aspect, clip.y );
    vCut = vec3( s.y, dot( s, vec2( sin( wedge ), -cos( wedge ) ) ), clip.w );
    float i = float( gl_InstanceID ), odd = mod( i, 2.0 );
    if ( !sky )
    {
        s = rot2( ( i + odd ) * wedge + 0.006 * sceneTime ) * vec2( s.x, odd > 0.5 ? -s.y : s.y );
        clip.x = s.x / aspect;
        clip.y = s.y;
    }
    else // the sky once, after the last image: what the hulls hide is not drawn
        clip = gl_InstanceID == meshInstances - 1 ? vec4( clip.xy, 0.999999 * clip.w, clip.w )
                                                  : vec4( 0.0, 0.0, -2.0, 1.0 );
    clip.x += eyeOff * ( 0.045 * clip.w - ( sky ? 0.0 : projM[0][0] ) );
    gl_Position = clip;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = m;
    vPos = w;
    vLocal = q;
    vImage = sky ? -1.0 : min( i, 2.0 * n - i );
}
