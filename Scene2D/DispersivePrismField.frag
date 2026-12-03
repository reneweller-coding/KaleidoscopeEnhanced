#version 330 core
/*****************************************************************************\
 *                              DispersivePrismField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DISPERSIVE PRISM FIELD: a field of turning glass prisms laid over the photo -- each cell a prism that splits the
 *  light passing through it into a spectral fan, red bent least and violet most, so every edge of the picture is
 *  drawn out into a little rainbow running in the prism's own direction.
 *
 *  The prisms turn slowly, each at its own pace, and the fans sweep round.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRolloff    -> the dispersion: bright music fans the colours wider (smoothed by the swell)
 *    audioPhase      -> the prisms turn (integrated)
 *    audioKick       -> the prisms' edges flash (light)
 *
 *  Knobs: cellsP (prisms on screen), fanP (the base fan width), edgeP (how strongly the prism edges show), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellsP; ///< Cells knob: prisms on screen, 0..1.
uniform float fanP;   ///< Fan knob: the base fan width, 0..1.
uniform float edgeP;  ///< Edge knob: how strongly the prism edges show, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  p = screenP();
    float cells = 2.0 + 4.0 * clamp( cellsP, 0.0, 1.0 );
    // a triangular grid of prisms: skewed cells split along their diagonal
    vec2  g = p * cells;
    vec2  sk = vec2( g.x - g.y * 0.57735, g.y * 1.1547 );
    vec2  id = floor( sk ), f = fract( sk );
    float tri = f.x + f.y > 1.0 ? 1.0 : 0.0;
    vec2  cid = id * 2.0 + vec2( tri, 0.0 );
    float h = hash21( cid + 0.3 );
    float ang = 6.2831853 * h + ( 0.03 + 0.04 * h ) * audioPhase + 0.1 * sceneTime * ( h - 0.5 );
    vec2  dir = vec2( cos( ang ), sin( ang ) );
    float fan = ( 0.012 + 0.03 * clamp( fanP, 0.0, 1.0 ) )
                * ( 0.6 + 0.8 * clamp( audioRolloff, 0.0, 1.0 ) * clamp( audioSwell + 0.3, 0.0, 1.0 ) );
    vec2  uv = p * 0.7 + 0.5;
    // seven wavelengths, each bent a little more, each read in its own colour
    vec3 col = vec3( 0.0 ), wsum = vec3( 0.0 );
    for ( int i = 0; i < 7; ++i )
    {
        float t = float( i ) / 6.0;
        vec3  spec = clamp( vec3( 1.5 - abs( t * 4.0 - 0.6 ), 1.5 - abs( t * 4.0 - 2.0 ), 1.5 - abs( t * 4.0 - 3.4 ) ),
                            0.0, 1.0 );
        vec3  c = imgLod( uv + dir * fan * ( t - 0.5 ) * 6.0, 0.3 );
        col += c * spec;
        wsum += spec;
    }
    col /= wsum;
    // the prism's faces: a soft edge along the cell's border
    float e = min( min( f.x, f.y ), abs( 1.0 - f.x - f.y ) );
    float edge = 1.0 - smoothstep( 0.0, 0.05, e );
    vec3  tone = imgPalette( h + 0.03 * audioPhase );
    col *= 0.9 + 0.2 * h;
    col *= 1.0 - 0.35 * edge;
    col += mix( tone, vec3( 1.0 ), 0.5 ) * edge * ( 0.2 + 0.5 * clamp( edgeP, 0.0, 1.0 ) )
           * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
