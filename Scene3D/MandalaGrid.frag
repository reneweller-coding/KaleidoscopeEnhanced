#version 330 core
/*****************************************************************************\
 *                              MandalaGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Renders an 8/10-fold (rolled per activation via sceneSeed) mirrored plasma rosette in folded polar space, its
 *  layered sine fields mapped into the current photo palette and flowing slowly inward.
 *
 *  audioAdvance drives both the rosette's slow spin and the inward flow
 *  speed; audioBarPhase positions a soft ring of light that breathes
 *  outward once per bar; audioSwell/audioDrop brighten the whole pattern;
 *  audioChromaHue (via the house imgPalette helper) sets the palette's
 *  hue arc and audioValence its saturation. vLift (per-vertex relief from
 *  the vertex stage) adds subtle 3D shading.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// MandalaGrid.frag — an 8-fold colour rosette flowing softly inward; the
// bar phase rolls a gentle ring of light through the pattern.
uniform float time;               ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneSeed;          ///< A random number fixed per activation.
uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

in vec2  vPolar; ///< Polar (from the vertex stage).
in float vLift;  ///< Lift (from the vertex stage).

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
    float ang = vPolar.x + time * 0.04 + audioAdvance * 0.08;
    float r = vPolar.y;

    // 6/8/10-fold mirror symmetry (rolled per activation).
    float sector = 6.2831853 / ( 6.0 + 2.0 * floor( sceneSeed * 2.999 ) );
    float a8 = abs( mod( ang, sector * 2.0 ) - sector );

    // Slow plasma layers in folded polar space, flowing inward.
    float flow = time * 0.10 + audioAdvance * 0.20;
    float v = sin( a8 * 9.0 + r * 12.0 - flow * 2.0 )
              + sin( r * 22.0 - flow * 3.0 )
              + sin( a8 * 16.0 - r * 7.0 + flow );
    v *= 0.3333;

    vec3 col = imgPalette( v * 0.5 + r * 0.19 ) * 1.35;

    // A soft ring of light breathes outward once per bar; petal edges glow.
    // it rises at the centre and fades at the rim: the bar phase wraps, and until 02.12.2026 the ring left the rim at
    // full light and stood at the centre in the same frame, once a bar (the jump screening of that day)
    float bp = clamp( audioBarPhase, 0.0, 1.0 );
    float ring = exp( -abs( r - bp ) * 6.0 ) * smoothstep( 0.0, 0.12, bp ) * ( 1.0 - smoothstep( 0.85, 1.0, bp ) );
    float petal = smoothstep( 0.75, 1.0, sin( a8 * 24.0 ) * sin( r * 30.0 ) );
    col *= 0.45 + 0.35 * ring + 0.45 * audioSwell + 0.6 * audioDrop;
    col += vec3( 0.9, 0.8, 0.55 ) * petal * 0.18;
    col += col * vLift * 0.10;          // relief lighting
    col *= smoothstep( 1.02, 0.94, r ); // clean rim

    // Gently desaturate — harmonic, not acid.
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( col, vec3( lum ), 0.22 );

    fragColor = vec4( col * 1.25, 1.0 );
}
