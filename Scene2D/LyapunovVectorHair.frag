#version 330 core
/*****************************************************************************\
 *                              LyapunovVectorHair.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LYAPUNOV VECTOR HAIR: a chaotic, time-periodic flow seen through its Lyapunov vectors -- at every point the
 *  direction in which nearby fluid is torn apart fastest, over a short look ahead.
 *
 *  Drawn as a field of hair: the photo and a fine fibre texture are combed along those directions, and where the
 *  stretching is strongest (the ridges of the finite-time Lyapunov exponent) the hair is lit.  The flow beats on,
 *  so the whole pelt is stroked back and forth.  A periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the flow's phase (integrated): the hair is combed with the music
 *    audioSwell      -> the look-ahead (longer in loud passages: sharper, more tangled ridges)
 *    audioKick       -> the ridges flash (light)
 *
 *  Knobs: cellsP (the flow's cells on screen), combP (how far the photo is combed), fibreP (the fibres' share),
 *  hueP.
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

uniform float cellsP; ///< Cells knob: the flow's cells on screen, 0..1.
uniform float combP;  ///< Comb knob: how far the photo is combed, 0..1.
uniform float fibreP; ///< Fibre knob: the fibres' share, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The time-periodic cellular flow's velocity.
 *
 * @param x  The point (the period is 2 pi). (in)
 * @param t  The flow's phase. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 flowV( vec2 x, float t )
{
    // psi = sin(x + 0.6 sin t) sin y + 0.4 sin(2x + t) cos(2y - 0.5 t): u = d psi / dy, v = -d psi / dx
    float s1 = x.x + 0.6 * sin( t );
    vec2  u1 = vec2( sin( s1 ) * cos( x.y ), -cos( s1 ) * sin( x.y ) );
    float a2 = 2.0 * x.x + t, b2 = 2.0 * x.y - 0.5 * t;
    vec2  u2 = 0.4 * vec2( -2.0 * sin( a2 ) * sin( b2 ), -2.0 * cos( a2 ) * cos( b2 ) );
    return u1 + u2;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float cells = 1.0 + 1.5 * clamp( cellsP, 0.0, 1.0 );
    vec2  x = p * cells * 6.2831853;
    float t0 = 0.3 * audioPhase + 0.15 * sceneTime;
    float T = 2.0 + 2.5 * clamp( audioSwell, 0.0, 1.0 );
    // three nearby particles, integrated over the look-ahead (midpoint steps)
    float e = 0.01, dt = T / 24.0;
    vec2  a = x, b = x + vec2( e, 0.0 ), c = x + vec2( 0.0, e );
    float t = t0;
    for ( int i = 0; i < 24; ++i )
    {
        vec2 ka = flowV( a, t ), kb = flowV( b, t ), kc = flowV( c, t );
        a += dt * flowV( a + 0.5 * dt * ka, t + 0.5 * dt );
        b += dt * flowV( b + 0.5 * dt * kb, t + 0.5 * dt );
        c += dt * flowV( c + 0.5 * dt * kc, t + 0.5 * dt );
        t += dt;
    }
    mat2 J = mat2( ( b - a ) / e, ( c - a ) / e );
    mat2 C = transpose( J ) * J;
    // the largest eigenvalue and its eigenvector of the symmetric C
    float tr = C[0][0] + C[1][1], det = C[0][0] * C[1][1] - C[0][1] * C[1][0];
    float l1 = 0.5 * tr + sqrt( max( 0.25 * tr * tr - det, 0.0 ) );
    vec2  v = abs( C[1][0] ) > 1e-6 ? normalize( vec2( l1 - C[1][1], C[1][0] ) ) : vec2( 1.0, 0.0 );
    float ftle = log( max( l1, 1.0 ) ) / ( 2.0 * T );
    // the hair: the photo and a fibre texture combed along v
    float comb = 0.004 + 0.012 * clamp( combP, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = vec3( 0.0 );
    float fib = 0.0;
    for ( int i = -4; i <= 4; ++i )
    {
        vec2 o = v * float( i ) * comb;
        photo += imgLod( uv + o, 0.4 );
        fib += hash21( floor( ( p + o / 0.7 ) * resolution.y * 0.5 ) );
    }
    photo /= 9.0;
    fib /= 9.0;
    vec3 tone = imgPalette( 0.3 + 0.4 * ftle + 0.03 * audioPhase );
    vec3 col = photo * ( 0.55 + 0.7 * clamp( ftle * 1.2, 0.0, 1.0 ) )
               * mix( 1.0, 0.5 + fib, 0.3 + 0.5 * clamp( fibreP, 0.0, 1.0 ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.5, 1.1, ftle ) * 0.35 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
