#version 330 core
/*****************************************************************************\
 *                             FireflyGrove.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of FireflyGrove.frag: the stream, its banks, the culms in the wind, the reflections in the water, the
 *  fireflies' ways and their common beat (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform vec2  resolution;       ///< The picture's size, pixels.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float audioAmbient;     ///< How calm the music is, 0..1 (1: a drone).
uniform float audioBarPhase;    ///< Position in the bar, 0..1 (a clock that never jumps).
uniform int   meshVertexCount;  ///< First vertex of the second model (the floor).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell.
uniform int   meshInstances;    ///< Number of pieces: two thirds the grove, one third its reflection.

uniform float viewP; ///< The camera: 0 low over the water, 1 in the crowns, 2 looking up.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< A culm: its height in metres (y); a firefly: place on its disc (xy).
flat out ivec2 vKind;   ///< 0 the haze, 1 a culm, 2 the floor, 3 a firefly; and 1 for what the water mirrors.
flat out vec4  vFly;    ///< A firefly: its colour's place (xy), its light, how much of a pixel it fills.
flat out vec3  vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/grove.py): the longest side of the culms' box and its middle.
const float CULM_SIZE = 29.5019;
const vec3  CULM_MID = vec3( -12.3597, 10.8906, 0.1271 ); ///< Middle of its box, x mirrored as in the file.
const float FLOOR_SIZE = 23.0632;                         ///< The longest side of the floor's box.
const vec3  FLOOR_MID = vec3( -8.2510, 0.1924, 8.4684 );  ///< Its middle.
const float SPACE = 12.0;                                 ///< The culms lie so far apart in the file.
const float TILE = 6.0;                                   ///< A piece of floor, metres.
const float FLIES = 20.0;                                 ///< So far off, in z, lie the fireflies.
const float STEP = 0.5;                                   ///< And so far apart, in x.
const float NEAR = 0.16;                                  ///< Twice the distance of the near plane.
const int   ROWS = 9;                                     ///< Rows of floor along the stream.
const float TURN = 6.2831853;                             ///< A full turn.
const vec2  CALM = vec2( 0.35, 0.75 );                    ///< Where the slow clock takes over, from, to.

/**  Projects a world position through a camera that looks from an eye along a direction.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position, its depth without a far plane.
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
    clip.z = clip.w - NEAR;
    return clip;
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

/**  A soft crest that comes back with every whole number.
 *
 * @param x  Where, one crest a unit. (in)
 * @param k  How narrow it is. (in)
 *
 * @return
 *   0..1.
 **/
float crest( float x, float k )
{
    return exp( k * ( cos( TURN * x ) - 1.0 ) );
}

/**  How far the fireflies have found their common beat: they start each for itself, agree, and lose each other again.
 *
 * @return
 *   0 none .. 1 all together.
 **/
float accord()
{
    return smoothstep( 0.0, 0.85, 0.5 - 0.5 * cos( 0.115 * sceneTime ) );
}

/**  The light of the fireflies at a place: a wave that runs up the stream with every other beat.
 *
 * @param z    Way along the stream, metres. (in)
 * @param off  How far a firefly is out of time, in waves; 0 for their common light. (in)
 *
 * @return
 *   0..1.
 **/
float pulse( float z, float off )
{
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient ), at = 0.022 * z + off;
    return mix( crest( at - 2.0 * audioBarPhase, 2.4 ), crest( at - 0.30 * sceneTime, 2.4 ), calm );
}

/**  Where the stream's middle runs.
 *
 * @param z  Way along it, metres. (in)
 *
 * @return
 *   Its place to the side.
 **/
float stream( float z )
{
    return 5.0 * sin( 0.035 * z ) + 1.8 * sin( 0.083 * z + 1.0 );
}

/**  The banks.
 *
 * @param q  Metres from the stream's middle, and along it. (in)
 *
 * @return
 *   The height above the water.
 **/
float land( vec2 q )
{
    float r = abs( q.x ) + 0.55 * sin( 0.61 * q.y + 0.8 * sign( q.x ) ) + 0.30 * sin( 1.37 * q.y + 2.0 * sign( q.x ) );
    float bank = 0.75 * smoothstep( 1.6, 4.6, r ) - 0.45 + 0.010 * max( r - 4.0, 0.0 ) * max( r - 4.0, 0.0 );
    return bank + 0.10 * sin( 1.1 * q.x + 0.7 * q.y ) * sin( 0.9 * q.y - 0.5 * q.x + 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID, whole = ROWS * 8;
    float t = sceneTime, z0 = 1.15 * t;
    vec3  eye, look, roof = vec3( 0.0, 1.0, 0.0 ), n = vec3( -attrB.x, attrB.yz ), w = vec3( 0.0 );

    // the camera
    if ( viewP < 0.5 )
    {
        eye = vec3( stream( z0 ) + 0.5 * sin( 0.07 * t ), 1.15 + 0.35 * sin( 0.05 * t ), z0 );
        look = vec3( stream( z0 + 11.0 ), 2.6 + 0.7 * sin( 0.043 * t ), z0 + 11.0 ) - eye;
    }
    else if ( viewP < 1.5 )
    {
        eye = vec3( stream( z0 ) + 0.4 * sin( 0.06 * t ), 8.6 + 1.4 * sin( 0.041 * t ), z0 );
        look = vec3( stream( z0 + 13.0 ), 6.2 + 1.2 * sin( 0.05 * t + 1.0 ), z0 + 13.0 ) - eye;
    }
    else
    {
        z0 *= 0.75;
        eye = vec3( stream( z0 ), 1.0, z0 );
        look = vec3( stream( z0 + 9.0 ) - eye.x, 11.5 + 2.5 * sin( 0.045 * t ), 9.0 );
        roof = vec3( 0.5 * sin( 0.033 * t ), 1.0, 0.0 );
    }
    look = normalize( look );

    // which piece of the floor: a row that stays where it is while the camera passes, and one of eight beside each
    // other
    bool  mirror = id >= whole;
    int   own = mirror ? id - whole : id, wide = mirror ? 4 : 8;
    int   row = int( floor( z0 / TILE ) ) - 1 + own / wide, col = own % wide + ( mirror ? 2 : 0 );
    vec2  mid = vec2( TILE * ( float( col ) - 3.5 ), TILE * float( row ) );
    float number = float( ( row * 8 + col ) & 8191 );
    vKind = ivec2( 1, mirror ? 1 : 0 );
    vFly = vec4( 0.0 );
    vLocal = vec3( 0.0 );
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one backdrop for all, the last to be drawn
        n = vec3( 0.0 );
        vKind = ivec2( 0 );
    }
    else if ( !second )
    {
        vec3 p = attrA.xyz * CULM_SIZE + CULM_MID;
        p.x = -p.x;
        float which = clamp( floor( p.x / SPACE + 0.5 ), 0.0, 2.0 );
        p.x -= SPACE * which;
        vec3 h = dice( 3.0 * number + which + 0.5 ), g = dice( 3.0 * number + which + 30000.5 );
        vec2 foot = mid + TILE * ( h.xy - 0.5 );
        foot.x = ( abs( foot.x ) < 3.4 ? 3.4 + 0.45 * abs( foot.x ) : abs( foot.x ) ) * ( mid.x < 0.0 ? -1.0 : 1.0 );
        float a = TURN * h.z, size_ = 0.70 + 0.42 * g.x, ca = cos( a ), sa = sin( a );
        vLocal = p;
        p *= vec3( size_ * ( 0.85 + 0.4 * g.y ), size_, size_ * ( 0.85 + 0.4 * g.y ) );
        p.xz = mat2( ca, sa, -sa, ca ) * p.xz;
        n.xz = mat2( ca, sa, -sa, ca ) * n.xz;
        // the wind: gusts run through the grove, the tops go furthest, the leaves tremble
        float k = clamp( p.y / 22.0, 0.0, 1.2 );
        vec2  gust = vec2( sin( 0.55 * t - 0.09 * foot.y - 0.05 * foot.x ), sin( 0.41 * t - 0.07 * foot.y + 2.0 ) );
        p.xz += k * k
                * ( 0.75 * gust * ( 0.6 + 0.4 * sin( 0.13 * t - 0.03 * foot.y ) )
                    + 0.10 * sin( 1.3 * t + TURN * g.z ) );
        p.y += 0.035 * smoothstep( 0.35, 1.5, length( p.xz ) ) * sin( 2.1 * t + 2.3 * p.x + 1.9 * p.z + TURN * g.z );
        w = vec3( stream( foot.y ) + foot.x, land( foot ) - 0.05, foot.y ) + p;
    }
    else
    {
        vec3 p = attrA.xyz * FLOOR_SIZE + FLOOR_MID;
        p.x = -p.x;
        if ( p.z > 0.5 * FLIES )
        {
            float which = clamp( floor( p.x / STEP + 0.5 ), 0.0, 39.0 );
            vec3  h = dice( 40.0 * number + which + 0.5 ), g = dice( 40.0 * number + which + 400000.5 );
            vec2  q = mid + 1.15 * TILE * ( h.xy - 0.5 );
            vec3  way = vec3( 0.9, 0.5, 0.9 ) * sin( t * ( 0.16 + 0.22 * g ) + TURN * h.zxy )
                        + vec3( 0.25, 0.2, 0.25 ) * sin( t * ( 0.7 + 0.5 * g.zxy ) + TURN * g.yzx );
            q += way.xz;
            w = vec3( stream( q.y ) + q.x,
                      max( land( q ), 0.0 ) + 0.95
                          + ( viewP < 0.5   ? 5.5 * h.z * h.z * h.z
                              : viewP < 1.5 ? 9.0 * h.z * h.z
                                            : 15.0 * h.z )
                          + way.y,
                      q.y );
            float off = ( 1.0 - accord() ) * ( g.x - 0.5 ) + 0.10 * ( g.y - 0.5 );
            vFly = vec4( q.x / 11.0 + 0.5, w.y / 6.0, 0.06 + 0.94 * pulse( q.y, off ), 1.0 );
        }
        else
        {
            vec2       q = mid + p.xz;
            const vec2 E = vec2( 0.05, 0.0 );
            float high = land( q ), here = sin( 0.8 * t - 0.4 * q.y + 2.0 * q.x ) * 0.02 * smoothstep( 0.2, 0.8, p.y );
            vec3       up = normalize( vec3( ( land( q - E ) - land( q + E ) ) / ( 2.0 * E.x ), 1.0,
                                             ( land( q - E.yx ) - land( q + E.yx ) ) / ( 2.0 * E.x ) ) );
            w = vec3( stream( q.y ) + q.x + here, high + p.y, q.y );
            n = normalize( n + ( up - vec3( 0.0, 1.0, 0.0 ) ) * n.y );
            vLocal = p;
        }
        vKind.x = p.z > 0.5 * FLIES ? 3 : 2;
    }
    if ( mirror && !sky )
    {
        w.x += 0.045 * min( w.y, 3.0 ) * sin( 4.1 * w.y + 1.3 * t + w.z ); // the water is not quite still
        w.y = -w.y;
        n.y = -n.y;
    }
    if ( vKind.x == 3 ) // the sheet opens towards the eye; never much smaller than a pixel, but then fainter
    {
        float far = max( dot( w - eye, look ), 0.05 ),
              size_ = max( 0.014, 1.9 * far / resolution.y ) * smoothstep( 0.5, 2.0, length( w - eye ) );
        vec3  right = normalize( cross( roof, look ) ), top = cross( look, right );
        vFly.w = min( 0.030 / max( size_, 1e-4 ), 1.0 );
        vLocal = vec3( abs( attrB.z ) > 0.5 ? vec2( 0.0 ) : n.xy, 0.0 );
        w += ( right * vLocal.x + top * vLocal.y ) * size_;
    }
    gl_Position = project( w, eye, look, normalize( roof ) );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;
    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vEye = eye;
}
