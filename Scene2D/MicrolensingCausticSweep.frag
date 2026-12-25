#version 330 core
/*****************************************************************************\
 *                              MicrolensingCausticSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MICROLENSING CAUSTIC SWEEP: a pair of point-mass lenses drifts across a star field, and where their caustics --
 *  the folds of the lens map -- pass over a star, it flares: that is a microlensing event, and here it happens all
 *  over the sky.
 *
 *  The star field is sampled through the lens map (each pixel asks which source it sees), and the magnification is
 *  the inverse Jacobian of that map, so the caustic curves appear as lines of light where the map folds.  The
 *  lenses glide on the scene clock; the swell is their mass (slow).  The camera never moves.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the lenses drift, the caustics sweep (continuous)
 *    audioSwell   -> lens mass (slow)
 *    audioKick    -> the lenses' own dark discs ring with light (light)
 *    audioLevel   -> star brightness
 *
 *  Per-activation variety: sepP (lens separation), massP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float sepP;  ///< Sep knob: lens separation, 0..1.
uniform float massP; ///< Mass knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

/**  Source plane: a star field (round, jittered) plus the photo as a faint background nebula.
 *
 * @param s    The point in the source plane. (in)
 * @param hue  Hue of the stars. (in)
 *
 * @return
 *   The source's colour (RGB).
 **/
vec3 sourceAt( vec2 s, float hue )
{
    vec2  su = s * 40.0;
    vec2  cell = floor( su );
    vec2  f = fract( su ) - 0.5;
    float hs = hash21( cell );
    vec2  off = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
    float star = smoothstep( 0.24, 0.03, length( f - off * 0.6 ) ) * step( 0.93, hs );
    vec3  star_col = mix( vec3( 1.0 ), imgPalette( hue * 0.159 + hash21( cell + 1.1 ) * 0.5 ), 0.35 )
                     * ( 0.5 + 0.9 * hash21( cell + 9.9 ) );
    vec3  neb = img( 1.0 - abs( fract( 0.5 * ( s * 0.25 + 0.5 ) ) * 2.0 - 1.0 ) ) * imgPalette( hue * 0.159 + 0.6 )
                * 0.5;
    return star_col * star * 1.5 + neb;
}

/**  The lens map: image position -> source position, two point masses.
 *
 * @param x   The image position. (in)
 * @param c1  Position of the first mass. (in)
 * @param c2  Position of the second. (in)
 * @param m1  Strength of the first. (in)
 * @param m2  Strength of the second. (in)
 *
 * @return
 *   The source position.
 **/
vec2 lensMap( vec2 x, vec2 c1, vec2 c2, float m1, float m2 )
{
    vec2 d1 = x - c1, d2 = x - c2;
    return x - m1 * d1 / max( dot( d1, d1 ), 1e-5 ) - m2 * d2 / max( dot( d2, d2 ), 1e-5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float mass = ( 0.012 + 0.02 * clamp( massP, 0.0, 1.0 ) ) * ( 0.8 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    float sep = 0.18 + 0.25 * clamp( sepP, 0.0, 1.0 );
    // The pair drifts across and turns slowly.
    float t = sceneAdvance * 0.12 + sceneTime * 0.02;
    vec2  centre = vec2( 0.9 * sin( t * 0.5 ), 0.4 * sin( t * 0.37 + 1.0 ) );
    float ang = t * 0.4;
    vec2  arm = vec2( cos( ang ), sin( ang ) ) * sep * 0.5;
    vec2  c1 = centre + arm, c2 = centre - arm;

    // Magnification from the Jacobian of the lens map (finite differences).
    const float e = 0.0015;
    vec2        s0 = lensMap( p, c1, c2, mass, mass );
    vec2        sx = lensMap( p + vec2( e, 0.0 ), c1, c2, mass, mass );
    vec2        sy = lensMap( p + vec2( 0.0, e ), c1, c2, mass, mass );
    mat2        J = mat2( ( sx - s0 ) / e, ( sy - s0 ) / e );
    float       det = abs( J[0][0] * J[1][1] - J[0][1] * J[1][0] );
    float       mag = clamp( 1.0 / max( det, 0.02 ), 0.0, 30.0 );

    vec3 col = sourceAt( s0, hue ) * ( 0.6 + 0.5 * mag ) * ( 0.7 + 0.5 * audioLevel );
    // The caustic lines themselves: a soft glow where the magnification
    // diverges.
    float caustic = smoothstep( 4.0, 30.0, mag );
    col += imgPalette( hue * 0.159 + 0.9 ) * caustic * 1.2;
    // The lenses: dark discs with a ring that lights on the kick.
    for ( int k = 0; k < 2; ++k )
    {
        vec2  c = ( k == 0 ) ? c1 : c2;
        float r = length( p - c );
        float theta_e = sqrt( mass );
        col *= smoothstep( theta_e * 0.25, theta_e * 0.4, r );
        col += imgPalette( hue * 0.159 + 0.1 ) * exp( -abs( r - theta_e ) * 30.0 ) * ( 0.15 + 0.8 * audioKick );
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
