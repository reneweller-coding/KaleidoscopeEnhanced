#version 330 core
/*****************************************************************************\
 *                              SwarmalatorRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SWARMALATOR RINGS: swarmalators -- oscillators that swarm, whose place and phase pull on each other (O'Keeffe,
 *  Ha and Strogatz): like phases attract or repel in space, near neighbours pull each other's phases together or
 *  apart.
 *
 *  As the two couplings change, the swarm passes through its states: a still ring whose phase runs round it, a ring
 *  that splinters into clusters, an active ring that churns, a phase wave, a clump in sync.  144 swarmalators on
 *  the state pass, drawn as round beads coloured by their phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> J, how much like phases attract in space
 *    audioHarmAdvance -> K, the phase coupling: each change of harmony moves it (gliding; it also drifts slowly)
 *    audioKick       -> the beads flash (light)
 *
 *  Knobs: spreadP (the swarm's size on screen), beadP (the beads' size), photoP (photo share), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float spreadP; ///< Spread knob, 0..1.
uniform float beadP;   ///< Bead knob: the beads' size, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 12 12 60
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


// ---- the scene's own field (state pass) ----
/**  An integer hash (Wellons' lowbias32).
 *
 * @param x  The input. (in)
 *
 * @return
 *   A well mixed 32-bit value.
 **/
uint stHashU( uint x )
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}
/**  A random number for this cell and this step (state pass): a different one for every k.
 *
 * @param k  Which of the cell's random streams. (in)
 *
 * @return
 *   A pseudo-random number 0..1, the same for the same cell, step and k.
 **/
float stRand( int k )
{
    uvec2 c = uvec2( gl_FragCoord.xy );
    uint  h = stHashU( c.x + stHashU( c.y + stHashU( uint( stateFrame ) * 8u + uint( k ) ) ) );
    return float( h >> 8u ) / 16777216.0;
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
/**  One swarmalator step (the state pass): the place moves by the others' attraction (shaped by phase) and repulsion;
 * the phase by its own frequency and the others' pull, weighted by distance.
 *
 * @return
 *   The place (xy), the phase (z), its own frequency (w).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        float a = 6.2831853 * stRand( 0 ), r = sqrt( stRand( 1 ) ) * 1.2;
        return vec4( r * cos( a ), r * sin( a ), 6.2831853 * stRand( 2 ), 0.2 * ( stRand( 3 ) - 0.5 ) );
    }
    vec4  me = stAt( ip );
    float J = 0.1 + 0.9 * clamp( audioSwell, 0.0, 1.0 );
    float h = max( audioHarmAdvance, 0.0 );
    float hs = floor( h ) + smoothstep( 0.2, 0.8, fract( h ) );
    float K = -1.0 + 1.4 * ( 0.5 + 0.5 * sin( 1.3 * hs + 0.05 * sceneTime ) );
    vec2  dx = vec2( 0.0 );
    float dth = 0.0;
    for ( int j = 0; j < 12; ++j )
        for ( int i = 0; i < 12; ++i )
        {
            if ( i == ip.x && j == ip.y )
                continue;
            vec4  o = texelFetch( texState, ivec2( i, j ), 0 );
            vec2  d = o.xy - me.xy;
            float l = max( length( d ), 0.02 );
            dx += d / l * ( 1.0 + J * cos( o.z - me.z ) ) - d / ( l * l );
            dth += sin( o.z - me.z ) / l;
        }
    float dt = 0.03;
    vec2  x = me.xy + dt * dx / 143.0;
    float th = me.z + dt * ( me.w + K * dth / 143.0 );
    return vec4( x, mod( th, 6.2831853 ), me.w );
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
    float sc = 0.26 + 0.12 * clamp( spreadP, 0.0, 1.0 );
    float rb = 0.011 + 0.008 * clamp( beadP, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    float glow = 0.0;
    vec3  glow_c = vec3( 0.0 );
    for ( int j = 0; j < 12; ++j )
        for ( int i = 0; i < 12; ++i )
        {
            vec4  o = texelFetch( texState, ivec2( i, j ), 0 );
            vec2  c = o.xy * sc;
            float d = length( p - c );
            vec3  tone = imgPalette( o.z / 6.2831853 + 0.03 * audioPhase );
            float g = exp( -d * d / ( rb * rb * 8.0 ) );
            glow += g;
            glow_c += tone * g;
            float core = smoothstep( rb, rb * 0.4, d );
            if ( core > 0.001 )
            {
                vec3 photo = imgLod( vec2( cos( o.z ), sin( o.z ) ) * 0.3 + 0.5, 1.0 );
                vec3 cb = mix( tone * 1.4, photo * 1.6, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) )
                          * ( 1.0 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cb, core );
            }
        }
    col += glow_c * 0.3;
    finish( col * 1.3 );
}
