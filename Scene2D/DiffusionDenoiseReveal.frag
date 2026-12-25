#version 330 core
/*****************************************************************************\
 *                              DiffusionDenoiseReveal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIFFUSION DENOISE REVEAL: a diffusion model sampling, as a picture.
 *
 *  Each phrase begins as pure Gaussian noise and, step by step, the photo emerges from it (the noise level falls
 *  with the phrase position; the blend is smooth), the way a generated image resolves; at the phrase end the image
 *  is re-noised with a soft crossfade and the next phrase resolves it again.  The drop finishes the reveal at once.
 *  A faint grid of the latent patches shows through; the kick lights the patch edges; the treble adds the
 *  high-frequency detail last, as the real thing does.  Camera still.
 *
 *  Audio Reactivity:
 *    audioPhrasePos -> noise level (smooth reveal per phrase)
 *    audioDrop      -> instant full reveal (the drop)
 *    audioHigh      -> fine detail (light)
 *    audioKick      -> patch-grid flash (light)
 *    audioLevel     -> brightness
 *
 *  Per-activation variety: grainP, patchP, hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioDropSlow;  ///< The drop's envelope with an eased rise (half a second), 0..1: geometry may follow it
                              ///< (rule V7d).

uniform float grainP; ///< Grain knob, 0..1.
uniform float patchP; ///< Patch knob, 0..1.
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
/**  Approximately Gaussian noise from a sum of uniforms, per cell and seed.
 *
 * @param cell  The cell. (in)
 * @param seed  Seed of the draw. (in)
 *
 * @return
 *   The noise value (mean 0).
 **/
float gauss( vec2 cell, float seed )
{
    return ( hash21( cell + seed ) + hash21( cell + seed + 7.1 ) + hash21( cell + seed + 13.7 )
             + hash21( cell + seed + 21.3 ) - 2.0 )
           * 0.9;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );
    vec2  uv = gl_FragCoord.xy / resolution;

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float grain = 180.0 + 220.0 * clamp( grainP, 0.0, 1.0 );
    float patches = 8.0 + 8.0 * clamp( patchP, 0.0, 1.0 );
    float pos = clamp( audioPhrasePos, 0.0, 1.0 );
    float drop = clamp( audioDropSlow, 0.0, 1.0 );
    // Noise level: 1 at the phrase start, falling to 0; re-noised at the end
    // with a soft ramp so the wrap is a crossfade, not a cut; the drop
    // pushes it to 0.
    float sigma = ( 1.0 - smoothstep( 0.0, 0.85, pos ) ) * ( 1.0 - smoothstep( 0.85, 1.0, pos ) )
                  + smoothstep( 0.85, 1.0, pos ) * smoothstep( 1.0, 0.85, pos ) * 0.0;
    sigma = mix( sigma, 1.0, smoothstep( 0.9, 1.0, pos ) ); // ramp back up at the very end
    sigma *= 1.0 - drop;
    // The image resolves coarse to fine: at high sigma only the coarse mip
    // survives; the fine detail arrives last (and with the treble).
    float lod = sigma * 5.0;
    vec3  coarse = ( interpolation * textureLod( tex0, uv, lod )
                     + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) )
                       .rgb;
    vec3  fine = img( uv );
    float detail = ( 1.0 - sigma ) * ( 0.8 + 0.2 * clamp( audioHigh * 2.0, 0.0, 1.0 ) );
    vec3  image = mix( coarse, fine, detail );
    image = mix( image, image * imgPalette( hue * 0.159 + 0.5 ) * 1.5, 0.15 );
    // Noise: per-pixel Gaussian, the seed drifting slowly so it shimmers
    // but does not strobe.
    vec2 cell = floor( uv * vec2( grain * aspect, grain ) );
    // (both seeds from whole numbers: as seed + 0.37 the second was a rounding away from the next step's first, and the
    // whole noise was another one twice a second)
    int   step_n = int( floor( sceneAdvance * 2.0 ) );
    float seed = float( step_n % 4096 ) * 0.37, seed_n = float( ( step_n + 1 ) % 4096 ) * 0.37;
    float seed_f = fract( sceneAdvance * 2.0 );
    vec3  n0 = vec3( gauss( cell, seed ), gauss( cell + 31.0, seed ), gauss( cell + 57.0, seed ) );
    vec3  n1 = vec3( gauss( cell, seed_n ), gauss( cell + 31.0, seed_n ), gauss( cell + 57.0, seed_n ) );
    vec3  noise = mix( n0, n1, smoothstep( 0.0, 1.0, seed_f ) ) * 0.5 + 0.5;
    noise = mix( vec3( dot( noise, vec3( 0.333 ) ) ), noise, 0.6 );
    // The diffusion blend: sqrt(1 - s^2) image + s noise (variance-preserving).
    float s = sigma;
    vec3  col = image * sqrt( max( 1.0 - s * s, 0.0 ) ) + noise * s;
    // The latent patch grid, faint, flashing on the kick.
    vec2  pg = abs( fract( uv * vec2( patches * aspect, patches ) ) - 0.5 );
    float grid = smoothstep( 0.02, 0.0, min( pg.x, pg.y ) - 0.48 );
    col += imgPalette( hue * 0.159 + 0.9 ) * grid * ( 0.03 + 0.4 * audioKick ) * ( 0.3 + 0.7 * sigma );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
