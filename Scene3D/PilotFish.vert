#version 330 core
/*****************************************************************************\
 *                              PilotFish.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of PilotFish.frag: the hull, the pilot boats before it and the camera that goes with them (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out vec3  vWorld;  ///< Position in the scene, tens of metres.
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

/**  Takes a piece out of a kit (Tools/shipyard/kits.py): which cell of the raster this vertex lies in, and where in
 * it.
 *
 * @param p     Position in the file. (in)
 * @param n     Cells along each edge of the raster. (in)
 * @param cell  The number of the piece, x fastest. (out)
 *
 * @return
 *   The place in its cell, -0.5 .. 0.5.
 **/
vec3 piece( vec3 p, float n, out float cell )
{
    vec3 g = ( vec3( -p.x, p.yz ) + 0.5 ) * n, id = clamp( floor( g ), 0.0, n - 1.0 ); // the files are mirrored in x
    cell = id.x + n * ( id.y + n * id.z );
    vec3 q = g - id - 0.5;
    return vec3( -q.x, q.yz );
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

/**  Where a pilot boat is and which way it goes: a wide slow circle before the bow (the same in the fragment stage).
 *
 * @param i    Which. (in)
 * @param way  The direction of its way on the circle, unit. (out)
 *
 * @return
 *   Its place, tens of metres.
 **/
vec3 pilot( int i, out vec3 way )
{
    float f = float( i ), a = ( 0.050 + 0.011 * f ) * sceneTime + 2.1 * f;
    way = normalize( vec3( ( 34.0 + 9.0 * f ) * cos( a ), -13.0 * sin( a ), -7.0 * sin( a + 1.0 ) ) );
    return vec3( ( 34.0 + 9.0 * f ) * sin( a ), 8.0 + 13.0 * cos( a ) + 6.0 * f,
                 183.0 + 11.0 * f + 7.0 * cos( a + 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, lamp = 0.0;
    vec3  n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 ), way;
    if ( second )
    {
        float cell;
        q = piece( attrA.xyz, 2.0, cell );
        vec3 at = pilot( int( cell + 0.5 ) % 3, way );
        mat3 h = heading( normalize( 0.45 * way + vec3( 0.0, 0.0, 1.0 ) ), up ); // they go ahead of her and drift aside
        w = h * q * 10.5 * ( cell < 2.5 ? 1.0 : 0.0 ) + at;
        n = h * n;
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        w = q * 320.0;
    }
    // Everybody goes the same way at the same speed; the camera falls back past the bow, very slowly.
    if ( viewP > 1.5 )
    {
        eye = vec3( 26.0, -58.0, 236.0 - 0.34 * t );
        look = normalize( vec3( -0.24, 0.52, -1.0 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -40.0 + 0.10 * t, 46.0, 262.0 - 0.22 * t );
        look = normalize( vec3( 0.30, -0.36, -1.0 ) );
    }
    else
    {
        eye = vec3( 86.0, 10.0, 296.0 - 0.40 * t );
        look = normalize( vec3( -0.66, -0.02, -1.0 ) );
    }
    if ( sky )
    {
        w = eye + attrA.xyz;
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
