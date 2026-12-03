#version 330 core
/*****************************************************************************\
 *                              PolygonBokehBlades.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLYGON BOKEH BLADES: the aperture blades as a shape: every bright place of the photo becomes a polygon with
 *  five to nine corners, the blades closing and opening so that the corners count glides between a pentagon and a
 *  nonagon, and the corners turn with the lens.
 *
 *  Gathered from thirty taps in a polygon whose edge is the diaphragm; the lights count more.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMode       -> the corner count (minor rounder, major more angular), over seconds
 *    audioHarmAdvance -> the turn of the blades
 *
 *  Knobs: sizeP (the size of the polygon), hueP.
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
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    vec2  uv = p * 0.8 + 0.5 + 0.04 * vec2( cos( 0.06 * sceneTime ), sin( 0.05 * sceneTime ) );
    float n = 5.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.11 * sceneTime + 2.0 * clamp( audioMode, 0.0, 1.0 ) ) );
    float R = 0.006 + 0.022 * clamp( sizeP, 0.0, 1.0 );
    float turn = 0.3 * audioHarmAdvance + 0.05 * sceneTime;
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int i = 0; i < 30; ++i )
    {
        float a = 2.39996323 * float( i );
        float rr = sqrt( ( float( i ) + 0.5 ) / 30.0 );
        float sec = 6.2831853 / n;
        float rp = cos( 3.1415927 / n ) / cos( mod( a, sec ) - 0.5 * sec );
        vec2  o = rot2( turn ) * vec2( cos( a ), sin( a ) ) * rr * rp * R;
        vec3  c = imgLod( uv + o, 0.5 );
        float w = 0.2 + 5.0 * pow( luma( c ), 4.0 );
        sum += c * w;
        ws += w;
    }
    finish( sum / ws * 1.25 );
}
