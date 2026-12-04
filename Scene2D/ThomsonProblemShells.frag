#version 330 core
/*****************************************************************************\
 *                              ThomsonProblemShells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THOMSON PROBLEM SHELLS: charges on spheres seeking their balance -- Thomson's problem: N equal charges on a
 *  sphere push each other apart until they settle into the arrangement of least energy, which for most N is a
 *  puzzle of fives and sixes.
 *
 *  Four nested shells, each with its own charges, relax on the state pass; when the chord grows richer more charges
 *  arrive (fading in) and the shells reorganise, when it thins some fade out.  The shells turn slowly; the charges
 *  are glowing beads, the photo colours them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma     -> the number of charges follows how many notes the chord holds
 *    audioPhase      -> the shells turn: the music carries most of the turn (integrated)
 *    audioSwell      -> the shells widen (slow)
 *    audioKick       -> the charges and their glow flash (light)
 *
 *  Knobs: countP (the base count), beadP (the beads' size), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).

uniform float countP; ///< Count knob: the base count, 0..1.
uniform float beadP;  ///< Bead knob: the beads' size, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 48 4 60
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
/**  How many charges a shell should hold now: more for a richer chord.
 *
 * @param s  The shell. (in)
 *
 * @return
 *   The count, 4..48.
 **/
float countFor( int s )
{
    float notes = 0.0;
    for ( int i = 0; i < 12; ++i )
        notes += smoothstep( 0.35, 0.6, audioChroma[i] );
    float base = 12.0 + 16.0 * clamp( countP, 0.0, 1.0 );
    return clamp( base * ( 0.6 + 0.25 * float( s ) ) + 3.0 * notes, 4.0, 48.0 );
}

/**  One relaxation step of a charge on its shell (the state pass): the repulsion of the shell's present charges, kept
 * on the sphere; its presence fades toward whether it is counted.
 *
 * @return
 *   The charge's place on the unit sphere (xyz) and its presence (w).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        vec2  h = vec2( stRand( 0 ), stRand( 1 ) );
        float z = 2.0 * h.x - 1.0, ph = 6.2831853 * h.y, rr = sqrt( 1.0 - z * z );
        return vec4( rr * cos( ph ), rr * sin( ph ), z, 0.0 );
    }
    vec4  me = stAt( ip );
    float N = countFor( ip.y );
    vec3  f = vec3( 0.0 );
    for ( int j = 0; j < 48; ++j )
    {
        if ( j == ip.x )
            continue;
        vec4  o = texelFetch( texState, ivec2( j, ip.y ), 0 );
        vec3  d = me.xyz - o.xyz;
        float l2 = max( dot( d, d ), 1e-4 );
        f += d / ( l2 * sqrt( l2 ) ) * o.w; // only the present charges push
    }
    vec3 x = me.xyz + 0.004 * ( f - dot( f, me.xyz ) * me.xyz );
    x = normalize( x + 0.0005 * ( vec3( stRand( 2 ), stRand( 3 ), stRand( 4 ) ) - 0.5 ) );
    float target = float( ip.x ) < N ? 1.0 : 0.0;
    float w = mix( me.w, target, 0.02 );
    return vec4( x, w );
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
    float rb = 0.013 + 0.008 * clamp( beadP, 0.0, 1.0 );
    float a = 0.25 * audioPhase + 0.025 * sceneTime;
    mat3  R = mat3( cos( a ), 0.0, sin( a ), 0.0, 1.0, 0.0, -sin( a ), 0.0, cos( a ) );
    float b = 0.4 * sin( 0.03 * sceneTime );
    mat3  T = mat3( 1.0, 0.0, 0.0, 0.0, cos( b ), -sin( b ), 0.0, sin( b ), cos( b ) );
    vec3  tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    float glow = 0.0, best_z = -1e9;
    for ( int s = 0; s < 4; ++s )
    {
        float rad = ( 0.1 + 0.115 * float( s ) ) * ( 0.85 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) );
        // the shell itself, a faint sphere outline
        float ring = abs( length( p ) - rad );
        col += tone * 0.05 * exp( -ring * ring / 0.00002 );
        for ( int i = 0; i < 48; ++i )
        {
            vec4 q = texelFetch( texState, ivec2( i, s ), 0 );
            if ( q.w < 0.01 )
                continue;
            vec3  w = T * ( R * q.xyz ) * rad;
            float front = 0.45 + 0.55 * smoothstep( -0.2, 0.3, w.z / rad );
            float d = length( p - w.xy );
            float r = rb * ( 0.8 + 0.4 * w.z / rad ) * q.w;
            float core = smoothstep( r, r * 0.4, d );
            glow += exp( -d * d / ( r * r * 6.0 ) ) * 0.15 * q.w * front;
            if ( core > 0.001 && w.z > best_z )
            { // the nearest bead in front
                best_z = w.z;
                vec3 photo = imgLod( q.xy * 0.4 + 0.5, 1.0 );
                vec3 cb = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * front
                          * ( 1.0 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cb, core );
            }
        }
    }
    col += tone * glow * ( 1.5 + 1.2 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col * 1.3 );
}
