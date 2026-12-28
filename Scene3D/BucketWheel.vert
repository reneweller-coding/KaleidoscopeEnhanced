#version 330 core
/*****************************************************************************\
 *                              BucketWheel.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BucketWheel.frag: the wheel digging, the lumps on the belt, the shuttles, the camera (see there).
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

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the model's own frame.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vKind;   ///< Which piece of the kit: 0 the wheel, 1 the machine, 2 the rock, 3 to 6 lumps.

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

const float Way = -1.0; ///< Which way the wheel turns: the buckets go up through the rock.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vKind = 0.0;
    if ( second )
    {
        float cell;
        q = piece( attrA.xyz, 2.0, cell ) * 5.0;
        float who = float( gl_InstanceID ) * 8.0 + floor( cell + 0.5 );
        vec3  d = dice( who + 0.5 ), a, b;
        b = vec3( 76.0, -28.0 + 50.0 * d.x, 0.0 ) + 14.0 * ( d - 0.5 );
        a = b + normalize( vec3( 0.7, d.y - 0.4, 1.4 * ( d.z - 0.5 ) ) ) * 300.0;
        float u = fract( d.y + d.z + t / ( 86.0 * ( 0.8 + 0.5 * d.x ) ) );
        mat3  h = heading( normalize( b - a ), abs( normalize( b - a ).y ) > 0.95 ? vec3( 1.0, 0.0, 0.0 ) : up );
        w = mix( a, b, u ) + h * q * smoothstep( 0.0, 0.04, u ) * smoothstep( 1.0, 0.96, u );
        n = h * n;
    }
    else
    {
        float cell;
        w = q = piece( attrA.xyz, 2.0, cell ) * 200.0;
        cell = floor( cell + 0.5 );
        vKind = cell;
        if ( cell < 0.5 ) // the wheel
        {
            w = turnAbout( w, vec3( 0.0, 0.0, 1.0 ), Way * 0.060 * t );
            n = turnAbout( n, vec3( 0.0, 0.0, 1.0 ), Way * 0.060 * t );
        }
        else if ( cell < 1.5 ) // the machine: her axle lies 64 beside her middle
            w.x += 64.0;
        else if ( cell < 2.5 ) // the rock
            w += vec3( -64.0, -33.0, 0.0 );
        else if ( cell < 6.5 ) // lumps: out of a bucket, down on the belt, into the house at its end
        {
            float who = 4.0 * float( gl_InstanceID ) + cell - 3.0, u = fract( who / 16.0 + t / 46.0 );
            float along = 72.0 * u, fall = max( 1.0 - along / 7.0, 0.0 );
            vec3  d = dice( who + 0.5 );
            w = turnAbout( w, normalize( d - 0.5 ), 6.0 * d.x + 0.6 * fall );
            n = turnAbout( n, normalize( d - 0.5 ), 6.0 * d.x + 0.6 * fall );
            w = w * smoothstep( 0.0, 0.02, u )
                + vec3( 55.5 + along, -3.8 + 5.5 * ( 1.0 - ( 1.0 - fall ) * ( 1.0 - fall ) ), 1.6 * ( d.y - 0.5 ) );
        }
        if ( cell > 6.5 || cell < 2.5 && gl_InstanceID > 0 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( 150.0, 66.0 - 0.05 * t, -96.0 );
        look = normalize( vec3( -0.92, -0.42, 0.72 ) );
        up = vec3( 0.0, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -54.0 + 0.06 * t, 66.0, -112.0 );
        look = normalize( vec3( 0.42, -0.50, 1.0 ) );
        up = vec3( 0.0, 1.0, 0.0 );
    }
    else
    {
        eye = vec3( 6.0, 30.0, -156.0 + 0.10 * t );
        look = normalize( vec3( 0.10, -0.18, 1.0 ) );
        up = vec3( -0.08, 1.0, 0.0 );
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
