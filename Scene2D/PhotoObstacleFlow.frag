#version 330 core
/*****************************************************************************\
 *                              PhotoObstacleFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO OBSTACLE FLOW: a flow round the dark parts of the photo as obstacles: eddies shed from every edge and the
 *  wake of every dark island streams out behind it, while the photo lies in the flow as its colour, carried and
 *  smeared along the streamlines and slowly drawn home to its own place.
 *
 *  The flow is calculated in a small field of the scene's own (a stable-fluids scheme: advection, viscosity and a
 *  pressure projection spread over the steps), together with the field that carries the photo's coordinates.  The
 *  inflow follows the swell, its direction the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the speed of the inflow
 *    audioPhase      -> the direction of the inflow sways (integrated)
 *
 *  Knobs: darkP (how dark a place must be to be an obstacle), hueP.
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

uniform float darkP; ///< Dark knob: how dark a place must be to be an obstacle, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 480 135 480 32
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
/** The size of the flow half of the field, in cells. */
const vec2 Fs = vec2( 240.0, 135.0 );
/**  The photo coordinate of a field cell.
 *
 * @param c  The cell coordinate (in cells of the flow half). (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 photoUV( vec2 c )
{
    return ( ( c / Fs ) - 0.5 ) * vec2( 1.7778, 1.0 ) * 0.8 + 0.5;
}
/**  The flow half of the field, filtered, the coordinate clamped into the half.
 *
 * @param c  The cell coordinate. (in)
 *
 * @return
 *   The state there.
 **/
vec4 flowAt( vec2 c )
{
    return texture( texState, ( clamp( c, vec2( 0.5 ), Fs - 0.5 ) ) / stateRes );
}
/**  The coordinate half of the field, filtered, the coordinate clamped into the half.
 *
 * @param c  The cell coordinate. (in)
 *
 * @return
 *   The state there.
 **/
vec4 coordAt( vec2 c )
{
    return texture( texState, ( clamp( c, vec2( 0.5 ), Fs - 0.5 ) + vec2( Fs.x, 0.0 ) ) / stateRes );
}
/**  Whether a cell is an obstacle: a dark place of the photo.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   True for an obstacle.
 **/
bool isSolid( vec2 c )
{
    return luma( imgLod( photoUV( c ), 2.0 ) ) < 0.2 + 0.2 * clamp( darkP, 0.0, 1.0 );
}
/**  One step of the flow and of the coordinate field (the state pass).
 *
 * @return
 *   In the flow half the velocity and the pressure, in the other half the photo coordinate carried by the flow.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    bool  flow_half = float( ip.x ) < Fs.x;
    vec2  cell = vec2( flow_half ? float( ip.x ) : float( ip.x ) - Fs.x, float( ip.y ) ) + 0.5;
    if ( stateFrame < 0.5 )
        return flow_half ? vec4( 0.2, 0.0, 0.0, 1.0 ) : vec4( cell, 0.0, 1.0 );
    vec4  v0 = flowAt( cell );
    float dt = 0.7;
    bool  solid = isSolid( cell );
    if ( flow_half )
    {
        vec2 va = flowAt( cell - v0.xy * dt ).xy;
        vec4 e = flowAt( cell + vec2( 1.0, 0.0 ) ), w = flowAt( cell - vec2( 1.0, 0.0 ) ),
             n = flowAt( cell + vec2( 0.0, 1.0 ) ), s = flowAt( cell - vec2( 0.0, 1.0 ) );
        va += 0.04 * ( e.xy + w.xy + n.xy + s.xy - 4.0 * va );
        float div = 0.5 * ( e.x - w.x + n.y - s.y );
        float p = 0.25 * ( e.z + w.z + n.z + s.z - 1.0 * div );
        va -= 0.5 * vec2( e.z - w.z, n.z - s.z ) * 0.9;
        float U = 0.22 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
        float sway = 0.35 * sin( 0.2 * audioPhase + 0.05 * sceneTime );
        if ( cell.x < 1.5 )
        {
            va = U * vec2( cos( sway ), sin( sway ) );
            p = 0.0;
        }
        if ( cell.x > Fs.x - 1.5 )
        {
            va = flowAt( cell - vec2( 1.0, 0.0 ) ).xy;
            p = 0.0;
        }
        if ( cell.y < 1.5 || cell.y > Fs.y - 1.5 )
            va.y *= 0.3;
        if ( solid )
        {
            va = vec2( 0.0 );
            p = 0.5 * ( e.z + w.z );
        }
        return vec4( clamp( va, vec2( -1.2 ), vec2( 1.2 ) ), clamp( p, -2.0, 2.0 ), 1.0 );
    }
    vec2 co = coordAt( cell - v0.xy * dt ).xy;
    co = mix( co, cell, 0.012 );
    if ( solid )
        co = cell;
    return vec4( co, 0.0, 1.0 );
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
    vec2  cc = ( p / vec2( asp, 1.0 ) + 0.5 ) * Fs;
    vec2  co = texture( texState, ( clamp( cc, vec2( 0.5 ), Fs - 0.5 ) + vec2( Fs.x, 0.0 ) ) / stateRes ).xy;
    vec3  c = imgLod( photoUV( co ), 0.7 );
    bool  solid = isSolid( cc );
    vec2  v = flowAt( cc ).xy;
    finish( ( solid ? imgLod( p * 0.8 + 0.5, 0.7 ) * 0.85 : c ) * ( 0.92 + 0.3 * length( v ) ) * 1.05 );
}
