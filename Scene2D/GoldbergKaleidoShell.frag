#version 330 core
/*****************************************************************************\
 *                              GoldbergKaleidoShell.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GOLDBERG KALEIDO SHELL: a shell of facets round the eye -- mostly six-sided, a few with five or seven, like a
 *  Goldberg polyhedron grown from the sunflower's spiral lattice -- every facet a little kaleidoscope of the photo;
 *  the eye circles inside the shell.
 *
 *  The facets are the cells round the points of a spherical Fibonacci lattice: the nearest point to a view
 *  direction is found directly (Keinert's inverse mapping), the second nearest by checking its neighbours, and the
 *  cell's edge lies where the two are equally near.  In each cell the direction is folded six ways about the cell's
 *  point and read from the photo.  The photo's own colours, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the shell's subdivision refines (more and smaller facets, cross-faded between two counts)
 *    audioAdvance -> the eye circles (integrated)
 *
 *  Knobs: facetP (the base number of facets), pieceP (how much of the photo a facet shows), hueP.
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

uniform float facetP; ///< Facet knob: the base number of facets, 0..1.
uniform float pieceP; ///< Piece knob: how much of the photo a facet shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The fractional part of a product.
 *
 * @param a  One factor. (in)
 * @param b  The other. (in)
 *
 * @return
 *   fract(a b).
 **/
float madfrac( float a, float b )
{
    return a * b - floor( a * b );
}

/**  The nearest point of the spherical Fibonacci lattice of n points and the gap to the second nearest (Keinert).
 *
 * @param p    The unit direction. (in)
 * @param n    The number of points. (in)
 * @param q    Returns the nearest point. (out)
 * @param gap  Returns how much nearer the nearest is than the second (0 on a cell's edge). (out)
 *
 * @return
 *   The nearest point's index.
 **/
float inverseSF( vec3 p, float n, out vec3 q, out float gap )
{
    const float Phi = 1.6180339887, PI = 3.14159265;
    float       m = 1.0 - 1.0 / n;
    float       phi = min( atan( p.y, p.x ), PI ), cos_theta = p.z;
    float k = max( 2.0, floor( log( n * PI * sqrt( 5.0 ) * ( 1.0 - cos_theta * cos_theta ) ) / log( Phi * Phi ) ) );
    float       fk = pow( Phi, k ) / sqrt( 5.0 );
    vec2        F = vec2( floor( fk + 0.5 ), floor( fk * Phi + 0.5 ) );
    vec2        ka = 2.0 * F / n;
    vec2        kb = 2.0 * PI * ( fract( ( F + 1.0 ) * Phi ) - ( Phi - 1.0 ) );
    mat2        i_b = mat2( ka.y, -ka.x, kb.y, -kb.x ) / ( ka.y * kb.x - ka.x * kb.y );
    vec2        c = floor( i_b * vec2( phi, cos_theta - m ) );
    float       b1 = 8.0, b2 = 8.0, j = 0.0;
    q = vec3( 0.0, 0.0, 1.0 );
    for ( int s = 0; s < 9; ++s )
    {
        vec2  uv = vec2( float( s % 3 ) - 1.0, float( s / 3 ) - 1.0 ); // the lattice cells -1..1 round c
        float i = clamp( dot( F, uv + c ), 0.0, n - 1.0 );
        float ph = 2.0 * PI * madfrac( i, Phi - 1.0 );
        float ct = m - 2.0 * i / n;
        float st = sqrt( max( 1.0 - ct * ct, 0.0 ) );
        vec3  cand = vec3( cos( ph ) * st, sin( ph ) * st, ct );
        float dd = length( cand - p );
        if ( dd < b1 )
        {
            b2 = b1;
            b1 = dd;
            q = cand;
            j = i;
        }
        else if ( dd < b2 && dd > b1 + 1e-5 )
        {
            b2 = dd;
        }
    }
    gap = b2 - b1;
    return j;
}

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  A facet's kaleidoscope for a direction.
 *
 * @param d    The direction. (in)
 * @param n    The number of facets. (in)
 * @param sz   The photo's piece per facet. (in)
 * @param fh   The colour family. (in)
 * @param gap  Returns the gap to the facet's edge. (out)
 *
 * @return
 *   The light.
 **/
vec3 facet( vec3 d, float n, float sz, float fh, out float gap )
{
    vec3  q;
    float j = inverseSF( d, n, q, gap );
    vec3  u1 = normalize( cross( q, vec3( 0.0, 0.0, 1.0 ) + vec3( 0.3, 0.0, 0.0 ) ) ), u2 = cross( q, u1 );
    vec2  w = vec2( dot( d, u1 ), dot( d, u2 ) ) * sqrt( n ) * 0.6;
    float sec = 6.2831853 / 6.0;
    float a = abs( mod( atan( w.y, w.x ) + j, sec ) - 0.5 * sec );
    vec2  k = length( w ) * vec2( cos( a ), sin( a ) );
    float hj = fract( j * 0.618034 );
    return tone( imgLod( k * sz + vec2( 0.2 + 0.6 * hj, 0.3 + 0.4 * fract( hj * 7.0 ) ), 0.7 ), fh );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float base = 60.0 + 120.0 * clamp( facetP, 0.0, 1.0 );
    float nf = base * ( 1.0 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) );
    float n0 = floor( nf / 20.0 ) * 20.0, n1 = n0 + 20.0, m = smoothstep( 0.2, 0.8, ( nf - n0 ) / 20.0 );
    float sz = 0.3 + 0.4 * clamp( pieceP, 0.0, 1.0 );
    float orbit = 0.03 * sceneTime + 0.12 * audioAdvance;
    vec3  fw = normalize( vec3( cos( orbit ), 0.3 * sin( 0.7 * orbit ), sin( orbit ) ) );
    vec3  rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up = cross( rt, fw );
    vec3  d = normalize( fw * 0.8 + rt * p.x + up * p.y );
    float g0, g1;
    vec3  c0 = facet( d, n0, sz, fh, g0 ), c1 = facet( d, n1, sz, fh, g1 );
    vec3  col = mix( c0, c1, m );
    float gap = mix( g0, g1, m );
    col *= smoothstep( 0.0, 0.012, gap );
    col += famLight( fh, 0.6, 0.5 ) * exp( -gap / 0.006 ) * 0.12;
    finish( col );
}
