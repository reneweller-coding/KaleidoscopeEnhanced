#version 330 core
/*****************************************************************************\
 *                              OpticalLatticeAtoms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for OpticalLatticeAtoms: the vacuum chamber dark with the photo faint on its far window, the
 *  lattice beams as faint red lines, the atoms as round glowing discs whose colour is their chroma class and whose
 *  brightness is that class's energy (the fluorescence imaging), the magneto-optical-trap glow with the level, the
 *  treble a sparkle on the beam crossings.
 *
 *  Audio Reactivity: audioChroma[12] -> atom brightness by class;
 *                    audioLevel -> MOT glow; audioHigh -> sparkle; audioKick -> beam flash.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
in vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
in vec3  vWorld;    ///< World position (from the vertex stage).
in float vKind;     ///< Element kind (from the vertex stage).
in float vPhase;    ///< Phase (from the vertex stage).
in float vClass;    ///< Class (from the vertex stage).

uniform sampler2D tex0;            ///< The current photo.
uniform sampler2D tex1;            ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;   ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float     audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioHigh;       ///< High band level, 0..1.
uniform float     audioLevel;      ///< Overall loudness, 0..1.
uniform float     audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                   ///< backwards).
uniform float audioValence;        ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;                ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    if ( vKind < -0.5 )
    {
        vec2 uv = vTexCoord;
        col = img( uv ) * imgPalette( hue * 0.159 + 0.6 ) * 0.12;
        col += vec3( 0.4, 0.2, 0.25 ) * exp( -length( uv - 0.5 ) * 3.0 ) * 0.6 * ( 0.4 + 0.6 * audioLevel ); // the MOT
                                                                                                             // glow
        fragColor = vec4( col, 1.0 );
        return;
    }
    if ( vKind > 1.5 )
    {
        // Lattice beam: faint red, brighter on the kick.
        col = vec3( 0.9, 0.15, 0.1 ) * ( 0.35 + 0.35 * audioKick );
        fragColor = vec4( col, 1.0 );
        return;
    }
    // An atom: round glow, class colour, brightness from the class energy.
    vec2  d = ( vTexCoord - 0.5 ) * 2.0;
    float r = length( d );
    if ( r > 1.0 )
        discard;
    int   k = int( clamp( vClass, 0.0, 11.0 ) );
    float e = clamp( audioChroma[k] * 1.5, 0.0, 1.0 );
    vec3  ac = mix( imgPalette( hue * 0.159 + float( k ) / 12.0 ) * 1.6, vec3( 0.6, 0.8, 1.0 ), 0.3 );
    float core = exp( -r * r * 4.0 );
    float halo = ( 1.0 - r ) * 0.5;
    col = ac * ( core * ( 1.4 + 1.4 * e ) + halo * ( 0.4 + 0.5 * e ) );
    col += vec3( 1.0 ) * core * clamp( audioHigh * 2.0, 0.0, 1.0 ) * 0.4 * ( 0.5 + 0.5 * vPhase );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
