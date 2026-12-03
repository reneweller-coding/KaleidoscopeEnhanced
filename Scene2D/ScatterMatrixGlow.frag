#version 330 core
/*****************************************************************************\
 *                              ScatterMatrixGlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCATTER MATRIX GLOW: a scatter plot matrix: all pairings of red, green, blue, brightness and saturation as small
 *  point clouds in a grid, each made of pixels sampled from the photo; the grid moves between the pairings and the
 *  number of variables glides.
 *
 *  Each point shines in its own colour with a soft halo, and the clouds are different for every pair.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the size of the halos
 *    audioAdvance -> the sampled places wander (integrated)
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  q = gl_FragCoord.xy / resolution;
    float asp = resolution.x / resolution.y;
    float N = 3.2 + 1.8 * ( 0.5 + 0.5 * sin( 0.04 * sceneTime + 0.02 * audioAdvance ) );
    N += 0.8 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = vec2( q.x * N * asp * 0.6, q.y * N );
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float vi = mod( ci.x, 5.0 );
    float vj = mod( ci.y, 5.0 );
    vec3  col = vec3( 0.04 );
    float hs = 0.03 + 0.04 * clamp( audioSwell, 0.0, 1.0 );
    vec3  acc = vec3( 0.0 );
    for ( int k = 0; k < 24; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 2.9 ) );
        vec2  pp = 0.5 + 0.4 * sin( h * 6.2831853 + 0.05 * audioAdvance * ( 0.5 + h.yx ) + 0.03 * sceneTime );
        vec3  c = imgLod( pp, 2.0 );
        float mx = max( c.r, max( c.g, c.b ) );
        float mn = min( c.r, min( c.g, c.b ) );
        float at[5];
        at[0] = c.r;
        at[1] = c.g;
        at[2] = c.b;
        at[3] = luma( c );
        at[4] = ( mx - mn ) / max( mx, 1e-3 );
        float ai = 0.0;
        float aj = 0.0;
        for ( int a = 0; a < 5; ++a )
        {
            if ( float( a ) == vi )
                ai = at[a];
            if ( float( a ) == vj )
                aj = at[a];
        }
        vec2  pt = vec2( 0.1 + 0.8 * ai, 0.1 + 0.8 * aj );
        float d = length( ( f - pt ) * vec2( 1.0, 1.0 ) );
        acc += c * exp( -d * d / ( hs * hs * 0.5 ) ) * 1.8;
    }
    float diag = vi == vj ? 1.0 : 0.0;
    vec3  base = vec3( 0.04 ) + diag * 0.08 * hsv2rgb( vec3( vi / 5.0, 0.5, 1.0 ) );
    float gridl = smoothstep( 0.0, 0.03, f.x ) * smoothstep( 0.0, 0.03, f.y );
    finish( ( base + acc ) * ( 0.5 + 0.5 * gridl ) * 1.2 );
}
