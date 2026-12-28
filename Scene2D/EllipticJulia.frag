#version 330 core
/*****************************************************************************\
 *                              EllipticJulia.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ELLIPTIC JULIA: a carpet of whirls, the picture of a map that repeats itself in two directions.
 *
 *  The Weierstrass function p(z) has a pole in every cell of a lattice; the map z -> c p(z) + b is chosen so that
 *  one point stays where it is and draws everything round it in, by the same factor and the same turn each time.
 *  Its basin covers the whole plane but for the lace round the poles, and in the right coordinate (Koenigs') the
 *  map is nothing but that factor: there the basin is laid out with spiral pieces of the photo's world, and they
 *  flow in for ever, into the point and into each of its countless images, two eyes beside each pole and ever more
 *  in the lace.  The point goes slowly round the pole, and the whole carpet turns its streams over.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the flow into the eyes (integrated)
 *    audioHarmAdvance -> the drawing point goes on round the pole (integrated)
 *    audioBassSlow    -> how wide the joints between the pieces open
 *    audioSwell       -> how high the pieces stand
 *
 *  Knobs: turnP (how tightly the spirals wind), armsP (two or three pairs of arms), sizeP (the size of a cell),
 *  hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float turnP; ///< Turn knob: how tightly the spirals wind.
uniform float armsP; ///< Arms knob: two or three pairs of arms.
uniform float sizeP; ///< Size knob, 0..1.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  The quotient of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a divided by b.
 **/
vec2 cxDiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-14 );
}

/**  The Weierstrass function of the lattice 1, tau (but for a constant, and divided by (2 pi i)^2), and its
 * derivatives.
 *
 * @param z    The place. (in)
 * @param tau  The lattice's second step. (in)
 * @param q    exp(2 pi i tau). (in)
 * @param d1   The first derivative. (out)
 * @param d2   The second derivative. (out)
 *
 * @return
 *   The value.
 **/
vec2 weier( vec2 z, vec2 tau, vec2 q, out vec2 d1, out vec2 d2 )
{
    z -= tau * floor( z.y / tau.y + 0.5 );
    z.x -= floor( z.x + 0.5 );
    vec2 w = exp( -6.2831853 * z.y ) * vec2( cos( 6.2831853 * z.x ), sin( 6.2831853 * z.x ) );
    vec2 v = vec2( 0.0 ), a = w;
    d1 = vec2( 0.0 );
    d2 = vec2( 0.0 );
    for ( int k = 0; k < 3; ++k )
    {
        if ( k == 1 )
            a = cxMul( q, w );
        if ( k == 2 )
            a = cxDiv( q, w );
        vec2 r = cxDiv( vec2( 1.0, 0.0 ), vec2( 1.0, 0.0 ) - a ), r2 = cxMul( r, r ), t = cxMul( a, r2 );
        vec2 f = cxMul( t, cxMul( vec2( 1.0, 0.0 ) + a, r ) );
        v += t;
        d1 += k == 2 ? -f : f;
        d2 += cxMul( cxMul( t, r2 ), vec2( 1.0, 0.0 ) + 4.0 * a + cxMul( a, a ) );
    }
    d1 = 6.2831853 * vec2( -d1.y, d1.x );
    d2 *= -39.4784176;
    return v;
}

/**  A piece of the photo's world, as fine as the place asks for: where the map magnifies it, finer copies take over.
 *
 * @param own   Where the piece lies in the photo. (in)
 * @param q     The place in the piece. (in)
 * @param unit  A pixel in the measure of q. (in)
 *
 * @return
 *   The colour.
 **/
vec3 sharpOf( vec2 own, vec2 q, float unit )
{
    float broad = unit * resolution.y / 720.0 * 1024.0; // texels to a pixel of a picture 720 high
    float oct = max( 0.6 - log2( max( broad, 1e-5 ) ), 0.0 ), k = floor( oct ), f = smoothstep( 0.0, 1.0, oct - k );
    float lod = clamp( log2( max( unit * 1024.0, 1e-5 ) ) + k, 1.0, 7.5 );
    vec3  c = richOf( own + exp2( k ) * q, lod );
    return f > 0.0 ? mix( c, richOf( own + 2.0 * exp2( k ) * q, lod + 1.0 ), f ) : c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float see = 1.12 - 0.27 * clamp( sizeP, 0.0, 1.0 ); // cells over the picture's height
    float t = 0.05 * sceneTime + 0.09 * audioHarmAdvance + 6.2831853 * startSeed.x;
    vec2  tau = vec2( 0.28 + 0.2 * sin( 0.37 * t + 1.0 ), 0.98 );
    vec2  q = exp( -6.2831853 * tau.y ) * vec2( cos( 6.2831853 * tau.x ), sin( 6.2831853 * tau.x ) );
    // the factor: how much nearer, and how far round, everything comes with each throw
    float shrink = 0.62, wind = 1.75 + 0.9 * clamp( turnP, 0.0, 1.0 );
    vec2  mu = shrink * vec2( cos( wind ), sin( wind ) ), d1, d2;
    vec2  still = 0.27 * vec2( cos( t ), sin( t ) ); // the point that stays, on its way round the pole
    vec2  v = weier( still, tau, q, d1, d2 );
    vec2  c = cxDiv( mu, d1 ), b = still - cxMul( c, v );
    vec2  bend = cxDiv( 0.5 * cxMul( c, d2 ), mu - cxMul( mu, mu ) );
    vec2  z = rot2( 0.017 * sceneTime + 6.2831853 * startSeed.y ) * screenP() * see
              + 0.021 * vec2( sceneTime, 0.6 * sceneTime ) + startSeed.yz;
    vec2  dz = vec2( 1.0, 0.0 ), rest = vec2( 1.0, 0.0 );
    float n = 0.0;
    bool  home = false;
    vec2  pole_at = z - tau * floor( z.y / tau.y + 0.5 );
    pole_at.x -= floor( pole_at.x + 0.5 );
    for ( int i = 0; i < 17; ++i )
    {
        v = weier( z, tau, q, d1, d2 );
        z = cxMul( c, v ) + b;
        dz = cxMul( cxMul( c, d1 ), dz );
        n += 1.0;
        rest = z - still;
        if ( dot( rest, rest ) < 0.0016 )
        {
            home = true;
            break;
        }
        if ( dot( dz, dz ) > 1e9 )
            break;
    }
    vec2  k2 = rest + cxMul( bend, cxMul( rest, rest ) );
    float ln = log( max( length( k2 ), 1e-9 ) ), rate = -log( shrink );
    float turn = atan( k2.y, k2.x ) - n * wind;              // the angle of Koenigs' coordinate
    float x = ln / rate + n; // how many throws there are still to go (it falls by one each time)
    turn += wind * x;                                        // along the spiral on which a throw leads straight in
    float fold = length( dz ) / max( length( rest ), 1e-6 ); // so many times the picture is pressed together
    float arms = armsP < 0.5 ? 4.0 : 6.0;
    float run = 0.07 * sceneTime + 0.18 * audioAdvance;
    float a = x + run, y = turn / 6.2831853 * arms + 0.05 * sceneTime;
    float ka = floor( a ), kb = floor( y ), fa = a - ka, fb = y - kb;
    kb = mod( kb, arms );
    float pix = see / resolution.y, unit = fold * pix; // one pixel in the coordinate log(phi)
    float calm = home ? smoothstep( 0.4, 0.08, unit ) : 0.0;
    float fh = famHue(), who = hash21( vec2( ka + 40.5, kb * 5.0 + 0.5 ) );
    // the pieces' own upright coordinates: across the arm, and along it
    float ua = rate, ub = 6.2831853 / arms, skew = wind;
    vec2  s = vec2( ( fa - 0.5 ) * ua, ( fb - 0.5 ) * ub - skew * ( fa - 0.5 ) );
    vec3  photo = sharpOf( vec2( who, fract( who * 53.9 ) ), 0.3 * s, 0.3 * unit );
    float side = mod( kb, 2.0 );
    vec3  tint = side < 0.5 ? mix( famCol( fh, 0.3 ), famCol( fract( fh + 0.12 ), 0.8 ), fract( who * 7.7 ) )
                            : mix( famCol( fract( fh + 0.47 ), 0.4 ), famLight( fract( fh + 0.47 ), 0.6, 0.85 ),
                                   smoothstep( 0.35, 0.75, fract( who * 13.1 ) ) );
    vec3  col = mix( photo, tint * ( 0.2 + 1.2 * luma( photo ) ), 0.55 ) * ( side < 0.5 ? 0.62 : 1.1 );
    float slant = ub / sqrt( 1.0 + skew * skew / ( ua * ua ) ); // an arm's true width
    float da = min( fa, 1.0 - fa ) * ua, db = min( fb, 1.0 - fb ) * slant;
    float open1 = clamp( audioBassSlow, 0.0, 1.0 );
    float joint = min( 0.014 + 0.03 * open1, fold * see * ( 0.006 + 0.006 * open1 ) ),
          high = 0.55 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float soft = 0.22 * slant;
    col *= 1.0 + high * calm * ( exp( -fb * slant / soft ) - exp( -( 1.0 - fb ) * slant / soft ) );
    float line1 = smoothstep( joint - 0.7 * unit, joint + 0.7 * unit, db )
                  * mix( 1.0, smoothstep( 0.5 * joint - 0.7 * unit, 0.5 * joint + 0.7 * unit, da ), 0.75 );
    col = mix( famCol( fh, 0.3 ) * 0.05, col, line1 );
    // the lace round the pole, finer than the pixels: a soft heart
    float heart = length( pole_at );
    vec3  seed = richOf( 0.5
                             + 1.6 * vec2( pole_at.x * pole_at.x - pole_at.y * pole_at.y, 2.0 * pole_at.x * pole_at.y )
                                   / max( heart, 1e-3 ),
                         2.2 );
    vec3  core = mix( seed, famLight( fract( fh + 0.12 ), 0.5, 0.35 ) * ( 0.2 + 1.1 * luma( seed ) ), 0.5 )
                 * ( 0.2 + 0.8 * smoothstep( 0.16, 0.0, heart ) );
    col = mix( core, col, calm );
    finish( col );
}
