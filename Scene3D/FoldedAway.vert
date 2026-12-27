#version 330 core
/*****************************************************************************\
 *                              FoldedAway.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of FoldedAway.frag: the city while it still has its towers; they sink into the drawing of the city.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float sizeP; ///< Size of the craft, 1 = as staged.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the model's own frame.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vSunk;   ///< How far the towers have sunk, 0..1.
flat out vec2  vHalf;   ///< Half the city's width and length, its length being 1.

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

/**  Takes a vertex of a model into its craft's own frame: one unit long, nose +Z, top +Y, its middle at the origin.
 *
 * @param o  Rotation of the file into that frame. (in)
 * @param c  Centre of the box there. (in)
 * @param e  Half its size. (in)
 * @param n  The normal, turned with it; its length stays the shade. (out)
 *
 * @return
 *   The place.
 **/
vec3 craft( mat3 o, vec3 c, vec3 e, out vec3 n )
{
    n = o * attrB.xyz;
    return ( o * attrA.xyz - c ) * ( 0.5 / max( max( e.x, e.y ), e.z ) );
}

const int   Folds = 5;                        ///< How often the city is folded.
const float Size = 134.0;                     ///< Its length, tens of metres.
const vec3  Place = vec3( 0.0, -3.0, 158.0 ); ///< Where its middle is.

/**  How the city lies before us: its own axes in the world.
 *
 * @return
 *   The turning; columns are its width, its up and its length.
 **/
mat3 lies()
{
    float a = viewP > 1.5 ? 0.5 - 0.010 * sceneTime : viewP > 0.5 ? 1.2 + 0.012 * sceneTime
                                                                  : -0.7 + 0.012 * sceneTime;
    float b = viewP > 1.5 ? 0.95 : viewP > 0.5 ? 0.50
                                               : 0.72,
          c = cos( a ), s = sin( a ), d = cos( b ), e = sin( b );
    // turned about up by a, then tipped towards us by b
    return mat3( c, -e * s, -d * s, 0.0, d, -e, s, e * c, d * c );
}

/**  How far the folding is: below 0 the towers still sink, then a fold for every whole number.
 *
 * @return
 *   -1 .. Folds + 1.
 **/
float folding()
{
    float p = clamp( ( sceneProgress - 0.10 ) / 0.20, 0.0, 1.0 ) - 1.0;
    return p + clamp( ( sceneProgress - 0.30 ) / 0.62, 0.0, 1.0 ) * float( Folds + 1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool sky = gl_VertexID >= mesh2VertexCount;
    vec3 n, q, w, eye = vec3( 0.0 ), look = vec3( 0.0, 0.0, 1.0 ), up = vec3( 0.0, 1.0, 0.0 );
    q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    float p = folding(), sunk = smoothstep( -1.0, -0.08, p ), low = mix( 1.0, 0.002, sunk );
    vec3  s = vec3( q.x, q.y * low, q.z );
    float shade = length( n );
    n = normalize( n * vec3( low, 1.0, low ) ) * shade;
    w = lies() * s * Size * sizeP + Place;
    n = lies() * n;
    vSunk = sunk;
    vHalf = vec2( meshOrientExtent.x, meshOrientExtent.z ) / max( meshOrientExtent.x, meshOrientExtent.z ) * 0.5;
    if ( p >= 0.0 ) // from here on the city is a leaf, and the sky's part draws it
        w = vec3( 0.0, 0.0, -50.0 );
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
    vPart = sky ? 0.0 : 1.0;
}
