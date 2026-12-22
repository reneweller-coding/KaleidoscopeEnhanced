#version 330 core
/*****************************************************************************\
 *                              OrbitalFair.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of OrbitalFair.frag: the camera's path and where the craft stand (see there).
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
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vCell; ///< Which piece of the kit: 0 the ground, 1 the wheel, 2 its cabins, 3 the merry-go-round, 4 the chair
                 ///< swing, 5 the coaster's cars.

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

const vec3  Hub = vec3( 30.0, 4.0, 0.0 ); ///< The great wheel's axle (Tools/shipyard/places.py; mirrored in x).
const float Wheel = 33.0;                 ///< Its radius.

/**  The coaster's track (coaster() in Tools/shipyard/places.py; mirrored in x).
 *
 * @param a  The angle round the fair. (in)
 *
 * @return
 *   The place.
 **/
vec3 track( float a )
{
    float r = 61.0 + 3.0 * sin( 3.0 * a );
    return vec3( -r * cos( a ), -19.0 + 9.0 * cos( a ) + 5.0 * sin( 3.0 * a ) + 2.0 * sin( 5.0 * a ), r * sin( a ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress - 0.5, cell;
    vec3  q = piece( attrA.xyz, 2.0, cell ) * 160.0, n = attrB.xyz, local = q, eye, look, up = vec3( 0.0, 1.0, 0.0 ),
          w = q;
    float round = 0.055 * time;
    if ( cell > 0.5 && cell < 1.5 ) // the great wheel
    {
        w = Hub + turnAbout( q, vec3( 0.0, 0.0, 1.0 ), round );
        n = turnAbout( n, vec3( 0.0, 0.0, 1.0 ), round );
    }
    else if ( cell > 1.5 && cell < 2.5 ) // its cabins: each hangs on its own bolt
    {
        vec2  id = clamp( floor( q.xz / 20.0 + 2.0 ), 0.0, 3.0 ), mid = ( id - 1.5 ) * 20.0;
        float a = ( id.x + 4.0 * id.y ) * 0.39269908 + round, sway = 0.05 * sin( 0.8 * time + 2.1 * id.x + 1.3 * id.y );
        q.xz -= mid;
        q = turnAbout( q, vec3( 0.0, 0.0, 1.0 ), sway );
        w = Hub + vec3( Wheel * cos( a ), Wheel * sin( a ), 0.0 ) + q;
        n = turnAbout( n, vec3( 0.0, 0.0, 1.0 ), sway );
        local = vec3( q.xy, 100.0 + id.x + 4.0 * id.y );
    }
    else if ( cell > 2.5 && cell < 3.5 ) // the merry-go-round
    {
        w = vec3( -26.0, -33.1, 27.0 ) + turnAbout( q, up, -0.34 * time );
        n = turnAbout( n, up, -0.34 * time );
    }
    else if ( cell > 4.5 && cell < 5.5 ) // the coaster's cars, one after the other on the track
    {
        float id = clamp( floor( q.z / 5.0 + 3.0 ), 0.0, 5.0 ),
              a = 0.17 * time + 0.45 * sin( 0.17 * time ) + id * 0.0675;
        vec3  o = track( a ), f = normalize( track( a + 0.02 ) - track( a - 0.02 ) ),
              in_ = normalize( vec3( -o.x, 0.0, -o.z ) );
        vec3  u = normalize( vec3( 0.0, 1.0, 0.0 ) + 0.22 * in_ ), s = normalize( cross( u, f ) );
        u = cross( f, s );
        q.z -= ( id - 2.5 ) * 5.0;
        w = o + s * q.x + u * ( q.y + 0.6 ) + f * q.z;
        n = s * n.x + u * n.y + f * n.z;
    }
    else if ( cell > 3.5 && cell < 4.5 ) // the chair swing, its crown leaning a little
    {
        vec3 lean = normalize( vec3( 0.10 * sin( 0.21 * time ), 1.0, 0.10 * cos( 0.21 * time ) ) );
        vec3 s = normalize( cross( lean, vec3( 0.0, 0.0, 1.0 ) ) ), f = cross( s, lean );
        q = turnAbout( q, up, 0.52 * time );
        n = turnAbout( n, up, 0.52 * time );
        w = vec3( -30.0, -20.4, -25.0 ) + s * q.x + lean * q.y + f * q.z;
        n = s * n.x + lean * n.y + f * n.z;
    }
    if ( viewP > 1.5 ) // on the wheel, going round with it
    {
        float a = 0.9 + round * 1.0;
        eye = Hub + vec3( 38.0 * cos( a ), 38.0 * sin( a ) - 1.0, 7.5 );
        look = normalize( vec3( -14.0, -24.0, -6.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // among the people
    {
        float a = 1.75 + 0.028 * t; // on the lane between the stalls and the coaster
        eye = vec3( 54.6 * sin( a ), -30.2 + 1.0 * p, 54.6 * cos( a ) );
        look = normalize( vec3( 30.0 * sin( a + 1.15 ), -23.0 + 3.0 * p, 30.0 * cos( a + 1.15 ) ) - eye );
    }
    else // from outside
    {
        float a = 0.45 + 0.030 * t;
        eye = vec3( 118.0 * sin( a ), 26.0 + 14.0 * p, 118.0 * cos( a ) ) * ( 1.0 - 0.20 * p );
        look = normalize( vec3( 4.0, -14.0, 0.0 ) - eye );
        up = normalize( vec3( 0.08, 1.0, 0.0 ) );
    }
    vCell = cell;
    if ( sky )
    {
        w = eye + attrA.xyz;
        ;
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
