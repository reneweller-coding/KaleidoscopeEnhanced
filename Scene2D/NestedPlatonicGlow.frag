#version 330 core
/*****************************************************************************\
 *                              NestedPlatonicGlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NESTED PLATONIC GLOW: in every cell of a cubic lattice Platonic solids sit inside each other as edges of light
 *  -- a tetrahedron on alternate corners of a cube, the cube on eight corners of a dodecahedron, and a small solid
 *  at the heart -- each shell turning on its own axis at its own speed; the eye drifts down an aisle between the
 *  cells.
 *
 *  The dodecahedron's edges are found by folding with the icosahedral mirrors, after which half of one edge is
 *  left.  One colour family from the photo, a shade for each shell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the shells turn, each at its own rate (integrated), and the drift
 *    audioHarmAdvance -> each chord change morphs the innermost solid into the next: tetrahedron, octahedron, cube
 *    audioSwell       -> the edges' glow widens
 *
 *  Knobs: edgeP (the edges' thickness), turnP (how fast the shells turn), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float edgeP; ///< Edge knob: the edges' thickness, 0..1.
uniform float turnP; ///< Turn knob: how fast the shells turn, 0..1.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/**  The distance to a segment.
 *
 * @param x  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec3 x, vec3 a, vec3 b )
{
    vec3 ab = b - a;
    return length( x - a - ab * clamp( dot( x - a, ab ) / dot( ab, ab ), 0.0, 1.0 ) );
}

/**  The cube's edges, half size 1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The distance to the nearest edge.
 **/
float cubeEdges( vec3 x )
{
    vec3 a = abs( x );
    return min( length( vec3( max( a.x - 1.0, 0.0 ), a.y - 1.0, a.z - 1.0 ) ),
                min( length( vec3( a.x - 1.0, max( a.y - 1.0, 0.0 ), a.z - 1.0 ) ),
                     length( vec3( a.x - 1.0, a.y - 1.0, max( a.z - 1.0, 0.0 ) ) ) ) );
}

/**  The tetrahedron's edges, on alternate corners of the cube of half size 1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The distance to the nearest edge.
 **/
float tetraEdges( vec3 x )
{
    const vec3 v0 = vec3( 1.0, 1.0, 1.0 ), v1 = vec3( 1.0, -1.0, -1.0 ), v2 = vec3( -1.0, 1.0, -1.0 ),
               v3 = vec3( -1.0, -1.0, 1.0 );
    return min( min( min( segD( x, v0, v1 ), segD( x, v0, v2 ) ), min( segD( x, v0, v3 ), segD( x, v1, v2 ) ) ),
                min( segD( x, v1, v3 ), segD( x, v2, v3 ) ) );
}

/**  The octahedron's edges, vertices at distance 1.4 on the axes.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The distance to the nearest edge.
 **/
float octaEdges( vec3 x )
{
    vec3        a = abs( x );
    const float R = 1.4;
    return min( segD( a, vec3( R, 0.0, 0.0 ), vec3( 0.0, R, 0.0 ) ),
                min( segD( a, vec3( 0.0, R, 0.0 ), vec3( 0.0, 0.0, R ) ),
                     segD( a, vec3( 0.0, 0.0, R ), vec3( R, 0.0, 0.0 ) ) ) );
}

/**  The dodecahedron's edges through the cube's corners (vertices (+-1,+-1,+-1) and the cyclic (0, +-phi, +-1/phi)):
 * fold by the icosahedral mirrors, then measure to the half edge left in the corner.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The distance to the nearest edge.
 **/
float dodecaEdges( vec3 x )
{
    const vec3 r2 = vec3( -0.809017, -0.5, 0.309017 );
    for ( int k = 0; k < 6; ++k )
    {
        x.xy = abs( x.xy );
        x -= 2.0 * min( dot( x, r2 ), 0.0 ) * r2;
    }
    return segD( x, vec3( 0.0, 0.0, 1.618034 ), vec3( 0.618034, 0.0, 1.618034 ) );
}

/**  The innermost solid of a step in the cycle tetrahedron, octahedron, cube.
 *
 * @param x  The point. (in)
 * @param k  The step. (in)
 *
 * @return
 *   The distance to its edges.
 **/
float innerSolid( vec3 x, float k )
{
    float m = mod( k, 3.0 );
    return m < 0.5 ? tetraEdges( x ) : m < 1.5 ? octaEdges( x )
                                               : cubeEdges( x );
}

/**  A rotation about an axis.
 *
 * @param ax  The unit axis. (in)
 * @param a   The angle. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat3 axisRot( vec3 ax, float a )
{
    float c = cos( a ), s = sin( a );
    return mat3(
        c + ax.x * ax.x * ( 1.0 - c ), ax.y * ax.x * ( 1.0 - c ) + ax.z * s, ax.z * ax.x * ( 1.0 - c ) - ax.y * s,
        ax.x * ax.y * ( 1.0 - c ) - ax.z * s, c + ax.y * ax.y * ( 1.0 - c ), ax.z * ax.y * ( 1.0 - c ) + ax.x * s,
        ax.x * ax.z * ( 1.0 - c ) + ax.y * s, ax.y * ax.z * ( 1.0 - c ) - ax.x * s, c + ax.z * ax.z * ( 1.0 - c ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float Cell = 5.0;
    float       turn_rate = 0.4 + 0.8 * clamp( turnP, 0.0, 1.0 );
    float       ph = turn_rate * ( 0.04 * sceneTime + 0.35 * audioAdvance );
    float       h = max( audioHarmAdvance, 0.0 );
    float       hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float       edge = ( 0.012 + 0.014 * clamp( edgeP, 0.0, 1.0 ) ) * ( 0.85 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    mat3        R0 = axisRot( normalize( vec3( 0.3, 1.0, 0.2 ) ), ph );
    mat3        R1 = axisRot( normalize( vec3( 1.0, 0.2, -0.4 ) ), -0.62 * ph );
    mat3        R2 = axisRot( normalize( vec3( -0.2, 0.5, 1.0 ) ), 0.37 * ph );
    float       drift = 0.3 * sceneTime + 1.3 * audioAdvance;
    vec3        ro = vec3( 2.5 + 0.35 * sin( 0.04 * drift ), 2.5 + 0.3 * cos( 0.033 * drift ), drift );
    vec3        rd = normalize( vec3( p, 1.15 ) );
    rd.xz = rot2( 0.35 * sin( 0.024 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.22 * sin( 0.019 * sceneTime + 1.0 ) ) * rd.yz;
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 88; ++i )
    {
        vec3  x = ro + rd * t;
        vec3  cid = floor( x / Cell );
        vec3  q0 = x - ( cid + 0.5 ) * Cell;
        vec3  q = q0;
        float hc = fract( sin( dot( cid, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        q = axisRot( normalize( vec3( hc - 0.5, 0.7, 0.3 ) ), 6.2831853 * hc ) * q;
        float d_out = dodecaEdges( R2 * q / 0.82 ) * 0.82;
        float d_mid = cubeEdges( R1 * q / 0.82 ) * 0.82;
        float d_tet = tetraEdges( R1 * q / 0.82 ) * 0.82;
        vec3  qi = R0 * q / 0.42;
        float d_in_a = innerSolid( qi, hk ) * 0.42, d_in_b = innerSolid( qi, hk + 1.0 ) * 0.42;
        // the ray minds a solid only as long as it shines: the one that is out is out of the way as well
        float d_in = min( d_in_a + 2.0 * smoothstep( 0.9, 1.0, hm ),
                          d_in_b + 2.0 * ( 1.0 - smoothstep( 0.0, 0.1, hm ) ) );
        float fade = exp( -0.05 * t ) * smoothstep( 0.05, 0.5, t );
        float g_out = 1.0 / ( 1.0 + pow( max( d_out - edge, 0.0 ) * 55.0, 2.0 ) );
        float g_mid = 1.0 / ( 1.0 + pow( max( d_mid - edge, 0.0 ) * 55.0, 2.0 ) );
        float g_tet = 1.0 / ( 1.0 + pow( max( d_tet - edge, 0.0 ) * 55.0, 2.0 ) );
        // the innermost solids cross-fade in light (a blend of their distances would show neither)
        float g_in = ( 1.0 - hm ) / ( 1.0 + pow( max( d_in_a - edge, 0.0 ) * 55.0, 2.0 ) )
                     + hm / ( 1.0 + pow( max( d_in_b - edge, 0.0 ) * 55.0, 2.0 ) );
        col += ( famLight( fh, 0.15, 0.1 * g_out ) * g_out + famLight( fh, 0.45, 0.15 * g_mid ) * g_mid
                 + famLight( fh, 0.65, 0.2 * g_tet ) * g_tet + famLight( fh, 0.9, 0.5 * g_in ) * g_in * 1.3 )
               * fade * 0.05;
        float d = min( min( d_out, d_mid ), min( d_tet, d_in ) ) - edge;
        // never step past the cell's wall
        vec3 qc = ( Cell * 0.5 - abs( q0 ) ) / max( abs( rd ), 1e-3 );
        t += clamp( 0.7 * d, 0.02, max( min( qc.x, min( qc.y, qc.z ) ) + 0.02, 0.02 ) );
        if ( t > 40.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( famExpose( col, 1.25, 1.00, 0.00, fh ) );
}
