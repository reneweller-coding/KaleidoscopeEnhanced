#version 330 core
/*****************************************************************************\
 *                              FresnelLensWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRESNEL LENS WARP: a Fresnel lens over the photo -- a magnifying lens collapsed into concentric rings, each ring
 *  a sloped facet of the lens, so the picture is magnified, but in steps: every ring shows its own slice of the
 *  photo, shifted against its neighbours, and the ring edges catch the light like cut glass.
 *
 *  The lens breathes, its focus wanders; lenses repeat mirrored across the frame.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the focal power: loud passages magnify more
 *    audioChromaHue  -> the rings' width follows the key's hue (continuous)
 *    audioPhase      -> the lenses' centres wander (integrated)
 *    audioKick       -> the ring edges flash (light)
 *
 *  Knobs: ringsP (the base ring width), lensesP (lenses across the frame), prismP (how much each ring is shifted),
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float ringsP;  ///< Rings knob: the base ring width, 0..1.
uniform float lensesP; ///< Lenses knob: lenses across the frame, 0..1.
uniform float prismP;  ///< Prism knob: how much each ring is shifted, 0..1.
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
    float lenses = 1.0 + floor( clamp( lensesP, 0.0, 0.999 ) * 3.0 );
    vec2  cell = vec2( 1.7777778, 1.0 ) / lenses;
    vec2  g = p + 0.5 * cell;
    vec2  id = floor( g / cell );
    vec2  l = mod( g, cell ) - 0.5 * cell;                                                 // the lens's own coordinate
    l *= vec2( mod( id.x, 2.0 ) < 0.5 ? 1.0 : -1.0, mod( id.y, 2.0 ) < 0.5 ? 1.0 : -1.0 ); // mirrored neighbours
    vec2  c = 0.08 * vec2( sin( 0.04 * audioPhase + 0.03 * sceneTime ), cos( 0.03 * audioPhase + 0.02 * sceneTime ) )
              / lenses;
    vec2  d = l - c;
    float r = length( d );
    float w = ( 0.025 + 0.04 * clamp( ringsP, 0.0, 1.0 ) ) * ( 1.0 + 0.25 * sin( audioChromaHue ) ) / sqrt( lenses );
    float ring = floor( r / w ), fr = fract( r / w );
    // a lens's facet: the magnified radius, restarted in every ring (the Fresnel collapse), each ring shifted a little
    float power = 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float rm = ( ring * w * ( 1.0 - power ) + fr * w * ( 1.0 - power * 0.6 ) )
               + ( 0.004 + 0.02 * clamp( prismP, 0.0, 1.0 ) ) * ring;
    vec2  q = c + ( r > 1e-4 ? d / r : vec2( 0.0 ) ) * rm;
    vec2  uv = ( id * cell + q ) * 0.6 + 0.5;
    vec3  photo = imgLod( uv, 0.4 );
    float edge = smoothstep( 0.85, 1.0, fr );
    vec3  tone = imgPalette( ring * 0.05 + 0.03 * audioPhase );
    vec3  col = photo * ( 0.85 + 0.25 * fr )
                + mix( tone, vec3( 1.0 ), 0.6 ) * edge * 0.35 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
