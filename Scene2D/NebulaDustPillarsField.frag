#version 330 core
/*****************************************************************************\
 *                              NebulaDustPillarsField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEBULA DUST PILLARS FIELD: dust pillars in a glowing nebula, an endless field of them -- dark columns of dust
 *  and gas standing against the light, sculpted by the wind of hot stars: their tops facing the wind glow with a
 *  bright rim where the light eats them away, wisps stream off them downwind, and the gas between shines.
 *
 *  The wind keeps blowing, the pillars slowly erode and drift; the photo colours the glowing gas.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the stellar wind blows (integrated: the music's drive)
 *    audioSwell      -> the rims glow brighter
 *    audioKick       -> stars in the gas twinkle (light)
 *
 *  Knobs: pillarsP (how many pillars), windP (how hard the wind sculpts), photoP (photo share), hueP.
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

uniform float pillarsP; ///< Pillars knob: how many pillars, 0..1.
uniform float windP;    ///< Wind knob: how hard the wind sculpts, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The dust's density: ridged noise stretched into columns, warped downwind.
 *
 * @param x     The point. (in)
 * @param t     The wind's time. (in)
 * @param n     The pillars' frequency. (in)
 * @param wind  How hard the wind sculpts. (in)
 *
 * @return
 *   The density.
 **/
float dust( vec2 x, float t, float n, float wind )
{
    vec2 q = x + vec2( 0.0, -0.06 * t );
    q.x += wind * 0.15 * ( fbm( q * vec2( 1.5, 0.8 ) + vec2( 0.0, 0.3 * t ) ) - 0.5 ) * ( 0.5 + q.y );
    float col = 1.0 - abs( 2.0 * valueNoise2( vec2( q.x * n, 0.3 * q.y * n ) ) - 1.0 ); // columns
    float body = smoothstep( 0.55, 0.9, col ) * smoothstep( 0.65, -0.2, q.y + 0.25 * fbm( q * 2.0 ) );
    return body * ( 0.5 + 0.8 * fbm( q * 9.0 + vec2( 0.0, t * 0.2 ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 4.0 + 4.0 * clamp( pillarsP, 0.0, 1.0 );
    float wind = 0.5 + 1.2 * clamp( windP, 0.0, 1.0 );
    float t = 0.4 * sceneTime + 1.5 * audioAdvance;
    vec2  x = p + vec2( 0.01 * t, 0.0 );
    float d = dust( x, t, n, wind );
    float d_up = dust( x + vec2( 0.0, 0.006 ), t, n, wind ); // the wind comes from above: the rim faces it
    float rim = clamp( ( d - d_up ) * 10.0, 0.0, 1.0 ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  photo = imgLod( p * 0.45 + vec2( 0.5, 0.55 ), 2.5 );
    vec3  tone = imgPalette( 0.6 + 0.03 * audioPhase );
    vec3  gas = mix( tone * 1.3, photo * 1.6, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                * ( 0.45 + 0.6 * fbm( p * 3.0 + vec2( 0.05 * t, 0.0 ) ) );
    vec3  col = gas * ( 1.0 - 0.9 * smoothstep( 0.1, 0.6, d ) );
    col += mix( gas, vec3( 1.0, 0.9, 0.8 ), 0.5 ) * rim * 0.9;
    // stars: round, jittered, twinkling
    vec2  sc = floor( p * 60.0 );
    vec2  sh = hash22( sc );
    float star = smoothstep( 0.08, 0.0, length( fract( p * 60.0 ) - 0.5 - 0.35 * ( sh - 0.5 ) ) ) * step( 0.93, sh.x )
                 * ( 1.0 - smoothstep( 0.1, 0.4, d ) );
    col += star * ( 0.5 + 0.7 * clamp( audioKick, 0.0, 1.0 ) * sh.y );
    finish( col );
}
