#version 330 core
/*****************************************************************************\
 *                              KuwaharaFlowPainting.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KUWAHARA FLOW PAINTING: the photo repainted by an anisotropic Kuwahara filter -- round every point eight sectors
 *  of an ellipse laid along the picture's own lines, the calmest sector's average taken as the paint -- so the
 *  photo turns into a flowing painting whose strokes follow its edges.
 *
 *  The brush swells and shrinks, the strokes' direction field turns slowly, and the picture drifts beneath, so the
 *  painting is painted anew all the time.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the brush's size
 *    audioPhase      -> the strokes' direction turns (integrated)
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: brushP (the base brush), stretchP (how long the strokes are), photoP (how much of the plain photo shows
 *  through), hueP.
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

uniform float brushP;   ///< Brush knob: the base brush, 0..1.
uniform float stretchP; ///< Stretch knob: how long the strokes are, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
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
    vec2 p = screenP();
    vec2 uv = 0.5 + p * ( 0.5 + 0.04 * sin( 0.02 * sceneTime ) )
              + 0.06 * vec2( sin( 0.017 * sceneTime + 0.01 * audioAdvance ), cos( 0.013 * sceneTime ) );
    // the strokes' direction: along the photo's lines, the whole field turned slowly
    vec2  g = texGrad( uv, 3.0 );
    float gl = length( g );
    float ang = atan( g.y, g.x ) + 1.5707963 + 0.02 * audioPhase;
    float aniso = clamp( gl * 0.25, 0.0, 0.85 ) * ( 0.4 + 0.6 * clamp( stretchP, 0.0, 1.0 ) );
    float r = ( 0.011 + 0.012 * clamp( brushP, 0.0, 1.0 ) ) * ( 0.7 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    mat2  R = rot2( ang );
    vec2  ax = vec2( r * ( 1.0 + aniso ), r * ( 1.0 - aniso * 0.7 ) );
    vec3  num = vec3( 0.0 );
    float den = 0.0;
    for ( int s = 0; s < 8; ++s )
    {
        vec3 m = vec3( 0.0 ), m2 = vec3( 0.0 );
        for ( int k = 0; k < 6; ++k )
        {
            float a = 0.7853982 * ( float( s ) + ( float( k % 3 ) + 0.5 ) / 3.0 );
            float rr = k < 3 ? 0.45 : 1.0;
            vec2  o = R * ( ax * rr * vec2( cos( a ), sin( a ) ) );
            vec3  c = imgLod( uv + o, 1.2 );
            m += c;
            m2 += c * c;
        }
        m /= 6.0;
        vec3  v = m2 / 6.0 - m * m;
        float var = v.r + v.g + v.b;
        float w = 1.0 / ( 1.0 + pow( var * 300.0, 4.0 ) ); // the calm sectors win
        num += m * w;
        den += w;
    }
    vec3 col = num / max( den, 1e-6 );
    col = mix( col, imgLod( uv, 0.0 ), 0.2 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
