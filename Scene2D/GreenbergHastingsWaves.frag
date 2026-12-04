#version 330 core
/*****************************************************************************\
 *                              GreenbergHastingsWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GREENBERG-HASTINGS WAVES: an excitable automaton -- a resting cell fires when enough neighbours fire, then stays
 *  refractory for a while.
 *
 *  From scattered sparks the field organises into travelling fronts and rotating spirals that fill the frame; where
 *  a front has passed, the photo is laid bare and slowly sinks back into the dark. An endless, periodic field (a
 *  torus): it continues past the frame edges and mirrors without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> a spark: a short arc of fire at a wandering place, whose two open ends curl into a new
 *                       pair of spirals (structure)
 *    audioSwell      -> the brightness of the bared photo
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the fronts flash (light)
 *
 *  Knobs: tailP (refractory length), reachP (neighbourhood: the square Moore one or a round disc of radius 2, whose
 *  fronts are round), scaleP (cell size), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float tailP;  ///< Tail knob: refractory length, 0..1.
uniform float reachP; ///< Reach knob: neighbourhood: the square Moore one or a round disc of radius 2, whose fronts are
                      ///< round, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 480 270 40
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
/**  The number of states: resting, firing and the refractory ones.
 *
 * @return
 *   The number of states, 6..16.
 **/
float statesNow()
{
    return floor( 6.0 + 10.0 * clamp( tailP, 0.0, 1.0 ) );
}

/**  One step of the excitable automaton for this cell (the state pass).
 *
 * @return
 *   State (0 resting, 1 firing, 2.. refractory), front glow, photo reveal, tail shade.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float n = statesNow();
    if ( stateFrame < 0.5 )
    {
        // scattered sparks with refractory tails behind them: broken fronts, which curl into spirals
        float r = stRand( 0 );
        float s = r < 0.06 ? 1.0 + floor( stRand( 1 ) * ( n - 1.0 ) ) : 0.0;
        return vec4( s, 0.0, 0.0, 0.0 );
    }
    vec4  c = stAt( ip );
    float s = c.r;
    float s2;
    if ( s < 0.5 )
    {
        bool  disc = reachP > 0.3; // the disc of radius 2 (round fronts) or Moore
        float cnt = 0.0;
        for ( int dy = -2; dy <= 2; ++dy )
            for ( int dx = -2; dx <= 2; ++dx )
            {
                if ( dx == 0 && dy == 0 )
                    continue;
                if ( disc ? dx * dx + dy * dy > 5 : ( abs( dx ) > 1 || abs( dy ) > 1 ) )
                    continue;
                if ( abs( stAt( ip + ivec2( dx, dy ) ).r - 1.0 ) < 0.5 )
                    cnt += 1.0;
            }
        s2 = cnt >= ( disc ? 3.0 : 1.0 ) ? 1.0 : 0.0;
        if ( stRand( 2 ) < 1.0e-6 )
            s2 = 1.0; // a rare spontaneous spark
    }
    else
    {
        s2 = s + 1.0 >= n ? 0.0 : s + 1.0;
    }
    // a short arc of fire, with refractory cells on one side: its open ends curl into a pair of spirals -- on an
    // onset, and every 300 steps by itself (a multiple of the 30-step slot: 400 met it only every 1200), so the
    // field never runs out of spiral cores
    float slot = floor( stateFrame / 30.0 );
    vec2  at = vec2( hash11( slot * 3.17 + 0.3 ), hash11( slot * 5.91 + 0.7 ) ) * stateRes;
    vec2  d = vec2( ip ) - at;
    d -= stateRes * floor( d / stateRes + 0.5 );
    d = rot2( 6.2831853 * hash11( slot * 1.37 ) ) * d;
    bool arc = abs( d.x ) < 14.0 && abs( d.y ) < 1.5;
    bool behind = abs( d.x ) < 14.0 && d.y < -1.5 && d.y > -6.0;
    bool go = mod( stateFrame, 30.0 ) < 1.0
              && ( clamp( audioOnset, 0.0, 1.0 ) > 0.6 || mod( stateFrame, 300.0 ) < 1.0 );
    if ( go && arc )
        s2 = 1.0;
    if ( go && behind )
        s2 = 2.0;
    bool  firing = abs( s2 - 1.0 ) < 0.5;
    float glow = firing ? 1.0 : c.g * 0.8;
    float reveal = firing ? 1.0 : c.b * 0.992;
    float tail = s2 < 0.5 ? 0.0 : 1.0 - ( s2 - 1.0 ) / max( n - 1.0, 1.0 );
    return vec4( s2, glow, reveal, tail );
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
    float zoom = 0.55 + 0.45 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p + 0.02 * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) ), zoom );
    vec4  c = stLin( cc );
    vec2  uv = cc / stateRes.y * 0.6;
    vec3  photo = imgLod( uv, 1.0 );
    vec3  hot = imgPalette( 0.15 + 0.5 * c.a + 0.03 * audioPhase );
    hot = mix( hot, vec3( luma( hot ) ), -0.4 ); // a little more saturated than the photo
    vec3 col = photo * ( 0.08 + ( 0.55 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) * c.b ); // bared where fronts passed
    col += hot * c.a * c.a * 0.55; // the refractory tail behind each front
    col += mix( hot, vec3( 1.0 ), 0.35 ) * c.g * ( 0.9 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
