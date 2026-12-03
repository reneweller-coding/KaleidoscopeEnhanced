#version 330 core
/*****************************************************************************\
 *                              ThermalColourConvection.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THERMAL COLOUR CONVECTION: warm colours rise and cool ones sink: the colour temperature of the photo drives
 *  convection rolls in which the picture climbs and falls in plumes -- the warm parts drawn up along one side of
 *  every roll, the cool parts down along the other, with a slow drift of the rolls themselves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> how many rolls
 *    audioSwell      -> the speed and the reach of the plumes
 *    audioAdvance    -> the rolls' drift (integrated)
 *
 *  Knobs: rollsP (the base number of rolls), plumeP (the plumes' reach), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float rollsP; ///< Rolls knob: the base number of rolls, 0..1.
uniform float plumeP; ///< Plume knob: the plumes' reach, 0..1.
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
    float t = sceneTime * 0.5 + 3.0 * audioAdvance;
    float k = 6.2831853 * ( 1.2 + 1.8 * clamp( rollsP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    float A = 0.07 * ( 0.5 + 1.0 * clamp( plumeP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  q = uv;
    for ( int i = 0; i < 3; ++i )
    {
        vec3  c = imgLod( q, 2.0 );
        float temp = clamp( c.r - c.b + 0.5 * ( c.g - c.b ), -1.0, 1.0 );
        vec2  vel = vec2( sin( k * q.x * 0.5 + 0.2 * t ) * cos( k * q.y * 0.5 ),
                          -cos( k * q.x * 0.5 + 0.2 * t ) * sin( k * q.y * 0.5 ) );
        q = uv + A * ( vel * 0.4 + vec2( 0.0, temp * cos( k * 0.5 * q.x + 0.2 * t ) ) );
    }
    finish( imgLod( q, 0.4 ) * 1.05 );
}
