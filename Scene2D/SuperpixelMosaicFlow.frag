#version 330 core
/*****************************************************************************\
 *                              SuperpixelMosaicFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERPIXEL MOSAIC FLOW: the photo broken into superpixels as SLIC does -- seeds on a grid, every pixel joined to
 *  the seed nearest to it in place and colour together, so the cells hug the picture's edges -- and set moving: the
 *  seeds wander, cells crowd and give way, split where the picture is busy and merge where it is even.
 *
 *  Every cell is filled with its own average colour, a mosaic that flows over the picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the cells' size: a broad spectrum makes them small
 *    audioAdvance    -> the seeds wander and the photo drifts (integrated)
 *
 *  Knobs: sizeP (the base cell size), hugP (how closely the cells follow colour), photoP (how much of the photo's
 *  detail shows in each cell), hueP.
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

uniform float sizeP;  ///< Size knob, 0..1.
uniform float hugP;   ///< Hug knob: how closely the cells follow colour, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  drift = 0.04 * vec2( sin( 0.017 * sceneTime + 0.01 * audioAdvance ), cos( 0.014 * sceneTime ) );
    float S = ( 0.06 + 0.06 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.25 - 0.5 * clamp( audioSpread, 0.0, 1.0 ) );
    float hug = 2.0 + 10.0 * clamp( hugP, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5 + drift;
    vec3  c0 = imgLod( uv, 0.8 );
    vec2  g = p / S;
    vec2  cell = floor( g );
    float T = 0.15 * sceneTime + 0.4 * audioAdvance;
    float best = 1e9;
    vec3  best_c = c0;
    float lod = log2( S * 1024.0 * 0.5 ) - 0.5;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            vec2  h = hash22( cc );
            vec2  seed = cc + 0.5 + 0.38 * vec2( sin( T + 6.2831853 * h.x ), cos( 0.8 * T + 6.2831853 * h.y ) );
            vec3  sc = imgLod( seed * S * 0.5 + 0.5 + drift, lod );
            vec3  dc = sc - c0;
            float d = dot( g - seed, g - seed ) + hug * dot( dc, dc ); // place and colour together
            if ( d < best )
            {
                best = d;
                best_c = sc;
            }
        }
    vec3 col = mix( best_c, best_c + ( c0 - imgLod( uv, lod ) ) * 0.6, clamp( photoP, 0.0, 1.0 ) );
    finish( max( col, 0.0 ) * 1.08 );
}
