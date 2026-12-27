#version 330 core
/*****************************************************************************\
 *                              GiantsFlank.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of GiantsFlank.frag: close along one of the giants of the air (see there).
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
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out vec3 vGo;     ///< How far the camera has come.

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

/**  Lets one of the living giants beat its fins and sway, slowly.
 *
 * @param q  The vertex in its own frame: one unit long, nose +Z, the fins along X. (in)
 * @param a  Where it is in its beat, radians. (in)
 *
 * @return
 *   The place.
 **/
vec3 beat( vec3 q, float a )
{
    float f = max( abs( q.x ) - 0.095, 0.0 ); // how far out on a fin
    q.y += f * ( 0.42 * sin( a - 7.0 * f + 2.2 * q.z ) - 0.06 );
    q.z -= f * 0.16 * cos( a - 7.0 * f + 2.2 * q.z );
    q.y += 0.010 * sin( 0.5 * a + 4.5 * q.z ) + 0.075 * max( -q.z - 0.30, 0.0 ) * sin( a - 5.0 * q.z );
    return q;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, cell, len = 640.0; // staged large: one is close to it
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    int   i = gl_InstanceID;
    if ( second )
    {
        n = attrB.xyz;
        q = piece( attrA.xyz, 3.0, cell ) * 3.4;
        int   who = i * 27 + int( cell + 0.5 );
        vec3  a = dice( float( who ) + 0.5 ), b = dice( float( who ) + 400.5 );
        float u = fract( a.x + 0.012 * ( 0.7 + 0.6 * a.y ) * t );
        w = q * 1.5 * smoothstep( 0.0, 0.05, u ) * smoothstep( 1.0, 0.95, u );
        w += vec3( ( b.z > 0.5 ? 1.0 : -1.0 ) * ( 30.0 + 130.0 * b.x ), 58.0 + 44.0 * b.y, ( u - 0.5 ) * 760.0 );
    }
    else
    {
        q = beat( craft( meshOrient, meshOrientCenter, meshOrientExtent, n ), 0.26 * t + 2.1 * float( i ) );
        w = q * len;
        if ( i > 0 ) // two more of the herd, far off
            w = w * 0.55 + ( i == 1 ? vec3( 620.0, 130.0, 900.0 ) : i == 2 ? vec3( -760.0, -160.0, 1200.0 )
                                                                           : vec3( 0.0, 1e5, 0.0 ) );
    }
    if ( viewP > 1.5 ) // under its throat, looking up
    {
        eye = vec3( 118.0, -128.0, 30.0 + 2.3 * t );
        look = normalize( vec3( -0.42, 0.46, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // over the woods on its back
    {
        eye = vec3( 16.0, 74.0, -285.0 + 3.0 * t );
        look = normalize( vec3( -0.07, -0.22, 1.0 ) );
    }
    else // along its side, between two fins and up to the eye
    {
        eye = vec3( 168.0, 30.0, -250.0 + 3.6 * t );
        look = normalize( vec3( -0.50, -0.05, 1.0 ) );
    }
    vec3 go = eye + vec3( 0.0, 0.0, 5.0 * t );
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
    vGo = go;
}
