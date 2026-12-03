#version 330 core
/*****************************************************************************\
 *                              LithophaneSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LITHOPHANE SWEEP: a lithophane: the photo is the thickness of a white porcelain plate, lit from behind: where
 *  the plate is thick the light is held back and the picture dark, where thin it shines through; the light wanders
 *  behind the plate, so that the thickness shades into a picture of warm and cool glowing, the slopes of the plate
 *  catching the light at the edges.
 *
 *  The plate takes a little of the photo's colour.  The light's place follows the phase of the music, its colour
 *  temperature the spectral rolloff.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light wanders behind the plate (integrated)
 *    audioRolloff    -> the colour temperature of the light (warm to cool)
 *
 *  Knobs: thickP (the thickness of the plate), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

uniform float thickP; ///< Thick knob: the thickness of the plate, 0..1.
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
    float t = 0.03 * sceneTime + 0.15 * audioPhase;
    vec2  lp = vec2( 0.6 * sin( t ), 0.3 * sin( 1.3 * t + 1.0 ) );
    vec3  c = imgLod( uv, 1.0 );
    float th = 1.0 - luma( imgLod( uv, 1.0 ) );
    vec2  par = ( p - lp ) * 0.08;
    float th2 = 1.0 - luma( imgLod( uv - par, 1.2 ) );
    float k = 2.0 + 3.0 * clamp( thickP, 0.0, 1.0 );
    float trans = exp( -k * th2 );
    float scat = exp( -k * 0.5 * ( 1.0 - luma( imgLod( uv, 4.0 ) ) ) );
    float e = 0.004;
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), 1.5 ) ) - luma( imgLod( uv - vec2( e, 0.0 ), 1.5 ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), 1.5 ) ) - luma( imgLod( uv - vec2( 0.0, e ), 1.5 ) ) )
              / ( 2.0 * e );
    float edge = clamp( dot( normalize( vec3( -g * 0.3, 1.0 ) ), normalize( vec3( lp - p, 0.8 ) ) ), 0.0, 1.0 );
    float rr = clamp( audioRolloff, 0.0, 1.0 );
    vec3  tint = mix( vec3( 1.0, 0.78, 0.5 ), vec3( 0.72, 0.86, 1.0 ), rr );
    vec3  alb = mix( vec3( 1.0 ), c / max( luma( c ), 0.1 ), 0.25 );
    vec3  col = tint * alb * ( 0.15 + 1.1 * trans + 0.3 * scat * trans + 0.25 * edge )
                * ( 1.0 - 0.15 * length( p - lp ) );
    finish( col );
}
