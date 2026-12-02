#version 330 core
/*****************************************************************************\
 *                              SuperfluidHeliumVortexTurbulence.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Draws quantized vortex lines in turbulent superfluid helium as glowing point sprites, coloured from the rotating
 *  photo-arc palette and flashed white-hot where local "kelvin wave" amplitude (vKelvin) spikes.
 *
 *  vCirculation (the vortex line's local circulation strength, from the
 *  vertex stage) sets both the palette sample position and the brightness
 *  multiplier; audioKick adds an overall brightness pulse; hueP rotates the
 *  final colour. A soft-knee tone map keeps loud passages from crushing to
 *  flat white.
 *
 *  @author René Weller
 */
in vec3  vPos;         ///< Position (from the vertex stage).
in float vKelvin;      ///< Kelvin (from the vertex stage).
in float vCirculation; ///< Circulation (from the vertex stage).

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
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Superfluid vortex lines in photo-arc colours.  The gains are kept
    // low on purpose: the old x8 kelvin flash times the kick factor pushed
    // every line to pure white — no palette survives a x20 multiplier.
    vec3 vortex_color = imgPalette( 0.30 * vCirculation ) * 1.2;
    // vKelvin is the raw Kelvin-wave amplitude, whose magnitude only ever spans
    // 0..0.10 -- times 2.5 that is a 0..0.25 sliver, so every filament carried
    // essentially the same flash and the tangle had no bright cores in it.
    // Mapping the amplitude's ACTUAL range onto 0..1 makes the wave crests
    // genuinely white-hot against dim troughs.
    float kw = smoothstep( 0.015, 0.105, abs( vKelvin ) );
    vec3  kelvin_flash = vec3( 1.0, 0.95, 0.7 ) * kw * 0.85;

    vec3 col = ( vortex_color + kelvin_flash ) * ( 0.8 + 1.2 * vCirculation ) * ( 1.0 + audioKick * 0.9 ) * glw;

    // Depth cue.  Now that the filaments are camera-facing ribbons rather than
    // edge-on hairlines they cover real area, and a tangle rendered at one flat
    // brightness across its whole depth reads as a mat, not as a volume.
    float cam_z = vPos.z + 5.5;
    col *= clamp( 1.20 - cam_z / 13.0, 0.30, 1.0 );

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = min( col, vec3( 2.2 ) ) * 0.78;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 0.9 );
}
