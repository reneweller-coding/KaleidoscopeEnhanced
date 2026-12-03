#version 330 core
/*****************************************************************************\
 *                              MiuraFoldField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MIURA FOLD FIELD: an endless sheet folded in the Miura-ori pattern -- zigzag mountain and valley creases that
 *  let the whole sheet fold and unfold in one motion, the parallelogram facets tilting together.
 *
 *  The photo is the paper; each facet catches the light at its own angle, so the folding shows as a herringbone of
 *  light and shade that deepens and flattens, and as the sheet folds it draws together, the photo on it shrinking
 *  with it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the sheet folds and unfolds (integrated), and the light turns
 *    audioSwell      -> how steeply the facets tilt: loud passages deepen light and shade
 *    audioHarmAdvance -> each change of harmony changes the zigzag's angle (gliding)
 *    audioKick       -> the creases flash (light)
 *
 *  Knobs: cellP (the facets' size), zigP (the base zigzag), paperP (how much the light shades the paper), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float cellP;  ///< Cell size knob, 0..1.
uniform float zigP;   ///< Zig knob: the base zigzag, 0..1.
uniform float paperP; ///< Paper knob: how much the light shades the paper, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The folded sheet's height: a triangle wave across the zigzag creases.
 *
 * @param x      The point on the sheet. (in)
 * @param state  (in)
 *
 * @return
 *   The height.
 **/
float fold( vec2 x, float state )
{
    float a = 0.12 + 0.08 * clamp( cellP, 0.0, 1.0 );
    float b = a * 1.3;
    float h = max( audioHarmAdvance, 0.0 );
    float zig = ( 0.3 + 0.5 * clamp( zigP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * abs( fract( h / 4.0 ) * 2.0 - 1.0 ) );
    float v = x.y / b;
    float tri = abs( fract( v ) * 2.0 - 1.0 ); // 0..1..0 across a row of facets
    float u = x.x / a - zig * tri;
    float amp = ( 0.25 + 0.9 * state ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * a;
    return amp * abs( fract( u ) * 2.0 - 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    // the fold state: the sheet folds and unfolds on an integrated clock; folded, the sheet draws together
    float state = 0.5 + 0.5 * sin( 0.11 * sceneTime + 0.02 * audioPhase );
    vec2  x = p * ( 1.0 + 0.35 * state );
    float e = 0.001;
    float h = fold( x, state );
    vec2  g = vec2( fold( x + vec2( e, 0.0 ), state ) - h, fold( x + vec2( 0.0, e ), state ) - h ) / e;
    vec3  n = normalize( vec3( -g, 0.7 ) );
    float la = 0.2 * audioPhase + 0.05 * sceneTime;
    vec3  l = normalize( vec3( cos( la ), sin( la ), 0.6 ) );
    float diff = max( dot( n, l ), 0.0 );
    vec2  uv = x * 0.55 + 0.5 + g * 0.015;
    vec3  photo = imgLod( uv, 0.4 );
    float shade = mix( 1.0, 0.25 + 1.15 * diff, 0.45 + 0.45 * clamp( paperP, 0.0, 1.0 ) );
    vec3  col = photo * shade;
    // the creases: where the slope flips
    float crease = clamp( length( vec2( dFdx( g.x ), dFdy( g.y ) ) ) * 0.02, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * crease * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
