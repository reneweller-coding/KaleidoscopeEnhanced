#version 330 core
/*****************************************************************************\
 *                              PythagoreanTilingRotate.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PYTHAGOREAN TILING ROTATE: the tiling of two sizes of squares whose sides a and b make the legs of a right
 *  triangle: big squares and small squares meet edge to edge, the plane fully covered; the pictures in the big
 *  squares turn one way and those in the small ones the other, so the squares stay still and their photos spin
 *  against each other.
 *
 *  The sizes glide with the harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the ratio of the squares glides with each harmonic change (integrated)
 *    audioPhase      -> the photos' counter-rotation (integrated)
 *    audioSwell      -> the size of the whole pattern breathes
 *
 *  Knobs: sizeP (the base size), ratioP (the base ratio of the squares), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float ratioP; ///< Ratio knob: the base ratio of the squares, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.15 + 1.2 * audioPhase;
    float a = 1.0;
    float b = 0.45 + 0.35 * clamp( ratioP, 0.0, 1.0 ) + 0.1 * sin( 0.4 * audioHarmAdvance );
    float N = ( 0.18 + 0.25 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) ) * ( 1.0 + 0.04 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  q = p / N;
    float d2 = a * a + b * b;
    float u = dot( q, vec2( a, b ) ) / d2, v = dot( q, vec2( -b, a ) ) / d2;
    vec3  col = vec3( 0.0 );
    for ( int dn = -1; dn <= 1; ++dn )
    {
        for ( int dm = -1; dm <= 1; ++dm )
        {
            float n = floor( u ) + float( dn ), m = floor( v ) + float( dm );
            vec2  o = vec2( n * a - m * b, n * b + m * a );
            vec2  lb = q - o;
            if ( lb.x >= 0.0 && lb.x < a && lb.y >= 0.0 && lb.y < a )
            {
                vec2 d = lb / a - 0.5;
                vec2 uv = rot2( 0.5 * sin( t ) + 0.2 * t ) * d * 0.9 + 0.5 + 0.1 * ( hash22( vec2( n, m ) ) - 0.5 );
                col = imgLod( uv, 0.5 ) * ( 0.85 + 0.2 * smoothstep( 0.0, 0.05, 0.5 - max( abs( d.x ), abs( d.y ) ) ) );
            }
            vec2 ls = q - ( o + vec2( a, 0.0 ) );
            if ( ls.x >= 0.0 && ls.x < b && ls.y >= 0.0 && ls.y < b )
            {
                vec2 d = ls / b - 0.5;
                vec2 uv = rot2( -0.8 * sin( t * 1.3 ) - 0.3 * t ) * d * 0.9 + 0.5
                          + 0.1 * ( hash22( vec2( n + 7.0, m ) ) - 0.5 );
                col = imgLod( uv, 0.5 ) * ( 0.85 + 0.2 * smoothstep( 0.0, 0.05, 0.5 - max( abs( d.x ), abs( d.y ) ) ) );
            }
        }
    }
    finish( col * 1.05 );
}
