#version 330 core
/*****************************************************************************\
 *                              FlowerShip.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of FlowerShip.frag: sets the petals round the core and opens them (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float     vLamp;   ///< Factor for the piece's own lamps.
flat out vec3 vEye;    ///< The camera's place, the flower's middle the origin.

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

/**  The frame of a craft that heads somewhere.
 *
 * @param d   Where its nose points (unit). (in)
 * @param up  Which way its top points, roughly. (in)
 *
 * @return
 *   Its right, its top and its nose as the columns of a matrix.
 **/
mat3 heading( vec3 d, vec3 up )
{
    vec3 x = normalize( cross( up, d ) );
    return mat3( x, cross( d, x ), d );
}

const float Unit = 0.1; ///< World units to a metre.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, part = 1.0, c, s;
    int   i = gl_InstanceID;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second ) // a courier that comes to her
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        vec3 d = normalize( vec3( 0.55, -0.10, -0.80 ) );
        mat3 h = heading( d, up );
        w = h * q * 60.0 + vec3( -92.0, 26.0, 118.0 ) + d * 1.15 * t;
        n = h * n;
        part = 3.0;
        if ( i > 0 )
            w = vec3( 0.0, 0.0, 1e5 );
    }
    else
    {
        // The file holds the core and, beside it, one petal: a leaf standing on its foot (Tools/shipyard/glide.py).
        bool leaf = attrA.x > 0.0;
        q = vec3( attrA.x * 2000.0 + ( leaf ? -500.0 : 500.0 ), attrA.yz * 2000.0 );
        n = attrB.xyz;
        w = q;
        if ( leaf )
        {
            bool  inner = i >= 12;
            float k = inner ? 0.66 : 1.0, open = smoothstep( 0.02, 0.96, sceneProgress );
            float a = inner ? 0.7853982 * ( float( i - 12 ) + 0.5 ) : 0.5235988 * float( i );
            // From nearly shut to wide open; the inner leaves come after the outer ones.
            float fold = mix( 1.28, inner ? 0.62 : 0.06, smoothstep( inner ? 0.15 : 0.0, inner ? 1.0 : 0.88, open ) );
            c = cos( fold );
            s = sin( fold );
            w = k * q;
            w.yz = vec2( c * w.y - s * w.z, s * w.y + c * w.z );
            n.yz = vec2( c * n.y - s * n.z, s * n.y + c * n.z );
            w += vec3( 0.0, inner ? 78.0 : 92.0, inner ? 90.0 : -20.0 );
            c = cos( a );
            s = sin( a );
            w.xy = vec2( c * w.x - s * w.y, s * w.x + c * w.y );
            n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
            part = 2.0;
        }
        else if ( i > 0 )
            w = vec3( 0.0, 0.0, 1e5 );
        // The whole of her turns about her own axis, once in four minutes, and faces the star.
        float r = 0.026 * t;
        c = cos( r );
        s = sin( r );
        w.xy = vec2( c * w.x - s * w.y, s * w.x + c * w.y );
        n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
        mat3 h = heading( normalize( vec3( 0.46, 0.30, -0.84 ) ), up );
        w = h * w * Unit;
        n = h * n;
    }
    if ( viewP > 1.5 ) // from behind: the light comes through her leaves
    {
        eye = vec3( -52.0 + 0.22 * t, -34.0, 132.0 );
        look = normalize( vec3( 0.34, 0.27, -1.0 ) );
    }
    else if ( viewP > 0.5 ) // close, over the rim of a leaf
    {
        eye = vec3( 34.0 - 0.10 * t, 44.0, -84.0 );
        look = normalize( vec3( -0.30, -0.48, 1.0 ) );
    }
    else
    {
        eye = vec3( 18.0 + 0.25 * t, 14.0, -158.0 );
        look = normalize( vec3( -0.14, -0.08, 1.0 ) );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( i == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
        part = 0.0;
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vLamp = float( i );
    vPart = part;
    vEye = eye;
}
