#version 330 core
/*****************************************************************************\
 *                              SpectralLocusRibbon.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPECTRAL LOCUS RIBBON: the spectral locus (the horseshoe of the CIE chromaticity diagram): a band that runs
 *  along the colour chart, with the photo as filling; the band moves through the gamut.
 *
 *  The horseshoe is drawn as a polygon of thirteen points of the real spectral locus; inside, the chromaticity of
 *  every point gives its colour, shaded by the photo; a ribbon of the photo's own colours runs along the edge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the ribbon runs along the locus (integrated)
 *    audioSwell   -> the width of the ribbon and the brightness of the filling
 *
 *  Knobs: sizeP (the size of the diagram), hueP.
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  A point of the spectral locus of the CIE chromaticity diagram (thirteen wavelengths).
 *
 * @param i  The index of the wavelength 0..12. (in)
 *
 * @return
 *   The chromaticity x, y.
 **/
vec2 locus( int i )
{
    if ( i == 0 )
        return vec2( 0.1733, 0.0048 );
    if ( i == 1 )
        return vec2( 0.1644, 0.0109 );
    if ( i == 2 )
        return vec2( 0.1440, 0.0297 );
    if ( i == 3 )
        return vec2( 0.0913, 0.1327 );
    if ( i == 4 )
        return vec2( 0.0454, 0.2950 );
    if ( i == 5 )
        return vec2( 0.0082, 0.5384 );
    if ( i == 6 )
        return vec2( 0.0743, 0.8338 );
    if ( i == 7 )
        return vec2( 0.2296, 0.7543 );
    if ( i == 8 )
        return vec2( 0.3731, 0.6245 );
    if ( i == 9 )
        return vec2( 0.5125, 0.4866 );
    if ( i == 10 )
        return vec2( 0.6270, 0.3725 );
    if ( i == 11 )
        return vec2( 0.6915, 0.3083 );
    return vec2( 0.7347, 0.2653 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.95 + 0.4 * clamp( sizeP, 0.0, 1.0 );
    vec2  xy = vec2( 0.34, 0.37 ) + p / S * vec2( 1.0, 1.0 ) * 0.9;
    float cross_ = 0.0;
    float dmin = 1e3;
    float s_best = 0.0;
    for ( int i = 0; i < 13; ++i )
    {
        vec2 a = locus( i );
        vec2 b = locus( i == 12 ? 0 : i + 1 );
        if ( ( a.y > xy.y ) != ( b.y > xy.y ) )
        {
            float xi = a.x + ( xy.y - a.y ) / ( b.y - a.y ) * ( b.x - a.x );
            if ( xi > xy.x )
                cross_ += 1.0;
        }
        float d = sdSeg( xy, a, b );
        if ( d < dmin )
        {
            dmin = d;
            s_best = ( float( i ) + clamp( dot( xy - a, b - a ) / max( dot( b - a, b - a ), 1e-6 ), 0.0, 1.0 ) ) / 13.0;
        }
    }
    float inside = mod( cross_, 2.0 );
    float Y = 0.55 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    float yy = max( xy.y, 0.02 );
    vec3  xyz = vec3( xy.x / yy * Y, Y, ( 1.0 - xy.x - xy.y ) / yy * Y );
    vec3  rgb = vec3( 3.2406 * xyz.x - 1.5372 * xyz.y - 0.4986 * xyz.z,
                      -0.9689 * xyz.x + 1.8758 * xyz.y + 0.0415 * xyz.z,
                      0.0557 * xyz.x - 0.2040 * xyz.y + 1.0570 * xyz.z );
    rgb = clamp( rgb / max( max( rgb.r, max( rgb.g, rgb.b ) ), 1e-3 ), 0.0, 1.0 );
    vec3  ph = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  fill = rgb * ( 0.45 + 0.7 * luma( ph ) );
    vec3  bg = ph * 0.1 + vec3( 0.01, 0.01, 0.02 );
    vec3  col = mix( bg, fill, inside );
    float run = fract( 0.01 * audioAdvance + 0.02 * sceneTime );
    float dd = abs( s_best - run );
    dd = min( dd, 1.0 - dd );
    float wr = 0.05 + 0.1 * clamp( audioSwell, 0.0, 1.0 );
    float rib = exp( -pow( dd / wr, 2.0 ) ) * ( 1.0 - smoothstep( 0.012, 0.03, dmin ) );
    float edge = 1.0 - smoothstep( 0.002, 0.008, dmin );
    vec3  pc = mix( vec3( luma( ph ) ), ph, 1.5 ) * 1.6 + 0.1;
    col = mix( col, vec3( 0.9 ), edge * 0.6 );
    col = mix( col, pc, rib );
    finish( col * 1.05 );
}
