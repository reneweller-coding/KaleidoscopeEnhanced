#version 330 core
/*****************************************************************************\
 *                              RotatingPolygonVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROTATING POLYGON VORTEX: in a rotating tank with a spinning floor the free surface's vortex takes the shape of a
 *  polygon -- a triangle, a square, a pentagon, up to an octagon -- that turns steadily while the fluid inside
 *  shears past its corners.
 *
 *  Here a lattice of such vortices fills the frame, neighbours turning the other way; each polygon is filled with
 *  the photo, which is sheared ever more toward its rim, and the corners glint.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony adds a corner (three to eight and round again, gliding)
 *    audioAdvance    -> the polygons turn (integrated)
 *    audioSwell      -> the shear inside the polygons
 *    audioKick       -> the corners flash (light)
 *
 *  Knobs: cellsP (vortices on a screen height), shearP (the base shear), cornerP (how sharp the corners are), hueP.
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

uniform float cellsP;  ///< Cells knob: vortices on a screen height, 0..1.
uniform float shearP;  ///< Shear knob: the base shear, 0..1.
uniform float cornerP; ///< Corner knob: how sharp the corners are, 0..1.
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

/**  The number of corners: one more with every change of harmony, three to eight and round again.
 *
 * @param glide  How far the next number has come in, 0..1. (out)
 *
 * @return
 *   The number of corners now, 3..8.
 **/
float cornersNow( out float glide )
{
    float h = max( audioHarmAdvance, 0.0 );
    glide = smoothstep( 0.2, 0.8, fract( h ) );
    return 3.0 + mod( floor( h ), 6.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float cells = 2.0 + 2.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  g = p * cells;
    vec2  id = floor( g + 0.5 );
    vec2  l = g - id;                                       // -0.5..0.5 in the cell
    float dir = mod( id.x + id.y, 2.0 ) < 0.5 ? 1.0 : -1.0; // neighbours turn the other way
    float r = length( l ), a = atan( l.y, l.x );
    float fn;
    float n0 = cornersNow( fn );
    float n_next = n0 > 7.5 ? 3.0 : n0 + 1.0; // after the octagon, the triangle again
    float spin = dir * ( 0.15 * sceneTime + 0.03 * audioAdvance );
    // the polygon's radius at this angle: a rounded n-gon, gliding between two corner counts
    float sharp = 0.08 + 0.2 * clamp( cornerP, 0.0, 1.0 );
    float rp0 = 0.36 * ( 1.0 + sharp * cos( n0 * ( a - spin ) ) );
    float rp1 = 0.36 * ( 1.0 + sharp * cos( n_next * ( a - spin ) ) );
    float rp = mix( rp0, rp1, fn );
    float inside = smoothstep( rp + 0.01, rp - 0.01, r );
    // the fluid inside turns with the polygon and shears toward the rim, back and forth (bounded: it never winds up)
    float sh = ( 0.5 + 1.5 * clamp( shearP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float twist = spin + dir * sh * 1.2 * sin( 0.21 * sceneTime ) * smoothstep( 0.0, rp, r );
    vec2  q = r * vec2( cos( a - twist ), sin( a - twist ) );
    vec2  uv = ( id + q ) / cells * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.4 );
    vec3  outer = imgLod( ( id + l ) / cells * 0.7 + 0.5 + 0.05 * vec2( cos( spin ), sin( spin ) ), 1.5 ) * 0.45;
    vec3  tone = imgPalette( 0.2 + 0.1 * dir + 0.03 * audioPhase );
    vec3  col = mix( outer, photo * 1.1, inside );
    // the rim and its corners
    float rim = exp( -pow( ( r - rp ) * 70.0, 2.0 ) );
    float corner = mix( pow( max( cos( n0 * ( a - spin ) ), 0.0 ), 8.0 ),
                        pow( max( cos( n_next * ( a - spin ) ), 0.0 ), 8.0 ), fn );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * rim * ( 0.25 + 0.6 * corner * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) ) );
    finish( col );
}
