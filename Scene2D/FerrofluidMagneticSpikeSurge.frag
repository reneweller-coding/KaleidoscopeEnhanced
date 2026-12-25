#version 330 core
/*****************************************************************************\
 *                              FerrofluidMagneticSpikeSurge.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FERROFLUID MAGNETIC SPIKE SURGE: Liquid metal ferrofluid Rosensweig normal-field instability with explosive
 *  magnetic spike eruptions, mirror-chrome liquid reflections, and high-luminance specular field glints.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous magnetic dipole rotation & spike growth
 *    audioKick    -> flashes magnetic spike tips & triggers ferrofluid eruption shockwaves
 *    audioCentroid-> modulates ferrofluid spike sharpness & cone resolution
 *    audioSubBass -> expands ferrofluid pool diameter & spike height
 *    audioChromaHue-> rotates the mirror chrome / dark obsidian / gold spectrum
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
uniform float speedP;        ///< Speed knob, 0..1.
uniform float spikeDensityP; ///< Spike density knob, 0.7..1.5.
uniform float spikeHeightP;  ///< Spike height knob, 0.8..1.6.
uniform float glowP;         ///< Glow / afterglow knob, 0..1.
uniform float hueP;          ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Rosensweig magnetic spike height function
 *
 * @param p        Position on the fluid. (in)
 * @param t        Time. (in)
 * @param sDens    Spike density knob. (in)
 * @param sHeight  Spike height knob. (in)
 *
 * @return
 *   The height of the fluid surface.
 **/
float ferroHeight( vec2 p, float t, float sDens, float sHeight )
{
    // Two ends of the same lattice scale: brightness subdivides the Rosensweig
    // pattern into more, finer cones, sub-bass widens each fluid pool cell.
    // the lattice opens with the swell: on the sub-bass the whole field of spikes zoomed with every note
    // (shake_scan's wider net, 02.12.2026)
    vec2 p_grid = p * ( 6.0 * sDens ) * ( 1.0 + 0.25 * audioCentroid ) / ( 1.0 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  grid_fract = fract( p_grid ) - 0.5;
    float r_spike = length( grid_fract );

    // Conical spike profile with magnetic modulation. A narrower cone base over
    // the same tip height is a steeper, sharper magnetic needle.
    float cone = max( 0.0, 0.45 * ( 1.0 - 0.25 * audioCentroid ) - r_spike );
    float pulse = sin( p.x * 2.0 + t * 3.0 ) * cos( p.y * 2.0 - t * 2.5 );

    return cone * ( 1.2 + 0.8 * pulse + 1.2 * clamp( audioSwell, 0.0, 1.0 ) ) * sHeight
           * ( 1.0 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float sDens = ( spikeDensityP > 0.01 ) ? spikeDensityP : 1.0;
    float s_h = ( spikeHeightP > 0.01 ) ? spikeHeightP : 1.2;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.192 * spd + audioAdvance * 0.192 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Evaluate ferrofluid height field
    float h = ferroHeight( uv, t, sDens, s_h );

    // Normal gradient for liquid chrome specular lighting
    float eps = 0.01;
    float h_x = ferroHeight( uv + vec2( eps, 0.0 ), t, sDens, s_h );
    float h_y = ferroHeight( uv + vec2( 0.0, eps ), t, sDens, s_h );
    vec3  normal = normalize( vec3( ( h_x - h ) * 4.0, ( h_y - h ) * 4.0, eps ) );

    // Dynamic light direction
    vec3  light_dir = normalize( vec3( cos( t * 0.5 ), sin( t * 0.5 ), 1.2 ) );
    float diff = max( 0.0, dot( normal, light_dir ) );
    float spec = pow( max( 0.0, dot( normal, normalize( light_dir + vec3( 0, 0, 1 ) ) ) ), 32.0 );

    // Sample distorted background photo in chrome reflection
    vec2 reflect_uv = 1.0 - abs( fract( 0.5 * ( uv * 0.4 + normal.xy * 0.15 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( reflect_uv );

    // Obsidian liquid ferrofluid base
    vec3 pal_obsidian = imgPalette( h * 0.5 + 0.1 );
    vec3 liquid_base = mix( vec3( 0.04, 0.04, 0.06 ), pal_obsidian, 0.35 );

    vec3 col = mix( liquid_base, tex_col, 0.35 ) * ( 0.6 + 0.4 * diff );

    // Add chrome specular glints & spike tip flashes
    // 1.2 and 1.0 (3.0 and 2.5 before): every kick lifted the whole field's light to four times its level and let
    // it fall again within a fifth of a second (the screening's flicker column, 02.12.2026: 20 frames in 43 s)
    vec3  chrome_spec = vec3( 1.5, 1.4, 1.7 ) * spec * ( 1.0 + 1.2 * audioKick ) * glw;
    float spike_tip_glow = exp( -abs( h - 0.4 ) * 15.0 ) * ( 1.0 + 1.0 * audioKick );

    col += chrome_spec + vec3( 1.6, 1.2, 0.4 ) * spike_tip_glow * 0.6;

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
