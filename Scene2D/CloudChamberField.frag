#version 330 core
/*****************************************************************************\
 *                              CloudChamberField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLOUD CHAMBER FIELD: a cloud chamber as an endless field -- every onset in the music sends a particle through
 *  the supersaturated vapour, and along its path a trail of round droplets condenses: straight for the heavy ones,
 *  curling in the magnetic field for the light ones, spiralling in tight for the slowest.
 *
 *  The trails drift and spread as the droplets diffuse, fade into mist and are gone; new ones keep crossing.  The
 *  tracks are kept on the state pass; the photo colours them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> each onset sends a particle through (on the state pass); its strength sets its kind
 *    audioSwell      -> the mist thickens
 *    audioKick       -> the freshest droplets flash (light)
 *
 *  Knobs: curlP (how strongly the field curls the light tracks), dropletP (the droplets' density), photoP (photo
 *  share), hueP.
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

uniform float curlP;    ///< Curl knob: how strongly the field curls the light tracks, 0..1.
uniform float dropletP; ///< Droplet knob: the droplets' density, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 33 2 30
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  The state pass: column 32 detects onsets (at most five a second) and counts them; column j, when its turn comes,
 * takes a new track: its start and heading (row 0), its birth, curvature and charge (row 1).
 *
 * @return
 *   Row 0: start (rg), heading (b); row 1: birth (r), curvature (g); column 32: the count (r), the last onset (g).
 **/
vec4 stateStep()
{
    ivec2 ip = ivec2( gl_FragCoord.xy );
    float now = stateFrame / 30.0;
    vec4  ctl = texelFetch( texState, ivec2( 32, 0 ), 0 );
    bool  onset = clamp( audioOnset, 0.0, 1.0 ) > 0.4 && now - ctl.g > 0.2;
    if ( stateFrame < 0.5 )
    {
        if ( ip.x == 32 )
            return vec4( 0.0, -1.0, 0.0, 1.0 );
        return ip.y == 0 ? vec4( ( stRand( 0 ) - 0.5 ) * vec2( 1.8, 1.0 ), 6.2831853 * stRand( 1 ), 1.0 )
                         : vec4( -100.0, 0.0, 0.0, 1.0 );
    }
    if ( ip.x == 32 )
        return ip.y == 0 ? ( onset ? vec4( ctl.r + 1.0, now, 0.0, 1.0 ) : ctl ) : vec4( 0.0 );
    vec4 me = texelFetch( texState, ip, 0 );
    if ( onset && ip.x == int( mod( ctl.r + 1.0, 32.0 ) ) )
    {
        if ( ip.y == 0 )
        {
            // tracks enter from the frame's edge region, aimed across it
            float a = 6.2831853 * stRand( 0 );
            vec2  start = -0.95 * vec2( cos( a ), sin( a ) ) * vec2( 0.9, 0.55 )
                          + 0.2 * ( vec2( stRand( 1 ), stRand( 2 ) ) - 0.5 );
            return vec4( start, a + 0.6 * ( stRand( 3 ) - 0.5 ), 1.0 );
        }
        float kind = stRand( 4 );
        float curv = kind < 0.4 ? 0.0 : ( kind < 0.8 ? 2.0 + 4.0 * stRand( 5 ) : 9.0 + 8.0 * stRand( 5 ) );
        return vec4( now, curv * ( stRand( 6 ) < 0.5 ? 1.0 : -1.0 ), clamp( audioOnset, 0.0, 1.0 ), 1.0 );
    }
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
    float curl_k = 0.4 + 0.9 * clamp( curlP, 0.0, 1.0 );
    float sp = 0.012 - 0.004 * clamp( dropletP, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.5 + 0.03 * audioPhase );
    float mist = fbm( p * 2.5 + vec2( 0.03 * sceneTime, 0.0 ) );
    vec3  col = imgLod( p * 0.4 + 0.5, 4.0 ) * 0.12 + tone * mist * ( 0.05 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) );
    for ( int j = 0; j < 32; ++j )
    {
        vec4  a = texelFetch( texState, ivec2( j, 0 ), 0 ), b = texelFetch( texState, ivec2( j, 1 ), 0 );
        float age = now - b.r;
        if ( age < 0.0 || age > 7.0 )
            continue;
        // the track: a circle arc (or a line) from its start along its heading; the drift carries it as it ages
        vec2  st = a.xy + vec2( 0.01, 0.006 ) * age;
        vec2  dir = vec2( cos( a.z ), sin( a.z ) );
        float k = b.g * curl_k;
        vec2  d = p - st;
        float s, n;
        if ( abs( k ) < 0.01 )
        {
            s = dot( d, dir );
            n = dot( d, vec2( -dir.y, dir.x ) );
        }
        else
        {
            vec2  c = st + vec2( -dir.y, dir.x ) / k; // the circle's centre
            vec2  rv = p - c;
            float R = 1.0 / abs( k );
            n = length( rv ) - R;
            float a0 = atan( st.y - c.y, st.x - c.x ), a1 = atan( rv.y, rv.x );
            float da = mod( ( a1 - a0 ) * sign( k ) + 6.2831853, 6.2831853 );
            s = da * R;
            // the slow ones spiral in: the arc's radius shrinks along it (a gentle approximation)
            n += 0.15 * s * s * abs( k ) * 0.02;
        }
        float len = 1.0 + 1.5 * b.b;
        float grown = smoothstep( 0.0, 0.25, age ) * len; // the trail condenses within a moment
        if ( s < 0.0 || s > grown )
            continue;
        float spread = 0.004 + 0.01 * age; // the droplets diffuse
        if ( abs( n ) > spread * 3.0 + sp )
            continue;
        // droplets: jittered along the track, scattered across it by the spread
        float cell = floor( s / sp );
        for ( int q = -1; q <= 1; ++q )
        {
            float cc = cell + float( q );
            vec2  h = hash22( vec2( cc, float( j ) + floor( b.r * 7.0 ) ) );
            float sd = ( cc + h.x ) * sp;
            float nd = ( h.y - 0.5 ) * 2.0 * spread;
            float dist = length( vec2( s - sd, n - nd ) );
            float r = sp * 0.5;
            float dr = smoothstep( r, r * 0.4, dist ) * exp( -age / 3.0 );
            if ( dr > 0.001 )
            {
                vec3 photo = imgLod( st * 0.5 + 0.5, 1.5 );
                vec3 cd = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                          * ( 1.0 + 0.7 * clamp( audioKick, 0.0, 1.0 ) * exp( -age * 2.0 ) );
                col = mix( col, cd, dr );
            }
        }
    }
    finish( col * 1.5 );
}
