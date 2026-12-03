#version 330 core
/*****************************************************************************\
 *                              RosslerFunnelDensity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROSSLER FUNNEL DENSITY: the Rossler attractor as a funnel: a band that swings up and falls; the photo is
 *  multiplied by the density of the paths and shows a funnel of curved stripes.
 *
 *  Six trajectories of the equations, started where the band is, run for ninety steps each; the parameter c follows
 *  the key, and the view turns.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the parameter c glides with the key: a chord change bends the funnel (integrated)
 *    sceneAdvance     -> the band turns (integrated)
 *    audioSwell       -> the funnel's height (slow)
 *    audioKick        -> the paths flare (light only)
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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

/**  The right-hand side of the Roessler system.
 *
 * @param s  The state. (in)
 * @param c  The parameter c. (in)
 *
 * @return
 *   The rate of change of the state.
 **/
vec3 rossler( vec3 s, float c )
{
    return vec3( -s.y - s.z, s.x + 0.2 * s.y, 0.2 + s.z * ( s.x - c ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float c = 5.7 + 1.5 * sin( 0.7 * audioHarmAdvance + 0.012 * sceneTime );
    float va = 0.012 * sceneTime + 0.25 * sceneAdvance;
    float lift = 0.025 * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    mat2  R = rot2( va );
    float K = 1.0 / pow( 0.013 + 0.013 * clamp( sizeP, 0.0, 1.0 ), 2.0 );
    float acc = 0.0;
    float hh = 0.0;
    for ( int o = 0; o < 6; ++o )
    {
        float fo = float( o );
        vec2  h = hash22( vec2( fo, 2.7 ) );
        vec3  s = vec3( 3.0 + 5.0 * h.x, -4.0 * h.y, 0.5 * h.y );
        s.xy = rot2( 6.2831853 * h.x ) * s.xy;
        vec2 qp = vec2( 1e3 );
        for ( int i = 0; i < 90; ++i )
        {
            vec3 k1 = rossler( s, c );
            vec3 k2 = rossler( s + 0.03 * k1, c );
            s += 0.06 * k2;
            float ang = atan( s.y, s.x );
            vec2  q = R * vec2( s.x * 0.05, s.y * 0.035 + s.z * lift );
            vec2  d = p - q;
            float g = exp( -dot( d, d ) * K );
            vec2  dmid = p - 0.5 * ( q + qp );
            g += exp( -dot( dmid, dmid ) * K );
            qp = q;
            acc += g;
            hh += g * ( 0.5 + 0.5 * sin( ang ) );
        }
    }
    vec3  ph = imgLod( p * 0.85 + 0.5, 0.8 );
    float dens = 1.0 - exp( -acc * 0.5 );
    vec3  col = ph * 0.24 + ph * dens * ( 1.3 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    col *= 0.8 + 0.4 * ( hh / max( acc, 1.0 ) );
    finish( col );
}
