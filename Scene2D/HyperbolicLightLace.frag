#version 330 core
/*****************************************************************************\
 *                              HyperbolicLightLace.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC LIGHT LACE: a hyperbolic {p,q} tiling of the Poincare disc of which only the geodesic edges remain, a
 *  lace of light that grows ever finer toward the rim; the disc streams without end -- a hyperbolic translation
 *  along a line through the centre, which after twice the distance to an edge's middle maps the tiling onto itself
 *  (p even), so the flow wraps without a seam.
 *
 *  A point is folded into the fundamental triangle by the p-fold mirrors and the inversion in the edge's circle;
 *  the inversions' stretch, kept along, turns the distance to that circle into the distance on screen, so the lace
 *  is equally fine everywhere.  The screen's corners beyond the rim are folded in by the inversion in the rim.  One
 *  colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section turns to another tiling ({4,5}, {6,4}, {8,3}, {4,6}), over six
 *    seconds,
 *                          the light cross-faded
 *    audioAdvance       -> the stream (integrated)
 *    audioSwell         -> the lace's threads widen
 *
 *  Knobs: laceP (the threads' width), turnP (the stream's direction turning), hueP.  Distinct from the hyperbolic
 *  scenes that fill the tiles.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float laceP; ///< Lace knob: the threads' width, 0..1.
uniform float turnP; ///< Turn knob: the stream's direction turning, 0..1.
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

/**  The {p,q} of a step in the cycle {4,5}, {6,4}, {8,3}, {4,6} (p always even).
 *
 * @param k  The step. (in)
 *
 * @return
 *   (p, q).
 **/
vec2 tilingPQ( float k )
{
    float m = mod( max( k, 0.0 ), 4.0 );
    return m < 0.5 ? vec2( 4.0, 5.0 ) : m < 1.5 ? vec2( 6.0, 4.0 )
                                    : m < 2.5   ? vec2( 8.0, 3.0 )
                                                : vec2( 4.0, 6.0 );
}

/**  The lace's distance on screen for one tiling: stream, fold, and measure to the edge circle.
 *
 * @param z0    The point in the disc. (in)
 * @param pq    The tiling. (in)
 * @param flow  The stream's distance (hyperbolic). (in)
 * @param dir   The stream's direction (angle). (in)
 *
 * @return
 *   The distance on screen to the nearest edge.
 **/
float laceDist( vec2 z0, vec2 pq, float flow, float dir )
{
    float a = 3.14159265 / pq.x;
    float cq = cos( 3.14159265 / pq.y ), sa = sin( a );
    float R = 1.0 / sqrt( max( cq * cq / ( sa * sa ) - 1.0, 1e-4 ) );
    vec2  cc = vec2( R * cq / sa, 0.0 );
    // the edge's middle on the x axis, its hyperbolic distance d0; the stream wraps after 2 d0
    float xm = cc.x - R;
    float d0 = log( ( 1.0 + xm ) / ( 1.0 - xm ) ); // 2 artanh(xm)
    float s = mod( flow, 2.0 * d0 );
    float t = tanh( 0.5 * s );
    // the translation along the direction dir: rotate, translate along x by t, rotate back
    vec2  z = rot2( dir ) * z0;
    vec2  nu = z + vec2( t, 0.0 ), de = vec2( 1.0 + t * z.x, t * z.y );
    float scale = ( 1.0 - t * t ) / max( dot( de, de ), 1e-8 );
    z = vec2( nu.x * de.x + nu.y * de.y, nu.y * de.x - nu.x * de.y ) / max( dot( de, de ), 1e-8 );
    for ( int i = 0; i < 16; ++i )
    {
        float an = atan( z.y, z.x );
        an = a - abs( mod( an, 2.0 * a ) - a ); // mirror into [0, pi/p] (idempotent)
        z = length( z ) * vec2( cos( an ), sin( an ) );
        vec2  d = z - cc;
        float dd = dot( d, d );
        if ( dd < R * R )
        {
            z = cc + d * ( R * R / dd );
            scale *= R * R / dd;
        }
    }
    return abs( length( z - cc ) - R ) / scale;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    vec2  z = p * 2.0;
    float r2 = dot( z, z );
    float outside = step( 1.0, r2 );
    if ( r2 > 1.0 )
        z /= r2; // the corners beyond the rim, folded in
    vec2  pq_a = tilingPQ( audioSectionPrev ), pq_b = tilingPQ( audioSectionId );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float flow = 0.06 * sceneTime + 0.3 * audioAdvance;
    float dir = 0.4 + ( 0.1 + 0.3 * clamp( turnP, 0.0, 1.0 ) ) * sin( 0.02 * sceneTime );
    float px = 2.0 / resolution.y * ( outside > 0.5 ? 1.0 / r2 : 1.0 ); // a pixel in the disc's units
    float lw = ( 1.0 + 1.5 * clamp( laceP, 0.0, 1.0 ) ) * ( 0.9 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float d_a = laceDist( z, pq_a, flow, dir ), d_b = laceDist( z, pq_b, flow, dir );
    float g_a = exp( -pow( d_a / ( px * lw ), 2.0 ) ) + 0.12 * exp( -d_a / ( px * lw * 8.0 ) );
    float g_b = exp( -pow( d_b / ( px * lw ), 2.0 ) ) + 0.12 * exp( -d_b / ( px * lw * 8.0 ) );
    float rim = 1.0 - smoothstep( 0.86, 1.0, length( z ) ); // the finest lace near the rim melts into a glow
    // the new part's lace comes in its own colour and takes on the one the old lace had
    vec3 col = famLight( fh, 0.6, 0.3 * g_a ) * g_a * ( 1.0 - m )
               + famLight( fh, mix( 0.3, 0.6, m ), 0.3 * g_b ) * g_b * m;
    col = col * rim + famCol( fh, 0.45 ) * ( 1.0 - rim ) * 0.15;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( famExpose( col, 2.52, 1.00, 0.00, fh ) );
}
