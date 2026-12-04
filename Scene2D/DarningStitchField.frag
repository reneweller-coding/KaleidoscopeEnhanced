#version 330 core
/*****************************************************************************\
 *                              DarningStitchField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DARNING STITCH FIELD: darning: the photo drawn through dense parallel stitches that change length at the edges
 *  of the picture and make a pattern in the direction of the warp; every stitch is a rounded bar of thread in the
 *  colour of the photo at its middle.
 *
 *  The stitches grow longer and shorter as the spectrum widens.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the stitches' length
 *    audioAdvance    -> the rows drift sideways, each at its own pace (integrated)
 *
 *  Knobs: rowsP (how many rows), gapP (the gaps between stitches), hueP.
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

uniform float rowsP; ///< Rows knob: how many rows, 0..1.
uniform float gapP;  ///< Gap knob: the gaps between stitches, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.05 + 0.4 * audioAdvance;
    float R = 24.0 + 24.0 * clamp( rowsP, 0.0, 1.0 );
    float row = floor( p.y * R );
    float fy = fract( p.y * R ) - 0.5;
    float e = length( vec2(
                  luma( imgLod( uv + vec2( 0.01, 0.0 ), 1.5 ) ) - luma( imgLod( uv - vec2( 0.01, 0.0 ), 1.5 ) ),
                  luma( imgLod( uv + vec2( 0.0, 0.01 ), 1.5 ) ) - luma( imgLod( uv - vec2( 0.0, 0.01 ), 1.5 ) ) ) )
              * 8.0;
    float ls = ( 0.09 + 0.12 * clamp( audioSpread, 0.0, 1.0 ) ) * ( 1.0 - 0.5 * clamp( e, 0.0, 1.0 ) );
    // The rows drift in stitches, not in screen units: the stitch at a place is the same whatever their length.
    // (Drifting by the clock in screen units and cut into stitches of a length on the spread, the music set the pace of
    // a clock that only grows, so every change of it moved the picture by the clock times the change -- a whole new
    // picture within a frame minutes into the scene (03.12.2026).)
    float off = ( hash11( row * 3.7 ) + t * ( 0.2 + 0.3 * hash11( row * 7.1 ) ) * 0.2 / 0.15 ) * ls;
    float x = p.x + off;
    float id = floor( x / ls );
    float fx = fract( x / ls ) - 0.5;
    float gap = 0.12 + 0.2 * clamp( gapP, 0.0, 1.0 );
    vec2  cp = vec2( ( id + 0.5 ) * ls - off, ( row + 0.5 ) / R );
    vec3  c = imgLod( cp * 0.8 + 0.5, 1.5 );
    vec2  d = vec2( abs( fx ) * ls * R * 0.0 + abs( fx ) * 2.0, abs( fy ) * 2.0 );
    float bar = smoothstep( 1.0 - gap, 1.0 - gap - 0.12, d.x ) * smoothstep( 0.95, 0.7, d.y );
    vec3  col = c * ( 0.65 + 0.45 * cos( 1.5 * fy * 3.14159265 ) ) * bar + 0.12 * imgLod( uv, 4.5 ) * ( 1.0 - bar );
    finish( col * 1.1 );
}
