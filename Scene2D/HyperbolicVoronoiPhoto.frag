#version 330 core
/*****************************************************************************\
 *                              HyperbolicVoronoiPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC VORONOI PHOTO: a Voronoi diagram in the Poincare disc: the cells shrink without end toward the rim,
 *  every cell shows a piece of the photo as seen from its seed (the hyperbolic translation that brings the seed to
 *  the middle), with bright thin walls between them.
 *
 *  The whole disc is moved by a hyperbolic translation that wanders, so the seeds stream past; the number of cells
 *  follows the spectral spread (a new cell grows in from nothing).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the translation of the disc wanders (integrated)
 *    audioSpread     -> the number of cells (growing in smoothly)
 *
 *  Knobs: sizeP (the size of the disc), hueP.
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

/**  A Moebius translation of the unit disc taking a point to the origin.
 *
 * @param z  The point. (in)
 * @param a  The point taken to the origin (inside the unit disc). (in)
 *
 * @return
 *   The translated point.
 **/
vec2 mobiusTo0( vec2 z, vec2 a )
{
    vec2 num = z - a;
    vec2 den = vec2( 1.0 - ( a.x * z.x + a.y * z.y ), a.x * z.y - a.y * z.x );
    return vec2( num.x * den.x + num.y * den.y, num.y * den.x - num.x * den.y ) / dot( den, den );
}
/**  The hyperbolic distance of two points in the Poincare disc.
 *
 * @param z  The first point. (in)
 * @param w  The second point. (in)
 *
 * @return
 *   The distance.
 **/
float hypDist( vec2 z, vec2 w )
{
    float dd = dot( z - w, z - w ) / max( ( 1.0 - dot( z, z ) ) * ( 1.0 - dot( w, w ) ), 1e-4 );
    return acosh( 1.0 + 2.0 * dd );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float R = 0.4 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  z = p / R;
    float t = 0.02 * sceneTime + 0.1 * audioPhase;
    vec2  a = 0.45 * vec2( sin( t ), sin( 1.3 * t + 1.0 ) );
    float n_seed = 6.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.8 + 0.5, 3.0 ) * 0.25;
    if ( dot( z, z ) < 0.995 )
    {
        vec2  u = mobiusTo0( z, -a );
        float d1 = 99.0, d2 = 99.0;
        vec2  best = vec2( 0.0 );
        float hb = 0.0;
        for ( int k = 0; k < 12; ++k )
        {
            float fk = float( k );
            vec2  h = hash22( vec2( fk, 3.0 ) );
            vec2  sd = 0.85 * sqrt( h.x ) * vec2( cos( 6.2831853 * h.y ), sin( 6.2831853 * h.y ) );
            float d = hypDist( u, sd ) + 3.0 * ( 1.0 - clamp( n_seed - fk, 0.0, 1.0 ) );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best = sd;
                hb = h.x;
            }
            else if ( d < d2 )
                d2 = d;
        }
        vec2  loc = mobiusTo0( u, best );
        vec3  c = imgLod( loc * 0.9 * 0.8 + 0.5 + 0.2 * vec2( hb, fract( hb * 7.0 ) ), 0.7 );
        float wall = smoothstep( 0.0, 0.18, d2 - d1 );
        col = ( c * ( 0.55 + 0.5 * wall ) + 0.35 * ( 1.0 - wall ) ) * smoothstep( 1.0, 0.93, length( z ) ) * 1.1;
    }
    finish( col );
}
