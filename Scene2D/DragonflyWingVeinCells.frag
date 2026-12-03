#version 330 core
/*****************************************************************************\
 *                              DragonflyWingVeinCells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DRAGONFLY WING VEIN CELLS: a dragonfly wing: a net of dark veins with cells of all sizes through which one can
 *  see; the photo shines through the cells, and the veins move slightly with the wing beat (slowly).
 *
 *  The net is a Voronoi net whose cells are of very different size (the seeds crowd along the lines of a coarse
 *  grid), the veins are dark brown with a pale joint, and the cells carry a faint tint.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the size of the cells (smoothed)
 *    audioAdvance -> the net flutters a little (integrated)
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

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
    float S = ( 0.09 + 0.07 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.15 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  fl = 0.012
               * vec2( sin( 0.02 * audioAdvance + 3.0 * p.y + 0.05 * sceneTime ),
                       cos( 0.017 * audioAdvance + 3.0 * p.x ) );
    vec2  g = ( p + fl ) / S;
    vec2  gi = floor( g );
    float d1 = 1e3;
    float d2 = 1e3;
    vec2  best = vec2( 0.0 );
    for ( int dy = -2; dy <= 2; ++dy )
        for ( int dx = -2; dx <= 2; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            float skip = hash21( cj + 9.0 );
            vec2  pt = cj + 0.5 + 0.45 * ( h - 0.5 ) * 2.0;
            float sc = 0.6 + 0.9 * skip;
            float d = length( g - pt ) * sc;
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best = pt;
            }
            else if ( d < d2 )
                d2 = d;
        }
    float vein = 1.0 - smoothstep( 0.015, 0.05, d2 - d1 );
    vec3  ph = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  tint = imgLod( best * S * 0.85 + 0.5, 2.0 );
    vec3  col = ph * ( 0.85 + 0.2 * smoothstep( 0.0, 0.5, d1 ) ) * mix( vec3( 1.0 ), tint * 1.4, 0.25 );
    vec3  vc = vec3( 0.12, 0.07, 0.04 ) + 0.15 * tint;
    col = mix( col, vc, vein * 0.92 );
    col += vec3( 1.0, 0.95, 0.85 ) * ( 1.0 - smoothstep( 0.0, 0.03, d2 - d1 - 0.0 ) ) * smoothstep( 0.1, 0.0, d1 )
           * 0.0;
    finish( col * 1.1 );
}
