#version 330 core
/*****************************************************************************\
 *                              RabinovichFabrikantFilaments.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RABINOVICH FABRIKANT FILAMENTS: the Rabinovich-Fabrikant system: a tangle of threads made of loops and sudden
 *  jumps; the photo lies on the threads as colour, and the parameter alpha glides through the threshold where the
 *  tangle tips over.
 *
 *  Six short trajectories are run with small steps from places that wander slowly, and the threads are drawn as
 *  thin lines of the photo's colour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the parameter alpha (over seconds)
 *    audioAdvance -> the view turns (integrated)
 *
 *  Knobs: sizeP (the thickness of the threads), hueP.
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

/**  The right-hand side of the Rabinovich-Fabrikant system.
 *
 * @param s   The state. (in)
 * @param al  The parameter alpha. (in)
 * @param ga  The parameter gamma. (in)
 *
 * @return
 *   The rate of change of the state.
 **/
vec3 rf( vec3 s, float al, float ga )
{
    return vec3( s.y * ( s.z - 1.0 + s.x * s.x ) + ga * s.x,
                 s.x * ( 3.0 * s.z + 1.0 - s.x * s.x ) + ga * s.y,
                 -2.0 * s.z * ( al + s.x * s.y ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float al = 0.14 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) + 0.02 * sin( 0.03 * sceneTime );
    float ga = 0.1;
    float va = 0.03 * audioAdvance + 0.02 * sceneTime;
    mat2  R = rot2( va );
    float K = 1.0 / pow( 0.01 + 0.01 * clamp( sizeP, 0.0, 1.0 ), 2.0 );
    float acc = 0.0;
    float hh = 0.0;
    for ( int o = 0; o < 8; ++o )
    {
        float fo = float( o );
        vec2  h = hash22( vec2( fo, 1.9 ) );
        vec3  s = vec3( -1.0 + 2.0 * h.x, -1.0 + 2.0 * h.y, 0.5 + 0.4 * sin( 6.28 * h.x ) );
        vec2  qp = vec2( 1e3 );
        for ( int i = 0; i < 110; ++i )
        {
            vec3 k1 = rf( s, al, ga );
            vec3 k2 = rf( s + 0.005 * k1, al, ga );
            s += 0.01 * k2;
            s = clamp( s, vec3( -3.0 ), vec3( 3.0 ) );
            vec2  q = R * vec2( s.x * 0.27 + s.z * 0.06, s.y * 0.27 - s.z * 0.08 );
            vec2  d = p - q;
            float g = exp( -dot( d, d ) * K );
            vec2  dmid = p - 0.5 * ( q + qp );
            g += exp( -dot( dmid, dmid ) * K );
            qp = q;
            acc += g;
            hh += g * ( 0.5 + 0.5 * sin( 0.4 * float( i ) + fo ) );
        }
    }
    vec3  pc = imgLod( p * 0.85 + 0.5, 0.8 );
    float dens = 1.0 - exp( -acc * 0.7 );
    vec3  col = pc * 0.24 + pc * dens * 1.3 + vec3( 1.0, 0.9, 0.7 ) * dens * 0.08;
    col *= 0.85 + 0.35 * ( hh / max( acc, 1.0 ) );
    finish( col );
}
