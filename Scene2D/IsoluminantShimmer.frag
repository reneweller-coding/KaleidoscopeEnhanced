#version 330 core
/*****************************************************************************\
 *                              IsoluminantShimmer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ISOLUMINANT SHIMMER: patterns whose two colours are exactly as bright as each other and differ only in hue: the
 *  eye loses its grip on the edges, so the rings and stripes seem to float, shimmer and swim as they drift.
 *
 *  The two tones are taken from the photo's colour family a quarter turn or more apart and scaled to the same
 *  luminance; the pattern is the sign of a sum of drifting ring and stripe waves, its edges kept a little soft.
 *  How saturated the two tones are follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the patterns drift and turn (integrated)
 *    audioSwell   -> how saturated the two tones are (the luminance stays equal)
 *
 *  Knobs: scaleP (the pattern's size), contrastP (how far apart the two hues are), hueP.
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

uniform float scaleP;    ///< Scale knob.
uniform float contrastP; ///< Contrast knob: how far apart the two hues are, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the two tones: that of its broad colour at a slowly wandering place, or the hue knob
 * where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue in turns, 0..1.
 **/
float isoHue( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
}

/**  The picture for one photo's hue.
 *
 * @param fh  The hue, in turns. (in)
 * @param m   The pattern: 0 the first tone, 1 the second. (in)
 *
 * @return
 *   The colour.
 **/
vec3 isoColour( float fh, float m )
{
    float       h_b = fract( fh + 0.25 + 0.15 * clamp( contrastP, 0.0, 1.0 ) );
    float       sat = 0.45 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    vec3        c_a = hsv2rgb( vec3( fh, sat, 1.0 ) ), c_b = hsv2rgb( vec3( h_b, sat, 1.0 ) );
    const float L = 0.42;
    c_a *= L / max( luma( c_a ), 1e-3 ); // the same luminance for both
    c_b *= L / max( luma( c_b ), 1e-3 );
    return mix( c_a, c_b, m );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    // Each photo's hue gives its own pair of tones, and the pictures cross-fade with the photos.  (One hue blended
    // between the two photos -- famHue() -- turns by half the circle where their hues are opposite and the fade
    // reaches its middle: the two tones swapped within a few frames, 13 times the neighbourhood on the
    // catalogue bench with the event piece, 04.12.2026.)
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float h0 = isoHue( textureLod( tex0, at, 7.0 ).rgb ), h1 = isoHue( textureLod( tex1, at, 7.0 ).rgb );
    float k = 10.0 + 10.0 * clamp( scaleP, 0.0, 1.0 );
    float run = 0.1 * sceneTime + 0.4 * audioAdvance;
    vec2  c1 = 0.3 * vec2( sin( 0.3 * run ), cos( 0.23 * run ) );
    vec2  q = rot2( 0.05 * run ) * p;
    float v = sin( k * length( p - c1 ) - run ) + sin( k * 1.1 * q.x + 0.7 * run ) * 0.8
              + sin( k * 0.9 * ( q.y + 0.4 * q.x ) - 0.5 * run ) * 0.6;
    float m = smoothstep( -0.08, 0.08, v );
    vec3  col = mix( isoColour( h1, m ), isoColour( h0, m ), interpolation );
    finish( col );
}
