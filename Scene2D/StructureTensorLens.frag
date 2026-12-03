#version 330 core
/*****************************************************************************\
 *                              StructureTensorLens.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STRUCTURE TENSOR LENS: lenses that stretch the photo along its own grain -- three soft lenses drift over the
 *  picture, and under each the picture is pulled out along the direction of its lines (the structure tensor's
 *  orientation), so fibres lengthen, edges stream and the picture's own texture flows out of the lenses' centres
 *  like combed hair.
 *
 *  The lenses' pull follows the bass.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass       -> how hard the lenses pull
 *    audioAdvance    -> the lenses and the photo drift (integrated)
 *
 *  Knobs: sizeP (the lenses' size), pullP (the base pull), photoP (photo share), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float pullP;  ///< Pull knob: the base pull, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    vec2  drift = 0.04 * vec2( sin( 0.014 * sceneTime + 0.01 * audioAdvance ), cos( 0.011 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float R = 0.35 + 0.35 * clamp( sizeP, 0.0, 1.0 );
    float pull = ( 0.01 + 0.025 * clamp( pullP, 0.0, 1.0 ) ) * ( 0.5 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) );
    // the grain's direction: the structure tensor, smoothed over a neighbourhood
    vec3 J = vec3( 0.0 );
    for ( int k = 0; k < 5; ++k )
    {
        vec2 o = k == 0 ? vec2( 0.0 ) : 0.01 * vec2( cos( 1.5707963 * float( k ) ), sin( 1.5707963 * float( k ) ) );
        vec2 g = texGrad( uv + o, 2.0 );
        J += vec3( g.x * g.x, g.y * g.y, g.x * g.y );
    }
    float th = 0.5 * atan( 2.0 * J.z, J.x - J.y ) + 1.5707963; // along the lines, across the gradient
    vec2  along = vec2( cos( th ), sin( th ) );
    float coh = sqrt( ( J.x - J.y ) * ( J.x - J.y ) + 4.0 * J.z * J.z ) / max( J.x + J.y, 1e-4 );
    vec2  disp = vec2( 0.0 );
    for ( int i = 0; i < 3; ++i )
    {
        float fi = float( i );
        vec2  c = 0.8
                  * vec2( sin( 0.07 * sceneTime + 2.1 * fi + 0.02 * audioAdvance ),
                          cos( 0.053 * sceneTime + 1.3 * fi ) );
        vec2  d = p - c;
        float w = exp( -dot( d, d ) / ( R * R ) );
        disp += along * clamp( dot( d, along ) * 8.0, -1.0, 1.0 ) * w; // pulled out along the grain, away from the
                                                                       // centre
    }
    vec3 col = vec3( 0.0 );
    for ( int s = 0; s < 6; ++s )
        col += imgLod( uv - disp * pull * coh * ( float( s ) / 5.0 ) * 4.0, 0.4 );
    col /= 6.0;
    col = mix( col, imgLod( uv, 0.0 ), 0.2 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
