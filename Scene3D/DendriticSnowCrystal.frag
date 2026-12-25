#version 330 core
/*****************************************************************************\
 *                              DendriticSnowCrystal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Lighting for growing dendritic snow-crystal facets: mixes an icy- white core with a rainbow-dispersion tint per
 *  facet (vRefract), overlays a refracted slideshow photo through the ice, and scatters bright hashed specular
 *  sparkle glints across the surface.
 *
 *  audioKick intensifies the sparkle glints, and the facet's rainbow tint
 *  (imgPalette) follows the musical key through audioChromaHue/audioAdvance
 *  with audioValence shaping saturation; hueP applies the final hue rotation.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vPos;     ///< Position (from the vertex stage).
in float vRefract; ///< Refract (from the vertex stage).
in float vSector;  ///< Sector (from the vertex stage).

uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float iceP;  ///< Ice knob, 0.5..2.2.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.


uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioValence; ///< Mood valence: 0 dark .. 1 bright.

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
    float ice = ( iceP > 0.0 ) ? iceP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Prismatic ice dispersion colors
    vec3 ice_core = vec3( 0.85, 0.95, 1.0 ); // Crystalline white/cyan
    vec3 rainbow_facet = imgPalette( vRefract + time * 0.159 );

    // Photo reflection through ice crystal prism. Multiplying the ice by the photo
    // outright meant a dark slide rendered the whole crystal black; the photo now
    // TINTS light that the ice carries on its own.
    // 0.2 was tuned for a single flake sitting on the origin; with the drift now
    // spread across the whole frustum the same rate tiled the slide a dozen
    // times over and read as noise.
    vec2 photo_uv = vPos.xy * 0.035 + 0.5;
    vec3 photo_col = img( 1.0 - abs( fract( 0.5 * ( photo_uv ) ) * 2.0 - 1.0 ) );
    vec3 prism = mix( vec3( 1.0 ), photo_col * 1.7, 0.55 );

    // Sparkling specular glints. The hash used to be reseeded by `time * 4.0`
    // INSIDE the sin, so every frame drew a completely different noise field --
    // full-rate white-noise flicker. Quantising the seed to ~2 twinkles/second
    // and anchoring the hash to a fixed spatial cell makes them read as glints
    // on the ice instead of as video noise (well inside the 8 Hz detail budget).
    vec2 cell = floor( vPos.xy * 8.0 );
    // Consecutive glints cross-fade over their half second: switched by floor() a glint came and went in one
    // frame, twice a second in every cell (04.12.2026).  The next step's number as float( int( k ) + 1 ): the GPU
    // folds k + 1.0 into a hash's argument differently (Tools/check_next_step.py).
    float tw = time * 2.0 + vSector * 0.7;
    float twinkle = floor( tw ), twinkle1 = float( int( twinkle ) + 1 );
    float sh0 = fract( sin( dot( cell, vec2( 12.9898, 78.233 ) ) + twinkle * 1.7 ) * 43758.5453 );
    float sh1 = fract( sin( dot( cell, vec2( 12.9898, 78.233 ) ) + twinkle1 * 1.7 ) * 43758.5453 );
    float sparkle = mix( pow( sh0, 14.0 ), pow( sh1, 14.0 ), smoothstep( 0.0, 1.0, fract( tw ) ) );
    vec3  glint_col = vec3( 1.0 ) * sparkle * ( 1.2 + 2.5 * audioKick );

    // Radial shading along the arm so the crystal has bright core / cool tips
    // instead of one uniform tone.
    float radial = 0.45 + 0.75 * ( 1.0 - vRefract ) + 0.35 * pow( vRefract, 3.0 );

    vec3 col = ( mix( ice_core, rainbow_facet, 0.4 ) * prism * radial * 0.85 + glint_col )
               * ice * glw;

    // The generator marks the far ice-dust haze with armID 7 (the flakes use
    // sector 0..5).  It is a background layer: it must carry the frame's empty
    // tiles without ever reading as bright as the crystals themselves.
    float dust = step( 6.5, vSector );
    col *= mix( 1.0, 0.34, dust );

    // Aerial perspective. The drift now runs from just in front of the lens out
    // to ~36 units, and the vert stage adds 6.5 to reach view depth, so
    // D = vPos.z + 6.5. Lit identically, near and far flakes read as one flat
    // sheet of confetti; sinking the far ones back restores the depth of a
    // real snowfall and keeps the many added crystals from summing too bright.
    float view_d = max( vPos.z + 6.5, 1.0 );
    col *= clamp( 7.0 / view_d, 0.26, 1.0 );

    col = min( col, vec3( 1.25 ) );

    col = hueRot( col, hue ); // chromaHue handled inside imgPalette
    fragColor = vec4( min( col, vec3( 1.0 ) ), 1.0 );
}
