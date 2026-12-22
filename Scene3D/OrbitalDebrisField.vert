#version 330 core
/*****************************************************************************\
 *                          OrbitalDebrisField.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of OrbitalDebrisField.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float sizeP; ///< Size of the craft, 1 = as staged.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.
out vec3  vTug;    ///< The salvage ship's place in the world.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = true;
    float t = 2.4 * sceneTime; // how far the camera has come
    vec3  n, w, local;
    if ( second ) // the salvage ship, ahead and a little to the side
    {
        here = gl_InstanceID == 0;
        float yaw = 0.42 + 0.10 * sin( 0.04 * time ), c = cos( yaw ), s = sin( yaw );
        vec3  p = q2 * 20.0;
        w = vec3( c * p.x + s * p.z, p.y, c * p.z - s * p.x )
            + vec3( -13.0 + 2.5 * sin( 0.031 * time ), -3.0 + 1.2 * sin( 0.05 * time ), 46.0 );
        n = vec3( c * n2.x + s * n2.z, n2.y, c * n2.z - s * n2.x );
        local = q2;
    }
    else
    {
        float cell;
        vec3  p = piece( attrA.xyz, 3.0, cell );
        float key = cell + 27.0 * float( gl_InstanceID );
        vec3  h = dice( key + 5.3 ), g = dice( key + 91.7 );
        vec3  axis = normalize( g - 0.5 + 1e-3 );
        float a = 6.2831853 * h.x + ( 0.05 + 0.13 * g.x ) * ( g.y > 0.5 ? 1.0 : -1.0 ) * time;
        float len = 46.0 * ( sizeP > 0.01 ? sizeP : 1.0 ) * ( 0.45 + 0.85 * h.y * h.y );
        p = turnAbout( p, axis, a );
        n = turnAbout( attrB.xyz, axis, a );
        // A belt that goes on for ever: a piece the camera has passed comes in again far ahead.
        vec3 at = vec3(
            ( h.x - 0.5 ) * 270.0, ( h.z - 0.5 ) * 110.0,
            mod( 420.0 * ( g.z + float( gl_InstanceID ) / float( meshInstances ) ) - t * ( 0.85 + 0.3 * g.x ), 420.0 )
                - 60.0 );
        float r = length( at.xy + 1e-3 );
        at.xy *= sqrt( r * r + 24.0 * 24.0 ) / r; // a lane is kept clear
        w = p * len + at;
        local = p * 3.0 + key;
    }
    vec3 eye = vec3( 1.6 * sin( 0.05 * time ), 1.0 * sin( 0.041 * time + 1.0 ), 0.0 );
    vec3 up = normalize( vec3( 0.22 + 0.05 * sin( 0.03 * time ), 1.0, 0.0 ) );
    vec3 look = normalize( vec3( 0.10 * sin( 0.037 * time ), -0.05, 1.0 ) );
    vEye = eye;
    vTug = vec3( -13.0 + 2.5 * sin( 0.031 * time ), -3.0 + 1.2 * sin( 0.05 * time ), 46.0 );
    if ( !here )
        w = eye - look * 50.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances;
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
