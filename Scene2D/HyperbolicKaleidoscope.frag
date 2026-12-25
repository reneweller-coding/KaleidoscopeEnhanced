#version 330 core
/*****************************************************************************\
 *                              HyperbolicKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC KALEIDOSCOPE: a kaleidoscope folded in the Poincare disc.
 *
 *  A flat kaleidoscope has p mirrors meeting at one point; this one reflects across the edges of a regular {p,q}
 *  polygon of the hyperbolic plane, so infinitely many chambers crowd toward the rim, each a smaller copy of the
 *  last.  The camera drives toward the rim forever: a hyperbolic translation by exactly one polygon step is a
 *  symmetry of the tiling, so the drive is periodic and the wrap invisible.  Outside the disc the picture is the
 *  disc inverted in its own rim, so the screen is full.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the drive toward the rim (music-paced, periodic)
 *    audioSwell   -> the disc breathes on builds (slow)
 *    audioKick    -> the mirror seams flash
 *    audioSwell   -> chamber brightness
 *    audioMelodyPitch -> hue of the chamber generations
 *
 *  Per-activation variety: sidesP (p = 4, 6 or 8), qP (q within the
 *  hyperbolic range), speedP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float sidesP; ///< Sides knob: p = 4, 6 or 8, 0..2.99.
uniform float qP;     ///< Polygons meeting at each vertex of the hyperbolic tiling (knob).
uniform float speedP; ///< Speed knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Complex multiplication.
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-9 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    // {p,q}: p in {4,6,8} so that a one-polygon translation along an edge
    // spoke is a mirror symmetry of the tiling (the wrap is invisible);
    // q chosen inside the hyperbolic range (p-2)(q-2) > 4, and even: round a corner
    // where an odd number of polygons meets, light and dark cannot take turns.
    float pp = 4.0 + 2.0 * floor( clamp( sidesP, 0.0, 2.99 ) );
    float qmin = ( pp < 5.0 ) ? 6.0 : 4.0;
    float qq = qmin + 2.0 * floor( clamp( qP, 0.0, 0.99 ) * 2.0 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    // Polygon: distance from centre to edge midpoint r_e, its Euclidean
    // radius u in the disc, and the edge geodesic as a circle (cx, R).
    float re = acosh( cos( 3.14159265 / qq ) / sin( 3.14159265 / pp ) );
    float u = tanh( re * 0.5 );
    float cx = ( 1.0 + u * u ) / ( 2.0 * u );
    float R = ( 1.0 - u * u ) / ( 2.0 * u );

    // The disc breathes with the bass; outside it, invert in the rim.
    float disc_r = 0.56 * ( 1.0 + 0.05 * clamp( audioSwell, 0.0, 1.0 ) ); // slow breath only (V7d)
    vec2  z = p / disc_r;
    float rim_d = abs( length( z ) - 1.0 );
    if ( dot( z, z ) > 1.0 )
        z = z / dot( z, z );

    // Slow turn, then the drive: translation along x by t, periodic in the
    // polygon step 2*r_e.
    float rot = sceneAdvance * 0.05;
    z = mat2( cos( rot ), -sin( rot ), sin( rot ), cos( rot ) ) * z;
    // (two steps, for one step turns the chambers' parity over; and their depth counts from the middle of the view, not
    // from the polygon the folding ends in, which is another one after the wrap)
    float L = 4.0 * re;
    float layers = 2.0 * atanh( min( length( z ), 0.9995 ) ) / ( 2.0 * re );
    // (from half a round back to half a round on: the folding has the least to do)
    float t = mod( sceneAdvance * 0.28 * ( speedP > 0.05 ? speedP : 1.0 ) + sceneTime * 0.05, L ) - 0.5 * L;
    float ch = cosh( t * 0.5 ), sh = sinh( t * 0.5 );
    z = cdiv( z * ch + vec2( sh, 0.0 ), cmul( z, vec2( sh, 0.0 ) ) + vec2( ch, 0.0 ) );

    // Fold into the fundamental domain: mirror the p-fold sector, then
    // invert across the edge circle while the point lies beyond it.
    // The wedge is [0, sector/2] with the edge midpoint at angle 0 and must map
    // onto itself unchanged: sector/2 - |a - sector/2|.  Until 20.11.2026 it was
    // |a - sector/2|, which turns the wedge around (a -> sector/2 - a), so a point
    // and its image in the edge circle folded to different places (95-100 % of
    // them, measured) and the tiling fell apart into fragments.
    float sector = 6.2831853 / pp;
    float inv = 0.0;
    float seam = 1e9;
    for ( int i = 0; i < 18; ++i )
    {
        float a = atan( z.y, z.x );
        a = mod( a, sector );
        a = sector * 0.5 - abs( a - sector * 0.5 );
        // The mirrors of the chamber it ends in, not of all on the way there: the way is another one after the wrap.
        seam = a * length( z ); // the mirror through the edge midpoints, as before
        z = length( z ) * vec2( cos( a ), sin( a ) );
        vec2  d = z - vec2( cx, 0.0 );
        float dd = dot( d, d );
        seam = min( seam, abs( sqrt( dd ) - R ) );
        if ( dd < R * R )
        {
            z = vec2( cx, 0.0 ) + d * ( R * R / max( dd, 1e-9 ) );
            inv += 1.0;
        }
        else
            break;
    }

    // Colour: the photo lives in the fundamental domain (endless copies of
    // it); the chamber generation shifts the palette, parity flips the tint.
    // (there and back, so the photo's own edge does not cross the chambers)
    vec2  uv = abs( fract( 0.5 * ( z * vec2( 1.6, 2.4 ) + vec2( 0.1, 0.5 ) + sceneAdvance * 0.01 ) ) * 2.0 - 1.0 );
    vec3  tex = img( uv );
    float par = mod( inv, 2.0 );
    vec3  tint = imgPalette( hue * 0.159 + 0.08 * layers + 0.3 * audioMelodyPitch + 0.5 * par );
    vec3  col = mix( tex, tex * tint * 2.2, 0.7 );
    // Contrast: square, and darken every other chamber so the tiling reads.
    col = col * col * 2.6 * ( 0.6 + 0.6 * audioLevel ) * ( 0.55 + 0.45 * par );

    // Seams: the mirror lines of the tiling, flashing on the kick.
    float seam_l = exp( -seam * ( 45.0 - 20.0 * audioKick ) ) * ( 0.7 + 0.9 * audioKick );
    col += imgPalette( hue * 0.159 + 0.9 ) * seam_l;
    // The rim of the disc: a bright ring where the two infinities meet.
    col += imgPalette( hue * 0.159 + 0.6 ) * exp( -rim_d * 30.0 ) * 0.6;
    col *= 0.85 + 0.4 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
