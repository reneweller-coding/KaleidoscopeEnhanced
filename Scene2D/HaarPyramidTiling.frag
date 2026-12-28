#version 330 core
/*****************************************************************************\
 *                              HaarPyramidTiling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HAAR PYRAMID TILING: the photo laid out like a wavelet decomposition: in the top left quarter the half-size
 *  picture, in the other three quarters the detail bands of that scale (horizontal, vertical and diagonal edges,
 *  shown as a grey wash that carries the photo's own tint), and in the half-size picture again the same, down to
 *  the pixel.
 *
 *  The gain of every band breathes on its own clock.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how deep the pyramid goes (the finest level fades in)
 *    audioSwell      -> the bands' gain
 *    audioPhase      -> every level's breathing (integrated)
 *
 *  Knobs: depthP (how many levels), gainP (the base gain of the bands), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float depthP; ///< Depth knob, 0..1.
uniform float gainP;  ///< Gain knob: the base gain of the bands, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  q = vec2( p.x / 1.7778 + 0.5, 0.5 - p.y );
    float t = sceneTime * 0.5 + 3.0 * audioPhase;
    float depth = 3.0 + 2.0 * clamp( depthP, 0.0, 1.0 ) + 1.0 * clamp( audioSpread, 0.0, 1.0 );
    float gain = ( 1.2 + 1.8 * clamp( gainP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = vec3( 0.0 );
    float lvl = 0.0;
    bool  done = false;
    for ( int i = 0; i < 7; ++i )
    {
        float fi = float( i );
        if ( q.x < 0.5 && q.y < 0.5 )
        {
            q *= 2.0;
            lvl += 1.0;
        }
        else
        {
            vec2  loc = 1.0 - abs( fract( 0.5 * ( q * 2.0 ) ) * 2.0 - 1.0 );
            float e = 0.012 * exp2( 0.5 * lvl );
            vec3  d;
            if ( q.x >= 0.5 && q.y < 0.5 )
                d = imgLod( loc + vec2( e, 0.0 ), lvl ) - imgLod( loc - vec2( e, 0.0 ), lvl );
            else if ( q.x < 0.5 )
                d = imgLod( loc + vec2( 0.0, e ), lvl ) - imgLod( loc - vec2( 0.0, e ), lvl );
            else
                d = imgLod( loc + vec2( e, e ), lvl ) - imgLod( loc - vec2( e, e ), lvl );
            float g = gain * ( 1.0 + 0.5 * sin( 0.7 * t + 1.7 * lvl ) ) * clamp( depth - lvl, 0.0, 1.0 );
            // The picture itself with the detail's relief on it (a blurred tint under the relief was one grey).
            vec3 tint = richOf( loc, 0.6 * lvl + 0.3 );
            col = tint * ( 0.85 + luma( d ) * g * 1.6 );
            done = true;
            break;
        }
    }
    if ( !done )
        col = imgLod( q, 0.5 + lvl );
    finish( col );
}
