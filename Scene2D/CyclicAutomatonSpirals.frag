#version 330 core
/*****************************************************************************\
 *                              CyclicAutomatonSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CYCLIC AUTOMATON SPIRALS: Griffeath's cyclic cellular automaton -- every cell advances to the next of N states
 *  when enough neighbours already show it.
 *
 *  From random noise, "demons" emerge: crystalline spirals that turn and conquer the field until it is all spiral
 *  cores.  The state is kept as an angle (cosine, sine), so the field is drawn smoothly between the cells; its
 *  phase reads colours from a ring through the photo and lights the wave fronts.  An endless, periodic field: it
 *  continues past the frame edges and mirrors without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> a new section switches to the next classic rule (the field reorganises)
 *    audioSwell      -> the automaton's pace (cells skip steps in quiet music)
 *    audioOnset      -> seeds noise into a patch: new spiral cores (structure)
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the wave fronts flash (light)
 *
 *  Knobs: ruleP (the first rule: demons, cyclic spirals, perfect spirals, squarish spirals, 313, turbulent phase),
 *  scaleP (cell size),
 *  bandP (how sharp the wave bands are), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).

uniform float ruleP;  ///< Rule knob: the first rule: demons, cyclic spirals, perfect spirals, squarish spirals, 313,
                      ///< turbulent phase, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float bandP;  ///< Band knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 480 270 60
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
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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


const float Tau = 6.2831853; ///< Two pi.

/**  One of the classic cyclic rules (Mirek's Cellebration).
 *
 * @param k  The rule, 0..5. (in)
 *
 * @return
 *   Reach, threshold, number of states, and the neighbourhood: Moore (1) or von Neumann (0).
 **/
vec4 ruleOf( int k )
{
    if ( k == 0 )
        return vec4( 1.0, 1.0, 14.0, 0.0 ); // Griffeath's demons
    if ( k == 1 )
        return vec4( 3.0, 5.0, 8.0, 1.0 ); // cyclic spirals
    if ( k == 2 )
        return vec4( 1.0, 3.0, 4.0, 1.0 ); // perfect spirals
    if ( k == 3 )
        return vec4( 2.0, 2.0, 6.0, 0.0 ); // squarish spirals
    if ( k == 4 )
        return vec4( 1.0, 3.0, 3.0, 1.0 ); // 313
    return vec4( 2.0, 5.0, 8.0, 1.0 );     // turbulent phase
}
/**  The rule in force: the knob's, moved on by one with every new section of the music.
 *
 * @return
 *   The rule, 0..5.
 **/
int ruleNow()
{
    int k0 = int( floor( clamp( ruleP, 0.0, 0.999 ) * 6.0 ) );
    return ( k0 + int( max( audioSectionId, 0.0 ) ) ) % 6; // a new section: the next rule
}

/**  A cell's state, read from its angle.
 *
 * @param c  The cell's texel (cosine, sine, freshness). (in)
 * @param n  The number of states. (in)
 *
 * @return
 *   The state, 0..n-1.
 **/
float cellState( vec4 c, float n )
{
    float a = atan( c.g, c.r ) / Tau;
    return mod( floor( fract( a ) * n + 0.5 ), n );
}
/**  A state as a texel: its angle as cosine and sine (so the field filters smoothly), and how fresh it is.
 *
 * @param s      The state, 0..n-1. (in)
 * @param n      The number of states. (in)
 * @param fresh  1 where the cell has just advanced, fading afterwards. (in)
 *
 * @return
 *   The texel.
 **/
vec4 encode( float s, float n, float fresh )
{
    float a = Tau * s / n;
    return vec4( cos( a ), sin( a ), fresh, 1.0 );
}

/**  One step of the automaton for this texel (the state pass): the seed at step 0, then the cyclic rule, the music's
 * pace and the onsets' noise patches.
 *
 * @return
 *   The texel's new state.
 **/
vec4 stateStep()
{
    ivec2 ip = ivec2( gl_FragCoord.xy );
    ivec2 sz = ivec2( stateRes );
    vec4  r = ruleOf( ruleNow() );
    float n = r.z;
    if ( stateFrame < 0.5 )
        return encode( floor( hash21( vec2( ip ) + 17.3 ) * n ), n, 0.0 );
    vec4 c = texelFetch( texState, ip, 0 );
    // pace: in quiet music whole steps are skipped (every cell alike, so the spirals stay coherent)
    // -- evenly, at the pace's share of the steps.  (Skipped at random until 04.12.2026: at 60 steps a second a frame
    // took none, one or two of them, and the picture stood and lurched in turn -- eleven jumps on the bench with the
    // event piece.  And 60 steps a second, not 120: the fronts moved four cells a frame under sharp bands, 75 frames
    // of a blinking tile on the catalogue bench.)
    float pace = 0.45 + 0.55 * clamp( audioSwell, 0.0, 1.0 );
    if ( floor( stateFrame * pace ) == floor( ( stateFrame - 1.0 ) * pace ) )
        return c;
    float s = cellState( c, n );
    float nxt = mod( s + 1.0, n );
    int   reach = int( r.x );
    float cnt = 0.0;
    for ( int dy = -3; dy <= 3; ++dy )
        for ( int dx = -3; dx <= 3; ++dx )
        {
            if ( ( dx == 0 && dy == 0 ) || abs( dx ) > reach || abs( dy ) > reach )
                continue;
            if ( r.w < 0.5 && abs( dx ) + abs( dy ) > reach )
                continue;
            if ( cellState( texelFetch( texState, ( ip + ivec2( dx, dy ) + sz ) % sz, 0 ), n ) == nxt )
                cnt += 1.0;
        }
    bool  move = cnt >= r.y;
    float s2 = move ? nxt : s;
    float fresh = move ? 1.0 : c.b * 0.9;
    // onsets seed noise into a wandering patch: new cores
    vec2 at = vec2( hash11( floor( stateFrame / 40.0 ) * 3.1 ), hash11( floor( stateFrame / 40.0 ) * 7.7 ) )
              * vec2( sz );
    vec2 d = abs( vec2( ip ) - at );
    d = min( d, vec2( sz ) - d );
    if ( mod( stateFrame, 40.0 ) < 1.0 && clamp( audioOnset, 0.0, 1.0 ) > 0.8 && length( d ) < 4.0 + 5.0 * audioOnset )
        s2 = floor( hash21( vec2( ip ) + stateFrame ) * n );
    return encode( s2, n, fresh );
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
    float k = 0.5 + 0.8 * clamp( scaleP, 0.0, 1.0 ); // how much of the field the screen shows
    vec2  uv = p * vec2( resolution.y / resolution.x, 1.0 ) * k + 0.5;
    vec4  c = texture( texState, uv );
    float ph = fract( atan( c.g, c.r ) / Tau );
    float mag = length( c.rg ); // < 1 where cells of different states blend
    // the phase as light bands (a wave front is the bright edge of each band) and a ring through the photo
    float sharp = 1.5 + 3.0 * clamp( bandP, 0.0, 1.0 ); // (up to 7.5 until 04.12.2026)
    float band = pow( 0.5 + 0.5 * cos( Tau * ph ), sharp );
    vec3  base = imgPalette( ph * 0.5 + 0.02 * audioPhase );
    vec3  under = imgLod( uv * 1.4 + 0.08 * vec2( cos( Tau * ph ), sin( Tau * ph ) ), 1.5 );
    vec3  col = mix( under, base, 0.45 ) * ( 0.25 + 1.1 * band ) * ( 0.6 + 0.4 * smoothstep( 0.2, 0.9, mag ) );
    col += base * c.b * band * ( 0.5 + 0.2 * clamp( audioKick, 0.0, 1.0 ) ); // (0.2 + 0.6 until 04.12.2026)
    finish( col );
}
