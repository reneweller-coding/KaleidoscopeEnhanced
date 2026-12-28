#version 330 core
/*****************************************************************************\
 *                              TunnelAcceleration.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A variant of the mirrored-segment kaleidoscope tunnel with its own,
 *
 *         independently tunable forward scroll speed (`speedTunnelAccel`),
 *         used to make the tunnel appear to accelerate relative to the plain
 *         Tunnel.frag pass.
 *
 *  Audio Reactivity:
 *   - audioPhase     -> adds to the wedge rotation on top of the base time*speed spin
 *                       (integrated, jump-free)
 *   - audioAdvance   -> adds to the forward scroll (integrated, jump-free)
 *   - audioKick      -> subtle brightness pulse on kicks
 *   - audioBuildUp   -> THROAT TIGHTENING: as an EDM build-up climbs, the radial term's
 *                       weight grows and perspective compresses the tunnel into a
 *                       steep, deep throat -- the punch-in that answers rising tension.
 *                       It scales only the radial term, which is ADDED to the scroll;
 *                       'time' keeps its own untouched coefficient
 *   - audioDownbeat  -> BAR ACCENT: a musically placed brightness accent on the bar's
 *                       "1", stronger and rarer than the per-kick pulse
 *   - audioUpperMid  -> METALLIC FRINGE: 2-6 kHz industrial edge splits the red and
 *                       blue channels apart along the scroll axis, giving the walls a
 *                       chromatic-aberration sheen on scraping, metallic material
 *
 *  @author René Weller
 */
out vec4          fragColor;             ///< The pixel's colour (output).
uniform vec2      resolution;            ///< Size of the render target in pixels.
uniform float     time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;                  ///< The current photo.
uniform sampler2D tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     interpolationRotation; ///< Rotation of the picture during the cross-fade (radians).
uniform float     speedTunnel;           ///< Speed of the flight through the tunnel.
uniform float     speed;                 ///< Speed of the motion.
uniform int       sides;                 ///< Number of mirror sides.
uniform int       sidesNext;             ///< The mirror count fading in while the music changes it (0 mix: unused).
uniform float     sidesMix;              ///< How far the next count has faded in: 0 sides alone .. 1 sidesNext alone.
int               gSides; ///< The mirror count the picture is being drawn with (look() sets it: sides or sidesNext).
uniform float     power;                 ///< Exponent of the distortion (the host scales it with the music).
uniform int       rotate;                ///< 1: the picture turns.
uniform float     speedTunnelAccel;      ///< Acceleration of the flight through the tunnel.
uniform float     audioPhase;            ///< integrated audio rotation phase (radians, jump-free)
uniform float     audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioMidSlow; ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float     audioAdvance;          ///< integrated audio tunnel advance (jump-free)
uniform float     audioKick;             ///< subtle brightness pulse on kicks
uniform float     audioBuildUp;          ///< 0..1 EDM tension rising toward a climax -> throat tightening
uniform float     audioDownbeat;         ///< decaying accent on the bar's "1" -> musical brightness accent
uniform float     audioUpperMid;         ///< 2k-6k Hz metallic/industrial edge -> chromatic fringe

const float Pi = 3.141592653589793; ///< Pi.

/**  The picture for one mirror count (the file description says what it draws).
 *
 * @param mirror_n  The number of mirror sides. (in)
 *
 * @return
 *   The pixel's colour.
 **/
vec4 look( int mirror_n )
{
    gSides = mirror_n;

    // normalize to the center
    vec2 p;
    p.x = gl_FragCoord.x;
    p.y = gl_FragCoord.y;
    p.x /= resolution.y;
    p.y /= resolution.y;
    p.x -= 0.5 * resolution.x / resolution.y;
    p.y -= 0.5;

    // Tunnel foreward
    p = 4.0 * p;

    float angle = 0.0;
    if ( rotate > 0 )
        angle = Pi * 0.25;

    // a rotation
    // vec2 cst = vec2( cos(interpolationRotation), sin(interpolationRotation) );
    vec2 cst = vec2( cos( angle ), sin( angle ) );
    mat2 rot = mat2( cst.x, -cst.y, cst.y, cst.x );
    p = rot * p;
    // rwrwtest

    // power was never registered in any preset (always 0, GL's unset-uniform
    // default) -- 1.0/(2.0*power) divided by zero, sending r to infinity for
    // every pixel. 1.0 reproduces the plain Euclidean length() case.
    float pow_v = ( power > 0.01 ) ? power : 1.0;
    float r = pow( pow( p.x * p.x, pow_v ) + pow( p.y * p.y, pow_v ), 1.0 / ( 2.0 * pow_v ) );

    // cartesian to polar coordinates
    // float r = length(p);
    float a = atan( p.y, p.x );

    // kaleidoscope
    float sides_k = .5 * float( gSides );
    float tau = 1.04719755; // a sixth of the turn, exactly: at 1.047 a sliver of a sector was left over
    a = mod( a, tau / sides_k );
    a = abs( a - tau / sides_k / 2. );
    a += time * speed + audioPhase; // base rotation + jump-free audio rotation

    // A build-up TIGHTENS the throat: the radial term's weight grows, so
    // perspective compresses the tunnel into a steep, deep shaft as the tension
    // climbs -- the punch-in that answers a rising EDM build.  Scales only the
    // radial term, which is ADDED to the scroll; 'time' keeps its own
    // coefficient, so no accumulated phase can be remapped.
    float throat = 0.10 * ( 1.0 + 0.38 * clamp( audioBuildUp, 0.0, 1.0 ) );

    vec2 uv;
    uv.x = ( 0.6 * speedTunnelAccel * time + 0.35 * audioAdvance + throat / r );
    uv.y = ( a / Pi );

    vec4 col = interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv );
    col.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before
                 // (03.12.2026: the frame follows the slow swell, V7d)

    // The 2-6 kHz metallic band splits red and blue apart along the scroll axis:
    // scraping, industrial material puts a chromatic-aberration sheen on the
    // walls.  A per-channel resample of the SAME image, so nothing is added.
    float fringe = 0.006 * clamp( audioSwell, 0.0, 1.0 );
    if ( fringe > 0.0001 )
    {
        vec2 uv_r = vec2( uv.x + fringe, uv.y );
        vec2 uv_b = vec2( uv.x - fringe, uv.y );
        col.r = interpolation * texture( tex0, uv_r ).r + ( 1.0 - interpolation ) * texture( tex1, uv_r ).r;
        col.b = interpolation * texture( tex0, uv_b ).b + ( 1.0 - interpolation ) * texture( tex1, uv_b ).b;
    }

    // Kicks pulse, and the bar's "1" lands a stronger, musically placed accent.
    col.rgb *= 1.0 + 0.10 * audioKick + 0.16 * clamp( audioDownbeat, 0.0, 1.0 );
    return col;
}

/**  Entry point of this shader stage: the picture for the mirror count shown, cross-faded into the next count's while
 * the music changes it.
 *
 * (The host gives both counts and their mix, AudioFeatures::sidesFrom.  Until 04.12.2026 it gave one count that stepped
 * through the integers within a third of a second, and each step changed the whole frame's symmetry in one frame.)
 **/
void main()
{
    vec4 c = look( sides );
    if ( sidesMix > 0.001 )
        c = mix( c, look( sidesNext ), clamp( sidesMix, 0.0, 1.0 ) );
    fragColor = c;
}
