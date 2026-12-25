#version 330 core
/*****************************************************************************\
 *                              PsychedelicReactionDiffusionWave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PSYCHEDELIC REACTION DIFFUSION WAVE: Non-linear excitable medium chemical spiral waves (FitzHugh-Nagumo /
 *  Belousov-Zhabotinsky).
 *
 *  Rotating spiral wave tips, collision wavefronts generating new phase singularities, and glowing chemical
 *  luminescence.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous chemical reaction wave propagation & spiral rotation
 *    audioKick    -> initiates new spiral wave tip singularities & wavefront shockwaves
 *    audioCentroid-> modulates diffusion rate & fine wave curvature resolution
 *    audioBassSlow   -> expands spiral wave core breathing scale
 *    audioChromaHue-> rotates the excitable medium chemical reagent spectrum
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float spiralCountP; ///< Spiral count knob, 2..6.
uniform float waveSpeedP;   ///< Wave speed knob, 0.7..1.5.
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

/**  BZ Spiral wave phase potential around center c
 *
 * @param p      The point. (in)
 * @param c      Centre of the spiral. (in)
 * @param t      Time. (in)
 * @param kWave  Wave number. (in)
 * @param dir    Turning direction (-1 or 1). (in)
 *
 * @return
 *   The wave's phase potential.
 **/
float bzSpiral( vec2 p, vec2 c, float t, float kWave, float dir )
{
    vec2  diff = p - c;
    float r = length( diff );
    float a = atan( diff.y, diff.x );
    // Archimedean spiral wavefront: phi = a - k*r + omega*t
    return sin( a * dir - kWave * r + t * 4.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float n_spirals = ( spiralCountP > 1.0 ) ? spiralCountP : 4.0;
    float w_spd = ( waveSpeedP > 0.01 ) ? waveSpeedP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.192 * spd + audioAdvance * 0.192 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    float kWave = ( 14.0 + 8.0 * audioCentroid ) * w_spd;

    // Accumulate multiple interacting BZ spiral wave centers
    float wave_acc = 0.0;
    int   num_s = int( clamp( n_spirals, 2.0, 6.0 ) );

    for ( int k = 0; k < 4; ++k )
    {
        if ( k >= num_s )
            break;
        float kf = float( k );
        float a_center = t * 0.3 + kf * ( 6.2831853 / float( num_s ) );
        // Sub-bass drives the spiral cores apart: r_center is the orbit radius
        // of each phase singularity, so scaling it breathes the whole core
        // constellation outward without touching its rotation phase.
        // (the cores' size on the swell, V7d: on the sub-bass every core swelled by a third with a note -- the
        // catalogue bench, 03.12.2026)
        float r_center = ( 0.35 + 0.15 * sin( t * 0.4 + kf ) ) * ( 1.0 + 0.38 * audioBassSlow );
        vec2  c_pos = vec2( cos( a_center ), sin( a_center ) ) * r_center;

        float dir = ( k % 2 == 0 ) ? 1.0 : -1.0;
        wave_acc += bzSpiral( uv, c_pos, t, kWave, dir );
    }

    float chemical_state = wave_acc / float( num_s );

    // Glowing wavefront crests
    float crest_glow = smoothstep( 0.75, 1.0, chemical_state ) * glw;

    // Sample distorted background photo
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( uv * 0.4 + vec2( chemical_state * 0.08 ) + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Chemical luminescence palette
    vec3 pal_a = imgPalette( chemical_state * 0.4 + t * 0.05 );
    vec3 pal_b = imgPalette( chemical_state * 0.4 + 0.5 );
    vec3 chem_col = mix( pal_a, pal_b, clamp( chemical_state * 0.5 + 0.5, 0.0, 1.0 ) );

    chem_col = mix( chem_col, tex_col, 0.35 + 0.15 * audioValence );

    // Add glowing wavefront crests and kick flashes
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    vec3 crest_tint = vec3( 1.4, 1.1, 1.8 ) * crest_glow * ( 1.0 + 1.0 * audioKick );
    chem_col += crest_tint;

    chem_col = pow( max( chem_col, 0.0 ), vec3( 0.88 ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( chem_col, 0.0, 3.0 ), 1.0 );
}
