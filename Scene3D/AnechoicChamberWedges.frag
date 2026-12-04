#version 330 core
/*****************************************************************************\
 *                              AnechoicChamberWedges.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ANECHOIC CHAMBER WEDGES: the quietest room, seen wall-on.
 *
 *  Grey foam wedges absorb everything; here they give the music back as light: each wedge belongs to a spectrum
 *  band by its column, its tip glows with that band, the base stays dark; the room light (the swell) rakes across
 *  the pyramids from one side so their ridges read; the kick pulses the whole wall's tips; the photo is the foam's
 *  faint mottle.  Nothing moves but light; camera still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> wedge-tip light by column (light)
 *    audioSwell        -> room light (slow)
 *    audioKick         -> all tips pulse (light)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: detailP, wedgeP, hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
in vec3  vWorld;    ///< World position (from the vertex stage).
in vec2  vSurfUV;   ///< Surf UV (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in float vWedge;    ///< Wedge (from the vertex stage).
in float vHeight;   ///< Height (from the vertex stage).

uniform sampler2D tex0;              ///< The current photo.
uniform sampler2D tex1;              ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;     ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1.
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;                  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    vec3  n = normalize( vNormal );
    float room = 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    // Band by column position across the wall.
    int band = int( clamp( vSurfUV.x * 31.0, 0.0, 31.0 ) );
    // The tips on the slowed band, the fast one only a fifth of it: on the fast band alone the tips of the low
    // columns went from a third of their light to all of it within a frame at every bass note -- three jumps in
    // the first seconds on the catalogue bench with the event piece (04.12.2026).
    float e = clamp( ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ) * 1.6, 0.0, 1.0 );
    // Foam: dark grey with the photo as a faint mottle.
    vec3  foam = vec3( 0.24, 0.24, 0.26 ) * ( 0.8 + 0.4 * dot( img( vSurfUV ), vec3( 0.333 ) ) );
    vec3  L = normalize( vec3( -0.6, 0.5, -0.6 ) );
    float diff = max( dot( n, L ), 0.0 );
    vec3  col = foam * ( 0.15 + 0.9 * diff * room );
    // The tip glow: the band's light, concentrated at the wedge tip.
    vec3  tip_col = imgPalette( hue * 0.159 + float( band ) / 32.0 ) * 1.8 + 0.2;
    float tip = pow( vHeight, 3.0 );
    // (the kick at 40 % of the tips' own light and the band at 1.0: with 0.6 and 1.4 the tips of the low columns
    // stood at four and a half times their light one frame after a kick -- a jump at every hit of a bar with the
    // kick alone, the bench with the event piece, 03.12.2026)
    col += tip_col * tip * ( 0.3 + 1.0 * e + 0.12 * audioKick );
    // A faint glow bleeding down the wedge faces from the tip.
    col += tip_col * vHeight * 0.12 * e;
    col *= 0.8 + 0.3 * audioLevel; // (0.75 + 0.5 until 04.12.2026)

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
