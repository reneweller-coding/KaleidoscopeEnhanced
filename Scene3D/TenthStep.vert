#version 330 core
/*****************************************************************************\
 *                              TenthStep.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TenthStep.frag: the pit, the wheels of its diggers, the cars on its steps.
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

const vec4 Wheels[5] = vec4[5]( vec4( -25.913, -5.200, 31.113, 1.3963 ), vec4( -14.650, -11.200, -25.375, -1.0472 ),
                                vec4( 39.898, -2.200, -18.569, 3.0543 ), vec4( 12.939, -17.200, 20.023, 2.7053 ),
                                vec4( -19.525, -20.200, -1.708, -0.0873 ) ); ///< The diggers' wheels: middle, bearing
                                                                             ///< of the axle
                                                                             ///< (Tools/shipyard/reaches.py, quarry).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, cell;
    vec3  n = attrB.xyz, q = attrA.xyz, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        // Two lanes on every step, one this way, one that way; what is no car stands at the bottom.
        q = piece( attrA.xyz, 2.0, cell ) * 4.2;
        float kind = floor( cell + 0.5 ), who = float( gl_InstanceID ) * 8.0 + kind;
        vec3  a = dice( who + 0.5 );
        bool  stays = kind > 1.5 && kind < 3.5 || kind > 5.5 && kind < 6.5;
        float stage = mod( who * 3.0 + float( gl_InstanceID ), 10.0 ), way = mod( who, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float r = stays ? 3.0 + 7.0 * a.x : 56.3 - 4.4 * stage + 0.85 * way,
              u = 2.39996 * who + ( stays ? 0.0 : way * 1.15 / r * t );
        mat3  h = heading( ( stays ? 1.0 : way ) * vec3( cos( u ), 0.0, -sin( u ) ), up );
        w = vec3( r * sin( u ), ( stays ? -30.0 : -2.2 - 3.0 * stage ) + 1.28, r * cos( u ) ) + h * q;
        n = h * n;
    }
    else
    {
        w = q * 200.0;
        for ( int i = 0; i < 5; ++i )
        {
            vec3  axle = vec3( sin( Wheels[i].w ), 0.0, cos( Wheels[i].w ) ), d = w - Wheels[i].xyz;
            float on = dot( d, axle );
            if ( abs( on ) < 0.40 && length( d - axle * on ) < 1.75 )
            {
                w = Wheels[i].xyz + turnAbout( d, axle, 0.22 * t );
                n = turnAbout( n, axle, 0.22 * t );
            }
        }
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    if ( viewP > 1.5 ) // from high over it
    {
        eye = vec3( -12.0, 66.0, -92.0 + 0.32 * t );
        look = normalize( vec3( 0.14, -0.62, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // on one of the steps
    {
        eye = vec3( -34.0, -13.6, -12.0 + 0.20 * t );
        look = normalize( vec3( 0.95, -0.10, 0.62 ) );
    }
    else // from the rim
    {
        eye = vec3( -62.0 + 0.24 * t, 7.5, -44.0 );
        look = normalize( vec3( 0.86, -0.34, 0.72 ) );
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
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
