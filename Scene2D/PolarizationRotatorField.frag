#version 330 core
/*****************************************************************************\
 *                              PolarizationRotatorField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLARIZATION ROTATOR FIELD: the photo seen as an optically active sample between crossed polarisers -- each
 *  place turns the plane of polarisation by an amount that grows with its thickness, more for blue than for red, so
 *  the colours that pass the analyser wander through the picture in bands as the polariser turns: the sugar-
 *  solution rainbows of the physics lab, laid over the photo's own forms.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the polariser turns (integrated): the colour bands sweep
 *    audioSwell      -> the activity: thicker, more colourful bands in loud passages
 *    audioKick       -> the brightest bands flash (light)
 *
 *  Knobs: activityP (the base rotation per thickness), bandsP (how many bands across the picture), photoP (how much
 *  of the photo's own colour shows), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float activityP; ///< Activity knob: the base rotation per thickness, 0..1.
uniform float bandsP;    ///< Bands knob: how many bands across the picture, 0..1.
uniform float photoP;    ///< Photo knob: how much of the photo shows, 0..1.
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
    vec2 p = screenP();
    vec2 uv = p * 0.7 + 0.5;
    vec3 photo = imgLod( uv, 0.5 );
    // thickness: the photo's soft brightness plus a slow, wide undulation
    float th = luma( imgLod( uv, 2.5 ) )
               + 0.25 * sin( 3.0 * p.x + 0.04 * sceneTime ) * sin( 2.3 * p.y - 0.03 * sceneTime );
    float act = ( 1.2 + 3.0 * clamp( activityP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float bands = 1.0 + 3.0 * clamp( bandsP, 0.0, 1.0 );
    float pol = 0.1 * audioPhase + 0.05 * sceneTime;
    // optical rotation grows as 1 / lambda^2: red, green and blue turn by different angles
    vec3 rho = act * bands * th * vec3( 1.0, 1.45, 2.1 ) + pol;
    vec3 pass = sin( rho ) * sin( rho );                          // crossed polarisers: sin^2 of the rotation
    pass = mix( pass, vec3( dot( pass, vec3( 0.333 ) ) ), 0.45 ); // the colours of a real sample are not pure primaries
    vec3 col = mix( pass * 0.8, pass * photo * 2.4, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
    col += pass * smoothstep( 0.85, 1.0, max( pass.r, max( pass.g, pass.b ) ) ) * 0.15
           * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
