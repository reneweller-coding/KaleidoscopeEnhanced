#version 330 core
/*****************************************************************************\
 *                           CollisionCathedral.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CollisionCathedral.frag: the camera's path, the detector put together from twelve sectors, the
 *  cavern from its bays, and the ribbons bent into the tracks of the collisions (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float audioAmbient;     ///< How calm the music is, 0..1 (1: a drone).
uniform float audioBarPhase;    ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float audioChroma[12];  ///< Loudness of the twelve pitch classes, 0..1.
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform int   meshInstances;    ///< Number of instances the scene draws: sectors, and bays.

uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float orderP; ///< The tracks: 0 each sector its own, 1 the same in all twelve, 2 mirrored in each as well.
uniform float hueP;   ///< The tracks' colours, radians.

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame, metres (a track: how far along it and across it).
out vec3      vTone;   ///< A track's light.
flat out int  vPart;   ///< 0 the dark behind the machine, 1 the detector, 2 a bay, 3 the end wall, 4 a track.
flat out int  vId;     ///< The sector's or the bay's number.
flat out vec3 vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/detector.py): the longest side of each model and the middle of its box.
const float SECTOR_SIZE = 8.0126;
const vec3  SECTOR_MID = vec3( -0.1456, 4.0662, -1.25 ); ///< Middle of the sector's box, x mirrored as in the file.
const float BAY_SIZE = 63.2258;                          ///< Longest side of the bay's file.
const vec3  BAY_MID = vec3( 0.0, 2.5611, 31.5879 );      ///< Middle of its box.
const float BAY = 6.0;                                   ///< Length of a bay, metres.
const float WALL = 60.0;                                 ///< The end wall lies this far off in the bay's file.
const float RIBBON = 1.4;                                ///< The plane of the ribbons in the sector's file.
const float TURN = 6.2831853;                            ///< A full turn.
const float SPHERE = 3.50;                               ///< The tracks end this far from the collision point.
const vec4  AIM_LO = vec4( 0.39, 0.63, 0.80, 0.98 );     ///< The rings a sector's four tracks end in: from this angle,
const vec4  AIM_HI = vec4( 0.55, 0.78, 0.96, 1.14 );     ///< to that one off the beam, radians.
const vec4  BEND = vec4( 0.35, 1.30, 0.40, 0.085 );      ///< A track's bend from, to; its azimuth's range; its drift.
const vec4  LIFE = vec4( 0.55, 0.80, 1.80, 0.28 );       ///< A head arrives, a tail leaves, arrives; calm clock, Hz.
const float BEATS = 4.0;                                 ///< Beats in a bar: so many different collisions.
const vec3  CALM = vec3( 0.35, 0.75, 0.8 );              ///< Where the slow clock takes over, from, to; its start.
const vec4  DICE = vec4( 3.77, 11.3, 5.31, 0.7 );        ///< Steps of chance: collision, track, sector; least drift.
const vec2  CLOCK = vec2( 1.9, 47.1 );                   ///< Where chance starts: for the beats, for the slow clock.
const vec4  DYE = vec4( 0.23, 0.31, 2.1, 4.2 );          ///< Steps of hue: a track, by chance; lag of green, blue.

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

/**  One of the collisions one sees at a time (the same function in the .frag).
 *
 * @param slot  0 the last beat's, 1 that of the beat before, 2 one of a slow clock of its own for calm music. (in)
 * @param pair  Which pair of its tracks, 0 or 1: on the slow clock they take turns, so it never gets dark. (in)
 * @param num   Its number. (out)
 *
 * @return
 *   Its age, 0..2 (one a beat), and its strength, 0..1.
 **/
vec2 collision( int slot, int pair, out float num )
{
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient );
    if ( slot == 2 )
    {
        float c = sceneTime * LIFE.w + CALM.z + 0.5 * float( pair );
        num = floor( c );
        return vec2( 2.0 * fract( c ), calm );
    }
    float b = audioBarPhase * BEATS, n = min( floor( b ), BEATS - 1.0 );
    num = mod( n + BEATS - float( slot ), BEATS );
    return vec2( b - n + float( slot ), 1.0 - calm );
}

/**  Where one of a sector's tracks ends and how it bends (the same function in the .frag).
 *
 * @param calm  Is it one of the slow clock's collisions? (in)
 * @param num   The collision's number. (in)
 * @param j     Which of the sector's tracks, 0..3. (in)
 * @param k     The sector. (in)
 *
 * @return
 *   The end's angle off the beam, its azimuth from the sector's middle, the bend, all radians; and a random number.
 *
 * The aim wanders slowly, so that the same beat of the next bar looks a little different.
 **/
vec4 aim( bool calm, float num, int j, int k )
{
    int  pair = orderP > 1.5 ? j / 2 : j;
    vec3 h = dice( num * DICE.x + float( pair ) * DICE.y + ( calm ? CLOCK.y : CLOCK.x )
                   + ( orderP > 0.5 ? 0.0 : float( k ) * DICE.z ) );
    vec3 g = 0.5 + 0.5 * sin( sceneTime * BEND.w * ( DICE.w + h.yzx ) + TURN * h.zxy );
    int  ring = orderP > 1.5 ? 2 * pair + ( h.x > 0.5 ? 1 : 0 ) : j;
    vec4 r = vec4( mix( AIM_LO[ring], AIM_HI[ring], g.x ), ( g.y - 0.5 ) * BEND.z, mix( BEND.x, BEND.y, g.z ), h.x );
    return j % 2 == 0 ? r : vec4( r.x, orderP > 1.5 ? -r.y : r.y, -r.z, r.w );
}

/**  A place on a track.
 *
 * @param a  Its end and its bend (see aim). (in)
 * @param k  The sector. (in)
 * @param s  How far along, 0 at the collision, 1 at its end. (in)
 *
 * @return
 *   The place in the detector's frame (x right, y up, z out of the detector).
 **/
vec3 along( vec4 a, int k, float s )
{
    float r = SPHERE * sin( a.x ) * sin( a.z * s ) / sin( a.z ), p = TURN / 12.0 * float( k ) + a.y - a.z * ( 1.0 - s );
    return vec3( r * sin( p ), r * cos( p ), -SPHERE * cos( a.x ) * s );
}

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
 * The world is left-handed: x to the right, y up, z away from the camera, into the detector.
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
    clip.z = clip.w - 0.24;
    return clip;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, hall = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID, bay = meshInstances - 1 - id; // the nearest bay first: what it hides costs nothing
    float t = sceneTime;
    vec3  up = vec3( 0.0, 1.0, 0.0 );

    // the camera: the collision point is the origin, the cavern runs towards -z
    vec3 eye, aimAt = vec3( 0.0 );
    if ( viewP < 0.5 ) // along the cavern to the open detector
    {
        eye = vec3( -2.6 + 1.6 * sin( 0.050 * t ), -5.2 + 1.0 * sin( 0.037 * t + 0.5 ),
                    -13.5 - 25.0 * exp( -t / 32.0 ) );
        aimAt = vec3( 0.0, -0.5, 0.0 );
    }
    else if ( viewP < 1.5 ) // on its axis, turning slowly
    {
        eye = vec3( 0.0, 0.0, -10.4 + 4.0 * cos( 0.070 * t + 0.6 ) );
        up = vec3( sin( 0.040 * t ), cos( 0.040 * t ), 0.0 );
    }
    else if ( viewP < 2.5 ) // close, from the side over the bowl
    {
        float a = -0.75 + 0.55 * sin( 0.052 * t );
        eye = vec3( 5.4 * sin( a ), 1.5 + 0.9 * sin( 0.043 * t + 1.0 ), -5.4 * cos( a ) );
        aimAt = vec3( 0.0, 0.0, 1.3 );
    }
    else if ( viewP < 3.5 ) // from a gallery
    {
        eye = vec3( -8.0 + 0.5 * sin( 0.05 * t ), 3.0 + 0.3 * sin( 0.041 * t ), -9.5 - 13.5 * exp( -t / 48.0 ) );
        aimAt = vec3( 0.6, -0.6, 0.0 );
    }
    else // low over the floor
    {
        eye = vec3( 1.9 * sin( 0.045 * t + 0.4 ), -8.1 + 0.25 * sin( 0.06 * t ), -13.0 - 17.0 * exp( -t / 28.0 ) );
        aimAt = vec3( 0.0, -2.4, 0.0 );
    }
    vec3 look = normalize( aimAt - eye );

    vec3 w, n, local;
    int  part = sky ? 0 : hall ? 2
                               : 1;
    vTone = vec3( 0.0 );
    if ( hall )
    {
        local = attrA.xyz * BAY_SIZE + BAY_MID;
        n = attrB.xyz;
        if ( local.z > 0.5 * WALL ) // the end wall is drawn once
        {
            local.z -= WALL;
            part = 3;
            w = bay == 0 ? vec3( -local.x, local.y, -local.z ) : eye - look * 50.0;
        }
        else
            w = vec3( -local.x, local.y, -local.z - BAY * float( bay ) );
        n = vec3( -n.x, n.y, -n.z );
        local.x = -local.x;
    }
    else
    {
        local = attrA.xyz * SECTOR_SIZE + SECTOR_MID;
        local.x = -local.x;
        if ( local.z > RIBBON - 0.2 ) // a ribbon: a track
        {
            part = 4;
            float y = ( local.y - 1.0 ) / 0.5;
            int   i = int( floor( y + 0.5 ) ), slot = i / 4, j = i % 4;
            float num, u = clamp( local.x / 3.0 + 0.5, 0.0, 1.0 ), side = y - float( i ) > 0.0 ? 1.0 : -1.0;
            vec2  c = collision( slot, j / 2, num );
            vec4  a = aim( slot == 2, num, j, id );
            float head = smoothstep( 0.0, LIFE.x, c.x ), tail = smoothstep( LIFE.y, LIFE.z, c.x );
            float s = mix( tail, head, u ), note = smoothstep( 0.10, 0.70, audioChroma[id] );
            vec3  p0 = along( a, id, s ), p1 = along( a, id, s + 0.01 );
            p0.z = -p0.z;
            p1.z = -p1.z;
            vec3  v = p0 - eye;
            float wide = length( v ) * 0.0024 * c.y * ( 0.62 + 0.68 * note ) * smoothstep( 0.0, 0.16, u )
                         * ( 1.0 - smoothstep( 0.96, 1.0, u ) );
            w = p0 + normalize( cross( p1 - p0, v ) + 1e-6 ) * side * wide;
            n = -normalize( v );
            vec3 hue = 0.5 + 0.5 * cos( hueP + TURN * ( DYE.x * float( j ) + DYE.y * a.w ) + vec3( 0.0, DYE.zw ) );
            vTone = mix( hue * hue * hue * 1.25, vec3( 1.0 ),
                         0.04 + 0.70 * smoothstep( 0.80, 1.0, u ) * ( 1.0 - head * head * head ) )
                    * ( 1.0 + 1.2 * note );
            local = vec3( u, side, 0.0 );
        }
        else
        {
            float a = TURN / 12.0 * float( id ), c = cos( a ), s = sin( a );
            w = vec3( local.x * c + local.y * s, local.y * c - local.x * s, -local.z );
            n = vec3( -attrB.x * c + attrB.y * s, attrB.y * c + attrB.x * s, -attrB.z );
        }
    }
    if ( sky )
    {
        part = 0;
        w = eye + attrA.xyz * ( bay == 0 ? 1.0 : 0.0 ); // one backdrop for all the instances, the last to be drawn
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vLocal = local;
    vPart = part;
    vId = hall ? bay : id;
    vEye = eye;
}
