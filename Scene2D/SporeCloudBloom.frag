#version 330 core
/*****************************************************************************\
 *                              SporeCloudBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPORE CLOUD BLOOM: puffs of fungal spores spreading as clouds of round motes -- every puff bursts from a point
 *  and swells outward, its motes carried apart by the air's eddies into curling plumes, thinning as they go, until
 *  the frame is full of drifting dust; the next puffs keep coming, harder and more of them when the music drops.
 *
 *  The puffs are kept on the state pass; every mote wears the photo's colour from where its puff began.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioDrop       -> a drop releases a burst of puffs (on the state pass)
 *    audioSwell      -> the puffs come more often
 *    audioKick       -> the youngest motes flash (light)
 *
 *  Knobs: motesP (how many motes), spreadP (how fast the puffs swell), photoP (photo share), hueP.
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
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float motesP;  ///< Motes knob: how many motes, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 17 1 30
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
/**  The state pass: texel 16 times the puffs (a new one every few seconds, at once on a drop) and counts them; texel
 * j, when its turn comes, takes the new puff's place and birth.
 *
 * @return
 *   Texel 16: the count (r), the time of the last puff (g); texel j: the place (rg), the birth (b).
 **/
vec4 stateStep()
{
    int   i = int( gl_FragCoord.x );
    float now = stateFrame / 30.0;
    vec4  ctl = texelFetch( texState, ivec2( 16, 0 ), 0 );
    float interval = mix( 4.0, 1.2, clamp( audioSwell, 0.0, 1.0 ) );
    bool  drop = clamp( audioDrop, 0.0, 1.0 ) > 0.5 && now - ctl.g > 0.4;
    bool  puff = drop || now - ctl.g > interval;
    if ( stateFrame < 0.5 )
    {
        if ( i == 16 )
            return vec4( 0.0, 0.0, 0.0, 1.0 );
        return vec4( ( stRand( 0 ) - 0.5 ) * vec2( 1.6, 0.9 ), -1.5 * float( 16 - i ), 1.0 );
    }
    if ( i == 16 )
        return puff ? vec4( ctl.r + 1.0, now, 0.0, 1.0 ) : ctl;
    vec4 me = texelFetch( texState, ivec2( i, 0 ), 0 );
    if ( puff && i == int( mod( ctl.r + 1.0, 16.0 ) ) )
        return vec4( ( stRand( 0 ) - 0.5 ) * vec2( 1.6, 0.9 ), now, 1.0 );
    return me;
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
    float now = ( stateFrame + stateFrac ) / 30.0;
    float sp = 0.024 - 0.01 * clamp( motesP, 0.0, 1.0 );
    float v = 0.06 + 0.08 * clamp( spreadP, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.35 + 0.5, 4.5 ) * 0.15 + tone * 0.04;
    for ( int k = 0; k < 16; ++k )
    {
        vec4  s = texelFetch( texState, ivec2( k, 0 ), 0 );
        float age = now - s.b;
        if ( age < 0.0 || age > 24.0 )
            continue;
        float grow = 1.0 + v * age * 8.0 * ( 1.0 - exp( -age * 0.5 ) ); // the puff's swelling
        float R = 0.05 * grow;
        vec2  d = p - s.xy;
        if ( dot( d, d ) > R * R * 2.6 )
            continue;
        // the eddies: a curling warp that grows with the puff's age
        vec2  wv = vec2( valueNoise2( d * 6.0 / grow + float( k ) * 3.1 + vec2( 0.0, 0.2 * age ) ),
                         valueNoise2( d * 6.0 / grow + float( k ) * 7.7 - vec2( 0.2 * age, 0.0 ) ) )
                   - 0.5;
        vec2  q = d / grow + wv * 0.04 * min( age, 6.0 ) / grow; // back to where the mote began, in the puff's frame
        float s0 = sp * 0.22;                                    // the motes' spacing where the puff began (fixed)
        vec2  cell = floor( q / s0 );
        float fade = exp( -age / 9.0 ) * smoothstep( 0.0, 0.3, age );
        for ( int jj = -1; jj <= 1; ++jj )
            for ( int ii = -1; ii <= 1; ++ii )
            {
                vec2  cc = cell + vec2( float( ii ), float( jj ) );
                vec2  hh = hash22( cc + float( k ) * 13.0 );
                vec2  c0 = ( cc + 0.5 + 0.7 * ( hh - 0.5 ) ) * s0; // where the mote began (puff frame)
                float rc = length( c0 ) * grow / R;
                float in_puff = smoothstep( 1.3, 0.6, rc ) * smoothstep( hh.x - 0.1, hh.x + 0.1, 0.9 - 0.3 * rc );
                if ( in_puff < 0.001 )
                    continue;
                float dd = length( q - c0 ) * grow; // measured back on screen
                float rad = sp * 0.3;
                float m = smoothstep( rad, rad * 0.4, dd ) * in_puff * fade;
                if ( m > 0.001 )
                {
                    vec3 photo = imgLod( s.xy * 0.55 + 0.5 + c0 * 0.4, 1.0 );
                    vec3 cm = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                              * ( 1.0 + 0.6 * clamp( audioKick, 0.0, 1.0 ) * exp( -age ) );
                    col = mix( col, cm, m );
                }
            }
    }
    finish( col * 1.15 );
}
