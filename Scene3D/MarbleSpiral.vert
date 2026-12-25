#version 330 core
/*****************************************************************************\
 *                             MarbleSpiral.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of MarbleSpiral.frag: the camera's path, the pieces of track laid along their curves, the balls on
 * them, the column or the portals (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;     ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float audioBarPhase;    ///< Position in the bar, 0..1 (a clock that never jumps).
uniform int   meshVertexCount;  ///< First vertex of the second model (column and ring).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell.
uniform int   meshInstances;    ///< Number of pieces of track.

uniform float formP; ///< 0 spirals round a column, 1 a braid of tracks in the open.
uniform float viewP; ///< Which of the two camera ways.

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the part's own frame, metres (a ball: its surface, unit).
out vec2      vRun;    ///< Along the track, in pieces, and off it (metres); a column: round it and up (metres).
flat out int  vKind;   ///< 0 the backdrop, 1 a track, 2 a ball, 3 the column, 4 a toothed ring.
flat out int  vTrack;  ///< The track.
flat out vec3 vEye;    ///< The camera's place.
flat out vec3 vEnd;    ///< Where the light comes from (unit).

/// The builder's sizes (Tools/workshop/marbles.py): the longest side of the track's box and its middle.
const float TRACK_SIZE = 42.4500;
const vec3  TRACK_MID = vec3( -3.5900, -0.7361, 19.5950 ); ///< Middle of its box, x mirrored as in the file.
const float TOWER_SIZE = 48.2300;                          ///< The longest side of the column's box.
const vec3  TOWER_MID = vec3( -20.7350, 0.0, 0.0 );        ///< Its middle.
const float ARMS = 20.0;                                   ///< So far off lies the strut.
const float BALLS = 40.0;                                  ///< So far off the ball.
const float RINGS = 40.0;                                  ///< So far off the toothed ring, in x.
const float NEAR = 0.16;                                   ///< Twice the distance of the near plane.
/// The three spirals: radius, height, and the first instance of each.
const vec3  SPIRAL[4] = vec3[]( vec3( 6.4, 0.0, 0.0 ), vec3( 10.0, 3.0, 40.0 ), vec3( 14.0, 6.0, 98.0 ),
                                vec3( 0.0, 0.0, 192.0 ) );
const int   BRAID = 7;        ///< So many tracks in the open.
const float TURN = 6.2831853; ///< A full turn.
const float PIECE = 8.0;      ///< A piece of track, metres: on each runs one ball.
const float DROP = 9.0;       ///< How far a spiral comes down with every turn, metres.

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

/**  How far the balls have come on their pieces of track.
 *
 * @param k  The track. (in)
 *
 * @return
 *   In pieces: two a bar, so every ball passes a gate on a beat, and a slow drift of their own that carries them on
 *   where no beat is known.  The bar's jump from 1 to 0 is a whole number of pieces: the next ball has taken the
 *   place.
 **/
float phase( int k )
{
    return 2.0 * audioBarPhase + ( 0.11 + 0.02 * float( k ) ) * sceneTime + 0.35 * sceneAdvance;
}

/**  Where the way through the braid runs.
 *
 * @param z  Along it, metres. (in)
 *
 * @return
 *   To the side and up.
 **/
vec2 line( float z )
{
    return vec2( 7.0 * sin( 0.023 * z ) + 2.5 * sin( 0.051 * z + 1.0 ), 4.0 * sin( 0.031 * z + 2.0 ) );
}

/**  The way of a track's balls.
 *
 * @param k   The track. (in)
 * @param s   Along it, metres. (in)
 * @param up  The side the ball lies on, seen from the rails, not yet at right angles to the track. (out)
 *
 * @return
 *   The place.
 **/
vec3 course( int k, float s, out vec3 up )
{
    if ( formP < 0.5 ) // a spiral: s runs down
    {
        float r = SPIRAL[k].x, a = s / sqrt( r * r + DROP * DROP / ( TURN * TURN ) );
        up = vec3( -0.28 * sin( a ), 1.0, -0.28 * cos( a ) ); // banked towards the column
        return vec3( r * sin( a ), SPIRAL[k].y - DROP * a / TURN, r * cos( a ) );
    }
    // a strand of the braid, and round the strand a corkscrew
    float a = TURN * float( k ) / float( BRAID ) + 0.030 * s, r = 9.4 + 1.5 * sin( 0.060 * s + 2.0 * float( k ) );
    float b = TURN * s / 34.0 + 2.4 * float( k ), q = 2.3 * ( 0.55 + 0.45 * sin( 0.045 * s + 1.7 * float( k ) ) );
    vec3  mid = vec3( line( s ) + r * vec2( sin( a ), cos( a ) ), s ), off = vec3( q * sin( b ), q * cos( b ), 0.0 );
    up = -off / 2.3 - 0.45 * vec3( sin( a ), cos( a ), 0.0 );
    return mid + off;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, tower = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID;
    float t = sceneTime, sink = 2.0 * t;
    vec3  eye, look, w, n = vec3( -attrB.x, attrB.yz ), roof = vec3( 0.0, 1.0, 0.0 );

    // the camera
    if ( formP < 0.5 && viewP < 0.5 ) // down past the spirals, looking in and down
    {
        float a = 0.085 * t, r = 21.0 + 2.0 * sin( 0.05 * t );
        eye = vec3( r * sin( a ), 8.0 - sink, r * cos( a ) );
        look = vec3( 5.0 * sin( a + 1.5 ), -2.0 - sink, 5.0 * cos( a + 1.5 ) ) - eye;
        vEnd = normalize( vec3( sin( a + 2.4 ), 0.55, cos( a + 2.4 ) ) );
    }
    else if ( formP < 0.5 ) // along a spiral, between two tracks
    {
        float a = 0.36 * t, h = 5.6 - DROP * a / TURN, r = 12.0 + 0.4 * sin( 0.11 * t );
        sink = -h;
        eye = vec3( r * sin( a ), h, r * cos( a ) );
        look = vec3( 9.4 * sin( a + 0.85 ), h - 2.1, 9.4 * cos( a + 0.85 ) ) - eye;
        vEnd = normalize( vec3( sin( a + 1.8 ), 0.60, cos( a + 1.8 ) ) );
    }
    else
    {
        float z = 4.2 * t, c = 0.05 * t;
        vec2  o = viewP < 0.5 ? vec2( 1.6 * sin( 0.07 * t ), 1.2 * cos( 0.09 * t ) ) : 3.4 * vec2( sin( c ), cos( c ) );
        eye = vec3( line( z ) + o, z );
        look = vec3( line( z + 20.0 ) - ( viewP < 0.5 ? 0.0 : 0.9 ) * o, z + 20.0 ) - eye;
        roof = vec3( sin( 0.10 * sin( 0.05 * t ) + ( viewP < 0.5 ? 0.0 : 0.6 * sin( 0.04 * t ) ) ), 1.0, 0.0 );
        vEnd = normalize( vec3( 0.35, 0.45, 0.80 ) );
    }
    look = normalize( look );

    bool hide = false;
    vKind = 1;
    vTrack = 0;
    vRun = vec2( 0.0 );
    if ( tower )
    {
        if ( id > 11 ) // twelve of them are enough
            hide = true;
        else
        {
            vec3 p = attrA.xyz * TOWER_SIZE + TOWER_MID;
            p.x = -p.x;
            bool ring = p.x > 0.5 * RINGS;
            p.x -= ring ? RINGS : 0.0;
            vKind = ring ? 4 : 3;
            vLocal = p;
            if ( formP < 0.5 )
            {
                float i = floor( ( 45.0 - sink ) / DROP ) - float( id ), y = DROP * i;
                if ( ring ) // they turn, one this way, the next the other
                {
                    float a = 0.09 * t * ( 2.0 * mod( i, 2.0 ) - 1.0 ) + i;
                    p.xz = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * p.xz;
                    n.xz = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * n.xz;
                }
                w = p + vec3( 0.0, y, 0.0 );
                vRun = vec2( atan( p.x, p.z ), w.y );
                vRun.x += vRun.x < -2.88 ? TURN : 0.0; // between two panels, not through one
                vTrack = int( mod( i, 32.0 ) );
            }
            else // the rings are the portals
            {
                float i = floor( eye.z / 27.0 ) + float( id ), z = 27.0 * i,
                      a = 0.07 * t * ( 2.0 * mod( i, 2.0 ) - 1.0 );
                p = vec3( p.x, p.z, p.y ) * vec3( 3.6, 3.6, 2.6 );
                n = vec3( n.x, n.z, n.y );
                p.xy = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * p.xy;
                n.xy = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) ) * n.xy;
                w = p + vec3( line( z ), z );
                vTrack = int( mod( i, 32.0 ) );
                hide = !ring || id > 6;
            }
        }
    }
    else if ( !sky )
    {
        vec3 p = attrA.xyz * TRACK_SIZE + TRACK_MID;
        p.x = -p.x;
        int   k = 0;
        float i, first;
        if ( formP < 0.5 )
        {
            k = float( id ) < SPIRAL[1].z ? 0 : float( id ) < SPIRAL[2].z ? 1
                                                                          : 2;
            float r = SPIRAL[k].x, steep = sqrt( r * r * TURN * TURN / ( DROP * DROP ) + 1.0 ); // metres of track a
                                                                                                // metre down
            float many = SPIRAL[k + 1].z - SPIRAL[k].z;
            first = floor( ( ( SPIRAL[k].y + sink - 2.0 ) * steep ) / PIECE - 0.42 * many );
            i = first + float( id ) - SPIRAL[k].z;
        }
        else
        {
            k = id % BRAID;
            i = floor( eye.z / PIECE ) - 2.0 + float( id / BRAID );
            hide = id / BRAID > 23;
        }
        vTrack = k;
        bool  ball = p.z > 30.0, arm = !ball && p.z > 10.0;
        float s = PIECE * i, x = p.x;
        if ( ball )
        {
            s += PIECE * fract( phase( k ) );
            p.z -= BALLS;
            vKind = 2;
        }
        else if ( arm )
        {
            s += 0.5 * PIECE;
            p.z -= ARMS;
            hide = hide || formP > 0.5;
        }
        else
            s += x;
        vec3 up, u0, u1, at = course( k, s, up ),
                         way = normalize( course( k, s + 0.05, u1 ) - course( k, s - 0.05, u0 ) );
        up = normalize( up - way * dot( up, way ) );
        vec3 side = cross( way, up );
        vRun = vec2( s / PIECE, arm ? x * SPIRAL[k].x : 0.0 );
        vLocal = p;
        if ( ball )
        {
            w = at + p;
            vLocal = normalize( p + 1e-6 );
        }
        else if ( arm ) // from the spine to the column
        {
            vec3 in_ = -normalize( vec3( at.x, 0.0, at.z ) );
            w = at + up * -1.38 + in_ * x * ( SPIRAL[k].x - 2.8 ) + vec3( 0.0, p.y + 1.38, 0.0 )
                + cross( in_, vec3( 0.0, 1.0, 0.0 ) ) * p.z;
            n = in_ * n.x + vec3( 0.0, n.y, 0.0 ) + cross( in_, vec3( 0.0, 1.0, 0.0 ) ) * n.z;
        }
        else
        {
            w = at + up * p.y + side * p.z;
            n = way * n.x + up * n.y + side * n.z;
        }
    }
    if ( hide )
        w = eye - look * 80.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one backdrop for all, the last to be drawn
        n = vec3( 0.0 );
        vKind = 0;
    }
    gl_Position = project( w, eye, look, normalize( roof ) );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;
    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vEye = eye;
}
