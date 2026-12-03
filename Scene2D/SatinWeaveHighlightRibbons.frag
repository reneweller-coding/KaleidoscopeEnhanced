#version 330 core
/*****************************************************************************\
 *                              SatinWeaveHighlightRibbons.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SATIN WEAVE HIGHLIGHT RIBBONS: satin: long thread floats that mirror the light in bands; the photo colours the
 *  bands, and the ribbons of light run crosswise through the surface.
 *
 *  Fine vertical threads in long floats with a rare binding point, a broad cosine of light across the surface that
 *  moves, and the sheen tinted with the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the width of the ribbons of light
 *    audioAdvance -> the ribbons run (integrated)
 *
 *  Knobs: sizeP (the fineness of the threads), hueP.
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
    float W = 0.006 + 0.008 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / W;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float t = 0.02 * audioAdvance + 0.035 * sceneTime;
    float h = hash21( vec2( ci.x, 1.0 ) );
    float bind = step( 0.93, hash21( vec2( ci.x, floor( g.y / 5.0 ) ) ) );
    float cyl = sqrt( max( 1.0 - pow( 2.0 * f.x - 1.0, 2.0 ), 0.0 ) );
    float wd = 0.4 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    float ribbon = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float c0 = 0.7 * sin( t * ( 0.7 + 0.3 * fk ) + 2.0 * fk );
        float u = ( dot( p, vec2( 0.7, 0.7 ) ) - c0 ) / ( 0.12 * wd );
        ribbon += exp( -u * u );
    }
    vec3 c = imgLod( p * 0.85 + 0.5, 1.2 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 base = c * ( 0.35 + 0.35 * cyl ) * ( 0.9 + 0.2 * h );
    vec3 sheen = mix( vec3( 1.0, 0.95, 0.9 ), c * 1.7, 0.55 ) * ribbon * ( 0.4 + 0.9 * cyl ) * ( 1.0 - 0.5 * bind );
    vec3 col = base + sheen * 1.0;
    col *= 1.0 - 0.35 * bind;
    finish( col * 1.2 );
}
