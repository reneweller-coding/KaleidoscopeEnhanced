#version 330 core
/*****************************************************************************\
 *                              TunnelReverse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Two mirrored-segment kaleidoscope tunnels blended 50/50: a forward
 *
 *         layer (same construction as Tunnel.frag) and a second layer whose
 *         rotation and radial mapping run in the opposite sense, so the two
 *         tunnels shear against each other rather than simply co-scrolling.
 *
 *  Audio Reactivity:
 *   - audioPhase     -> adds to the wedge rotation of BOTH layers (integrated, jump-free)
 *   - audioAdvance   -> adds to the forward layer's scroll but is SUBTRACTED (opposite
 *                       sign, half weight) from the reverse layer's, so the reverse
 *                       tunnel visibly recedes on energetic passages
 *   - audioKick      -> subtle brightness pulse on the combined result
 *   - audioBuildUp   -> LAYER TAKEOVER: as tension climbs the 50/50 blend tips toward
 *                       the RECEDING layer, so a build-up visibly pulls the image
 *                       backwards against the forward tunnel before the release
 *   - audioSpread    -> DEPTH MISMATCH: the reverse layer's radial term gets its own
 *                       spread-driven weight, so a wide spectrum pushes the two
 *                       tunnels' perspectives apart and the shear becomes obvious.
 *                       It scales only the radial term, which is ADDED to the scroll;
 *                       'time' keeps its own untouched coefficient
 *   - audioRoughness -> GRIND: dissonance ripples the reverse layer's angular
 *                       coordinate along the radius (the forward layer stays
 *                       straight), so the two tunnels visibly grate against each other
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
uniform float     speedTunnelReverse;    ///< Speed of the flight out of the tunnel.
uniform int       rotate;                ///< a bool in the config -> uploaded with glUniform1i
uniform float     audioPhase;            ///< integrated audio rotation phase (radians, jump-free)
uniform float     audioAdvance;          ///< integrated audio tunnel advance (jump-free)
uniform float     audioKick;             ///< subtle brightness pulse on kicks
uniform float     audioBuildUp;          ///< 0..1 EDM tension -> blend tips toward the receding layer
uniform float     audioSpread;           ///< 0=narrow spectrum .. 1=wide -> depth mismatch between the layers
uniform float     audioRoughness;        ///< 0=consonant .. 1=dissonant -> the reverse layer grinds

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

    vec2 porg = p;


    float angle = 0.0;
    if ( rotate > 0 )
        angle = Pi * 0.25;

    // a rotation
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
    float tau = 1. * 1.047;
    a = mod( a, tau / sides_k );
    a = abs( a - tau / sides_k / 2. );
    a += time * speed + audioPhase; // base rotation + jump-free audio rotation

    vec2 uv;
    uv.x = ( speedTunnel * time + audioAdvance + .1 / r );
    uv.y = ( a / 3.1416 );

    vec4 color1 = interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv );
    color1.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before


    // Tunnel Backward
    p.x = porg.x;
    p.y = porg.y;

    cst = vec2( cos( interpolationRotation ), sin( interpolationRotation ) );
    rot = mat2( cst.x, cst.y, -cst.y, cst.x );
    p = rot * p;


    // cartesian to polar coordinates
    // r = length(p);
    r = pow( pow( p.x * p.x, pow_v ) + pow( p.y * p.y, pow_v ), 1.0 / ( 2.0 * pow_v ) );
    a = atan( p.y, p.x );

    // kaleidoscope
    float sides_t2 = 0.5 * float( gSides );
    a = mod( a, tau / sides_t2 );
    a = abs( a - tau / sides_t2 / 2. );
    a += time * speed + audioPhase; // base rotation + jump-free audio rotation

    // the reverse layer RECEDES with the music (opposite sign), so the two
    // tunnels shear against each other on energetic passages.  Spectral spread
    // additionally pushes the two layers' PERSPECTIVES apart: only the reverse
    // layer's radial weight moves, so a wide, rich spectrum makes the depth
    // mismatch -- and with it the shear -- unmistakable.  The radial term is
    // ADDED to the scroll; 'time' keeps its own untouched coefficient.
    float throat2 = 0.10 * ( 0.78 + 0.44 * clamp( audioSpread, 0.0, 1.0 ) );
    uv.x = ( speedTunnelReverse * time - 0.5 * audioAdvance + throat2 / r );
    // Dissonance makes the two tunnels GRATE: only the reverse layer's angular
    // coordinate ripples (radially, no time term), so the layers grind visibly.
    uv.y = ( a / Pi ) + 0.035 * clamp( audioRoughness, 0.0, 1.0 ) * sin( r * 6.5 );

    vec4 color2 = interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv );
    color2.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before

    // Combine Plain and Reverse.  A build-up tips the 50/50 blend toward the
    // RECEDING layer, so rising tension visibly pulls the image backwards.
    float mix_rev = 0.5 + 0.22 * clamp( audioBuildUp, 0.0, 1.0 );
    return mix( color1, color2, mix_rev ) * ( 1.0 + 0.10 * audioKick );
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
