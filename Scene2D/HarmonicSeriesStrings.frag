#version 330 core
/*****************************************************************************\
 *                              HarmonicSeriesStrings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HARMONIC SERIES STRINGS: a monochord and its overtones.
 *
 *  Eight strings span the frame, the n-th sounding the n-th harmonic; each shows its standing wave as a lit
 *  envelope (n antinodes) -- never the fast vibration itself, only the envelope, so nothing flickers -- and the
 *  envelope's brightness is the energy of the band that harmonic falls in. The nodes are round beads of light; the
 *  bridge glows with the bass; the kick plucks (a brightness pulse down every string); the photo is the soundboard.
 *  Camera still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> envelope brightness per harmonic (light)
 *    audioKick         -> pluck pulse (light)
 *    audioBass         -> bridge glow (light)
 *    sceneAdvance      -> the pulse travel (continuous)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: stringsP, ampP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;             ///< Bass band level, 0..1.
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.

uniform float stringsP; ///< Strings knob, 0..1.
uniform float ampP;     ///< Amp knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    int   n_strings = 6 + int( clamp( stringsP, 0.0, 1.0 ) * 4.0 );
    float amp = 0.02 + 0.03 * clamp( ampP, 0.0, 1.0 );
    float x0 = -aspect * 0.42, x1 = aspect * 0.42;
    float u = clamp( ( p.x - x0 ) / ( x1 - x0 ), 0.0, 1.0 );

    // Soundboard: the photo as spruce, warm, with a rosette.
    vec3 col = img( gl_FragCoord.xy / resolution )
               * mix( vec3( 0.75, 0.6, 0.4 ), imgPalette( hue * 0.159 + 0.08 ), 0.3 ) * 0.6;
    col *= 0.85 + 0.15 * sin( p.y * 200.0 + p.x * 10.0 );
    col += imgPalette( hue * 0.159 + 0.1 ) * exp( -length( p - vec2( 0.0, -0.05 ) ) * 3.0 ) * 0.1;
    // Bridges at both ends, glowing with the bass.
    float bridge = smoothstep( 0.02, 0.012, abs( abs( p.x ) - aspect * 0.43 ) );
    col = mix( col, vec3( 0.25, 0.18, 0.1 ), bridge );
    col += imgPalette( hue * 0.159 + 0.0 ) * bridge * clamp( audioBass, 0.0, 1.0 ) * 0.8;

    for ( int n = 1; n <= 10; ++n )
    {
        if ( n > n_strings )
            break;
        float fn = float( n );
        float y = 0.4 - ( fn - 0.5 ) / float( n_strings ) * 0.8;
        int   band = int( clamp( fn * 2.5, 0.0, 31.0 ) );
        float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
        float e_s = clamp( audioSpectrumSlow[band] * 1.6, 0.0, 1.0 ); // the string's swing: the slow band (03.12.2026)
        // The standing-wave envelope: |sin(n pi u)| scaled by the amplitude
        // and the energy; drawn as a soft band above and below the string.
        float env = abs( sin( fn * 3.14159 * u ) ) * amp * ( 0.4 + 0.8 * e_s );
        float dy = abs( p.y - y );
        float envelope = smoothstep( env + 0.004, env - 0.004, dy ) * step( x0, p.x ) * step( p.x, x1 );
        float core = smoothstep( 0.004, 0.0015, dy ) * step( x0, p.x ) * step( p.x, x1 );
        vec3  sc = imgPalette( hue * 0.159 + fract( fn * 0.083 ) ) * 1.5 + 0.2;
        // Pluck: a pulse travelling from the bridge down the string on the
        // clock, from before the one bridge to beyond the other, brightened by the kick.
        float pulse = exp( -pow( ( u + 0.35 - 1.7 * fract( sceneAdvance * 0.3 + fn * 0.1 ) ) * 8.0, 2.0 ) )
                      * ( 0.2 + 1.2 * audioKick );
        col += sc * envelope * ( 0.15 + 0.35 * e ) * ( 1.0 + pulse );
        col = mix( col, vec3( 0.9, 0.85, 0.7 ) * ( 0.6 + 0.6 * e ) + sc * pulse, core );
        // Nodes: round beads where the envelope is zero (k/n along the string).
        for ( int k = 1; k < 10; ++k )
        {
            if ( k >= n )
                break;
            float nx = x0 + ( x1 - x0 ) * float( k ) / fn;
            float bead = smoothstep( 0.012, 0.006, length( p - vec2( nx, y ) ) );
            col = mix( col, sc * ( 0.5 + 0.8 * e ), bead );
        }
        // The harmonic number as a small tick at the left.
        col += sc * smoothstep( 0.004, 0.0, abs( p.y - y ) ) * step( x0 - 0.08, p.x )
               * step( p.x, x0 - 0.08 + 0.01 * fn ) * 0.6;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
