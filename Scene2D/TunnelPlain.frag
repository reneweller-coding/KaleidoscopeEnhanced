#version 330 core
/*****************************************************************************\
 *                              TunnelPlain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A stripped-down mirrored-segment kaleidoscope tunnel: no base
 *
 *         rotation/tilt, just the polar fold into `sides` wedges mapped onto a
 *         forward-scrolling UV. Includes an unused `clampQuadratic` helper
 *         (its call site is commented out) left over from an aspect-correction
 *         experiment.
 *
 *  audioFlip is declared but not read in main().
 *
 *  Audio Reactivity:
 *   - audioAdvance  -> adds to the forward scroll (integrated, jump-free)
 *   - audioBeat     -> brightens the final colour
 *   - audioLevel    -> brightens the final colour
 *   - audioFlatness -> WEDGE SHAPE: scales the superellipse exponent of the radial
 *                       metric, so a tonal, single-band spectrum keeps the fold's
 *                       cross-section taut and structured while a noise-like one
 *                       rounds it into a soft, organic bore
 *   - audioHat      -> RIM SHIMMER: hi-hats and cymbals brighten only the outer rim of
 *                       the tunnel mouth, leaving the deep centre untouched, so the
 *                       shimmer reads as light catching the near edge
 *   - audioLowMid   -> WARMTH: 150-500 Hz harmonic body tints the walls from cool
 *                       steel toward warm amber (luminance-matched, no exposure change)
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     speed;         ///< Speed of the motion.
uniform int       sides;         ///< Number of mirror sides.
uniform int       sidesNext;     ///< The mirror count fading in while the music changes it (0 mix: unused).
uniform float     sidesMix;      ///< How far the next count has faded in: 0 sides alone .. 1 sidesNext alone.
int               gSides; ///< The mirror count the picture is being drawn with (look() sets it: sides or sidesNext).
uniform float     power;         ///< Exponent of the distortion (the host scales it with the music).
uniform float     audioBeat;     ///< Beat envelope, 0..1.
uniform float     audioLevel;    ///< Overall loudness, 0..1.
uniform float     audioFlip;     ///< Rotation direction, +1 or -1 (flips on strong beats).
uniform float     audioAdvance;  ///< integrated, jump-free audio tunnel advance
uniform float     audioFlatness; ///< 0=tonal .. 1=noise-like -> superellipse wedge shape
uniform float     audioHat;      ///< hi-hat/cymbal onset envelope -> rim shimmer
uniform float     audioLowMid;   ///< 150-500 Hz harmonic warmth -> wall colour


/**  Folds a coordinate's x mirror-wise per whole unit (keeps the tunnel texture seamless).
 *
 * @param p  The coordinate. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 clampQuadratic( vec2 p )
{
    vec2  uv = p;
    int   vorkomma = int( floor( p.x ) );
    float nachkomma = fract( p.x );

    // scale
    nachkomma *= resolution.y / resolution.x;
    nachkomma += 0.5 * ( resolution.x - resolution.y ) / resolution.x;

    if ( vorkomma - ( vorkomma / 2 ) * 2 == 0 )
        uv.x = 1.0 - nachkomma;
    else
        uv.x = nachkomma;


    return uv;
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

    // normalize to the center
    vec2 p;
    p.x = gl_FragCoord.x;
    p.y = gl_FragCoord.y;
    p.x /= resolution.y;
    p.y /= resolution.y;
    p.x -= 0.5 * resolution.x / resolution.y;
    p.y -= 0.5;

    // Tunnel foreward
    p = 3.0 * p;


    // Spectral flatness reshapes the radial metric: a tonal, single-band
    // spectrum keeps the bore's cross-section taut and structured, a noise-like
    // one rounds it out into a soft, organic shape.  A pure per-frame SHAPE
    // parameter -- it never touches 'time', so no phase can be remapped.
    // (Multiplicative on purpose: if 'power' is unset the behaviour is exactly
    // as before, no new division-by-zero case is introduced or removed.)
    float pow_v = power * ( 0.80 + 0.40 * clamp( audioFlatness, 0.0, 1.0 ) );
    float r = pow( pow( p.x * p.x, pow_v ) + pow( p.y * p.y, pow_v ), 1.0 / ( 2.0 * pow_v ) );

    // cartesian to polar coordinates
    // float r = length(p);
    float a = atan( p.y, p.x );

    // kaleidoscope
    float sides_k = .5 * float( gSides );
    float tau = 1. * 1.047;
    a = mod( a, tau / sides_k );
    a = abs( a - tau / sides_k / 2. );

    vec2 uv;
    uv.x = ( speed * time + audioAdvance + .1 / r );
    uv.y = ( a / 3.1416 );

    // uv = clampQuadratic( uv );

    vec4 col = interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv );
    col.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before
    col.rgb *= ( 1.0 + audioBeat * 0.2 + audioLevel * 0.2 );

    // Hats catch only the RIM of the tunnel mouth (large r), never the deep
    // centre, so the shimmer reads as light glancing off the near edge rather
    // than as a full-frame flash.
    col.rgb *= 1.0 + 0.28 * clamp( audioHat, 0.0, 1.0 ) * smoothstep( 0.35, 1.30, r );

    // Low-mid harmonic body warms the walls from cool steel toward amber.
    col.rgb *= mix( vec3( 0.90, 0.96, 1.10 ), vec3( 1.10, 1.00, 0.90 ),
                    clamp( audioLowMid, 0.0, 1.0 ) );

    return clamp( col, 0.0, 1.0 );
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
