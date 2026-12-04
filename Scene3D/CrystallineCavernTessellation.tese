#version 430 core
/*****************************************************************************\
 *                              CrystallineCavernTessellation.tese
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Tessellation-evaluation stage companion to CrystallineCavernTessellation.frag -- see that file's header for this
 *  scene's description.
 *
 *  @author René Weller
 */
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( quads, fractional_odd_spacing, ccw ) in;

in vec3 tcPos[]; ///< Pos (from the tessellation control stage).
in vec2 tcUV[];  ///< UV (from the tessellation control stage).

uniform mat4  projM;         ///< Projection matrix.
uniform float eyeOff;        ///< Stereo eye offset (0 in mono).
uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow; ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

out vec3  tePos;     ///< Pos (from the tessellation evaluation stage).
out vec3  teNormal;  ///< Normal (from the tessellation evaluation stage).
out vec2  teUV;      ///< UV (from the tessellation evaluation stage).
out float teCrystal; ///< Crystal (from the tessellation evaluation stage).

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 234.34, 435.345 ) );
    p += dot( p, p + 34.23 );
    return fract( p.x * p.y );
}

/**  Periodic in x over `px` cells.
 *
 * @param x   The point. (in)
 * @param px  Period in x (cells). (in)
 *
 * @return
 *   Distance to the nearest cell centre.
 *
 * The cavern is a CLOSED tube now, so uv.x = 0 and uv.x = 1 are the SAME generator; seeding the cells from an unwrapped
 * index put a different crystal field on either side of that seam and opened a crack running the full length of the
 * tunnel (measured step in the wall radius: 0.46 mean, 1.39 peak, on a tube of radius 3.2).  Wrapping the CELL INDEX --
 * and not the sample point -- makes the field tile while leaving every distance in the cell exact, so the crystals look
 * identical, minus the crack.
 **/
float voronoi( vec2 x, float px )
{
    vec2  n = floor( x );
    vec2  f = fract( x );
    float m = 8.0;
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 g = vec2( float( i ), float( j ) );
            vec2 c = n + g;
            c.x = mod( c.x, px );
            vec2  o = vec2( hash21( c ), hash21( c + vec2( 13.1, 7.3 ) ) );
            vec2  r = g + o - f;
            float d = dot( r, r );
            m = min( m, d );
        }
    }
    return sqrt( m );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float u = gl_TessCoord.x;
    float v = gl_TessCoord.y;

    vec2 uv = mix( mix( tcUV[0], tcUV[1], u ), mix( tcUV[3], tcUV[2], u ), v );

    // Tunnel / cavern cylindrical fold.
    // 4.2 rad is only 240 degrees: the cavern was an open trough that left a
    // wedge of the frame empty on either side (measured occ 0.36). A full turn
    // closes the tube around the camera, and the two ends of the uv range land
    // on the same generator so the seam is a line, not a gap.
    float angle = ( uv.x - 0.5 ) * 6.2831853;
    float cavern_radius = 3.2 + 0.5 * sin( uv.y * 8.0 - time * 0.5 );

    // Voronoi crystal cluster displacement, 16 cells around the tube so the
    // field tiles across the closed seam (see voronoi() above).
    float v_crystal = voronoi( uv * vec2( 16.0, 32.0 ), 16.0 );
    // max(..., 0.0) is load-bearing: this voronoi reaches 1.13, so 1.0 -
    // v_crystal goes NEGATIVE on part of the surface, and pow(x, 2.2) with x < 0
    // is UNDEFINED in GLSL -- in practice NaN, which propagates through r into
    // gl_Position and throws the whole patch off screen.
    float crystal_height = max( 1.0 - v_crystal, 0.0 ) * ( 0.8 + 0.6 * audioHighSlow );

    // Sharp faceted crystal spikes
    crystal_height = pow( crystal_height, 2.2 ) * 1.5;

    // Bass breathing of cavern walls.  TWO whole turns around the tube rather
    // than 10 radians: an integer number of periods is what keeps this
    // continuous across the closed seam -- cos(10) = -0.84 against cos(0) = 1
    // was a 0.55 step in the wall radius on its own.
    float wall_displace = ( sin( uv.y * 12.0 ) * cos( uv.x * 12.5663706 ) )
                          * 0.3 * ( 1.0 + 0.5 * audioBassSlow );

    // Total displacement
    float r = cavern_radius - crystal_height - wall_displace;

    // 3D position in cavern
    vec3 pos = vec3(
        sin( angle ) * r,
        cos( angle ) * r - 1.0,
        ( uv.y - 0.5 ) * 12.0 );

    // Approximate faceted surface normal
    vec3 normal = normalize( vec3( -sin( angle ), -cos( angle ), 0.0 )
                             + vec3( sin( crystal_height * 20.0 ) * 0.4, cos( crystal_height * 20.0 ) * 0.4, 0.2 ) );

    tePos = pos;
    teNormal = normal;
    teUV = uv;
    teCrystal = crystal_height;

    // Stereoscopic 3D camera projection
    vec3 vp = pos;
    vp.z += 6.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
