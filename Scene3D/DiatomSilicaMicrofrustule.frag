#version 330 core
/*****************************************************************************\
 *                              DiatomSilicaMicrofrustule.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Lighting for a diatom's circular silica shell (valve): discards outside the disc, overlays a hexagonal micropore
 *  lattice, blends a slideshow photo with an iridescent structural-colour palette, and adds a bright rim glow at
 *  the shell's edge, fading into distance fog.
 *
 *  audioPhase offsets the iridescent colour arc, audioKick brightens the rim
 *  glow, and audioChromaHue (guarded by hueP) rotates the final hue; the
 *  iridescent palette itself (imgPalette) tracks the musical key via
 *  audioAdvance with audioValence shaping saturation.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vWorldPos;    ///< World position (from the vertex stage).
in vec2  vTexCoord;    ///< Texture coordinate (from the vertex stage).
in float vDiatomIndex; ///< Diatom index (from the vertex stage).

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

uniform float diatomP; ///< Diatom knob, 0.5..2.
uniform float poreP;   ///< Pore knob, 0.5..2.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

    // Diatom circular shell boundary
    vec2  p = vTexCoord * 2.0 - 1.0;
    float r = length( p );
    if ( r > 1.0 )
        discard;

    // Hexagonal silica micropores: sin(k_x * x) * sin(k_y * y)
    float pores = sin( p.x * 25.0 ) * sin( p.y * 25.0 );
    float pore_mask = smoothstep( -0.2, 0.5, pores );

    // Photo texture mapping onto diatom valve
    vec3 photo = img( 1.0 - abs( fract( 0.5 * ( vTexCoord ) ) * 2.0 - 1.0 ) );

    // Transparent silica glass & structural iridescence palette
    vec3 glass_irid = imgPalette( vDiatomIndex + ( r * 4.0 + audioPhase ) * 0.159 );

    // Edge rim glow
    float rim_glow = smoothstep( 0.7, 0.98, r );

    vec3 col = mix( photo, glass_irid, 0.45 ) * ( 0.6 + 0.4 * pore_mask );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col += rim_glow * vec3( 0.3, 0.95, 1.0 ) * ( 1.0 + audioKick * 1.0 );

    // Distance fog
    float dist = length( vWorldPos );
    col = mix( col, vec3( 0.01, 0.03, 0.07 ), 1.0 - exp( -dist * 0.15 ) );

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    fragColor = vec4( col, 0.85 );
}
