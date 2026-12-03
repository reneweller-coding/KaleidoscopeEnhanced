#version 330 core
/*****************************************************************************\
 *                              GrinPhotoMirage.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRIN PHOTO MIRAGE: the photo as a field of refractive index: a ray from every pixel is bent in a number of steps
 *  by the brightness, and the picture seen at the ray's end is like a mirage that swims and gathers itself again;
 *  the photo is the medium and the image at once.
 *
 *  The curvature follows the swell of the music, the medium drifts slowly with the drive.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the curvature of the rays
 *    audioAdvance    -> the medium drifts (integrated)
 *
 *  Knobs: bendP (the base bending), hueP.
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

uniform float bendP; ///< Bend knob: the base bending, 0..1.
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
    vec2  off = 0.06 * vec2( sin( 0.02 * audioAdvance + 0.01 * sceneTime ), cos( 0.017 * audioAdvance ) );
    vec2  x = p;
    vec2  d = normalize( vec2( 0.6, 0.8 ) );
    float k = ( 0.15 + 0.4 * clamp( bendP, 0.0, 1.0 ) ) * ( 0.5 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) );
    float h = 0.04;
    float e = 0.02;
    for ( int i = 0; i < 12; ++i )
    {
        vec2 uvm = ( x + off ) * 0.8 + 0.5;
        vec2 g = vec2( luma( imgLod( uvm + vec2( e, 0.0 ), 3.0 ) ) - luma( imgLod( uvm - vec2( e, 0.0 ), 3.0 ) ),
                       luma( imgLod( uvm + vec2( 0.0, e ), 3.0 ) ) - luma( imgLod( uvm - vec2( 0.0, e ), 3.0 ) ) )
                 / ( 2.0 * e );
        d = normalize( d + k * h * g );
        x += d * h;
    }
    finish( imgLod( x * 0.8 + 0.5, 0.7 ) * 1.08 );
}
