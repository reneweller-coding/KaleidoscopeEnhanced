#version 330 core
/*****************************************************************************\
 *                              ChuaDoubleScrollDensity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHUA DOUBLE SCROLL DENSITY: Chua's circuit: an attractor with two spiral arms, shown as a density; the photo is
 *  smeared along the paths so that two spirals of photo colour fill the picture.
 *
 *  Six trajectories of the circuit's equations start from places that wander slowly, run for seventy steps, and
 *  light the pixels they pass; the view turns slowly round the vertical axis.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the parameters glide between curling in and the double scroll (integrated)
 *    audioAdvance     -> the view turns (integrated)
 *
 *  Knobs: sizeP (the thickness of the paths), hueP.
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

/**  The right-hand side of Chua's circuit with the double-scroll nonlinearity.
 *
 * @param s   The state. (in)
 * @param al  The parameter alpha. (in)
 * @param be  The parameter beta. (in)
 *
 * @return
 *   The rate of change of the state.
 **/
vec3 chua( vec3 s, float al, float be )
{
    float m0 = -1.143;
    float m1 = -0.714;
    float f = m1 * s.x + 0.5 * ( m0 - m1 ) * ( abs( s.x + 1.0 ) - abs( s.x - 1.0 ) );
    return vec3( al * ( s.y - s.x - f ), s.x - s.y + s.z, -be * s.y );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float al = 15.6 + 1.2 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    float be = 28.0 - 3.0 * sin( 0.03 * audioHarmAdvance );
    float va = 0.03 * audioAdvance + 0.02 * sceneTime;
    mat2  R = rot2( va );
    float K = 1.0 / pow( 0.013 + 0.013 * clamp( sizeP, 0.0, 1.0 ), 2.0 );
    float acc = 0.0;
    vec3  colacc = vec3( 0.0 );
    for ( int o = 0; o < 6; ++o )
    {
        float fo = float( o );
        vec2  h = hash22( vec2( fo, 8.1 ) );
        vec3  s = vec3( -1.6 + 3.2 * h.x + 0.1 * sin( 0.05 * sceneTime + fo ), 0.1 * ( h.y - 0.5 ), -2.0 + 4.0 * h.y );
        vec2  qp = vec2( 1e3 );
        for ( int i = 0; i < 70; ++i )
        {
            vec3 k1 = chua( s, al, be );
            vec3 k2 = chua( s + 0.015 * k1, al, be );
            s += 0.03 * k2;
            vec2  q = R * vec2( s.x * 0.2, s.z * 0.12 + s.y * 0.35 );
            vec2  d = p - q;
            float g = exp( -dot( d, d ) * K );
            vec2  dmid = p - 0.5 * ( q + qp );
            g += exp( -dot( dmid, dmid ) * K );
            qp = q;
            acc += g;
            colacc += g * hsv2rgb( vec3( fract( 0.08 * fo + 0.012 * float( i ) ), 0.4, 1.0 ) );
        }
    }
    vec3 ph = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3 col = ph * 0.24 + ph * ( 1.0 - exp( -acc * 0.5 ) ) * 1.2
               + colacc / max( acc, 1.0 ) * ( 1.0 - exp( -acc * 0.5 ) ) * 0.12;
    finish( col );
}
