#version 330 core
/*****************************************************************************\
 *                              RichtmyerMeshkovSpikes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RICHTMYER-MESHKOV SPIKES: an interface between two fluids, struck by a shock wave -- the ripples on it are
 *  driven out into spikes of the heavy fluid and bubbles of the light one, the spikes narrow, the bubbles broad,
 *  their tips curling.
 *
 *  Layer upon layer of such interfaces fills the frame, mirrored; at every phrase a bright shock front sweeps
 *  across, and behind it the spikes shoot out again before they slowly sink back.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> each phrase sends a shock across the frame (its front moves continuously)
 *    audioChromaHue  -> the ripples' wavelength follows the key's hue (continuous)
 *    audioSwell      -> how far the spikes shoot
 *    audioKick       -> the shock front flashes (light)
 *
 *  Knobs: layersP (interfaces on a screen height), spikeP (how narrow the spikes are), curlP (how much their tips
 *  curl), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float layersP; ///< Layers knob: interfaces on a screen height, 0..1.
uniform float spikeP;  ///< Spike knob: how narrow the spikes are, 0..1.
uniform float curlP;   ///< Curl knob: how much their tips curl, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float prog = audioPhrasePos;
    float layers = 3.0 + 3.0 * clamp( layersP, 0.0, 1.0 );
    // the shock: a front that crosses the frame in the first fifth of the phrase
    float sweep = prog / 0.2;
    float front = -0.6 + 1.2 * clamp( sweep, 0.0, 1.0 );
    // since the shock passed this height: the spikes grow, then sink back over the phrase
    float since = clamp( ( prog - 0.2 * clamp( ( p.y + 0.6 ) / 1.2, 0.0, 1.0 ) ) / 0.8, 0.0, 1.0 );
    float amp = ( 0.06 + 0.18 * clamp( audioSwell, 0.0, 1.0 ) ) * sin( 3.14159265 * pow( since, 0.6 ) );
    float y = p.y * layers;
    float li = floor( y + 0.5 );
    float ly = y - li;                              // -0.5..0.5 within the layer
    float side = mod( li, 2.0 ) < 0.5 ? 1.0 : -1.0; // mirrored layer by layer
    float k = 6.2831853 * ( 5.0 + 2.0 * sin( audioChromaHue ) ) * layers / 3.0;
    float sx = p.x * k + 1.7 * li;
    // the interface: narrow spikes one way, broad bubbles the other, their tips curling sideways
    float sharp_e = 2.0 + 6.0 * clamp( spikeP, 0.0, 1.0 );
    float spike = pow( 0.5 + 0.5 * cos( sx ), sharp_e );
    float curl = ( 0.2 + 0.8 * clamp( curlP, 0.0, 1.0 ) ) * amp * spike * sin( sx * 2.0 );
    float iface = side * ( amp * ( 2.0 * spike - 0.3 ) ) + curl * 0.5;
    float d = ly - iface; // the side of the interface
    vec2  uv = vec2( p.x * 0.75 + 0.5 + curl * 0.3, p.y * 0.75 + 0.5 );
    vec3  a = imgLod( uv, 0.5 ), b = imgLod( vec2( uv.x + 0.37, 1.0 - uv.y ), 0.5 );
    vec3  t_a = imgPalette( 0.1 + 0.03 * audioPhase ), t_b = imgPalette( 0.6 + 0.03 * audioPhase );
    float w = smoothstep( -0.01, 0.01, d * side );
    vec3  col = mix( mix( b, b * t_b * 1.6, 0.3 ) * 0.7, a, w );
    col += mix( mix( t_a, t_b, 0.5 ), vec3( 1.0 ), 0.5 ) * exp( -d * d * 4000.0 ) * 0.35;
    // the shock front
    float sh = exp( -pow( ( p.y - front ) * 60.0, 2.0 ) ) * step( sweep, 1.0 );
    col += mix( t_a, vec3( 1.0 ), 0.6 ) * sh * ( 0.6 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
