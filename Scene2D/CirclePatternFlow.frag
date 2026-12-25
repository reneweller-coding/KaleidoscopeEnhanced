#version 330 core
/*****************************************************************************\
 *                              CirclePatternFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CIRCLE PATTERN FLOW: a square grid of touching circles carried through a conformal map -- a power z^a that opens
 *  and closes like a fan, wrapped in a logarithmic spiral -- so the circles stay circles (very nearly) while they
 *  grow, shrink and curve into spirals: a discrete conformal map, as in Thurston's circle packings.
 *
 *  Each circle holds the photo, mapped conformally too; the gaps between them glow.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony opens or closes the fan a step (the power a glides; no zoom on the
 *    beat)
 *    audioAdvance    -> the circles stream along the spiral (integrated)
 *    audioKick       -> the gaps flash (light)
 *
 *  Knobs: gridP (circles across), spiralP (how much the pattern spirals), photoP (photo share), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float gridP;   ///< Grid knob, 0..1.
uniform float spiralP; ///< Spiral knob: how much the pattern spirals, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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
    vec2 p = screenP();
    // the inverse conformal map: the log plane (log r, theta), scaled by the power a; the grid there has a whole
    // number of cells round the circle and a whole number of shear steps per turn, so the spiral has no seam
    float r = max( length( p ), 1e-4 ), th = atan( p.y, p.x );
    float a = 0.7 + 0.6 * abs( fract( max( audioHarmAdvance, 0.0 ) / 6.0 ) * 2.0 - 1.0 )
              + 0.1 * sin( 0.03 * sceneTime );
    float n = 1.5 + 2.0 * clamp( gridP, 0.0, 1.0 );
    float nc = floor( 6.2831853 * n + 0.5 );              // cells round the circle (fixed: no jumps)
    float k = floor( 3.99 * clamp( spiralP, 0.0, 1.0 ) ); // shear steps per turn: the spiral's arms
    float v = th / 6.2831853;
    vec2  g = vec2( log( r ) / a * n - k * v - 0.15 * sceneTime - 0.02 * audioAdvance, v * nc );
    vec2  cell = floor( g ), f = fract( g ) - 0.5;
    cell += floor( cell.y / nc ) * vec2( k, -nc ); // one number a circle, whichever side of the angle's jump
    float d = length( f );
    float inside = smoothstep( 0.5, 0.47, d );
    float hh = hash21( vec2( mod( cell.x, 9.0 ), cell.y ) );
    vec2  uv = f * 0.5 + 0.5 + vec2( hh, fract( hh * 5.7 ) ) * 0.3;
    vec3  photo = imgLod( uv * 0.7 + 0.15, 0.5 );
    vec3  tone = imgPalette( hh + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.2, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * inside * ( 0.75 + 0.35 * hh );
    float gap = ( 1.0 - inside ) * smoothstep( 0.75, 0.5, d );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * gap * ( 0.25 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    col *= smoothstep( 0.0, 0.03, r );
    finish( col );
}
