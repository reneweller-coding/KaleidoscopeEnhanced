#version 330 core
/*****************************************************************************\
 *                              TimeCrystalLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TIME CRYSTAL LATTICE: a discrete time crystal -- a lattice of spins driven by a periodic kick that responds at
 *  half the drive frequency, the hallmark of the phase.
 *
 *  The spins are round discs of the photo; a phase gradient across the lattice makes the flips travel as a wave;
 *  the flips themselves are light (colour A to colour B, crossfaded, never a hard switch), the drive pulses are a
 *  flash on the kick, and the swell is the lattice depth (contrast).  Camera still.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the drive clock (continuous)
 *    audioKick    -> drive pulse flash (light)
 *    audioSwell   -> lattice depth / contrast (slow)
 *    audioBass    -> coupling glow between spins (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: pitchP (lattice pitch), gradP (phase gradient), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float gradP;  ///< Grad knob: phase gradient, 0..1.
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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

/**  The photo's picture with its light and shade drawn apart and its colours further from grey (the generated scenes'
 * richOf()), about 1 on the mean.
 *
 * @param uv   The coordinate, 0..1. (in)
 * @param lod  The mip level: 0 full detail, ~4 broad fields. (in)
 *
 * @return
 *   The colour.
 **/
vec3 richOf( vec2 uv, float lod )
{
    uv = 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
    vec3  c = mix( textureLod( tex1, uv, lod ).rgb, textureLod( tex0, uv, lod ).rgb, interpolation );
    vec3  m = mix( textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb, textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, interpolation );
    vec3  w = vec3( 0.299, 0.587, 0.114 );
    float l = max( dot( c, w ), 0.004 ), x = log2( l / max( dot( m, w ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( dot( c, w ) ), c, 1.4 ), 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float pitch = 6.0 + 5.0 * clamp( pitchP, 0.0, 1.0 );
    float grad = 0.3 + 1.2 * clamp( gradP, 0.0, 1.0 );
    float depth = 0.4 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float clock = sceneAdvance * 0.5 + sceneTime * 0.1;

    // The lattice: square cells, a spin disc in each.
    vec2  gu = p * pitch;
    vec2  cell = floor( gu );
    vec2  f = fract( gu ) - 0.5;
    float d = length( f );
    // Drive at frequency w; the response at w/2 (the time crystal): the
    // spin state is a smooth square wave of the half-frequency phase, with
    // a phase gradient across the lattice so the flips travel.
    float phase = clock * 0.5 + ( cell.x * 0.5 + cell.y * 0.3 ) * grad * 1.1 + 0.1 * hash21( cell );
    float spin_state = smoothstep( -0.6, 0.6, sin( phase * 3.14159 ) ); // 0 = down, 1 = up
    // The drive pulse: a flash at frequency w (twice the flips), brightening on the kick.
    float drive = pow( 0.5 + 0.5 * cos( clock * 3.14159 * 2.0 ), 8.0 );
    vec3  up = imgPalette( hue * 0.159 + 0.0 ) * 1.5 + 0.15;
    vec3  down = imgPalette( hue * 0.159 + 0.5 ) * 1.5 + 0.15;
    vec3  spin_col = mix( down, up, spin_state );
    // The disc: the photo cell tinted by its state; an arrow-like shading
    // (top bright for up, bottom bright for down) so the flip reads.
    vec2  puv = ( cell + 0.5 ) / pitch;
    vec3  photo = richOf( puv * vec2( 1.0 / aspect, 1.0 ) + 0.5 + 0.22 * f / pitch, 1.5 );
    float shade = 0.6 + 0.5 * ( f.y * 2.0 ) * ( spin_state * 2.0 - 1.0 );
    vec3  disc = mix( photo * 1.1, spin_col, 0.2 ) * shade * depth + spin_col * ( 1.0 - depth ) * 0.4;
    float disc_mask = smoothstep( 0.42, 0.36, d );
    // Background: dark with the coupling lines between neighbours glowing
    // with the bass, and the drive flash across everything.
    vec3  col = richOf( p * vec2( 1.0 / aspect, 1.0 ) * 0.7 + 0.5, 3.5 ) * 0.2;
    float links = smoothstep( 0.03, 0.0, min( abs( f.x ), abs( f.y ) ) ) * ( 1.0 - disc_mask );
    col += mix( up, down, 0.5 ) * links * ( 0.15 + 0.6 * clamp( audioBass, 0.0, 1.0 ) );
    col = mix( col, disc, disc_mask );
    col += vec3( 1.0 ) * drive * ( 0.03 + 0.22 * audioKick ) * disc_mask;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
