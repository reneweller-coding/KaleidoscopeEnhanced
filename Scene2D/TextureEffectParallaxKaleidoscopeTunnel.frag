#version 330 core
/*****************************************************************************\
 *                              TextureEffectParallaxKaleidoscopeTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The same 32-layer retro pixel-parallax as
 *
 *         TextureEffectParallaxKaleidoscope.frag, but each layer's kaleidoscope
 *         sample is remapped into a scrolling tunnel UV (radius feeds a forward
 *         scroll coordinate, angle feeds the cross coordinate) instead of a
 *         direct planar sample, so the parallax reads as flying down a
 *         mirrored tunnel rather than orbiting over a flat mosaic.
 *
 *  Audio Reactivity:
 *   - audioAdvance  -> adds to the parallax orbit angle AND to the tunnel's forward
 *                      scroll coordinate (integrated, jump-free)
 *   - audioPhase    -> adds to the mirrored-segment rotation angle (integrated,
 *                      jump-free), on top of the base time*speed rotation
 *   - audioSwell    -> widens the orbit radius (`extend`) on slow energy swells
 *   - audioZCR      -> RETRO PIXEL GRAIN: broadband noisiness coarsens the parallax
 *                      quantisation grid, so a harsh mix breaks the tunnel into fat
 *                      lo-fi blocks and a pure tone keeps it fine. The grid step is
 *                      divided out again when the layer UV is rebuilt, so the framing
 *                      and orbit radius are untouched -- only the blockiness moves
 *   - audioFlatness -> PARALLAX DEPTH: a tonal spectrum makes the ray "hit" early, so
 *                      few layers composite and the tunnel wall reads crisp and near;
 *                      a noise-like one lets it fall deep into the stack, hazing out
 *   - audioMode     -> HAZE COLOUR: the depth fog down the tunnel is a cold blue-grey
 *                      in minor keys and a warm sand-grey in major ones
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
uniform float     speedMovement;         ///< = 5.0;
uniform float     extend;                ///< = 4000;
uniform int       direction;             ///< Direction of the turn: 1 one way, else the other.
uniform float     audioPhase;            ///< integrated audio rotation phase (radians, jump-free)
uniform float     audioAdvance;          ///< integrated tunnel advance + orbit drift (jump-free)
uniform float     audioSwell;            ///< slow energy envelope widens the orbit
uniform float     audioZCR;              ///< 0=pure tone .. 1=broadband noise -> retro pixel grain
uniform float     audioFlatness;         ///< 0=tonal .. 1=noise-like -> how deep the parallax stack reads
uniform float     audioMode;             ///< 0=minor/cold .. 1=major/warm -> depth-haze colour


const float Pi = 3.141592653589793; ///< Pi.

/**  The photo through the kaleidoscope at a coordinate.
 *
 * @param coord  Coordinate, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 getKaleidoscopeColor( vec2 coord )
{

    coord *= resolution;
    // normalize to the center
    vec2 p;
    p.x = coord.x;
    p.y = coord.y;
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
    float tau = 1. * 1.047;
    a = mod( a, tau / sides_k );
    a = abs( a - tau / sides_k / 2. );
    a += time * speed + 0.3 * audioPhase; // base rotation + jump-free audio rotation

    vec2 uv;
    uv.x = ( speedTunnel * time + 0.5 * audioAdvance + .1 / r );
    uv.y = ( a / Pi );

    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;

    // return interpolation * texture(tex0,p+0.5) + (1.0-interpolation)*texture(tex1, p + 0.5);
    // return interpolation * texture(tex0,uv) + (1.0-interpolation)*texture(tex1,uv);
}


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

    vec2 pixel; // = clampQuadratic( gl_FragCoord );
    pixel.x = gl_FragCoord.x - resolution.x * .5;
    // pixel.y = gl_FragCoord.y - (resolution.y/resolution.x)*resolution.x*.5;
    pixel.y = gl_FragCoord.y - resolution.y * .5;


    // float speedMovement = 5.0;
    // float extend = 4000;

    // pixellate.  audioZCR coarsens the quantisation STEP: noisy, broadband
    // material breaks the parallax into fat lo-fi blocks, a pure tone keeps it
    // fine.  The same step is divided back out when the layer UV is rebuilt
    // below (and the orbit offset is expressed in the same grid units), so the
    // framing, zoom and orbit radius are all unchanged -- only the block size
    // moves.  A plain per-frame grid parameter; it never scales a time term.
    const float pixel_size = 0.25;
    float       quant = pixel_size * ( 1.0 + 0.70 * clamp( audioZCR, 0.0, 1.0 ) );
    pixel = floor( pixel / quant );

    // vec2 offset = vec2(time*3000.0,pow(max(-sin(time*.2),.0),2.0)*16000.0)/pixel_size;
    // vec2 offset = vec2(pow(cos(time*.2),2.0)*16000.0,pow(sin(time*.2),2.0)*16000.0)/pixel_size;

    float rot_dir = 1.0;
    if ( direction > 0 )
        rot_dir = -1.0;


    float orbit = speedMovement * time * .2 + 0.15 * audioAdvance; // jump-free audio drift
    float ext = extend * ( 1.0 + 0.12 * audioSwell );              // orbit widens on swells
    vec2  offset = vec2( cos( orbit ) * ext, sin( rot_dir * orbit ) * ext ) / quant;
    // vec2 offset = vec2(cos(speedMovement*.2)*extend,sin(speedMovement*.2)*extend)/pixel_size;

    // resolution.y/resolution.x*

    // Spectral flatness decides how DEEP the ray falls into the 32-layer stack
    // before it counts as a hit: a tonal, single-band spectrum hits early (crisp,
    // near tunnel wall), a noise-like one sinks deep down the tunnel and hazes out.
    // (centred on the original 1.0; the `i == 31` guard below keeps the last
    // layer always hitting, which the fixed threshold used to do implicitly.)
    float hit_scale = 1.15 - 0.30 * clamp( audioFlatness, 0.0, 1.0 );
    // ...and the musical mode colours the depth fog those deep layers fade into.
    vec3 haze = mix( vec3( 0.42, 0.46, 0.58 ), vec3( 0.58, 0.52, 0.42 ),
                     clamp( audioMode, 0.0, 1.0 ) );

    vec3 col = vec3( 0.0 );
    for ( int i = 0; i < 32; ++i )
    {
        // parallax position, whole pixels for retro feel
        // float depth = 20.0+float(i);
        float depth_factor = 60.0;
        float depth = depth_factor + float( i );
        vec2  uv = pixel + floor( offset / depth );

        uv /= resolution.xy;
        uv *= depth / depth_factor;
        // uv *= 0.4*pixel_size;
        uv *= 0.8 * quant;

        col = getKaleidoscopeColor( uv + .5 ); // interpolation * texture(tex0,uv+.5) +
                                               // (1.0-interpolation)*texture(tex1, uv+.5);
        // texture( iChannel0, uv+.5 ).rgb;

        if ( 1.0 - col.y < float( i + 1 ) / 32.0 * hit_scale || i == 31 )
        {
            // col = mix( vec3(.4,.6,.7), col, exp2(-float(i)*.1) );
            col = mix( haze, col, exp2( -float( i ) * .1 ) );
            break;
        }
    }

    return vec4( col, 1.0 ); // vec4( getKaleidoscopeColor( pixel+.5 ), 1.0 );//vec4(col,1.0);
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
