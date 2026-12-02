#version 330 core
/*****************************************************************************\
 *                              PlasmaSheet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades the classic smooth plasma sheet: three drifting sine fields summed and mapped through the house photo
 *  palette.
 *
 *  audioAdvance drifts the sine fields' phase; audioSwell and audioLevel
 *  scale overall brightness; the sheet's colour is drawn from the house
 *  imgPalette (a rotating sample arc over the current slideshow photo,
 *  tex0/tex1 crossfaded by interpolation) whose angle follows
 *  audioChromaHue with an audioAdvance drift and whose saturation follows
 *  audioValence. vH (the vertex-computed ripple height) adds a subtle
 *  relief brightening.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// PlasmaSheet.frag — the timeless smooth plasma: three drifting sine
// fields summed and mapped through a soft palette, hue keyed to the music.
uniform float time;               ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioLevel;     ///< Overall loudness, 0..1.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

in vec2  vUV; ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in float vH;  ///< H (from the vertex stage).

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
    vec2  p = vUV * 8.0;
    float ph = time * 0.30 + audioAdvance * 0.35;

    float v = sin( p.x + ph )
              + sin( ( p.y + ph ) * 0.8 )
              + sin( ( p.x + p.y + ph ) * 0.6 )
              + sin( length( p - vec2( 4.0 + sin( ph * 0.4 ) * 2.0, 4.0 + cos( ph * 0.3 ) * 2.0 ) ) * 1.4 );
    v *= 0.25;

    vec3 col = imgPalette( v * 0.5 ) * 1.35;

    col *= ( 0.55 + 0.35 * audioSwell + 0.25 * audioLevel )
           * ( 1.0 + vH * 0.06 ); // ripple relief
    // Soft vignette keeps the sheet's edges airy.
    vec2 b = vUV - 0.5;
    col *= 1.0 - dot( b, b ) * 1.1;

    // Gently desaturate — silk, not neon.
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( col, vec3( lum ), 0.18 );

    fragColor = vec4( col * 1.2, 1.0 );
}
