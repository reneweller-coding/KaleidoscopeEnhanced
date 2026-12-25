#version 330 core
/*****************************************************************************\
 *                              CosmicRayCherenkovAirShowerCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COSMIC RAY CHERENKOV AIR SHOWER CASCADE: a SKY FULL of ultra-high-energy cosmic ray extensive air showers (EAS)
 *  -- 24 independent cascades laid out across the frustum at every depth, over a faint upper-atmosphere airglow
 *  speck field.
 *
 *  Relativistic secondary electron/positron avalanche, nitrogen fluorescence tracks, Cherenkov light cones, and
 *  atmospheric photo texturing.
 *
 *    audioAdvance -> drives relativistic particle cascade propagation down atmospheric depth,
 *                    including the ionisation front that runs down each shower, and the slow
 *                    drift of the airglow field
 *    audioKick    -> flashes shower maximum (X_max) catastrophic ionization burst, and twinkles
 *                    the airglow
 *    audioSwell   -> widens secondary particle lateral distribution function (NKG profile) and
 *                    brightens the airglow
 *    audioCentroid-> shifts nitrogen UV fluorescence / Cherenkov blue emission spectra
 *
 *  Per-activation variety:
 *    cherenkovGlowP float relativistic Cherenkov light cone luminance (0.8..2.5)
 *    fluorP         float nitrogen molecular fluorescence brightness (0.6..2.2)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vPos;   ///< Position (from the vertex stage).
in float vDepth; ///< Depth (from the vertex stage).
in float vGlow;  ///< Glow (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float cherenkovGlowP; ///< Cherenkov glow knob: relativistic Cherenkov light cone luminance (0.8..2.5).
uniform float fluorP;         ///< Fluor knob: nitrogen molecular fluorescence brightness (0.6..2.2).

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

/**  Tints a colour toward the house palette at t, keeping its brightness.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Relativistic Cherenkov blue & nitrogen UV violet identity
    vec3 cherenkov_blue = vec3( 0.15, 0.75, 1.0 );
    vec3 cherenkov_col = palTint( cherenkov_blue, vDepth * 0.4 + audioCentroid, 0.25 );

    // The field now spans tens of world units laterally, so the photo texture
    // is sampled in SCREEN-relative coordinates -- a fixed world scale would
    // have wrapped the picture dozens of times across the far cascades.
    vec2 photo_uv = 1.0 - abs( fract( 0.5 * ( vPos.xy / max( vPos.z, 0.5 ) * 0.85 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 photo_sample = img( photo_uv );

    vec3 col = cherenkov_col * ( 0.6 + 0.4 * photo_sample ) * vGlow;
    col *= ( cherenkovGlowP > 0.01 ? cherenkovGlowP : 1.2 ) * ( 0.85 + 0.35 * audioSwell );
    col += vec3( 0.9, 0.95, 1.0 ) * min( audioKick * 0.35, 0.4 ) * smoothstep( 0.05, 0.30, vGlow );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
