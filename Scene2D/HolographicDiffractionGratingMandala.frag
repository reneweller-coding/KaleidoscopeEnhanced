#version 330 core
/*****************************************************************************\
 *                              HolographicDiffractionGratingMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOLOGRAPHIC DIFFRACTION GRATING MANDALA: Triple crossed laser interference gratings at 120 degrees creating a
 *  hyper-sharp holographic security seal mandala with rainbow diffraction sparkle, micro-etched fractal rings, and
 *  laser nodes.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous grating phase translation & rainbow rotation
 *    audioKick    -> flashes holographic laser nodes & expands diffraction bandwidth
 *    audioCentroid-> modulates micro-etched grating line frequency
 *    audioBassSlow   -> expands holographic mandala radius breathing
 *    audioChromaHue-> steers the prismatic holographic foil spectrum
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float gratingFreqP; ///< Grating freq knob, 0.7..1.5.
uniform float rainbowP;     ///< Rainbow knob, 0.8..1.6.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853 + hueP;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float g_freq = ( gratingFreqP > 0.01 ) ? gratingFreqP : 1.0;
    // Rounded to a whole number: r_bow multiplies the atan angle below; any
    // non-integer factor tears an edge open at the branch cut.
    float r_bow = max( 1.0, floor( ( ( rainbowP > 0.01 ) ? rainbowP : 1.2 ) + 0.5 ) );
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.192 * spd + audioAdvance * 0.192 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Rotation of holographic foil
    float rot_a = t * 0.15 + audioPhase * 0.1;
    float cs = cos( rot_a ), sn = sin( rot_a );
    vec2  p = mat2( cs, -sn, sn, cs ) * uv;

    float k = ( 28.0 + 12.0 * audioCentroid ) * g_freq;

    // 3 Crossed plane waves under 120 degrees
    vec2 k1 = vec2( cos( 0.0 ), sin( 0.0 ) ) * k;
    vec2 k2 = vec2( cos( 2.094395 ), sin( 2.094395 ) ) * k;
    vec2 k3 = vec2( cos( 4.188790 ), sin( 4.188790 ) ) * k;

    float w1 = cos( dot( k1, p ) - t * 3.0 );
    float w2 = cos( dot( k2, p ) - t * 3.0 );
    float w3 = cos( dot( k3, p ) - t * 3.0 );

    // Hexagonal interference intensity: |w1 + w2 + w3|^2
    float interfer = ( w1 + w2 + w3 ) / 3.0;
    float interfer_i = interfer * interfer;

    // Sub-bass dilates the radial coordinate the seal is etched in, so the whole
    // mandala swells outward on drones. Only the radius term is scaled -- the t
    // phase terms below stay untouched so the rings keep drifting smoothly.
    float r = length( uv );
    float r_breath = r / ( 1.0 + 0.35 * audioSwell ); // the swell (on the sub-bass the mandala pumped with each note)

    // Holographic rainbow dispersion across view angle & position
    float foil_angle = atan( uv.y, uv.x ) + r_breath * 4.0 + t * 0.5;
    vec3  foil_rainbow = vec3(
                             sin( foil_angle * r_bow ),
                             sin( foil_angle * r_bow + 2.094 ),
                             sin( foil_angle * r_bow + 4.188 ) )
                             * 0.5
                         + 0.5;

    // Micro-etched mandala rings
    float rings = sin( r_breath * 35.0 - t * 4.0 );
    float ring_glow = smoothstep( 0.8, 1.0, abs( rings ) );

    // Sample distorted background photo
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p * 0.4 + vec2( interfer * 0.05 ) + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Palette mixing
    vec3 pal_base = imgPalette( r * 0.5 + 0.2 );
    vec3 base_col = mix( tex_col, pal_base, 0.4 );

    // Add holographic rainbow interference & laser nodes
    vec3 holo_sparkle = foil_rainbow * ( interfer_i * 1.8 + ring_glow * 0.8 ) * glw * ( 1.0 + 2.5 * audioKick );
    vec3 final_col = base_col * 0.5 + holo_sparkle;

    // Laser node peak flashes
    float laser_node = pow( max( 0.0, interfer ), 8.0 ) * ( 1.5 + 3.0 * audioKick );
    final_col += vec3( 1.8, 1.7, 2.0 ) * laser_node;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( final_col, 0.0, 1.0 ), 1.0 );
}
