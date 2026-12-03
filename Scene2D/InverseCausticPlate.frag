#version 330 core
/*****************************************************************************\
 *                              InverseCausticPlate.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INVERSE CAUSTIC PLATE: a transparent plate whose surface is shaped so that the caustic it casts is the photo:
 *  light from the side wanders and the photo appears from light and shade on a floor before it falls into lines of
 *  light; the plate is the photo's blurred brightness read as a height, the light bent by its slope and gathered
 *  where the surface curves up.
 *
 *  The photo's colours light the floor.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light's angle (integrated)
 *    audioSwell      -> the plate's height: how far the picture dissolves into lines
 *
 *  Knobs: heightP (the base height), hueP.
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

uniform float heightP; ///< Height knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = 0.1 * sceneTime + 0.8 * audioPhase;
    vec2  L = 0.7 * vec2( cos( 0.5 * t ), sin( 0.5 * t ) );
    float e = 0.008;
    float k = ( 0.4 + 1.0 * clamp( heightP, 0.0, 1.0 ) ) * ( 0.35 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  s = uv;
    float J = 1.0;
    for ( int i = 0; i < 2; ++i )
    {
        float lh = luma( imgLod( s, 3.0 ) );
        vec2  g = vec2( luma( imgLod( s + vec2( e, 0.0 ), 3.0 ) ) - luma( imgLod( s - vec2( e, 0.0 ), 3.0 ) ),
                        luma( imgLod( s + vec2( 0.0, e ), 3.0 ) ) - luma( imgLod( s - vec2( 0.0, e ), 3.0 ) ) )
                  / ( 2.0 * e );
        s = uv + ( L * 0.06 + g * 0.01 ) * k;
    }
    float lap = luma( imgLod( uv + vec2( e, 0.0 ), 3.0 ) ) + luma( imgLod( uv - vec2( e, 0.0 ), 3.0 ) )
                + luma( imgLod( uv + vec2( 0.0, e ), 3.0 ) ) + luma( imgLod( uv - vec2( 0.0, e ), 3.0 ) )
                - 4.0 * luma( imgLod( uv, 3.0 ) );
    J = 1.0 / clamp( 1.0 + k * 18.0 * lap, 0.3, 3.0 );
    vec3 col = imgLod( s, 0.6 ) * ( 0.35 + 0.65 * clamp( J, 0.0, 2.5 ) );
    finish( col * 1.05 );
}
