#version 330 core
/*****************************************************************************\
 *                              FxKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FX KALEIDOSCOPE: classic radial mirror-fold -- the polar angle is wrapped and mirrored into "sides" repeating
 *  wedges, slowly rotating.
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
uniform float     audioPhase;    ///< music advances the fold rotation
uniform float     audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).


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

    // (1.5, not 4: at four the frame's rim lay eight units out, the turn moved its samples there across whole
    // repeats of the picture, and their seams ran through the frame -- 23 jumps of up to 33 times on the bench with
    // the event piece, 04.12.2026)
    p = 1.5 * ( 1.0 - 0.08 * audioSwell ) * p;

    // cartesian to polar coordinates
    float r = length( p );
    float a = atan( p.y, p.x );

    // kaleidoscope
    float sides_k = .5 * float( gSides );
    float tau = 1. * 1.047;
    a = mod( a, tau / sides_k );
    a = abs( a - tau / sides_k / 2. );
    a += time * speed + 0.15 * audioPhase; // rotate, music adds spin

    // polar to cartesian coordinates
    p = r * vec2( cos( a ), sin( a ) );

    // mirrored, not repeated: the picture meets itself at its edges without a seam
    vec2 uv = abs( fract( ( p + 0.5 ) * 0.5 ) * 2.0 - 1.0 );
    return interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv );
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
