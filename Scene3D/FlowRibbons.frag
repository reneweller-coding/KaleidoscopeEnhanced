#version 330 core
/*****************************************************************************\
 *                              FlowRibbons.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a twisting flow ribbon as a thin, two-sided, iridescent surface -- lit from both faces since a ribbon has
 *  no volume, with a tight specular flash that fires when a twisting face swings toward the camera and a
 *  fresnel-driven iridescent hue shift like a thin film.
 *
 *  audioHigh brightens the specular flash, audioLevel strengthens the
 *  iridescent fresnel glow, audioKick brightens a pulse that continually
 *  travels along each ribbon, audioAmbient adds a flat tint, and
 *  audioBeat/audioSubBass pulse the final brightness. Hue comes from the
 *  rotating photo-arc palette (imgPalette) keyed by audioChromaHue with an
 *  audioAdvance drift and audioValence-controlled saturation, and
 *  per-ribbon randomness (vRnd) spreads the flow into distinguishable
 *  colored strands; distance fog (vDist) fades far ribbons into haze.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// FlowRibbons.frag — thin, two-sided, iridescent.
// A ribbon has no inside, so both faces are lit; and because its normal swings
// through a full turn as it twists, the strongest cue in the whole image is the
// FLASH each ribbon gives when its face swings toward the eye.  Everything here
// is built to make that flash count.

in vec3  vObj;    ///< Object-space position (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vView;   ///< View vector (from the vertex stage).
in float vAlong;  ///< Along (from the vertex stage).
in float vRnd;    ///< Rnd (from the vertex stage).
in float vDist;   ///< Distance (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float     camHP;        ///< Camera height knob, 0..1.
uniform float     glowP;        ///< Glow / afterglow knob, 0..1.
uniform float     hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D tex1;         ///< The next photo (cross-faded in by interpolation).
uniform float     audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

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

/**  A hue as a colour (the house palette).
 *
 * @param h  The hue, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 hue2rgb( float h )
{
    return imgPalette( h ) * 1.35; // photo-arc palette (house standard), was HSV rainbow
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 n = normalize( vNormal );
    vec3 V = normalize( vView );
    // Two-sided: a ribbon is a surface with no volume, so the far face is just
    // as real as the near one.
    if ( dot( n, V ) < 0.0 )
        n = -n;

    vec3 L = normalize( vec3( 0.45, 0.72, -0.52 ) );

    // Hue by ribbon, so the flow separates into distinguishable strands rather
    // than a single coloured fog.
    float hue = fract( 0.55 + 0.42 * hueP + 0.5 * vRnd + 0.06 * sin( audioChromaHue ) );
    vec3  tint = hue2rgb( hue );

    float diff = max( dot( n, L ), 0.0 );
    float wrap = 0.5 + 0.5 * dot( n, L );
    vec3  col = tint * ( 0.18 + 0.55 * diff + 0.35 * wrap * wrap );

    // The flash: a tight specular that only fires when the twisting face
    // happens to catch the light.
    vec3 H = normalize( L + V );
    col += vec3( 1.0, 0.97, 0.92 ) * pow( max( dot( n, H ), 0.0 ), 90.0 )
           // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
           * ( 0.8 + 0.96 * audioHigh ) * ( 0.5 + glowP );

    // Iridescence: the hue shifts with the viewing angle, the way a thin film
    // does.  It is what stops a mass of ribbons reading as coloured plastic.
    float fres = pow( 1.0 - clamp( dot( n, V ), 0.0, 1.0 ), 3.0 );
    col += hue2rgb( fract( hue + 0.35 + 0.25 * fres ) ) * fres
           * ( 0.4 + 1.1 * glowP ) * ( 0.5 + 0.9 * audioLevel );

    // A pulse travelling along each ribbon on the kick.
    float pulse = fract( vAlong * 1.5 - time * 0.5 - vRnd * 3.0 );
    col += tint * pow( max( 1.0 - abs( pulse - 0.5 ) * 6.0, 0.0 ), 3.0 )
           // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
           * ( 0.2 + 0.56 * audioKick );

    col += tint * 0.12 * audioAmbient;

    // Haze into the distance so the slab has depth.
    float haze = clamp( vDist / 30.0, 0.0, 1.0 );
    col = mix( col, vec3( 0.03, 0.04, 0.07 ), pow( haze, 1.6 ) * 0.85 );

    col *= 1.0 + 0.20 * audioBeat + 0.15 * audioSubBass;
    col = col / ( 1.0 + col * 0.26 );
    fragColor = vec4( col, interpolation );
}
