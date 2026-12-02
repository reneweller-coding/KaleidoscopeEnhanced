#version 330 core
/*****************************************************************************\
 *                              LidarSweepPointCloud.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for LidarSweepPointCloud: black (no room is drawn, only what the beam has seen), the points as
 *  round dots coloured by the photo at their uv and by height (the classic range colouring), fading with their age;
 *  the scanner as a small glowing box, the beam as a line; the bass is the scanner glow, the kick a flash along the
 *  beam, the treble sparkles the freshest points.
 *
 *  Audio Reactivity: audioBass -> scanner glow; audioKick -> beam flash;
 *                    audioHigh -> fresh-point sparkle; audioLevel -> brightness.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
in vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
in vec3  vWorld;    ///< World position (from the vertex stage).
in float vKind;     ///< Element kind (from the vertex stage).
in float vLit;      ///< Lit (from the vertex stage).

uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioBass;      ///< Bass band level, 0..1.
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioHigh;      ///< High band level, 0..1.
uniform float     audioLevel;     ///< Overall loudness, 0..1.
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
    if ( vKind > 2.5 )
    {
        col = mix( vec3( 1.0, 0.3, 0.2 ), imgPalette( hue * 0.159 + 0.0 ), 0.3 ) * ( 0.6 + 1.5 * audioKick );
        fragColor = vec4( col, 1.0 );
        return;
    }
    if ( vKind > 1.5 )
    {
        col = vec3( 0.3, 0.32, 0.35 ) * ( 0.5 + 0.5 * vTexCoord.y )
              + vec3( 1.0, 0.3, 0.2 ) * ( 0.3 + 0.9 * clamp( audioBass, 0.0, 1.0 ) )
                    * smoothstep( 0.6, 0.4, length( vTexCoord - 0.5 ) );
        fragColor = vec4( col, 1.0 );
        return;
    }
    // A point: round, photo colour tinted by height, fading with age.
    vec2 d = ( vTexCoord - floor( vTexCoord * 100.0 ) / 100.0 ) * 100.0 - 0.5; // uv spans a 0.01 window: recover the
                                                                               // quad coordinate
    // Simpler: use the fragment's position within the quad from the uv window edges.
    vec2  q = fract( vTexCoord * 100.0 ) - 0.5;
    float r = length( q ) * 2.0;
    if ( r > 1.0 )
        discard;
    vec3  photo = img( vTexCoord );
    float height_t = clamp( ( vWorld.y + 3.0 ) / 7.0, 0.0, 1.0 );
    vec3  range_col = mix( vec3( 0.2, 0.5, 1.0 ), vec3( 1.0, 0.6, 0.2 ), height_t );
    col = mix( photo * 1.4, range_col, 0.4 ) * ( 0.4 + 1.2 * vLit ) * ( 1.0 - r * r * 0.5 ) * 1.5;
    col += vec3( 1.0 ) * smoothstep( 0.7, 1.0, vLit ) * clamp( audioHigh * 2.0, 0.0, 1.0 ) * 0.5 * ( 1.0 - r );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
