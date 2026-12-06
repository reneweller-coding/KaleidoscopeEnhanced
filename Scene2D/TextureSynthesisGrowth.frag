#version 330 core
/*****************************************************************************\
 *                              TextureSynthesisGrowth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SYNTHESIS GROWTH: new, never-seen surfaces grown from the photo's own patterns -- by-example noise: on a
 *  triangle lattice every corner takes the photo from a random place, and the three patches meeting in each
 *  triangle are blended so that their variance is kept, so the result has the photo's grain and colour but none of
 *  its places.
 *
 *  The synthesis spreads outward from the middle over the plain photo when the scene begins, then the lattice keeps
 *  sliding, new patches welling up all the time; the patch size changes with the harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the lattice slides: new patches well up (integrated: the music's drive)
 *    audioHarmAdvance -> each change of harmony changes the patch size (crossfaded)
 *
 *  Knobs: patchP (the base patch size), mixP (how far the patches overlap), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float patchP; ///< Patch knob: the base patch size, 0..1.
uniform float mixP;   ///< Mix knob: how far the patches overlap, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  By-example noise: the photo re-assembled on a triangle lattice from patches at random places.
 *
 * @param x      The point in lattice units. (in)
 * @param pz     The patches' size in the photo. (in)
 * @param seed   The lattice's seed. (in)
 * @param sharp  How sharply the patches meet (higher: less overlap). (in)
 *
 * @return
 *   The synthesised colour.
 **/
vec3 synth( vec2 x, float pz, float seed, float sharp )
{
    vec2 sk = vec2( x.x - x.y * 0.57735, x.y * 1.1547 ); // skew onto the triangle lattice
    vec2 b = floor( sk ), f = fract( sk );
    vec2 v0, v1, v2;
    vec3 w;
    if ( f.x + f.y < 1.0 )
    {
        v0 = b;
        v1 = b + vec2( 1.0, 0.0 );
        v2 = b + vec2( 0.0, 1.0 );
        w = vec3( 1.0 - f.x - f.y, f.x, f.y );
    }
    else
    {
        v0 = b + vec2( 1.0, 1.0 );
        v1 = b + vec2( 0.0, 1.0 );
        v2 = b + vec2( 1.0, 0.0 );
        w = vec3( f.x + f.y - 1.0, 1.0 - f.x, 1.0 - f.y );
    }
    w = pow( w, vec3( sharp ) );
    w /= dot( w, vec3( 1.0 ) );
    vec3 mean = imgLod( vec2( 0.5 ), 9.0 );
    vec3 acc = vec3( 0.0 );
    for ( int i = 0; i < 3; ++i )
    {
        vec2  v = i == 0 ? v0 : ( i == 1 ? v1 : v2 );
        vec2  off = hash22( v + seed * 17.0 );
        float ang = 6.2831853 * hash21( v + seed * 5.0 + 0.5 );
        vec2  uv = off * 0.7 + 0.15 + rot2( ang ) * ( x - v ) * pz;
        acc += ( imgLod( uv, 0.4 ) - mean ) * ( i == 0 ? w.x : ( i == 1 ? w.y : w.z ) );
    }
    return mean + acc / sqrt( dot( w, w ) ); // keeps the variance where the patches blend
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = max( audioHarmAdvance, 0.0 );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    // the next step through an integer: as (floor(h) + 1.0) * 1.7 + 0.3 it is not the number the step has once it
    // is there (the sum is folded, the hash is chaotic), and the patches changed their scale as the cross-fade ended
    // (Tools/check_next_step.py, 02.12.2026)
    float h0 = floor( h ), h1 = float( int( h0 ) + 1 );
    float s_a = 2.5 + 1.5 * hash11( h0 * 1.7 + 0.3 ) + 2.0 * clamp( patchP, 0.0, 1.0 );
    float s_b = 2.5 + 1.5 * hash11( h1 * 1.7 + 0.3 ) + 2.0 * clamp( patchP, 0.0, 1.0 );
    float sharp = 1.0 + 4.0 * ( 1.0 - clamp( mixP, 0.0, 1.0 ) );
    vec2  slide = vec2( 0.04 * sceneTime + 0.15 * audioAdvance, 0.017 * sceneTime );
    vec3  c_a = synth( p * s_a + slide, 0.11, h0, sharp );
    vec3  c_b = g > 0.001 ? synth( p * s_b + slide, 0.11, h1, sharp ) : c_a;
    vec3  syn = mix( c_a, c_b, g );
    // the synthesis grows outward from the middle over the plain photo as the scene begins
    vec3  photo = imgLod( p * 0.5 + 0.5, 0.0 );
    float front = 0.1 + 0.12 * sceneTime;
    float grown = smoothstep( front, front - 0.25, length( p ) + 0.15 * fbm( p * 3.0 ) );
    vec3  col = mix( photo, syn, grown * ( 1.0 - 0.3 * clamp( photoP, 0.0, 1.0 ) ) );
    finish( max( col, 0.0 ) * 1.05 );
}
