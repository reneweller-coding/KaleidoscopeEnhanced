#version 330 core
/*****************************************************************************\
 *                              KagomeWeaveTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KAGOME WEAVE TUNNEL: a tunnel woven of glowing ribbons in three directions -- the triaxial kagome weave of
 *  baskets, with its hexagonal holes and little triangles -- turning as the flight runs through it; the mesh grows
 *  finer or coarser as the harmony moves.
 *
 *  The wall is unrolled in true lengths, and three families of ribbons cross it at sixty degrees: the rings and two
 *  helices, each with a whole number of ribbons around so the weave closes on itself. Every ribbon passes over one
 *  family and under the other (1 over 2, 2 over 3, 3 over 1), which is the weave; no three ribbons meet in one
 *  point, which leaves the hexagons open.  The mesh count steps with the harmony's advance and is cross-faded as
 *  light.  Three shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mesh: a chord change weaves the tunnel finer or coarser (cross-faded)
 *    audioPhase       -> the weave turns (integrated)
 *    audioAdvance     -> the flight (integrated)
 *    audioSwell       -> the ribbons' glow
 *
 *  Knobs: meshP (how fine the mesh is), bandP (the ribbons' width), hueP.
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

uniform float meshP; ///< Mesh knob: how fine the mesh is, 0..1.
uniform float bandP; ///< Band knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

/**  The weave at a place on the unrolled wall.
 *
 * @param X   Around the wall (arc length). (in)
 * @param Y   Along the wall. (in)
 * @param M   The number of ribbons of each helix around. (in)
 * @param bw  The ribbons' half width (in their spacing). (in)
 * @param dX  A pixel's length around. (in)
 * @param dY  A pixel's length along. (in)
 * @param fh  The family's hue. (in)
 *
 * @return
 *   The ribbons' light here.
 **/
vec3 weave( float X, float Y, float M, float bw, float dX, float dY, float fh )
{
    const float R0 = 0.4;
    float       L = 6.2831853 * R0 * 0.8660254 / M; // whole ribbons around for the helices
    float       c1 = ( X * 0.8660254 + Y * 0.5 ) / L, c2 = ( -X * 0.8660254 + Y * 0.5 ) / L, c3 = Y / L;
    float       g1 = length( vec2( 0.8660254 * dX, 0.5 * dY ) ) / L, g3 = dY / L;
    float       e1 = abs( fract( c1 ) - 0.5 ), e2 = abs( fract( c2 ) - 0.5 ), e3 = abs( fract( c3 ) - 0.5 );
    float       b1 = 1.0 - smoothstep( bw - g1, bw + g1, e1 ), b2 = 1.0 - smoothstep( bw - g1, bw + g1, e2 );
    float       b3 = 1.0 - smoothstep( bw - g3, bw + g3, e3 );
    // over and under: 1 over 2, 2 over 3, 3 over 1
    float v1 = b1 * ( 1.0 - b3 ), v2 = b2 * ( 1.0 - b1 ), v3 = b3 * ( 1.0 - b2 );
    float detail = 1.0 - smoothstep( 0.08, 0.25, max( g1, g3 ) );
    vec3  col = vec3( 0.0 );
    col += famLight( fh, 0.3, 0.4 ) * v1 * ( 0.6 + 0.4 * ( 1.0 - pow( e1 / bw, 2.0 ) ) );
    col += famLight( fh, 0.5, 0.4 ) * v2 * ( 0.6 + 0.4 * ( 1.0 - pow( e2 / bw, 2.0 ) ) );
    col += famLight( fh, 0.7, 0.4 ) * v3 * ( 0.6 + 0.4 * ( 1.0 - pow( e3 / bw, 2.0 ) ) );
    return mix( famLight( fh, 0.5, 0.4 ) * ( 1.0 - pow( 1.0 - 2.0 * bw, 2.0 ) ) * 0.7, col, detail );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.3 * sceneTime + 1.0 * audioAdvance;
    float       X = ( a + 0.015 * sceneTime + 0.2 * audioPhase ) * R0, Y = z + fly;
    float       dX = R0 / ( r * resolution.y ), dY = R0 / ( r * r * resolution.y );
    float       bw = 0.14 + 0.1 * clamp( bandP, 0.0, 1.0 );
    float       h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    float       base = 6.0 + 2.0 * floor( 1.99 * clamp( meshP, 0.0, 1.0 ) );
    vec3        g_a = weave( X, Y, base + 2.0 * mod( hk, 3.0 ), bw, dX, dY, fh );
    vec3        g_b = weave( X, Y, base + 2.0 * mod( hk + 1.0, 3.0 ), bw, dX, dY, fh );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        col = famCol( fh, 0.45 ) * 0.03 + mix( g_a, g_b, m ) * glow;
    col = mix( col, famCol( fh, 0.5 ) * 0.3, smoothstep( 5.0, 18.0, z ) );
    col += famLight( fh, 0.5, 0.7 ) * exp( -r * 10.0 ) * 0.4;
    finish( col );
}
