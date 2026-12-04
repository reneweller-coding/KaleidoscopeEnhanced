#version 330 core
/*****************************************************************************\
 *                              PhotoGeodesicFronts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO GEODESIC FRONTS: wavefronts that run through the photo by the eikonal equation, slowed by its dark places
 *  and by its edges: bands of equal travel time that lie round the shapes of the picture, crowded where the going
 *  is slow and wide where it is fast; the travel times are relaxed in a small field of the scene's own (a
 *  front-marching scheme that follows moving sources).
 *
 *  Three sources wander with the melody; the bands run outward from them and the photo lies under the bands in its
 *  own colours.  The bands' contrast follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the sources wander (smoothed, in the field)
 *    audioSwell      -> the contrast of the bands
 *
 *  Knobs: bandP (the density of the bands), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float bandP; ///< Band knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 600 32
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


/**  A cell wrapped into the field (the field is a torus).
 *
 * @param ip  The cell, anywhere. (in)
 *
 * @return
 *   The same cell inside 0..stateRes-1.
 *
 * The wrap uses floor, not %: GLSL leaves % undefined for a negative operand, and NVIDIA's -1 % 200 read a cell in
 * the middle of the field (a rotor-router grew four discs from one source).
 **/
ivec2 stWrap( ivec2 ip )
{
    vec2 s = stateRes;
    return ivec2( vec2( ip ) - s * floor( ( vec2( ip ) + 0.5 ) / s ) );
}
/**  The field at a cell, wrapped around.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cell's state from the last step.
 **/
vec4 stAt( ivec2 ip )
{
    return texelFetch( texState, stWrap( ip ), 0 );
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
/**  The photo coordinate of a field cell.
 *
 * @param c  The cell coordinate. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 photoUV( vec2 c )
{
    return ( ( c / stateRes ) - 0.5 ) * vec2( 1.7778, 1.0 ) * 0.8 + 0.5;
}
/**  The cost of crossing a cell: large where the photo is dark or has an edge.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cost.
 **/
float stepCost( ivec2 ip )
{
    vec2  uv = photoUV( vec2( ip ) + 0.5 );
    float l = luma( imgLod( uv, 2.0 ) );
    float e = 0.006;
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), 2.5 ) ) - luma( imgLod( uv - vec2( e, 0.0 ), 2.5 ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), 2.5 ) ) - luma( imgLod( uv - vec2( 0.0, e ), 2.5 ) ) );
    float sp = ( 0.2 + 0.8 * l ) * ( 1.0 - 0.6 * smoothstep( 0.0, 0.08, length( g ) ) );
    return 1.0 / max( sp, 0.08 );
}
/**  One relaxation step of the travel times (the state pass).
 *
 * @return
 *   The travel time, the smoothed melody, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float mel = clamp( audioMelodyPitch, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( 1.0e4, mel, 0.0, 1.0 );
    vec4  c = stAt( ip );
    float sm = c.g + ( mel - c.g ) * 0.01;
    float cost = stepCost( ip );
    float best = c.r + 0.03;
    best = min( best, stAt( ip + ivec2( 1, 0 ) ).r + cost );
    best = min( best, stAt( ip - ivec2( 1, 0 ) ).r + cost );
    best = min( best, stAt( ip + ivec2( 0, 1 ) ).r + cost );
    best = min( best, stAt( ip - ivec2( 0, 1 ) ).r + cost );
    best = min( best, stAt( ip + ivec2( 1, 1 ) ).r + 1.414 * cost );
    best = min( best, stAt( ip + ivec2( -1, 1 ) ).r + 1.414 * cost );
    best = min( best, stAt( ip + ivec2( 1, -1 ) ).r + 1.414 * cost );
    best = min( best, stAt( ip - ivec2( 1, 1 ) ).r + 1.414 * cost );
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        vec2  sp = stateRes
                   * ( 0.5
                       + 0.34
                             * vec2( sin( 0.00006 * stateFrame + 2.1 * fk + 3.0 * sm ),
                                     cos( 0.00005 * stateFrame * 1.3 + 1.7 * fk - 2.0 * sm ) ) );
        if ( length( vec2( ip ) + 0.5 - sp ) < 2.0 )
            best = 0.0;
    }
    return vec4( min( best, 1.0e4 ), sm, 0.0, 1.0 );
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
    vec2  cc = ( p / vec2( asp, 1.0 ) + 0.5 ) * stateRes;
    float T = stLin( cc ).r;
    float K = 0.012 + 0.04 * clamp( bandP, 0.0, 1.0 );
    float s = ( T - 6.0 * sceneTime ) * K;
    float f = fract( s );
    float band = smoothstep( 0.0, 0.35, f ) * smoothstep( 1.0, 0.65, f );
    float reached = smoothstep( 9000.0, 5000.0, T );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    float ct = 0.3 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float line = smoothstep( 0.06, 0.0, abs( f - 0.5 ) - 0.44 );
    finish( c * mix( 0.55, 0.6 + ct * 0.7 * band, reached ) * 1.1 + 0.3 * line * reached * mix( c, vec3( 1.0 ), 0.5 ) );
}
