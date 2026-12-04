#version 330 core
/*****************************************************************************\
 *                              DeJongNebula.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DE JONG NEBULA: the strange attractor of Peter de Jong's map, x' = sin(a y) - cos(b x), y' = sin(c x) - cos(d
 *  y), as a glowing density -- veils, filaments and knots of a nebula that deforms continuously as its four
 *  parameters drift.
 *
 *  The density is gathered over time: every step adds a fresh stretch of the orbit and lets the old fade, so the
 *  nebula follows its parameters smoothly.  Mirrored left and right; the density reads the photo's colours, the
 *  brightest knots their own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChromaHue  -> two of the parameters follow the key's hue (continuous): the nebula reshapes with the
 *    harmony
 *    audioSwell      -> the other two breathe with the swell
 *    audioPhase      -> the palette turns (integrated)
 *    audioKick       -> the knots flash (light)
 *
 *  Knobs: shapeP (the base parameter set), glowP (how far the glow spreads), photoP (photo share), hueP.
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

uniform float shapeP; ///< Shape knob: the base parameter set, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 400 225 20
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
/**  The attractor's four parameters at this moment.
 *
 * @return
 *   a, b, c, d.
 **/
vec4 params()
{
    vec4  base = mix( vec4( 1.4, -2.3, 2.4, -2.1 ), vec4( -2.7, -0.09, -0.86, -2.2 ), clamp( shapeP, 0.0, 1.0 ) );
    float h = audioChromaHue;
    // A third as far: the map is chaotic in its parameters, and a change of key carried two of them half a unit
    // within a second -- through one bifurcation after the other, the orbit's points rearranged from frame to frame
    // (the catalogue bench with the event piece, 04.12.2026).
    return base
           + vec4( 0.08 * sin( h ), 0.08 * cos( 0.7 * h ), 0.07 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 ),
                   0.2 * sin( 0.03 * sceneTime ) );
}

/**  One gathering step for this texel (the state pass): a fresh stretch of the orbit is splatted (as a gather: this
 * texel counts the orbit points near it) and blended into the faded old density.
 *
 * @return
 *   The density, 0, 0, 1.
 **/
vec4 stateStep()
{
    vec2 cell = vec2( stCell() ) + 0.5;
    // the texel's place in attractor coordinates: the attractor (about [-2, 2]^2) twice, mirrored at the centre
    vec2  sp = ( cell / stateRes - 0.5 ) * vec2( 1.7777778, 1.0 );
    vec2  x0 = vec2( ( abs( sp.x ) - 0.4444 ) * 4.4, sp.y * 4.4 );
    vec4  k = params();
    float pix = 4.4 / stateRes.y;
    float sig = pix * ( 0.8 + 1.5 * clamp( glowP, 0.0, 1.0 ) );
    // a fresh stretch: start from a point drawn from the step number, run in, then gather
    vec2 z = vec2( hash11( stateFrame * 0.731 + 0.1 ), hash11( stateFrame * 0.373 + 0.7 ) ) * 4.0 - 2.0;
    for ( int i = 0; i < 12; ++i )
        z = vec2( sin( k.x * z.y ) - cos( k.y * z.x ), sin( k.z * z.x ) - cos( k.w * z.y ) );
    float acc = 0.0;
    for ( int i = 0; i < 700; ++i )
    {
        z = vec2( sin( k.x * z.y ) - cos( k.y * z.x ), sin( k.z * z.x ) - cos( k.w * z.y ) );
        vec2 d = ( z - x0 ) / sig;
        acc += exp( -dot( d, d ) );
    }
    float old = stateFrame < 0.5 ? acc : stAt( stCell() ).r;
    // (6 % of a fresh stretch a step since 04.12.2026, 12 % until then: where the map runs through a periodic window
    // its few points split in two at a bifurcation, and at 12 % the new ones stood in the dark sky within two frames --
    // a jump of 8.0 on the catalogue bench with the event piece; they come in over about a second now)
    return vec4( mix( old, acc, 0.06 ), 0.0, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    vec2 cc = ( p / vec2( 1.7777778, 1.0 ) + 0.5 ) * stateRes;
    // between the newest step and the one before, by the step under way: the field takes 20 steps a second and
    // each mixes in 6 % of a fresh stretch of the orbit, and the newest step alone changed the grain in steps
    // (the jump screening of 02.12.2026)
    float dens = stLin( cc ).r; // (stLin() itself between the two steps since 04.12.2026)
    float lit = 1.0 - exp( -dens * 8.0 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 1.0 );
    vec3  tone = imgPalette( 0.2 + 0.6 * lit + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.3, photo * 1.6, 0.3 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit;
    // (the kick at 40 % of the highlight since 04.12.2026: 0.5 + kick took the densest parts to twice their light
    // within three frames on a kick -- a jump of 7.8 on the catalogue bench with the event piece)
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.85, 1.0, lit ) * 0.3
           * ( 0.5 + 0.2 * clamp( audioKick, 0.0, 1.0 ) );
    col += imgLod( uv, 3.0 ) * 0.05;
    finish( col );
}
