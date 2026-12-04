#version 330 core
/*****************************************************************************\
 *                              NeuronForestFiring.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEURON FOREST FIRING: a forest of neurons -- cell bodies with branching dendrites reaching out to their
 *  neighbours -- through which waves of firing run: an excitable medium on the state pass, where a firing cell sets
 *  its neighbours firing and then rests, refractory, so the activity travels in rings and spirals across the
 *  forest.
 *
 *  Every onset in the music fires a volley somewhere; the neurons light up as the wave passes through them, their
 *  dendrites glowing from the body outward.  The photo colours the cells.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> each onset fires a volley at a new place (on the state pass)
 *    audioSwell      -> the waves run faster
 *    audioKick       -> the firing cells flash (light)
 *
 *  Knobs: densityP (how many neurons), branchP (how far the dendrites reach), photoP (photo share), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float densityP; ///< Density knob, 0..1.
uniform float branchP;  ///< Branching knob, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 160 90 30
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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
/**  Where the screen shows the field: a screen point (screenP()) mapped to field cells, the field's height filling
 * the screen's height divided by zoom; the field repeats beyond it.
 *
 * @param p     The screen point. (in)
 * @param zoom  How many field heights the screen shows. (in)
 *
 * @return
 *   The coordinate in cells.
 **/
vec2 stView( vec2 p, float zoom )
{
    return ( p * zoom + vec2( 0.5 * stateRes.x / stateRes.y, 0.5 ) ) * stateRes.y;
}
/**  One step of the excitable medium (the state pass): resting cells fire when enough neighbours fire (or when an
 * onset strikes near them), firing cells decay through a refractory tail.
 *
 * @return
 *   The excitation (r: 1 firing .. 0 resting), the refractory phase (g), 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
        return vec4( stRand( 0 ) < 0.01 ? 1.0 : 0.0, 0.0, 0.0, 1.0 );
    vec4  s = stAt( ip );
    float exc = s.r, refr = s.g;
    float sum = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
            if ( i != 0 || j != 0 )
                sum += step( 0.6, stAt( ip + ivec2( i, j ) ).r );
    float thresh = mix( 2.6, 1.6, clamp( audioSwell, 0.0, 1.0 ) );
    // an onset fires a volley: a small disc round a place that moves on with every onset
    float strike = 0.0;
    if ( clamp( audioOnset, 0.0, 1.0 ) > 0.5 )
    {
        vec2 c = vec2( hash11( floor( stateFrame / 6.0 ) * 1.3 ), hash11( floor( stateFrame / 6.0 ) * 2.7 + 0.4 ) )
                 * stateRes;
        strike = step( length( vec2( ip ) - c ), 2.5 );
    }
    if ( refr > 0.0 )
    {
        refr = max( refr - 0.06, 0.0 );
        exc *= 0.7;
    }
    else if ( ( sum >= thresh && stRand( 1 ) < 0.8 ) || strike > 0.5 )
    {
        exc = 1.0;
        refr = 1.0;
    }
    else
    {
        exc *= 0.7;
    }
    if ( stRand( 2 ) < 0.00002 )
    {
        exc = 1.0;
        refr = 1.0;
    } // a rare spontaneous spike keeps the forest alive
    return vec4( exc, refr, 0.0, 1.0 );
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
    float S = 0.085 - 0.03 * clamp( densityP, 0.0, 1.0 );
    float reach = 0.7 + 0.5 * clamp( branchP, 0.0, 1.0 );
    vec2  cell = floor( p / S );
    vec3  tone = imgPalette( 0.6 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.35 + 0.5, 4.5 ) * 0.1 + tone * 0.02;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            vec2  hh = hash22( cc );
            vec2  soma = ( cc + 0.5 + 0.5 * ( hh - 0.5 ) ) * S;
            float exc = stLin( stView( soma, 1.0 ) ).r;
            // the dendrites: five branches, each bending twice, from the body outward
            float dmin = 1e9, along = 0.0;
            for ( int b = 0; b < 5; ++b )
            {
                float a = 6.2831853 * ( float( b ) + hh.x ) / 5.0;
                vec2  q0 = soma;
                float seg = S * 0.3 * reach;
                for ( int k = 0; k < 3; ++k )
                {
                    a += ( hash11( hh.y * 31.0 + float( b * 3 + k ) ) - 0.5 ) * 1.2;
                    vec2  q1 = q0 + seg * vec2( cos( a ), sin( a ) );
                    float d = sdSeg( p, q0, q1 ) - 0.0018 * ( 3.0 - float( k ) );
                    if ( d < dmin )
                    {
                        dmin = d;
                        along = ( float( k ) + 0.5 ) / 3.0;
                    }
                    q0 = q1;
                    seg *= 0.8;
                }
            }
            float body = length( p - soma ) - S * 0.09;
            vec3  photo = imgLod( soma * 0.55 + 0.5, 1.0 );
            vec3  cn = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
            // the firing glows from the body out along the dendrites
            float lit = exc * smoothstep( 1.0, 0.0, along - exc * 0.6 );
            vec3  glow_c = mix( cn, vec3( 1.0 ), 0.5 ) * ( 0.3 + 1.6 * lit )
                           * ( 1.0 + 0.6 * clamp( audioKick, 0.0, 1.0 ) * exc );
            col = mix( col, cn * 0.35 + glow_c * 0.5, smoothstep( 0.0015, 0.0, dmin ) );
            col = mix( col, cn * 0.5 + glow_c * 0.7, smoothstep( 0.002, 0.0, body ) );
            col += glow_c * exp( -max( body, 0.0 ) / ( S * 0.12 ) ) * 0.15 * exc;
        }
    finish( col * 1.1 );
}
