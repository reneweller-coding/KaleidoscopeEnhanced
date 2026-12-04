#version 330 core
/*****************************************************************************\
 *                              CathedralGlass.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Two-pass shader for the CathedralGlass.comp rose window: an opaque pass shades the stone tracery with a simple
 *  key light, and an order-independent-transparency (weighted-blended OIT) pass shades the glass panes as backlit,
 *  emissive stained glass rather than reflective plastic, writing to the accumulation/revealage targets.
 *
 *  audioAmbient brightens both the stone and the glass's emissive glow;
 *  audioLevel and audioKick both brighten the glass panes and the oculus's
 *  light-pouring-through glow; audioHigh strengthens the glass sheen
 *  highlight; audioBeat and audioSubBass add a final brightness pulse to the
 *  glass. audioChromaHue drives imgPalette()'s rotating photo-arc sample
 *  point (via hue2rgb()) so each pane's colour tracks the musical key, with
 *  audioValence shaping saturation and audioAdvance slowly drifting the
 *  sampled arc. glowP scales overall glass brightness and hueP offsets the
 *  base hue-per-petal layout. vKind/vLevel/vObj/vNormal (written by the
 *  compute kernel via the vertex stage) select which of the three wheels a
 *  pane belongs to and how bright its assigned spectrum band is.
 *
 *  @author René Weller
 */
// CathedralGlass.frag — stone in the opaque pass, glass in the transparent one.
// -----------------------------------------------------------------------
// Stained glass is not lit, it is BACKlit: the pane's colour is what survives
// the light passing through it, not what bounces off it.  So the glass here has
// almost no diffuse term and a large emissive one, scaled by the band that pane
// stands for.  Getting this the usual way round — key light, specular, a bit of
// ambient — produces coloured plastic.
// -----------------------------------------------------------------------
layout( location = 0 ) out vec4 outAccum;  ///< Accum (output).
layout( location = 1 ) out vec4 outReveal; ///< Reveal (output).

in vec3  vObj;    ///< Object-space position (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vView;   ///< View vector (from the vertex stage).
in float vKind;   ///< Element kind (from the vertex stage).
in float vLevel;  ///< Level (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     oitPass;       ///< Order-independent transparency pass flag.
uniform vec2      nearFar;       ///< Near and far clip distances.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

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
    if ( dot( n, V ) < 0.0 )
        n = -n;

    float rad = length( vObj.xy );
    float ang = atan( vObj.y, vObj.x );

    if ( oitPass < 0.5 )
    {
        // ---- stone tracery ----
        vec3  L = normalize( vec3( 0.35, 0.55, 0.75 ) );
        float diff = max( dot( n, L ), 0.0 );
        vec3  stone = vec3( 0.13, 0.125, 0.135 );
        vec3  col = stone * ( 0.55 + 1.1 * diff );
        // Lead darkens toward the rim so the window has a weight to it.
        col *= 1.0 - 0.35 * clamp( rad / 4.2, 0.0, 1.0 );
        col += stone * 0.9 * audioAmbient;
        col = col / ( 1.0 + col * 0.3 );
        outAccum = vec4( col, interpolation );
        outReveal = vec4( 0.0 );
        return;
    }

    // ---- glass ----
    // vKind is 1, 2 or 3 for the three wheels, 4 for the oculus.
    bool  is_eye = ( vKind > 3.5 );
    float layer = is_eye ? 0.0 : clamp( vKind - 1.0, 0.0, 2.0 );
    float front = 1.0 - 0.30 * layer;

    // Hue runs around the wheel and steps out with the ring, which is how a real
    // rose window is laid out: a colour per petal, a value per course.
    float hue = fract( 0.62 * hueP + ang / 6.2831853 + 0.11 * floor( rad / 0.72 )
                       + 0.07 * layer + 0.06 * sin( audioChromaHue ) );
    vec3  tint = hue2rgb( hue );
    // Deep-glass saturation: the photo arc alone hands back pastel, and the
    // window recorded as near-monochrome silver.  Push the chroma hard (the
    // clamp keeps it legal), then only a whisper of the warm white-wash.
    float tl = dot( tint, vec3( 0.333 ) );
    tint = clamp( mix( vec3( tl ), tint, 2.3 ), 0.0, 1.0 );
    tint = mix( tint, vec3( 1.0, 0.93, 0.78 ), 0.04 * layer );

    // (a pane from 0.55 of its light to 1.75, not from 0.30 to 1.95: the wheel fills the frame, neighbouring panes
    // hold neighbouring bands, and a hit across the spectrum lit them all within two frames -- the frame's light up
    // by two thirds, 9 times its neighbourhood on the rechecks of the catalogue bench, 03.12.2026)
    // (and from 0.65 to 1.65 since the second bench, the band with its neighbours in the compute stage)
    float lit = ( 0.65 + 1.0 * vLevel ) * front;
    vec3  col = tint * lit * ( 0.55 + 0.9 * glowP )
                * ( 0.85 + 0.3 * audioLevel + 0.1 * audioKick ); // (0.75 + 0.55 + 0.18 until 04.12.2026)

    // The oculus stays open, so the ring around it has to do its work: it burns
    // brightest at its inner edge and falls away outward, which reads as light
    // pouring through the hole rather than as a hole.
    float eye = is_eye ? ( 1.0 - smoothstep( 0.55, 1.30, rad ) )
                       : ( 1.0 - smoothstep( 1.30, 2.20, rad ) ) * 0.30;
    // Keep the glow tinted rather than white: a warm light poured over every
    // pane at full strength washes the colour out of the window, and the colour
    // is the only thing a rose window is for.
    col += mix( vec3( 1.0, 0.88, 0.62 ), tint, 0.72 ) * eye
           // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
           * ( 0.55 + 0.9 * glowP ) * ( 0.85 + 0.24 * audioKick + 0.5 * audioLevel );

    // A faint sheen so the pane is a surface and not a hole in the wall.
    vec3 L = normalize( vec3( 0.35, 0.55, 0.75 ) );
    vec3 H = normalize( L + V );
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    col += vec3( 1.0 ) * pow( max( dot( n, H ), 0.0 ), 60.0 ) * ( 0.25 + 0.44 * audioHigh );
    col += tint * 0.30 * audioAmbient;
    // (the drums at 40 % here and on the panes and the oculus: the three stacked, and the frame's light doubled
    // within three frames on a kick -- the recheck of the catalogue bench, 03.12.2026)
    col *= 1.0 + 0.08 * audioBeat + 0.06 * audioSubBass;

    // Tone-map BEFORE accumulating, not after resolving.  The accumulation
    // target is RGBA16F and the OIT weight multiplies by up to a few hundred, so
    // an emissive colour that runs to 10 overflows half precision, becomes
    // +Inf, and the resolve's inf guard paints it black.  The symptom is the
    // opposite of the cause: the BRIGHTEST part of the image is the part that
    // goes dark, which is why the oculus kept coming out as a hole.
    col = col / ( 1.0 + col * 0.22 );

    // Loud panes go denser as well as brighter, so a band that comes in reads
    // as glass filling with colour rather than as a lamp behind it.
    float alpha = clamp( ( 0.28 + 0.42 * vLevel ) * ( 1.0 - 0.24 * layer )
                             + ( is_eye ? 0.20 : 0.0 ),
                         0.0, 0.90 );

    float zn = nearFar.x, zf = nearFar.y;
    float ndc = gl_FragCoord.z * 2.0 - 1.0;
    float z = ( 2.0 * zn * zf ) / ( zf + zn - ndc * ( zf - zn ) );

    // The paper's 3e3 ceiling assumes low-dynamic-range colour.  A few hundred
    // leaves the same relative ordering between near and far layers with an
    // order of magnitude of headroom against fp16.
    float w = alpha * max( 1e-2, 2.5e2 * pow( 1.0 - z / zf, 3.0 ) );
    w = clamp( w, 1e-2, 2.5e2 );

    outAccum = vec4( col * alpha, alpha ) * w;
    outReveal = vec4( alpha );
}
