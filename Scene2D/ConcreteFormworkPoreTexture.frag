#version 330 core
/*****************************************************************************\
 *                              ConcreteFormworkPoreTexture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONCRETE FORMWORK PORE TEXTURE: exposed concrete: pores, formwork joints and clouds in the cement; the photo
 *  sets the tones of the clouds, and the raking light wanders.
 *
 *  A grid of panels with tie holes and thin joints, a cloudy tone, small round pores that are dark and have a lit
 *  lower edge, all lit by a low sun that moves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the raking light moves (integrated)
 *    audioSpread  -> the pore density (smoothed)
 *
 *  Knobs: sizeP (the size of the panels), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float P = 0.35 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    vec2  gp = p / P;
    vec2  pi = floor( gp );
    vec2  pf = fract( gp );
    float joint = 1.0 - smoothstep( 0.0, 0.012, min( min( pf.x, 1.0 - pf.x ), min( pf.y, 1.0 - pf.y ) ) );
    float tie = 1.0 - smoothstep( 0.015, 0.03, length( vec2( abs( pf.x - 0.5 ) - 0.3, abs( pf.y - 0.5 ) - 0.3 ) ) );
    float cloud = fbm( p * 2.5 + vec2( 3.0, 1.0 ) ) * 0.6 + fbm( p * 7.0 ) * 0.4;
    vec3  c = imgLod( p * 0.85 + 0.5, 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.1 );
    vec3  conc = mix( vec3( 0.55, 0.55, 0.53 ), c * 1.1, 0.35 ) * ( 0.7 + 0.5 * cloud );
    float la = 0.02 * audioAdvance + 0.04 * sceneTime;
    vec2  ld = vec2( cos( la ), sin( la ) );
    float dens = 0.2 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float pores = 0.0;
    float lit = 0.0;
    for ( int layer = 0; layer < 2; ++layer )
    {
        float fl = float( layer );
        float S = 0.012 * ( 1.0 + 0.8 * fl );
        vec2  g = p / S + 0.3 * fl;
        vec2  gi = floor( g );
        vec2  f = fract( g ) - 0.5;
        float h = hash21( gi + fl * 3.0 );
        vec2  jit = ( hash22( gi + 5.0 ) - 0.5 ) * 0.4;
        float r = 0.15 + 0.2 * hash21( gi + 9.0 );
        float d = length( f - jit );
        float on = step( h, dens * 0.5 );
        float hole = ( 1.0 - smoothstep( r * 0.8, r, d ) ) * on;
        float rim = on * smoothstep( r * 0.7, r, d ) * ( 1.0 - smoothstep( r, r * 1.35, d ) );
        pores = max( pores, hole );
        lit += rim * ( 0.5 + 0.5 * dot( normalize( f - jit + 1e-4 ), -ld ) );
    }
    vec3 col = conc * ( 1.0 - 0.7 * pores ) + vec3( 1.0 ) * lit * 0.12;
    col *= 1.0 - 0.45 * joint - 0.4 * tie;
    finish( col * 1.1 );
}
