#version 330 core
/*****************************************************************************\
 *                            LanternFestival.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of LanternFestival.frag: the camera's path and where the craft stand (see there).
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
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vKey;    ///< Which lantern this is.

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
    bool  second = gl_VertexID >= meshVertexCount, here = !second || gl_InstanceID == 0;
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  n, w, local, eye = vec3( 1.5 * sin( 0.05 * time ), 1.2 * sin( 0.041 * time + 1.0 ), 6.0 * p ),
                       up = normalize( vec3( 0.05 * sin( 0.03 * time ), 1.0, 0.0 ) );
    float tip = viewP > 0.5 ? -0.58 : 0.10;
    vec3  look = normalize( vec3( 0.13 * sin( 0.033 * time ), tip + 0.05 * sin( 0.027 * time ), 1.0 ) );
    vKey = 0.0;
    if ( second ) // home
    {
        float a = 0.05 * time;
        vec3  q = turnAbout( attrA.xyz, vec3( 0.0, 1.0, 0.0 ), a ), tilt = normalize( vec3( 1.0, 0.0, 0.35 ) );
        n = turnAbout( turnAbout( attrB.xyz, vec3( 0.0, 1.0, 0.0 ), a ), tilt, 0.42 );
        w = turnAbout( q, tilt, 0.42 ) * 330.0
            + ( viewP > 0.5 ? vec3( -130.0, -330.0, 420.0 ) : vec3( -120.0, 24.0, 470.0 ) );
        local = attrA.xyz;
    }
    else
    {
        float cell;
        vec3  q = piece( attrA.xyz, 3.0, cell );
        float key = cell + 27.0 * float( gl_InstanceID );
        vec3  h = dice( key + 5.3 ), g = dice( key + 91.7 );
        float swing = 0.16 * sin( ( 0.7 + 0.5 * g.x ) * time + 6.28 * h.x ),
              a = 6.28 * g.y + ( 0.08 + 0.22 * g.z ) * ( h.x > 0.5 ? 1.0 : -1.0 ) * time;
        q = turnAbout( turnAbout( q, vec3( 0.0, 1.0, 0.0 ), a ), vec3( 0.0, 0.0, 1.0 ), swing );
        n = turnAbout( turnAbout( attrB.xyz, vec3( 0.0, 1.0, 0.0 ), a ), vec3( 0.0, 0.0, 1.0 ), swing );
        // Near ones and far ones in even numbers on the picture; who has gone out above comes in again below, unseen.
        float deep = 8.0 + 190.0 * pow( ( float( gl_InstanceID ) + h.z ) / float( meshInstances ), 1.7 ),
              range = 15.0 + 1.45 * deep;
        vec3  at = vec3( ( h.x - 0.5 ) * range * 1.75,
                         mod( h.y * range + ( 0.9 + 0.8 * g.x ) * ( 0.7 + 0.010 * deep ) * t, range ) - 0.5 * range,
                         deep );
        at.x += ( 0.6 + 0.01 * deep ) * sin( ( 0.11 + 0.08 * g.y ) * time + 6.28 * g.z );
        if ( viewP > 0.5 ) // seen from above they lie below us, and come up
            at = vec3( at.x, at.z * -0.50 + at.y * 0.86, at.z * 0.86 + at.y * 0.50 );
        w = q * 5.4 * ( 0.80 + 0.5 * g.x ) + at; // a cell of the kit is some four metres, one unit here one metre
        local = q;
        vKey = key;
    }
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
