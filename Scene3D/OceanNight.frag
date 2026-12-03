#version 330 core
/*****************************************************************************\
 *                              OceanNight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a night ocean: deep blue water, a moon-glitter lane running to the horizon, and foam sparkle on the
 *  crests.
 *
 *  audioDrop flashes the whole surface brighter, audioCentroid warms or
 *  cools the overall tint, and audioChromaHue turns the deep-water base
 *  colour through a hue rotation. Colour is further pulled toward the
 *  house imgPalette (a rotating sample arc over the current slideshow
 *  photo, tex0/tex1 crossfaded by interpolation) whose sampling angle
 *  follows audioChromaHue with an audioAdvance drift and whose saturation
 *  follows audioValence.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// OceanNight.frag — deep blue water, a moon-glitter lane running to the
// horizon, foam sparkle on the crests.
uniform float     time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float audioValence;       ///< Mood valence: 0 dark .. 1 bright.

in vec3  vWorld; ///< World position (from the vertex stage).
in float vSpec;  ///< Spec (from the vertex stage).
in float vDist;  ///< Distance (from the vertex stage).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Deep water gradient, slightly keyed to the music.
    vec3 deep = hueRot( vec3( 0.035, 0.10, 0.22 ), audioChromaHue * 0.4 );
    vec3 col = deep * ( 0.7 + 0.5 * clamp( vWorld.y * 0.25 + 0.6, 0.0, 1.0 ) );

    // Moon-glitter lane: broad, brightening toward the horizon.
    float lane = exp( -abs( vWorld.x ) * 0.016 ) * clamp( vDist / 90.0, 0.0, 1.0 );
    float glitter = pow( vSpec, 3.0 )
                    * ( 0.6 + 0.4 * sin( vWorld.x * 3.1 + vWorld.z * 2.7 + time * 5.0 ) );
    col += vec3( 0.95, 0.92, 0.78 ) * lane * glitter * 3.2;
    col += vec3( 0.40, 0.44, 0.50 ) * lane * 0.55;

    // Foam sparkle on high crests.
    float foam = smoothstep( 1.2, 2.8, vWorld.y );
    col += vec3( 0.45, 0.55, 0.65 ) * foam * 0.55;

    // Sky glow above the horizon line reflected in the far water.
    col += vec3( 0.10, 0.13, 0.20 ) * clamp( vDist / 160.0, 0.0, 1.0 );

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.44 * audioDrop;
    col *= mix( vec3( 0.9, 0.95, 1.05 ), vec3( 1.05, 1.0, 0.92 ), audioCentroid );
    col = palTint( col, 0.10 + vDist * 0.002, 0.18 );
    col *= exp( -vDist * 0.006 ); // haze

    fragColor = vec4( col * 1.25, 1.0 );
}
