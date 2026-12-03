#version 330 core
/*****************************************************************************\
 *                              HairCurtain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a curtain of hair strands with Kajiya-Kay anisotropic shading: two materials picked by vKind, a soft
 *  photo-tinted backdrop behind the curtain, and individual strands lit by a ring-integral diffuse term plus a
 *  primary root-shifted highlight and a secondary, pigment-tinted, glinting highlight shifted the other way.
 *
 *  audioAmbient tints the backdrop and lifts the strand diffuse floor,
 *  audioHigh brightens the primary highlight, audioLevel strengthens the
 *  glinting secondary highlight, audioKick and audioSubBass brighten a wave
 *  of light that continually travels down the curtain, audioChromaHue picks
 *  the pigment hue (kept to a narrow black-to-blond range) and the
 *  traveling wave's hue, and audioBeat pulses the final brightness. camHP
 *  sets the view height used to build the view vector.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// HairCurtain.frag — Kajiya-Kay anisotropic shading.
// -----------------------------------------------------------------------
// A hair is a cylinder far thinner than a pixel, so it has no single normal —
// it has a whole RING of them around the fibre.  Integrating over that ring is
// what Kajiya-Kay does, and the result is that the highlight depends on the
// angle to the TANGENT rather than to a normal.  That is the whole reason hair
// shows a band of light running across the strands instead of a point
// highlight on each one.
//
// The second, offset highlight is the physical one: light that entered the
// fibre, reflected off the far wall and came back out is shifted along the
// strand and tinted by the pigment.  Without it hair looks like nylon.
// -----------------------------------------------------------------------

in vec3  vWorld;   ///< World position (from the vertex stage).
in vec3  vTangent; ///< Tangent (from the vertex stage).
in float vAlong;   ///< Along (from the vertex stage).
in float vTint;    ///< Tint (from the vertex stage).
in float vKind;    ///< Element kind (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float     camHP;        ///< Camera height knob, 0..1.
uniform float     sheenP;       ///< Sheen knob, 0.4..1.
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

/**  Kajiya-Kay: shift the tangent along the fibre, then take sin of the angle between the shifted tangent and the
 * half-vector.
 *
 * @param T      Tangent of the fibre. (in)
 * @param H      Half vector. (in)
 * @param shift  Shift along the fibre. (in)
 * @param power  Exponent. (in)
 *
 * @return
 *   The specular term.
 **/
float hairSpec( vec3 T, vec3 H, float shift, float power )
{
    vec3  ts = normalize( T + shift * vec3( 0.0, 1.0, 0.0 ) );
    float d = dot( ts, H );
    return pow( max( sqrt( 1.0 - d * d ), 0.0 ), power );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( vKind < 0.5 )
    {
        // Backdrop: a soft vertical gradient with the slideshow photo far
        // behind, so the gaps between strands read as depth, not as holes.
        vec2 uv = vWorld.xy * 0.5 + 0.5;
        // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
        // (02.12.2026, Tools/check_photo_fade.py)
        vec2 photo_uv = fract( uv * vec2( 0.7, 0.45 ) + vec2( time * 0.005, 0.3 ) );
        vec3 photo = ( interpolation * textureLod( tex0, photo_uv, 0.0 )
                       + ( 1.0 - interpolation ) * textureLod( tex1, photo_uv, 0.0 ) )
                         .rgb;
        photo = mix( vec3( dot( photo, vec3( 0.333 ) ) ), photo, 0.5 );
        vec3 col = mix( vec3( 0.015, 0.017, 0.028 ), vec3( 0.075, 0.065, 0.095 ), uv.y );
        col = mix( col, col * 0.8 + photo * 0.14, 0.5 );
        col *= 1.0 + 0.3 * audioAmbient;
        fragColor = vec4( col, interpolation );
        return;
    }

    vec3 T = normalize( vTangent );
    vec3 V = normalize( vec3( 0.0, camHP, 0.0 ) - vWorld );
    vec3 L = normalize( vec3( 0.42, 0.55, -0.72 ) );
    vec3 H = normalize( L + V );

    // Narrow hue range on purpose: hueP sweeps black through auburn to a warm
    // blond, not around the whole wheel.  Hair that lands on green or cyan
    // stops reading as hair no matter how good the specular is.
    float hue = fract( 0.015 + 0.075 * hueP + 0.020 * vTint + 0.03 * sin( audioChromaHue ) );
    vec3  pigment = mix( vec3( 0.030, 0.020, 0.017 ), hue2rgb( hue ), 0.20 + 0.30 * hueP );

    // Diffuse for a fibre is the same ring integral: it goes with sin, not with
    // a clamped dot, so the strands stay lit even when the light is along them.
    float dt = dot( T, L );
    float diffuse = sqrt( max( 1.0 - dt * dt, 0.0 ) );

    // Root-to-tip occlusion: deep in the curtain almost nothing gets through.
    float ao = 0.18 + 0.82 * pow( vAlong, 1.3 );

    vec3 col = pigment * diffuse * ao * ( 0.55 + 0.7 * audioAmbient );

    // Primary highlight: shifted toward the root, white.  The exponent is far
    // lower than a solid surface would use — sin() of the fibre angle stays
    // close to 1 over a wide range, so a specular power in the hundreds
    // collapses the band to nothing and the curtain goes dead flat.
    float s1 = hairSpec( T, H, -0.09, 26.0 + 44.0 * sheenP );
    // (the highs at 0.6 and the kick's wave below at 0.22, from 1.3 and 0.35: with every hi-hat the white band
    // over the whole curtain stood a frame at up to three times its light -- single frames a tenth brighter than
    // both neighbours on the review bench with the scene alone, 03.12.2026)
    col += vec3( 1.0, 0.97, 0.92 ) * s1 * ao * ( 0.55 + 0.6 * audioHigh ) * ( 0.3 + 0.6 * sheenP );

    // Secondary highlight: shifted the other way, tinted by the pigment, wider,
    // and glittering because it comes back out at slightly random angles.
    float glint = 0.75 + 0.55 * sin( vTint * 90.0 + vAlong * 26.0 + time * 1.2 );
    float s2 = hairSpec( T, H, 0.13, 14.0 + 26.0 * sheenP );
    col += pigment * 1.5 * s2 * glint * ao * ( 0.4 + 0.9 * audioLevel );

    // A wave of light travelling down the curtain on the kick.
    float band = fract( vAlong * 0.9 - time * 0.22 );
    col += hue2rgb( fract( hue + 0.45 ) )
           * pow( max( 1.0 - abs( band - 0.5 ) * 5.0, 0.0 ), 3.0 )
           * ao * ( 0.22 * audioKick + 0.15 * audioSubBass ) * 2.2;

    col *= 1.0 + 0.16 * audioBeat;
    col *= 1.9; // measured-dark lift (visual pass)
    col = col / ( 1.0 + col * 0.26 );
    fragColor = vec4( col, interpolation );
}
