#version 330 core
/*****************************************************************************\
 *                              MoebiusTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOEBIUS TUNNEL: a tunnel whose wall is a one-sided surface.
 *
 *  The wall is built from a few ribbons that make an odd number of half-twists per loop, so a ribbon that starts on
 *  the inside of the tube arrives on the outside one loop later and comes back around: the stripes spiral past the
 *  camera and never repeat the way a plain tunnel does.  Photo on the front face, its palette-negative on the back
 *  face -- the twist is what swaps them, continuously, as the tube streams by.
 *
 *  Audio Reactivity:
 *    sceneAdvance     -> forward travel (music-paced, continuous, bounded)
 *    audioSwell       -> the tube widens on builds (slow)
 *    audioKick        -> the gaps between ribbons flash open for a beat
 *    audioMelodyPitch -> hue of the front face glides with the melody
 *    audioFlux        -> contrast of the ribbon texture
 *
 *  Per-activation variety: twistP (half-twists per loop: 1 or 3, fixed),
 *                          sidesP (ribbons 2..4, fixed), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioFlux;        ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float twistP; ///< Twist knob, 0..1.
uniform float sidesP; ///< Sides knob: ribbons 2..4, fixed.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


    // Odd half-twists make it a Moebius band; 1 or 3, chosen once.
    float k = ( twistP > 2.0 ) ? 3.0 : 1.0;
    // Ribbon count EVEN: with an odd count the face parity flips across the
    // atan seam and draws a hard line down the left axis.
    float ribbons = 2.0 * floor( ( sidesP > 1.5 ? sidesP : 3.0 ) * 0.5 + 0.5 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    float r = length( p ) * ( 1.0 - 0.08 * clamp( audioSwell, 0.0, 1.0 ) ); // builds widen the tube (slow, V7d)
    float a = atan( p.y, p.x );

    float travel = sceneAdvance * 1.5 + sceneTime * 0.3;
    float depth = 1.0 / max( r, 0.02 );
    float z = depth + travel;

    // The ribbon coordinate: angle plus the twist that accumulates with
    // depth.  k half-twists over one loop length L.
    const float L = 5.0;
    float       v = a + 3.14159265 * k * z / L;
    float       rb = v * ribbons / 6.2831853;
    float       s = fract( rb );               // across one ribbon, 0..1
    float       par = mod( floor( rb ), 2.0 ); // which face this ribbon shows

    // Gaps between ribbons; the kick flashes them wider.
    float gap_w = 0.06 + 0.04 * audioBassSlow;
    float body = smoothstep( 0.0, gap_w, s ) * smoothstep( 1.0, 1.0 - gap_w, s );

    // Photo along the ribbon, endless in z.
    vec2  uv = vec2( s * 0.8 + 0.1, fract( z * 0.12 ) );
    vec3  tex = img( uv );
    float contrast = 1.0 + 1.2 * clamp( audioFlux * 4.0, 0.0, 1.0 );
    tex = ( tex - 0.5 ) * contrast + 0.5;

    // Front face: the photo, tinted by the melody.  Back face: the palette
    // negative, so the swap the twist performs is unmistakable.
    vec3 front = tex * imgPalette( hue * 0.159 + 0.35 * audioMelodyPitch ) * 1.6;
    vec3 back = ( 1.0 - tex ) * imgPalette( hue * 0.159 + 0.5 ) * 1.2;
    vec3 face = mix( front, back, par );

    // Ribbon edges catch light.
    float edge = exp( -min( s, 1.0 - s ) * 14.0 ) * 0.8;
    vec3  col = face * body * ( 0.55 + 0.7 * audioLevel ) + imgPalette( hue * 0.159 + 0.85 ) * edge * body;
    // Depth rings so the tube reads as a tube, streaming with the travel.
    col *= 0.78 + 0.3 * pow( 0.5 + 0.5 * cos( z * 1.6 ), 2.0 );

    // Depth fog and a throat glow; the far end is dark, the near wall bright.
    float fog = 1.0 - exp( -depth * 0.09 );
    col = mix( col, vec3( 0.0 ), clamp( fog, 0.0, 0.92 ) );
    col += imgPalette( hue * 0.159 + 0.1 ) * exp( -r * 8.0 ) * ( 0.3 + 0.9 * audioBass );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
