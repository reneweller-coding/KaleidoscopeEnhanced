#version 330 core
/*****************************************************************************\
 *                              PhytoplanktonSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHYTOPLANKTON SPIRALS: plankton blooms in ocean eddies seen from a satellite, without a coast, without end --
 *  the green and turquoise bloom drawn out by a field of drifting eddies into filaments, spirals and fronts, the
 *  dark open water between them.
 *
 *  The eddies wander and the bloom is wound into ever finer curls; it renews itself in two phases that take over
 *  from each other unseen.  The photo tints the water and the bloom.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the eddies' strengths swing (integrated)
 *    sceneAdvance    -> the bloom is wound on and the eddies wander: the music carries both (integrated)
 *    audioKick       -> the densest filaments glint (light)
 *
 *  Knobs: eddiesP (how many eddies), windP (how far the bloom is wound), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float eddiesP; ///< Eddies knob: how many eddies, 0..1.
uniform float windP;   ///< Wind knob: how far the bloom is wound, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The eddies' flow: drifting vortices of both senses over a slow shear.
 *
 * @param x    The point. (in)
 * @param n    How many eddies. (in)
 * @param rot  Their turning. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 eddyFlow( vec2 x, float n, float rot )
{
    vec2 u = vec2( 0.05 * sin( 3.0 * x.y ), 0.0 );
    for ( int i = 0; i < 9; ++i )
    {
        float fi = float( i );
        if ( fi >= n )
            break;
        vec2  c = vec2( 0.85 * sin( 0.012 * sceneTime + 0.35 * sceneAdvance + 2.3 * fi ),
                        0.45 * cos( 0.01 * sceneTime + 0.3 * sceneAdvance + 1.9 * fi ) );
        vec2  d = x - c;
        float r2 = dot( d, d ) + 0.01;
        float g = ( mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.03 + 0.01 * sin( rot + fi ) );
        u += g * vec2( -d.y, d.x ) / r2 * exp( -r2 / 0.08 );
    }
    return u;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = floor( 4.0 + 5.0 * clamp( eddiesP, 0.0, 1.0 ) );
    float rot = 0.3 * audioPhase;
    float span = 6.0 + 10.0 * clamp( windP, 0.0, 1.0 );
    float T = 0.03 * sceneTime + 0.6 * sceneAdvance;
    float bloom = 0.0;
    vec2  tint = vec2( 0.0 );
    for ( int ph = 0; ph < 2; ++ph )
    {
        float f = fract( T + 0.5 * float( ph ) );
        float w = 1.0 - abs( 2.0 * f - 1.0 );
        vec2  x = p;
        for ( int s = 0; s < 16; ++s )
            x -= eddyFlow( x, n, rot ) * f * span / 16.0;
        float b = smoothstep( 0.35, 0.75, fbm( x * 3.0 + float( ph ) * 5.3 ) );
        bloom += w * b;
        tint += w * x;
    }
    vec3 photo = imgLod( tint * 0.5 + 0.5, 2.0 );
    vec3 water = mix( vec3( 0.02, 0.06, 0.1 ), photo * 0.25, 0.5 );
    vec3 green = mix( vec3( 0.15, 0.55, 0.4 ), vec3( 0.3, 0.75, 0.65 ), photo.g ) * 0.9;
    vec3 tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3 algae = mix( green, photo * 1.5, 0.25 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                 * mix( vec3( 1.0 ), tone * 1.4, 0.25 );
    vec3 col = mix( water, algae, bloom );
    col += algae * smoothstep( 0.85, 1.0, bloom ) * 0.3 * clamp( audioKick, 0.0, 1.0 );
    finish( col * 1.1 );
}
