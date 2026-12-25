#version 330 core
/*****************************************************************************\
 *                              NonEuclideanHyperbolicMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NON-EUCLIDEAN HYPERBOLIC MANDALA: 100% viewport-filling infinite hyperbolic space tessellation on the Poincare
 *  disk with {7,3} sacred geometry Coxeter circle inversions, logarithmic spirals, deep fractal zoom, and recursive
 *  kaleidoscopic photo texture folding.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float symmP;  ///< Symm knob, 5..9.
uniform float zoomP;  ///< Zoom knob, 0..1.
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

/**  IMG-PALETTE (house standard, replaces the generic cos-rainbow): colours come from a rotating arc in the CURRENT
 * slideshow image, so every activation inherits a fresh palette from the photos, and the arc follows the musical
 * key (chromaHue is circular-slewed = jump-free) with a slow advance drift.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 *
 * Valence shapes saturation toward the mood.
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


/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  Hyperbolic Mobius translation (isometry of Poincare disk)
 *
 * @param z  The point in the disc. (in)
 * @param a  The translation (inside the disc). (in)
 *
 * @return
 *   The translated point.
 **/
vec2 mobius( vec2 z, vec2 a )
{
    vec2 num = z + a;
    vec2 den = vec2( 1.0 + z.x * a.x + z.y * a.y, z.y * a.x - z.x * a.y );
    return vec2(
               num.x * den.x + num.y * den.y,
               num.y * den.x - num.x * den.y )
           / dot( den, den );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float sym = ( symmP > 0.0 ) ? floor( symmP + 0.5 ) : 7.0; // whole: 7-fold hyperbolic symmetry
    float zm = ( zoomP > 0.0 ) ? zoomP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Hyperbolic space zoom & translation
    float t = time * 0.25 * spd + audioAdvance * 0.15;
    // (03.12.2026: the frame follows the slow swell, V7d)
    vec2 z = uv * ( 1.6 / zm ) * ( 1.0 - 0.2 * audioSwell );

    // Hyperbolic isometry translation vector
    vec2 a = vec2( sin( t * 0.6 ), cos( t * 0.4 ) ) * 0.45 * ( 1.0 + 0.15 * audioSwell );
    z = mobius( z, a );

    // Poincare disk inversion folding (Coxeter group circle inversions)
    float sector_angle = 6.2831853 / sym;
    float total_inversions = 0.0;
    float min_d = 1000.0;

    for ( int i = 0; i < 6; ++i )
    {
        // N-fold rotational symmetry fold
        float ang = atan( z.y, z.x );
        // (mirrored within the sector: turned alone, the photo broke off at every sector's edge)
        ang = abs( mod( ang + 0.5 * sector_angle, sector_angle ) - 0.5 * sector_angle );
        float r = length( z );
        z = vec2( cos( ang ), sin( ang ) ) * r;

        // Hyperbolic circle inversion: reflection across circle centered at (c_x, 0) with radius r_c
        float c_x = 1.35;
        float r_c = 0.85;
        vec2  d = z - vec2( c_x, 0.0 );
        float d2 = dot( d, d );

        if ( d2 < r_c * r_c )
        {
            z = vec2( c_x, 0.0 ) + d * ( r_c * r_c / d2 );
            total_inversions += 1.0;
        }

        min_d = min( min_d, abs( length( z ) - 0.5 ) );
    }

    // Kaleidoscope mandala photo texture coordinate
    vec2 mandala_uv = z * 0.5 + vec2( 0.5 );
    // (there and back: the photo's edges would run through every tile)
    mandala_uv = 1.0 - abs( fract( 0.5 * ( mandala_uv + vec2( time * 0.05, audioPhase * 0.1 ) ) ) * 2.0 - 1.0 );

    vec3 photo_col = img( mandala_uv );

    // Sacred geometry gold and iridescent borders
    float border = exp( -abs( min_d ) * 30.0 );
    float inner_rings = sin( length( z ) * 25.0 - time * 4.0 );
    float ring_glow = exp( -abs( inner_rings ) * 6.0 ) * ( 0.8 + 1.2 * audioHigh );

    vec3 gold = vec3( 1.0, 0.82, 0.35 );
    vec3 iridescent = imgPalette( ( total_inversions * 1.2 + audioPhase ) * 0.159 );

    vec3 col = photo_col * ( 0.8 + 0.4 * total_inversions ) + gold * border * 2.5 + iridescent * ring_glow * 1.5;
    col += vec3( 1.0 ) * audioKick * exp( -length( uv ) * 4.0 ) * 1.5; // Central burst

    col = hueRot( col, hue ); // chromaHue handled inside imgPalette
    col = pow( max( col, 0.0 ), vec3( 0.88 ) );

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.5;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
