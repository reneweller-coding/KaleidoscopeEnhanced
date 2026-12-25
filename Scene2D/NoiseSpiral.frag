#version 330 core
/*****************************************************************************\
 *                              NoiseSpiral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  "Playing with this idea: https://www.shadertoy.com/view/w3VGzc" (as noted in the original's own comment; exact
 *  page/author of the shader pasted by the user is otherwise unspecified).
 *
 *  A raymarched tunnel whose walls are folded (domain-mirrored) and twisted along the travel axis, then eaten away
 *  by layered turbulent noise, giving a glowing, spiralling, organic tunnel with a bright vanishing point.
 *
 *  Adapted to our engine: GLSL 1.20 (gl_FragCoord/resolution/time); the
 *  original's comma-operator for-loop golf de-golfed into ordinary nested
 *  loops/statements; tanh (GLSL 1.30+, not guaranteed in our 1.20 compatibility
 *  target) hand-rolled via a clamped exp() so it can't overflow to Inf/NaN;
 *  jump-free audio motion (host-integrated audioAdvance added to time, never
 *  time*audio); beat/onset brightness (applied before the tanh compression, so
 *  it's actually visible instead of saturating); mood grade; and IMAGE-DRIVEN
 *  colour: a drifting crop of the source picture (imgPal) rotates the
 *  palette's hue (hueRot) so the tunnel colours come from the ever-changing
 *  image.
 *
 *  @author René Weller (after an idea on Shadertoy)
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float twistP;         ///< tunnel twist per depth unit (0 -> 0.2; 0.1 = calm, 0.35 = corkscrew)
uniform float turbP;          ///< turbulence amplitude        (0 -> 0.3; 0.15 = smooth, 0.45 = wild)
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
}


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
}
/**  A colour of the photo along a slowly wandering arc (palette lookup).
 *
 * @param x  Position along the arc (radians). (in)
 *
 * @return
 *   The photo's colour there (RGB).
 **/
vec3 imgPal( float x )
{
    vec2 cc = vec2( 0.5 )
              + 0.32 * vec2( cos( time * 0.045 + audioPhase * 0.12 ), sin( time * 0.033 + audioPhase * 0.09 ) );
    return img( 1.0 - abs( fract( 0.5 * ( cc + 0.24 * vec2( cos( x ), sin( x * 1.31 ) ) ) ) * 2.0 - 1.0 ) );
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

/**  tanh(), component-wise, hand-rolled (not guaranteed built-in before GLSL 1.30): clamp the exponent so exp() can't
 * overflow -> Inf/Inf -> NaN.
 *
 * @param x  The input. (in)
 *
 * @return
 *   tanh x.
 **/
vec4 tanh4( vec4 x )
{
    vec4 e2x = exp( clamp( 2.0 * x, -40.0, 40.0 ) );
    return ( e2x - 1.0 ) / ( e2x + 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float tt = time + audioAdvance * 2.5; // jump-free (host-integrated) clock

    vec2 u = ( gl_FragCoord.xy - resolution * 0.5 ) / resolution.y;

    float d = 0.0, s = 0.0, n;
    vec3  p;
    vec4  o = vec4( 0.0 );

    // Per-activation tunnel character (constant during the scene):
    float twist = ( twistP <= 0.001 ) ? 0.2 : twistP;
    float turb = ( turbP <= 0.001 ) ? 0.3 : turbP;

    for ( float i = 0.0; i < 100.0; i += 1.0 )
    {
        // March to the current distance, fold the domain (mirrored walls) and
        // twist along the travel axis -> a spiralling, kaleidoscopic tunnel.
        p = vec3( u * d, d + tt + tt );
        p = 2.0 - abs( abs( p ) - 2.0 );
        // The twist of the way already flown at a fixed 0.225, the knob's twist ahead of the eye: the presets
        // breathe twistP with the swell, and p.z grows with the flight -- the whole tunnel turned by the flight times
        // every change of it (03.12.2026).
        p.xy = p.xy
               * mat2( cos( ( p.z - tt - tt ) * twist + ( tt + tt ) * 0.225 + audioPhase * 0.05
                            + vec4( 0.0, 33.0, 11.0, 0.0 ) ) );
        s = sin( p.y + p.x );

        // Layered turbulence eats into the base distance estimate.
        for ( n = 1.0; n < 32.0; n += n )
            s -= abs( dot( cos( 0.3 * tt + p * n ), vec3( turb ) ) ) / n;

        s = 0.005 + abs( s ) * 0.7;
        d += s;
        o += ( 1.0 + cos( d + vec4( 6.0, 2.0, 4.0, 1.0 ) ) ) / s;
    }

    // Beat/onset brighten BEFORE the compressive tone-map (afterwards, values
    // are already saturating toward 1 and a multiply would barely show).
    // (the beat at 0.15 and the onset at 0.1, from 0.4 and 0.25: the whole frame pulsed -- 21 flicker frames on
    // the catalogue bench, 03.12.2026)
    o *= 1.0 + 0.15 * audioBeat + 0.1 * audioOnset;
    o = tanh4( o * o / 3e7 );

    vec3 col = max( o.rgb, 0.0 );

    // Mood grade.
    col *= mix( vec3( 0.75, 0.85, 1.20 ), vec3( 1.25, 1.05, 0.75 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Image-driven colour: a drifting crop of the picture rotates the hue.
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 6.0
                              + length( gl_FragCoord.xy / resolution - 0.5 ) * 4.0 ),
                      vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 3.0 + time * 0.05 );
    // Catalogue review: pull the channel-phased accumulator rainbow firmly
    // toward the photo palette (the structure survives, the hues follow).
    col = palTint( col, 0.2 * lum, 0.45 );

    col *= 0.9 + 0.5 * audioLevel;

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
