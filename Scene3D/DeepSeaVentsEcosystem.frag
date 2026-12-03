#version 330 core
/*****************************************************************************\
 *                              DeepSeaVentsEcosystem.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Lighting for a hydrothermal-vent ecosystem's particles: colours each one by species (vSpecies) -- sulfur-mineral
 *  smoker particles, bioluminescent siphonophores, or tube-worm plume tips -- tinted toward the house photo palette
 *  and brightened by its own bio-glow value (vBioGlow).
 *
 *  audioKick pumps the overall brightness of every organism, and hueP applies
 *  a final preset hue rotation; the photo palette itself follows the musical
 *  key via audioChromaHue/audioAdvance inside imgPalette, with audioValence
 *  shaping its saturation.
 *
 *  Audio Reactivity:
 *    audioKick      -> brightness pump on every organism
 *    audioChromaHue -> rotates the photo palette arc with the musical key
 *    audioValence   -> saturation of that palette
 *    audioAdvance   -> slow palette drift (pre-integrated)
 *    audioMode      -> water temperature: a minor key sinks the whole vent
 *                      field into cold abyssal blue, a major key lets the
 *                      sulfur golds and hemoglobin reds burn through
 *    (audioLowMid / audioRoughness shape the plume upstream in the .vert.)
 *
 *  @author René Weller
 */
in vec3  vPos;     ///< Position (from the vertex stage).
in float vSpecies; ///< Species (from the vertex stage).
in float vBioGlow; ///< Bio glow (from the vertex stage).

out vec4 fragColor; ///< The pixel's colour (output).

uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;    ///< Bass band level, 0..1.
uniform float audioMid;     ///< Mid band level, 0..1.
uniform float audioHigh;    ///< High band level, 0..1.
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP;          ///< Glow / afterglow knob, 0..1.
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioMode;      ///< 0 = minor / cold, 1 = major / warm (slow ~3 s)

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
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Deep sea organism colors based on species
    vec3 col = vec3( 0.0 );
    if ( vSpecies < 0.35 )
    {
        // Hydrothermal smoker mineral sulfur particles (orange/gold)
        col = palTint( mix( vec3( 1.0, 0.4, 0.05 ), vec3( 1.0, 0.9, 0.2 ), vBioGlow ), 0.10, 0.22 );
    }
    else if ( vSpecies < 0.7 )
    {
        // Bioluminescent siphonophore organisms (electric cyan/azure)
        col = palTint( mix( vec3( 0.0, 0.6, 1.0 ), vec3( 0.2, 1.0, 0.8 ), vBioGlow ), 0.45, 0.22 );
    }
    else
    {
        // Deep-sea tube worm hemoglobin plume tips (crimson/magenta)
        col = palTint( mix( vec3( 0.9, 0.05, 0.3 ), vec3( 1.0, 0.3, 0.8 ), vBioGlow ), 0.80, 0.22 );
    }

    // WATER TEMPERATURE: a minor key sinks the whole vent field into cold
    // abyssal blue-green; a major key lets the sulfur golds and hemoglobin
    // reds burn back through.  Luminance-preserving, so exposure is untouched.
    vec3 abyssal = vec3( dot( col, vec3( 0.30, 0.42, 0.28 ) ) ) * vec3( 0.45, 0.80, 1.15 );
    col = mix( abyssal, col, 0.62 + 0.38 * clamp( audioMode, 0.0, 1.0 ) );

    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col *= ( 0.8 + 0.6 * vBioGlow ) * ( 1.0 + audioKick * 1.0 ) * glw;

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    fragColor = vec4( col, 1.0 );
}
