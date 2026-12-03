#version 330 core
/*****************************************************************************\
 *                              TwelveToneMatrixTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWELVE TONE MATRIX TILES: the matrix of twelve-tone music: a 12x12 matrix of row, inversion, retrograde and
 *  retrograde inversion; every cell is a pitch, and the photo appears in movements of rows and columns that mirror
 *  each other.
 *
 *  Each cell shows the photo at an offset that belongs to its pitch, the quadrants are mirrored about an axis, and
 *  the rows scroll on slowly so the series seems to rotate.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the rows scroll (the series rotates) (integrated)
 *    audioAdvance     -> the mirror axis wanders
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float asp = resolution.x / resolution.y;
    float ax = 0.18 * sin( 0.02 * audioAdvance + 0.03 * sceneTime );
    vec2  m = vec2( abs( p.x - ax ), abs( p.y ) );
    float n = 6.0 + 3.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float cs = 0.5 / n * 2.0 * 0.5;
    vec2  g = vec2( m.x / cs + 0.03 * audioHarmAdvance, m.y / cs - 0.04 * audioHarmAdvance - 0.03 * sceneTime );
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float pc = mod( 5.0 * ci.x * ci.x + 7.0 * ci.y + 3.0 * ci.x * ci.y + ci.x, 12.0 );
    float ang = 6.2831853 * pc / 12.0;
    vec2  uv = ( f - 0.5 ) * 0.35 + 0.5 + vec2( 0.08 * cos( ang ), 0.08 * sin( ang ) ) + 0.35 * vec2( ci.x * 0.0, 0.0 );
    vec2  cell = vec2( ci.x * cs - 0.03 * audioHarmAdvance * cs, 0.0 );
    vec3  c = imgLod( uv + 0.1 * vec2( sin( ci.x ), cos( ci.y ) ), 1.0 );
    vec3  c2 = imgLod( vec2( ci.x * cs, ci.y * cs ) * 0.5 + 0.5 + f * 0.04, 1.2 );
    vec3  col = mix( c, c2, 0.4 );
    col *= 0.6 + 0.5 * cos( ang );
    float edge = smoothstep( 0.0, 0.06, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    float axis = 1.0 - smoothstep( 0.0, 0.006, abs( p.x - ax ) );
    finish( col * ( 0.3 + 0.7 * edge ) * 1.25 + axis * vec3( 0.3 ) );
}
