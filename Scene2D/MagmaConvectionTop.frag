#version 330 core
/*****************************************************************************\
 *                              MagmaConvectionTop.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAGMA CONVECTION TOP: a magma chamber seen from above -- a crust broken into plates by the convection beneath,
 *  each plate a cooling slab drifting away from the hot upwellings, glowing cracks where the plates pull apart and
 *  fresh melt wells up, darker crust toward the plates' cold middles.
 *
 *  The plates jostle, the cracks open and seal; the bass drives the convection, so heavy passages stir the crust
 *  faster.  The photo tints the glowing melt.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass       -> the convection's speed (integrated on the state pass: the plates never jump)
 *    audioSwell      -> the melt glows hotter
 *    audioKick       -> the cracks flare (light)
 *
 *  Knobs: platesP (how many plates), crackP (the cracks' width), photoP (photo share), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float platesP; ///< Plates knob: how many plates, 0..1.
uniform float crackP;  ///< Crack knob: the cracks' width, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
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


/**  The state pass: the convection's clock, advancing faster with the bass.
 *
 * @return
 *   The clock (r), 0, 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    float c = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( c + ( 0.2 + 1.0 * clamp( audioBass, 0.0, 1.0 ) ) / 60.0, 0.0, 0.0, 1.0 );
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
    float clock = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    float sz = 0.16 - 0.07 * clamp( platesP, 0.0, 1.0 );
    vec2  x = p / sz;
    // the plates: Worley cells whose centres drift outward from slow upwellings (a warp that moves with the clock)
    vec2  warp = vec2( fbm( x * 0.35 + vec2( 0.1 * clock, 0.0 ) ), fbm( x * 0.35 + vec2( 3.7, -0.08 * clock ) ) ) - 0.5;
    vec2  q = x + warp * 1.2;
    vec2  c = floor( q );
    float d1 = 1e9, d2 = 1e9;
    vec2  best = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = c + vec2( float( i ), float( j ) );
            vec2  h = hash22( cc );
            vec2  o = 0.5 + 0.35 * vec2( sin( clock * 0.5 + 6.2831853 * h.x ), cos( clock * 0.4 + 6.2831853 * h.y ) );
            float d = length( q - cc - o );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best = cc;
            }
            else if ( d < d2 )
                d2 = d;
        }
    float crack = d2 - d1;
    float cw = 0.05 + 0.12 * clamp( crackP, 0.0, 1.0 );
    float melt = smoothstep( cw, 0.0, crack );
    float heat = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  photo = imgLod( p * 0.5 + 0.5, 2.5 );
    vec3  glow = mix( vec3( 1.0, 0.45, 0.1 ), photo * 1.6, 0.25 + 0.4 * clamp( photoP, 0.0, 1.0 ) ) * heat;
    // the crust: cooler (darker) toward the plate's middle, with a cracked skin
    float cool = smoothstep( 0.0, 0.5, d2 - d1 ) * ( 0.6 + 0.4 * smoothstep( 0.6, 0.0, d1 ) );
    vec3  tone = imgPalette( hash21( best ) * 0.3 + 0.03 * audioPhase );
    vec3  crust = mix( vec3( 0.08, 0.05, 0.04 ), tone * 0.35, 0.4 ) * ( 0.6 + 0.6 * fbm( q * 4.0 + best ) );
    crust += glow * 0.25 * ( 1.0 - cool ) * ( 0.6 + 0.4 * fbm( q * 8.0 ) );
    vec3 col = mix( crust, glow * ( 1.0 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ), melt );
    finish( col );
}
