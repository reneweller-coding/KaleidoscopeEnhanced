#version 330 core
/*****************************************************************************\
 *                              HilbertConduit3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HILBERT CONDUIT 3D: a three-dimensional Hilbert curve as a neon conduit -- one line that visits every cell of a
 *  16 x 16 x 16 block once, never crossing itself -- and the eye rides along it through every hook and turn, the
 *  rest of the curve folding away on all sides.
 *
 *  The curve runs from one corner of the block to the neighbouring corner, so blocks set side by side join into one
 *  endless line.  Index and cell are turned into each other by Skilling's transposed Gray code; the ride follows a
 *  cubic B-spline through the cells' centres.  One colour family from the photo, shading slowly along the line.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the ride (integrated)
 *    audioSectionId/Age -> every new section blends between the fine curve and the coarse one of the order below
 *                          (each coarse cell holding eight fine ones), over six seconds
 *    audioSwell         -> the conduit's glow widens
 *    audioOnset         -> light pulses run along the line
 *
 *  Knobs: glowP (the conduit's glow), lookP (how far ahead the eye looks), hueP.  Distinct from
 *  HilbertSpaceFillingCurveZoom, which is flat.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.

uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float lookP; ///< Look knob: how far ahead the eye looks, 0..1.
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

/**  The cell of a Hilbert index (Skilling: spread the index's bits over three words, then undo the Gray code and the
 * turns).
 *
 * @param h  The index, 0 .. 8^B - 1. (in)
 * @param B  The order (bits per axis, at most 4). (in)
 *
 * @return
 *   The cell.
 **/
ivec3 hilbertCell( int h, int B )
{
    ivec3 X = ivec3( 0 );
    for ( int j = 0; j < 4; ++j )
    {
        if ( j >= B )
            break;
        for ( int i = 0; i < 3; ++i )
            X[i] |= ( ( h >> ( 3 * B - 1 - ( j * 3 + i ) ) ) & 1 ) << ( B - 1 - j );
    }
    int t = X.z >> 1;
    X.z ^= X.y;
    X.y ^= X.x;
    X.x ^= t;
    for ( int k = 1; k < 4; ++k )
    {
        if ( k >= B )
            break;
        int Q = 1 << k, P = Q - 1;
        for ( int i = 2; i >= 0; --i )
        {
            if ( ( X[i] & Q ) != 0 )
                X.x ^= P;
            else
            {
                int tt = ( X.x ^ X[i] ) & P;
                X.x ^= tt;
                X[i] ^= tt;
            }
        }
    }
    return X;
}

/**  The Hilbert index of a cell (the inverse of hilbertCell()).
 *
 * @param X  The cell, each axis 0 .. 2^B - 1. (in)
 * @param B  The order. (in)
 *
 * @return
 *   The index.
 **/
int hilbertIndex( ivec3 X, int B )
{
    for ( int k = 3; k >= 1; --k )
    {
        if ( k > B - 1 )
            continue;
        int Q = 1 << k, P = Q - 1;
        for ( int i = 0; i < 3; ++i )
        {
            if ( ( X[i] & Q ) != 0 )
                X.x ^= P;
            else
            {
                int tt = ( X.x ^ X[i] ) & P;
                X.x ^= tt;
                X[i] ^= tt;
            }
        }
    }
    X.y ^= X.x;
    X.z ^= X.y;
    int t = 0;
    for ( int k = 3; k >= 1; --k )
    {
        if ( k > B - 1 )
            continue;
        if ( ( X.z & ( 1 << k ) ) != 0 )
            t ^= ( 1 << k ) - 1;
    }
    X ^= ivec3( t );
    int h = 0;
    for ( int j = 0; j < 4; ++j )
    {
        if ( j >= B )
            break;
        for ( int i = 0; i < 3; ++i )
            h = ( h << 1 ) | ( ( X[i] >> ( B - 1 - j ) ) & 1 );
    }
    return h;
}

/**  A cell of the endless curve: the blocks follow each other along x, each joining the last one's end.
 *
 * @param g  The global index (any whole number). (in)
 * @param B  The order. (in)
 *
 * @return
 *   The cell's centre, in cells of the order's size.
 **/
vec3 curveCell( float g, int B )
{
    float n = exp2( float( 3 * B ) );
    float blk = floor( g / n );
    return vec3( hilbertCell( int( g - blk * n ), B ) ) + vec3( blk * exp2( float( B ) ), 0.0, 0.0 ) + 0.5;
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

/**  The distance to the curve inside the point's own cell: the two half segments from the cell's centre toward the
 * cells before and after it.
 *
 * @param x  The point, in cells of the order's size. (in)
 * @param B  The order. (in)
 * @param g  Returns the cell's global index. (out)
 *
 * @return
 *   The distance (in cells), or a large value outside the blocks' slab.
 **/
float curveDist( vec3 x, int B, out float g )
{
    float side = exp2( float( B ) );
    vec3  c = floor( x );
    g = 0.0;
    if ( c.y < 0.0 || c.z < 0.0 || c.y >= side || c.z >= side )
        return 4.0;
    float blk = floor( c.x / side );
    vec3  loc = c - vec3( blk * side, 0.0, 0.0 );
    g = blk * exp2( float( 3 * B ) ) + float( hilbertIndex( ivec3( loc ), B ) );
    vec3 m = c + 0.5;
    vec3 a = curveCell( g - 1.0, B ), b = curveCell( g + 1.0, B );
    return min( segD( x, m, 0.5 * ( m + a ) ), segD( x, m, 0.5 * ( m + b ) ) );
}

/**  The ride's place: a uniform cubic B-spline through the fine curve's cell centres.
 *
 * @param s  The ride's parameter (cells). (in)
 *
 * @return
 *   The point.
 **/
vec3 ridePoint( float s )
{
    float g = floor( s ), u = s - g;
    vec3  p0 = curveCell( g - 1.0, 4 ), p1 = curveCell( g, 4 ), p2 = curveCell( g + 1.0, 4 ),
          p3 = curveCell( g + 2.0, 4 );
    float u2 = u * u, u3 = u2 * u;
    return ( p0 * ( 1.0 - u ) * ( 1.0 - u ) * ( 1.0 - u ) + p1 * ( 3.0 * u3 - 6.0 * u2 + 4.0 )
             + p2 * ( -3.0 * u3 + 3.0 * u2 + 3.0 * u + 1.0 ) + p3 * u3 )
           / 6.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float s = 0.5 * sceneTime + 2.2 * audioAdvance + 40.0;
    vec3  ro = ridePoint( s );
    vec3  at = ridePoint( s + 1.2 + 1.2 * clamp( lookP, 0.0, 1.0 ) );
    vec3  fw = normalize( at - ro );
    vec3  rt = normalize( cross( fw, normalize( vec3( 0.37, 1.0, 0.61 ) ) ) );
    vec3  up = cross( rt, fw );
    vec3  rd = normalize( fw * 1.0 + rt * p.x + up * p.y );
    float coarse = mix( mod( max( audioSectionPrev, 0.0 ), 2.0 ), mod( max( audioSectionId, 0.0 ), 2.0 ),
                        smoothstep( 0.0, 6.0, audioSectionAge ) );
    float glow = ( 0.6 + 0.6 * clamp( glowP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float pulse_run = 0.6 * audioAdvance + 0.04 * sceneTime;
    float pulse_amp = 0.3 + 1.3 * clamp( audioOnset, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    float t = 0.02;
    for ( int i = 0; i < 120; ++i )
    {
        vec3  x = ro + rd * t;
        float g_f, g_c;
        float d_f = curveDist( x, 4, g_f ) - 0.03;
        float d_c = 2.0 * curveDist( 0.5 * x, 3, g_c ) - 0.06;
        float w_f = 1.0 - 0.75 * coarse, w_c = 0.25 + 0.75 * coarse;
        float gf = 1.0 / ( 1.0 + pow( max( d_f, 0.0 ) * 40.0, 2.0 ) );
        float gc = 1.0 / ( 1.0 + pow( max( d_c, 0.0 ) * 22.0, 2.0 ) );
        float pulse = pow( 0.5 + 0.5 * cos( 6.2831853 * ( g_f / 24.0 - pulse_run ) ), 16.0 );
        float fade = exp( -0.13 * t ) * smoothstep( 0.02, 0.3, t );
        col += ( famLight( fh, fract( g_f / 300.0 ), 0.15 + 0.5 * pulse ) * gf * w_f * ( 0.6 + pulse_amp * pulse )
                 + famLight( fh, fract( g_c / 40.0 + 0.5 ), 0.1 ) * gc * w_c * 0.7 )
               * glow * fade * 0.07;
        // never step past the cell's wall
        vec3  wall = ( step( 0.0, rd ) - fract( x ) )
                     / ( sign( rd ) * max( abs( rd ), 1e-4 ) + vec3( equal( rd, vec3( 0.0 ) ) ) * 1e-4 );
        float tw = min( wall.x, min( wall.y, wall.z ) );
        t += clamp( 0.6 * min( d_f, d_c ), 0.01, max( tw, 0.0 ) + 0.01 );
        if ( t > 22.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
