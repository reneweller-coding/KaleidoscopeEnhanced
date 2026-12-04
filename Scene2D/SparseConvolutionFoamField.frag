#version 330 core
/*****************************************************************************\
 *                              SparseConvolutionFoamField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPARSE CONVOLUTION FOAM FIELD: sparse convolution: many randomly scattered kernels, each with its own shape; the
 *  photo becomes a foam of discs and rings drawn from a library of kernels.
 *
 *  Three layers of kernels (full discs, rings and dished discs) lie on jittered nets of different sizes; the photo
 *  colours them, and the density follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the density: how many kernels are present
 *    audioAdvance -> the kernels drift (integrated)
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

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
    float S = 0.1 + 0.08 * clamp( sizeP, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.25;
    float dens = 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    for ( int layer = 0; layer < 3; ++layer )
    {
        float fl = float( layer );
        float sc = 1.0 + 0.55 * fl;
        vec2  g = ( p + 0.02 * vec2( sin( 0.03 * audioAdvance + fl ), cos( 0.025 * audioAdvance + fl * 2.0 ) ) * 3.0 )
                      / ( S * sc )
                  + 0.31 * fl;
        vec2  gi = floor( g );
        for ( int dy = -1; dy <= 1; ++dy )
            for ( int dx = -1; dx <= 1; ++dx )
            {
                vec2 cj = gi + vec2( float( dx ), float( dy ) );
                vec2 h = hash22( cj + fl * 3.0 );
                // (each kernel fades in and out over a margin of the density: cut at it, a kernel appeared or went
                // in one frame as the swell passed its number -- the catalogue bench with the event piece,
                // 04.12.2026)
                float vis = smoothstep( h.x - 0.05, h.x + 0.05, dens );
                if ( vis <= 0.0 )
                    continue;
                vec2  pt = cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0;
                float R = 0.3 + 0.3 * h.y;
                vec2  d = g - pt;
                float r = length( d ) / R;
                if ( r > 1.0 )
                    continue;
                vec3 c = imgLod( pt * S * sc * 0.85 + 0.5, 1.2 );
                c = mix( vec3( luma( c ) ), c, 1.35 );
                float kind = floor( hash21( cj + 11.0 + fl ) * 3.0 );
                float shape = kind < 0.5 ? 1.0 : ( kind < 1.5 ? smoothstep( 0.55, 0.8, r ) : 0.45 + 0.8 * r * r );
                float a = ( 1.0 - smoothstep( 0.88, 1.0, r ) ) * 0.75 * vis;
                col = mix( col, c * shape * 1.2 + 0.05, a );
            }
    }
    finish( col );
}
