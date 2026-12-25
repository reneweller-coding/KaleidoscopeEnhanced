#version 330 core
/*****************************************************************************\
 *                              CosmicStringCuspKinkGravitationalRadiation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COSMIC STRING CUSP KINK GRAVITATIONAL RADIATION: Relativistic cosmic string loops formed in early universe phase
 *  transitions.
 *
 *  Sub-luminal loop oscillations periodically form light-speed cusps and kinks, emitting beamed gravitational wave
 *  bursts and spacetime lensing halos. A NETWORK of 160 loops scattered through the whole view volume
 *  (frustum-spread, so a far loop is drawn as large as a near one) rather than the single central tangle it used to
 *  be.
 *
 *    audioAdvance -> navigates relativistic string loop oscillation & cusp formation
 *    audioKick    -> flashes light-speed cusp gravitational radiation burst beams
 *    audioSwell   -> widens string tension energy density & gravitational lensing halo
 *    audioCentroid-> shifts primordial topological defect emission color spectra
 *
 *  Per-activation variety:
 *    cuspGlowP   float light-speed cusp peak luminance gain  (0.8..2.5)
 *    lensingP    float gravitational lensing halo intensity   (0.6..2.2)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vPos;   ///< Position (from the vertex stage).
in float vDepth; ///< Depth (from the vertex stage).
in float vGlow;  ///< Glow (from the vertex stage).
in float vSideT; ///< -1 .. +1 across the cord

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

uniform float cuspGlowP; ///< Cusp glow knob: light-speed cusp peak luminance gain, 0.8..2.5.
uniform float lensingP;  ///< Lensing knob: gravitational lensing halo intensity, 0.6..2.2.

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
    // Primordial cosmic string deep electric azure / gold cusp identity
    vec3 string_col = vec3( 0.2, 0.7, 1.0 );
    vec3 cusp_col = palTint( string_col, vDepth * 0.4 + audioCentroid, 0.25 );

    // The network now spans the whole view volume, so the photo lookup runs
    // at a much gentler scale -- at the old 0.3 it wrapped many times per
    // loop and read as noise instead of as photograph.
    vec2 photo_uv = 1.0 - abs( fract( 0.5 * ( vPos.xy * 0.03 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 photo_sample = img( photo_uv );

    // Transverse profile across the cord: cylindrical shading, bright along
    // the spine and falling to a lit rim rather than to nothing.  The pass is
    // opaque and depth-tested, so the cord must stay a solid lit cord all the
    // way to its edge -- fading it out would leave dark bands sitting in front
    // of every loop behind it.  The gravitational-lensing rim is the first
    // thing lensingP has ever actually driven (it widens the cord upstream).
    float x = clamp( vSideT, -1.0, 1.0 );
    float lens = ( lensingP > 0.01 ? lensingP : 1.2 );
    float prof = 0.42 + 0.58 * sqrt( max( 0.0, 1.0 - x * x ) )
                 + 0.10 * lens * smoothstep( 0.72, 1.0, abs( x ) );

    vec3 col = cusp_col * ( 0.6 + 0.4 * photo_sample ) * vGlow * prof;
    col *= ( cuspGlowP > 0.01 ? cuspGlowP : 1.2 ) * ( 0.85 + 0.35 * audioSwell );
    // The kick flash rides the same profile: applied flat it would have lit
    // the entire halo band on every beat.
    col += vec3( 1.0, 0.95, 0.8 ) * ( audioKick * 0.35 ) * prof;

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
