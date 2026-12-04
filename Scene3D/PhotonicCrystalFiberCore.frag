#version 330 core
/*****************************************************************************\
 *                              PhotonicCrystalFiberCore.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTONIC CRYSTAL FIBER CORE: the cross-section lattice of a holey fiber (hexagonal cladding, hollow core) slowly
 *  rolling; LIGHT PULSES race down the guided core on the kick, supercontinuum colours from the photo arc.
 *
 *    audioKick -> guided light pulse    audioPhase -> supercontinuum drift
 *    audioSwell -> brightness of the bulk glass behind the cladding
 *    time -> slow roll around the fiber axis
 *
 *  vKind = 1 marks the single slab that stands in for the fibre's BULK GLASS,
 *  shaded as the guided light diffusing outward from the axis; without it the
 *  gaps between the capillaries were simply black.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vWorldPos; ///< World position (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
in float vCoreDist; ///< Core dist (from the vertex stage).
in float vKind;     ///< 0 = capillary, 1 = the bulk glass slab behind the lattice

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float pcfP;   ///< Pcf knob, 0.5..2.
uniform float coreP;  ///< Fold core class knob of the 3D chain, 0..1.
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
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Photo texture mapping onto fiber microstructure
    vec3 photo = img( vTexCoord );

    // Supercontinuum rainbow laser core emission
    vec3 supercontinuum = imgPalette( ( vWorldPos.z * 2.0 + audioPhase ) * 0.159 );

    // Silica glass cladding palette
    vec3 silica_cyan = vec3( 0.2, 0.85, 1.0 );

    if ( vKind > 0.5 )
    {
        // ---- BULK GLASS ------------------------------------------------
        // What the guided light looks like diffusing through the rod behind
        // the cladding: brightest on the fibre axis, dying out toward the
        // rod's edge.  This is the surface that keeps the frame from being
        // black between the capillaries.
        float rr = length( vWorldPos.xy ) / 15.0;
        vec3  back = mix( silica_cyan * 0.135, vec3( 0.010, 0.016, 0.032 ),
                          smoothstep( 0.0, 0.85, rr ) );
        back += supercontinuum * exp( -rr * 3.0 ) * ( 0.10 + 0.30 * audioKick );
        back *= 0.75 + 0.5 * audioSwell;
        if ( hue > 0.001 )
            back = hueRot( back, hue );
        // Cap the TINTED colour, not the scalar that fed it.
        fragColor = vec4( min( max( back, vec3( 0.0 ) ), vec3( 1.0 ) ), 1.0 );
        return;
    }

    vec3 col = mix( photo, silica_cyan, 0.4 );
    // LIGHT PULSES race down the fiber core on the kick — the point of a
    // photonic crystal fiber is guided light, so SHOW the light.
    float pz = fract( vWorldPos.z * 0.06 - time * 0.9 - audioAdvance * 0.4 );
    float pulse = exp( -pz * 7.0 ) * smoothstep( 0.0, 0.1, pz ) * ( 0.5 + 1.1 * audioKick ); // (04.12.2026: the phase
                                                                                             // starts over at full
                                                                                             // strength -- in one frame
                                                                                             // at every turn; it rises
                                                                                             // over some frames now)
    // Falloffs re-scaled with the lattice: at the old rates the whole
    // cladding sat past exp(-3r) and the guided glow never reached it.
    float core_dist = length( vWorldPos.xy );
    col += supercontinuum * pulse * exp( -core_dist * 0.16 ) * 2.2;
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col += exp( -vCoreDist * 0.9 ) * supercontinuum * ( 1.5 + audioKick * 1.2 );

    // Distance fog
    float dist = length( vWorldPos );
    col = mix( col, vec3( 0.02, 0.03, 0.06 ), 1.0 - exp( -dist * 0.06 ) );

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Cap the TINTED colour, not the scalar that fed it.
    fragColor = vec4( min( max( col, vec3( 0.0 ) ), vec3( 1.0 ) ), 1.0 );
}
