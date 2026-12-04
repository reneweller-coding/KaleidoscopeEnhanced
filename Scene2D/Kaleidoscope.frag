#version 330 core
/*****************************************************************************\
 *                              Kaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The classic kaleidoscope fold: photo pixels are read back through a polar mirror-and-repeat of `sides` segments,
 *  with an optional superellipse warp via the `power` exponent.
 *
 *  audioLevel, audioFlip, audioCentroid, audioFlux and audioValence are declared and documented here but are not
 *  read by
 *  this shader's own logic; the mood colour, saturation and loudness brightness they describe are applied globally
 *  afterwards, in the final present pass.
 *
 *  Audio Reactivity:
 *   - audioPhase      -> integrated, jump-free rotation angle added directly to the
 *                        segment angle, so the pattern spins in step with the music
 *                        without ever snapping
 *   - audioBeat       -> a very subtle radial zoom-breath, blended in at low strength
 *                        by design (an earlier, stronger beat flash was tiring)
 *   - audioMode       -> ROSETTE SHAPE: the superellipse exponent of the radial metric.
 *                        Minor keys pinch the fold into a spiky, star-like rosette,
 *                        major keys round it out into full, blooming petals
 *   - audioHarmChange -> CHORD-CHANGE BREATH: every chord/key move gives the rosette a
 *                        visible zoom pulse, so the harmony -- not just the drums --
 *                        drives the pattern's punctuation
 *   - audioRoughness  -> WAVY MIRROR GLASS: sensory dissonance ripples the folded
 *                        segment angle along the radius, so consonant passages have
 *                        perfectly straight mirror seams and rough clusters bend them
 *                        like old, warped kaleidoscope glass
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
uniform float     speed;                 ///< Speed of the motion.
uniform int       sides;                 ///< Number of mirror sides.
uniform int       sidesNext;             ///< The mirror count fading in while the music changes it (0 mix: unused).
uniform float     sidesMix;              ///< How far the next count has faded in: 0 sides alone .. 1 sidesNext alone.
int               gSides; ///< The mirror count the picture is being drawn with (look() sets it: sides or sidesNext).
uniform float     power;                 ///< Exponent of the distortion (the host scales it with the music).
uniform int       rotate;                ///< 1: the picture turns.
// Audio reactivity
uniform float audioBeat;       ///< beat pulse decay 0..1
uniform float audioSwell;      ///< slow envelope, the calm replacement for the fast one (V7d)
uniform float audioLevel;      ///< smoothed loudness 0..1
uniform float audioFlip;       ///< rotation direction: +1 or -1
uniform float audioCentroid;   ///< tonal brightness 0=dark drone, 1=bright shimmer
uniform float audioFlux;       ///< spectral flux 0..1
uniform float audioPhase;      ///< integrated audio rotation phase (radians, jump-free)
uniform float audioValence;    ///< mood pleasantness 0..1 (low=tense/dark, high=happy)
uniform float audioMode;       ///< 0=minor/dark .. 1=major/bright -> rosette superellipse shape
uniform float audioHarmChange; ///< spikes on chord/key changes -> zoom breath
uniform float audioRoughness;  ///< 0=consonant .. 1=dissonant -> wavy mirror-glass ripple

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

    // power was never registered in any preset, so it was always 0 (GL's
    // unset-uniform default) -- 1.0/(2.0*power) is a division by zero,
    // sending r to infinity for every pixel and blanking the whole fold.
    // 1.0 reproduces the plain Euclidean length() case (the commented-out
    // fallback below), the correct "no warp" default.
    float pow_v = ( power > 0.01 ) ? power : 1.0;
    // The musical mode reshapes the radial metric itself: minor keys push the
    // superellipse exponent below 1 (a pinched, spiky star rosette), major keys
    // above it (full, rounded petals).  A pure per-frame SHAPE parameter -- it
    // never touches 'time', so no accumulated phase can be remapped by it.
    pow_v *= 0.82 + 0.36 * clamp( audioMode, 0.0, 1.0 );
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
    // Dissonance bends the mirror seams: a radius-dependent ripple, so straight
    // segment borders turn into warped, old-glass edges on rough clusters.
    // Purely spatial (function of r only) -- no time term is involved.
    a += 0.055 * clamp( audioRoughness, 0.0, 1.0 ) * sin( r * 8.5 );

    // polar to cartesian coordinates
    p = r * vec2( cos( a ), sin( a ) );

    vec4 col = interpolation * texture( tex0, p + 0.5 ) + ( 1.0 - interpolation ) * texture( tex1, p + 0.5 );
    col.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before

    // --- Beat: a VERY subtle radial breath only ---
    // The strong beat zoom/brightness flash was tiring on the eyes; the rhythmic
    // accent now lives in the gentle corner spotlights of the final present pass.
    // Harmonic changes punctuate the rosette the way beats punctuate the drums:
    // every chord/key move rides the same gentle zoom breath, so the pattern
    // answers the HARMONY as well as the rhythm.
    float hcdf = clamp( audioHarmChange, 0.0, 1.0 );
    float zoom_k = 1.0 + audioSwell * 0.04;
    vec2  p_zoomed = p / zoom_k;
    vec4  col_zoomed = interpolation * texture( tex0, p_zoomed + 0.5 )
                       + ( 1.0 - interpolation ) * texture( tex1, p_zoomed + 0.5 );
    col_zoomed.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before
    col = mix( col, col_zoomed, min( audioBeat * 0.18 + hcdf * 0.30, 0.45 ) );

    // Mood colour / saturation / loudness-brightness are applied GLOBALLY in the
    // final present pass; no per-effect brightness flash here.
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
