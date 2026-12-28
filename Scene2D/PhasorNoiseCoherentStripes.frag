#version 330 core
/*****************************************************************************\
 *                              PhasorNoiseCoherentStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHASOR NOISE COHERENT STRIPES: phasor noise: a variant that mixes the phase rather than the amplitude, so that
 *  clean stripes arise that meet in dislocations; the picture shows stripes of the photo that bend cleanly round
 *  defects.
 *
 *  Complex wave packets (oriented by the photo) are added, and the stripes are the phase of their sum, so every
 *  stripe has the same width and meets the others at forks.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness -> the density of the dislocations (how much the kernels' directions scatter)
 *    audioAdvance   -> the phase runs (the stripes glide) (integrated)
 *
 *  Knobs: sizeP (the size of the kernels), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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
    float S = 0.08 + 0.07 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float f0 = 26.0;
    float re = 0.0;
    float im = 0.0;
    float scat = 0.2 + 0.4 * clamp( audioRoughness, 0.0, 1.0 );
    float run = 6.2831853 * ( 0.03 * audioAdvance + 0.04 * sceneTime );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
            for ( int k = 0; k < 2; ++k )
            {
                vec2  cj = gi + vec2( float( dx ), float( dy ) );
                vec2  h = hash22( cj + float( k ) * 7.0 );
                vec2  pt = ( cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0 ) * S;
                vec2  uvq = pt * 0.85 + 0.5;
                float e = 0.05;
                float gx = luma( imgLod( uvq + vec2( e, 0.0 ), 5.2 ) ) - luma( imgLod( uvq - vec2( e, 0.0 ), 5.2 ) );
                float gy = luma( imgLod( uvq + vec2( 0.0, e ), 5.2 ) ) - luma( imgLod( uvq - vec2( 0.0, e ), 5.2 ) );
                // the picture's slope on a slow field of the scene's own: where the picture is even, its slope alone
                // has no direction, and the stripes there swung round from frame to frame
                float own = 6.2831853 * fbm( pt * 0.9 + 0.004 * sceneTime ) + 1.5 * luma( imgLod( uvq, 7.0 ) );
                vec2  dirv = 0.6 * vec2( cos( own ), sin( own ) ) + vec2( gx, gy );
                float th = atan( dirv.y, dirv.x ) + scat * ( h.x - 0.5 );
                vec2  d = p - pt;
                float w = exp( -dot( d, d ) / ( S * S * 1.3 ) );
                float ph = f0 * 6.2831853 * 0.5 * dot( d, vec2( cos( th ), sin( th ) ) ) - run;
                re += w * cos( ph );
                im += w * sin( ph );
            }
    float phase = atan( im, re );
    float st = 0.5 + 0.5 * cos( phase );
    vec3  c = richOf( p * 0.85 + 0.5, 1.6 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    float amp = clamp( length( vec2( re, im ) ) * 1.2, 0.0, 1.0 );
    vec3  col = c * ( 0.2 + 1.1 * smoothstep( 0.3, 0.7, st ) ) * ( 0.55 + 0.45 * amp );
    finish( col * 1.1 );
}
