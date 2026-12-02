#version 330 core
/*****************************************************************************\
 *                              FadeOutDissolution.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for FadeOutDissolution: each particle shows its patch of the photo; as it frees it fades toward
 *  the palette and sparkles on the kick; the backdrop (kind -1) is near-black with a faint palette glow so the
 *  dissolving picture has dark to thin into.
 *
 *  Audio Reactivity: audioKick sparkles the freed particles; audioLevel is
 *                    the curtain brightness; audioFadeOut dims the backdrop.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
in vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
in float vDepth;    ///< Depth (from the vertex stage).
in float vKind;     ///< Element kind (from the vertex stage).
in float vFree;     ///< Free (from the vertex stage).

uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioLevel;     ///< Overall loudness, 0..1.
uniform float     audioFadeOut;   ///< Fade-out of the song, 0..1 (rises while the track fades out).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float audioValence;       ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;               ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    vec3  col;
    if ( vKind < 0.0 )
    {
        col = imgPalette( hue * 0.159 + 0.6 ) * 0.035 * ( 1.0 - 0.7 * clamp( audioFadeOut, 0.0, 1.0 ) );
    }
    else
    {
        vec3 photo = img( vTexCoord );
        vec3 freed = mix( photo, imgPalette( hue * 0.159 + 0.2 ) * 1.4, 0.6 );
        col = mix( photo, freed, vFree ) * ( 0.7 + 0.5 * audioLevel );
        // Freed particles thin out and sparkle.
        col *= 1.0 - 0.6 * vFree * vFree;
        col += imgPalette( hue * 0.159 + 0.9 ) * vFree * audioKick * 0.8;
    }
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
