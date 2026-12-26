#version 330 core
/*****************************************************************************\
 *                              PlexiScratchScatter.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PLEXI SCRATCH SCATTER: scratched acrylic: thousands of fine scratches scatter the light of the photo's bright
 *  places into sheaves of rays at right angles to each scratch; where the scratches run in circles (polishing
 *  marks) wreaths of light lie round the bright spots.
 *
 *  The scratches' density follows the roughness of the music, the glow its swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness  -> the density of the scratches (how much light they scatter)
 *    audioSwell      -> the glow
 *    audioPhase      -> the polishing wreath's centre wanders (integrated)
 *
 *  Knobs: scratchP (the base density), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float scratchP; ///< Scratch knob: the base density, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = 0.05 * sceneTime + 0.4 * audioPhase;
    vec2  c = 0.3 * vec2( sin( t ), cos( 0.8 * t ) );
    float circ = smoothstep( 0.7, 0.2, length( p - c ) );
    float ang = 6.2831853 * fbm( p * 2.5 + 3.0 );
    vec2  cd = p - c;
    // from the free scratches to the circles as directions: a part of an angle jumps where the angle does
    vec2 dir = mix( vec2( cos( ang ), sin( ang ) ), vec2( -cd.y, cd.x ) / ( length( cd ) + 1e-4 ), circ );
    dir /= length( dir ) + 1e-3;
    vec2  nrm = vec2( -dir.y, dir.x );
    float dens = 0.4 + 0.9 * clamp( scratchP, 0.0, 1.0 ) * ( 0.5 + clamp( audioRoughness, 0.0, 1.0 ) );
    float reach = 0.1 + 0.1 * dens;
    vec3  base = imgLod( uv, 0.5 ) * 0.7;
    vec3  acc = vec3( 0.0 );
    float ws = 0.0;
    for ( int i = -7; i <= 7; ++i )
    {
        float s = float( i ) / 7.0;
        float w = 1.0 - abs( s );
        vec3  c2 = imgLod( uv + nrm * s * reach * 0.8, 0.8 + 2.0 * abs( s ) );
        acc += c2 * smoothstep( 0.55, 0.9, luma( c2 ) ) * w;
        ws += w;
    }
    float grain = 0.8 + 0.4 * valueNoise2( p * 300.0 + dir * 5.0 );
    vec3  col = base + acc / ws * ( 0.6 + 1.0 * clamp( audioSwell, 0.0, 1.0 ) ) * dens * grain;
    finish( col );
}
