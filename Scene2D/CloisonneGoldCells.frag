#version 330 core
/*****************************************************************************\
 *                              CloisonneGoldCells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLOISONNE GOLD CELLS: cloisonné: fine gold wires divide a surface into cells, and in every cell glass is fused
 *  in one colour from the photo, with the surface tension of the meniscus; the photo stands as a mosaic of glass
 *  beads in gold.
 *
 *  Each cell is a hexagon of the photo's mean colour, lit as a little dome with a specular point, bordered by a
 *  brushed gold wire.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the cell size glides (integrated)
 *    audioRolloff -> the gloss of the glass
 *
 *  Knobs: sizeP (the largest cell), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float big = 16.0 + 18.0 * clamp( sizeP, 0.0, 1.0 );
    float sb = exp( mix( log( 8.0 ), log( big ), 0.5 + 0.5 * sin( 0.05 * sceneTime + 0.03 * audioAdvance ) ) );
    float S = sb * px;
    vec2  q = fc / S;
    vec2  r = vec2( 1.0, 1.7320508 );
    vec2  h = r * 0.5;
    vec2  a = mod( q, r ) - h;
    vec2  b = mod( q - h, r ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  id = q - gv;
    vec3  c = imgLod( ( ( id * S ) - 0.5 * resolution ) / resolution.y * 0.85 + 0.5, log2( sb ) - 0.3 );
    c = mix( vec3( luma( c ) ), c, 1.35 );
    float hd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) ) * 2.0;
    float glass = 1.0 - smoothstep( 0.82, 0.88, hd );
    vec3  n = normalize( vec3( gv * 1.8, 0.9 * sqrt( max( 1.0 - hd * hd, 0.0 ) ) + 0.2 ) );
    vec3  L = normalize( vec3( -0.4, 0.55, 0.75 ) );
    float dif = 0.55 + 0.6 * max( dot( n, L ), 0.0 );
    float gl = 0.4 + 0.9 * clamp( audioRolloff, 0.0, 1.0 );
    float spec = pow( max( dot( reflect( -L, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 22.0 ) * gl;
    vec3  glassc = c * dif * ( 1.0 - 0.3 * hd * hd ) + spec;
    float brush = valueNoise2( fc / px * vec2( 0.9, 0.12 ) + id * 7.0 );
    vec3  gold = vec3( 1.0, 0.78, 0.32 ) * ( 0.55 + 0.6 * brush ) * ( 0.8 + 0.3 * smoothstep( 0.88, 1.0, hd ) );
    finish( mix( gold, glassc, glass ) * 1.1 );
}
