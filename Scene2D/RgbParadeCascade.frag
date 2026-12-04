#version 330 core
/*****************************************************************************\
 *                              RgbParadeCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RGB PARADE CASCADE: the RGB parade: three waveform monitors side by side, one for each colour channel of the
 *  photo -- red, green and blue curtains of light, the brightness of every column of the photo as a cloud of
 *  density -- and the three run into one another: as they move together the colours add and the photo's own white
 *  and grey emerge where the channels agree, as they part the curtains stand apart in their own colours.
 *
 *  The histograms are counted in a small field of the scene's own, a few times a second.  The distance between the
 *  three follows the stereo width of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioStereo     -> the distance between the three curtains
 *    audioSwell      -> the density of the traces
 *
 *  Knobs: glowP (how far the trace's glow reaches), hueP.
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
uniform float audioStereo;    ///< Stereo width of the music, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 96 64 6 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The field filtered at a coordinate in cells (linear, wrapped).
 *
 * @param c  The coordinate in cells (cell centres at .5). (in)
 *
 * @return
 *   The interpolated state.
 *
 * Outside the state pass it lies between the step before and the newest by the share of the next step already due
 * (stateFrac): the field takes its steps at its own rate, and shown as the newest alone it moved on unevenly -- one
 * step in one frame, two in the next (WaveSpeedPhotoTank, the shimmer measure 0.85 on the catalogue bench, 04.12.2026).
 **/
vec4 stLin( vec2 c )
{
    vec4 now = texture( texState, c / stateRes );
    return statePass == 1 ? now : mix( texture( texStatePrev, c / stateRes ), now, clamp( stateFrac, 0.0, 1.0 ) );
}
/**  The state pass: for every column of the photo and every brightness step the share of its pixels in that step, per
 * colour channel (rgb) and in luma (a).
 *
 * @return
 *   The density, r g b a, smoothed against the last step.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    float bin = float( c.y );
    vec4  sum = vec4( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        for ( int j = 0; j < 40; ++j )
        {
            vec2 uv = vec2( ( float( c.x ) + ( float( i ) + 0.5 ) / 4.0 ) / 96.0, ( float( j ) + 0.5 ) / 40.0 );
            vec3 s = clamp( imgLod( uv, 2.0 ), 0.0, 0.999 );
            vec3 b3 = floor( s * 64.0 );
            sum.r += b3.r == bin ? 1.0 : 0.0;
            sum.g += b3.g == bin ? 1.0 : 0.0;
            sum.b += b3.b == bin ? 1.0 : 0.0;
            sum.a += floor( luma( s ) * 64.0 ) == bin ? 1.0 : 0.0;
        }
    }
    vec4 now = sum / 160.0;
    vec4 old = stateFrame < 0.5 ? now : texelFetch( texState, c, 0 );
    return mix( old, now, 0.35 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float wp = asp * 0.42;
    float S = ( 0.04 + 0.6 * clamp( audioStereo, 0.0, 1.0 ) ) * wp * 1.6 + 0.05 * wp * sin( 0.02 * sceneTime );
    float g = 8.0 + 20.0 * clamp( audioSwell, 0.0, 1.0 );
    float rd = 1.5 + 3.0 * clamp( glowP, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.8 + 0.5, 5.0 ) * 0.12;
    for ( int i = 0; i < 3; ++i )
    {
        float fi = float( i );
        float ccx = ( fi - 1.0 ) * S;
        float u = ( p.x - ccx ) / wp * 0.5 + 0.5;
        float inside = smoothstep( 0.0, 0.03, u ) * smoothstep( 1.0, 0.97, u );
        float by = ( p.y + 0.5 ) * 64.0;
        float dd = 0.0;
        for ( int k = -2; k <= 2; ++k )
        {
            float fk = float( k ) * rd * 0.5;
            vec4  s = stLin( vec2( clamp( u, 0.0, 1.0 ) * 96.0, by + fk ) );
            float v = i == 0 ? s.r : ( i == 1 ? s.g : s.b );
            dd += v * exp( -0.25 * fk * fk / ( rd * rd ) );
        }
        float tr = pow( clamp( dd * 0.35 * g, 0.0, 6.0 ), 0.55 ) * inside;
        vec3  chan = i == 0 ? vec3( 1.0, 0.15, 0.1 ) : ( i == 1 ? vec3( 0.1, 1.0, 0.2 ) : vec3( 0.15, 0.3, 1.0 ) );
        col += tr * mix( chan, vec3( 1.0 ), 0.2 ) * 0.8;
    }
    finish( col );
}
