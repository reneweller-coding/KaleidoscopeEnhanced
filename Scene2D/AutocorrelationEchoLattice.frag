#version 330 core
/*****************************************************************************\
 *                              AutocorrelationEchoLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AUTOCORRELATION ECHO LATTICE: the autocorrelation: the photo is compared with itself at every offset, and the
 *  picture shows the lattice in which it repeats itself: bright peaks at the offsets of similarity, a carpet of
 *  echoes.
 *
 *  The offset range breathes slowly, and the centre wanders.  Twelve places of the photo are compared with their
 *  displaced neighbours; the colour comes from the match.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the centre of the lattice wanders (integrated)
 *    audioHarmAdvance -> the range of offsets breathes
 *
 *  Knobs: sizeP (the range of offsets), hueP.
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
    float range = ( 0.2 + 0.2 * clamp( sizeP, 0.0, 1.0 ) )
                  * ( 0.8 + 0.3 * sin( 0.05 * audioHarmAdvance + 0.03 * sceneTime ) );
    vec2  tau = ( p + 0.05 * vec2( sin( 0.02 * audioAdvance ), cos( 0.018 * audioAdvance ) ) ) * range;
    float acc = 0.0;
    float e0 = 0.0;
    float e1 = 0.0;
    vec3  colc = vec3( 0.0 );
    for ( int k = 0; k < 12; ++k )
    {
        vec2  h = hash22( vec2( float( k ), 4.1 ) );
        vec2  x = 0.5 + 0.3 * ( h - 0.5 ) * 2.0
                  + 0.02 * vec2( sin( 0.05 * sceneTime + 6.28 * h.x ), cos( 0.04 * sceneTime + 6.28 * h.y ) );
        vec3  a = imgLod( x, 1.3 );
        vec3  b = imgLod( x + tau, 1.3 );
        float la = luma( a ) - 0.5;
        float lb = luma( b ) - 0.5;
        acc += la * lb;
        e0 += la * la;
        e1 += lb * lb;
        colc += b;
    }
    float r = acc / sqrt( max( e0 * e1, 1e-4 ) );
    colc /= 12.0;
    float pk = smoothstep( 0.35, 0.95, r * 0.5 + 0.5 );
    vec3  pal = hsv2rgb( vec3( fract( 0.55 + 0.5 * r ), 0.55 + 0.3 * pk, 0.15 + 0.95 * pk * pk ) );
    vec3  col = mix( pal, colc * 1.25, 0.5 );
    finish( col );
}
