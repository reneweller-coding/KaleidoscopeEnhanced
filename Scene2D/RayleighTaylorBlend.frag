#version 330 core
/*****************************************************************************\
 *                              RayleighTaylorBlend.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RAYLEIGH-TAYLOR BLEND: heavy fluid over light -- the interface between two photos buckles, fingers of the heavy
 *  one sink, plumes of the light one rise, and their heads roll up into mushroom caps.
 *
 *  Two interfaces, mirrored top and bottom, fill the frame; the plumes grow over a phrase, the caps curl ever
 *  further, and at the phrase's one the fluids settle back into their layers and the instability begins again.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the plumes' growth over the phrase (they settle back at its one, continuously)
 *    audioLevel      -> the Atwood number: loud music drives the plumes further
 *    audioBuildUp    -> a build-up makes the plumes shoot
 *    audioKick       -> the interface flashes (light)
 *
 *  Knobs: fingersP (how many fingers), curlP (how much the caps roll up), wobbleP (how unevenly the fingers grow),
 *  hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBuildUp;   ///< Build-up toward a drop, 0..1.
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float fingersP; ///< Fingers knob: how many fingers, 0..1.
uniform float curlP;    ///< Curl knob: how much the caps roll up, 0..1.
uniform float wobbleP;  ///< Wobble knob: how unevenly the fingers grow, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    // growth over the phrase, settling back in its last tenth
    float grow = smoothstep( 0.0, 0.7, prog ) * ( 1.0 - smoothstep( 0.9, 1.0, prog ) );
    float drive = 0.6 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) + 0.5 * clamp( audioBuildUp, 0.0, 1.0 );
    float n = 5.0 + 4.0 * floor( clamp( fingersP, 0.0, 0.999 ) * 3.0 );
    // two interfaces at y = +-0.25, mirrored: work in the upper half's frame
    float side = p.y >= 0.0 ? 1.0 : -1.0;
    vec2  q = vec2( p.x, abs( p.y ) - 0.25 );
    float col_i = floor( q.x * n + 0.5 );
    float cx = ( col_i ) / n;
    float dir = mod( col_i, 2.0 ) < 0.5 ? -1.0 : 1.0; // heavy fingers sink, light plumes rise, in turn
    float wob = 1.0 + ( 0.6 * clamp( wobbleP, 0.0, 1.0 ) ) * ( hash11( col_i * 1.7 + side ) - 0.5 );
    float H = 0.22 * grow * drive * wob; // how far the tips have travelled
    vec2  tip = vec2( cx, dir * H );
    // the caps: the fluid around each tip rolls up, the two sides turning opposite ways
    vec2  d = q - tip;
    float w = 0.35 / n;
    float roll = ( 1.5 + 3.0 * clamp( curlP, 0.0, 1.0 ) ) * grow * exp( -dot( d, d ) / ( w * w ) );
    float s = ( d.x >= 0.0 ? 1.0 : -1.0 ) * dir;
    vec2  qr = tip + rot2( s * roll ) * d;
    // the interface: a stem from the layer to the tip, narrow, ending in the cap
    float stem = exp( -pow( ( qr.x - cx ) * n * 3.0, 2.0 ) );
    float iface = dir * H * stem + 0.01 * sin( qr.x * n * 6.2831853 * 0.5 );
    float dd = qr.y - iface;
    float heavy_w = smoothstep( -0.006, 0.006, dd ); // above the interface: the heavy fluid
    vec2  uv = p * 0.75 + 0.5 + 0.02 * vec2( sin( roll ), cos( roll ) ) * grow;
    vec3  heavy = imgLod( uv, 0.4 ), light = imgLod( vec2( uv.x + 0.41, 1.0 - uv.y ), 0.4 );
    vec3  t_h = imgPalette( 0.05 + 0.03 * audioPhase ), t_l = imgPalette( 0.55 + 0.03 * audioPhase );
    vec3  col = mix( mix( light, light * t_l * 1.6, 0.3 ) * 0.75, mix( heavy, heavy * t_h * 1.4, 0.2 ), heavy_w );
    col += mix( mix( t_h, t_l, 0.5 ), vec3( 1.0 ), 0.5 ) * exp( -dd * dd * 20000.0 )
           * ( 0.3 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
