#version 330 core
/*****************************************************************************\
 *                              MirroredRegalia.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A real kaleidoscope whose loose pieces are jewellery in relief: a broad band of stones, twisted cords, strings
 *  of pearls, a leafed rosette, a golden ring and a great stone wander over one another behind the mirrors, and the
 *  mirrors make stars, wreaths and interlaced courts of them that open, touch and turn into one another, over one
 *  great enamelled rosette.
 *
 *  Why it works: three mirrors at 30, 60 and 90 degrees fill the plane without a seam, so a straight cord that only
 *  turns
 *  becomes a star, a hexagon, a net.  The place is folded, but the lamp is not: every reflected piece is lit in the
 *  picture, from
 *  the upper left, and throws its shadow there; so the mirrored picture looks like one carved thing.
 *
 *  The music: the beat's energy moves the pieces and runs stones and pearls along their bands (integrated); the
 *  slow bass rounds the stones; the swell opens the rosette.
 *
 *  Knobs: sizeP how large the mirrors' triangle, pathP which ways the pieces go, stonesP how many stones a band
 *  has, schemeP
 *  the palette.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP;   ///< Size knob, 0..1.
uniform float pathP;   ///< Path knob, 0..1.
uniform float stonesP; ///< Stones knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
// ---- materials and palettes (29.12.2026) ----
/**  One colour of the scene's palette.
 *
 * @param role  0 the dark ground, 1 the main colour, 2 the second (always of another hue than the main one, so that
 *              no picture is of one colour), 3 the accent (use little of it), 4 the light one; between two whole
 *              numbers their mixture. (in)
 *
 * @return
 *   The colour, linear enough to be multiplied by a light.
 *
 * Fifteen palettes of five colours each, made to go together; the knob schemeP chooses one for as long as the scene
 * runs.  The harmony turns all of them a little (at most 0.016 of the circle).
 **/
vec3 palOf( float role )
{
    const vec3 P[75] = vec3[75](
        vec3( 0.02, 0.04, 0.10 ), vec3( 0.05, 0.22, 0.52 ), vec3( 0.86, 0.62, 0.22 ), vec3( 0.80, 0.16, 0.12 ),
        vec3( 0.96, 0.90, 0.76 ), vec3( 0.03, 0.09, 0.10 ), vec3( 0.02, 0.45, 0.47 ), vec3( 0.95, 0.42, 0.30 ),
        vec3( 0.99, 0.78, 0.30 ), vec3( 0.97, 0.93, 0.84 ), vec3( 0.07, 0.02, 0.12 ), vec3( 0.32, 0.08, 0.50 ),
        vec3( 0.88, 0.16, 0.46 ), vec3( 1.00, 0.68, 0.20 ), vec3( 0.98, 0.86, 0.80 ), vec3( 0.06, 0.03, 0.03 ),
        vec3( 0.62, 0.13, 0.08 ), vec3( 0.10, 0.56, 0.60 ), vec3( 0.97, 0.55, 0.18 ), vec3( 0.97, 0.90, 0.76 ),
        vec3( 0.02, 0.04, 0.09 ), vec3( 0.01, 0.40, 0.36 ), vec3( 0.58, 0.24, 0.82 ), vec3( 1.00, 0.70, 0.34 ),
        vec3( 0.96, 0.95, 0.86 ), vec3( 0.03, 0.03, 0.10 ), vec3( 0.10, 0.14, 0.46 ), vec3( 0.96, 0.26, 0.12 ),
        vec3( 0.12, 0.70, 0.72 ), vec3( 0.97, 0.96, 0.92 ), vec3( 0.04, 0.03, 0.12 ), vec3( 0.14, 0.17, 0.62 ),
        vec3( 0.98, 0.44, 0.62 ), vec3( 0.18, 0.66, 0.86 ), vec3( 0.92, 0.95, 1.00 ), vec3( 0.10, 0.03, 0.04 ),
        vec3( 0.58, 0.05, 0.14 ), vec3( 0.13, 0.30, 0.42 ), vec3( 0.93, 0.55, 0.50 ), vec3( 0.98, 0.90, 0.84 ),
        vec3( 0.07, 0.02, 0.05 ), vec3( 0.66, 0.16, 0.24 ), vec3( 0.28, 0.68, 0.70 ), vec3( 1.00, 0.78, 0.26 ),
        vec3( 0.97, 0.94, 0.88 ), vec3( 0.02, 0.05, 0.14 ), vec3( 0.10, 0.36, 0.66 ), vec3( 0.98, 0.56, 0.18 ),
        vec3( 0.99, 0.84, 0.40 ), vec3( 0.90, 0.95, 0.96 ), vec3( 0.06, 0.02, 0.07 ), vec3( 0.46, 0.10, 0.34 ),
        vec3( 0.24, 0.62, 0.60 ), vec3( 0.98, 0.76, 0.34 ), vec3( 0.95, 0.90, 0.92 ), vec3( 0.04, 0.02, 0.09 ),
        vec3( 0.22, 0.15, 0.48 ), vec3( 0.95, 0.68, 0.24 ), vec3( 0.14, 0.72, 0.70 ), vec3( 0.98, 0.94, 0.86 ),
        vec3( 0.02, 0.08, 0.12 ), vec3( 0.08, 0.42, 0.56 ), vec3( 0.96, 0.36, 0.22 ), vec3( 0.62, 0.86, 0.80 ),
        vec3( 0.96, 0.98, 0.94 ), vec3( 0.01, 0.06, 0.06 ), vec3( 0.02, 0.37, 0.29 ), vec3( 0.97, 0.68, 0.24 ),
        vec3( 0.18, 0.36, 0.92 ), vec3( 0.98, 0.95, 0.84 ), vec3( 0.03, 0.05, 0.08 ), vec3( 0.09, 0.37, 0.50 ),
        vec3( 0.90, 0.48, 0.22 ), vec3( 0.46, 0.82, 0.96 ), vec3( 0.95, 0.92, 0.86 ) );
    int   s = clamp( int( schemeP * 14.999 ), 0, 14 ) * 5;
    float r = clamp( role, 0.0, 3.9999 );
    int   k = int( r );
    vec3  c = mix( P[s + k], P[s + k + 1], r - float( k ) );
    // the harmony's turn: round the grey axis, small, so that the palette stays itself
    float a = 0.10 * sin( hueP ), ca = cos( a ), sa = sin( a );
    vec3  g = vec3( 0.57735027 );
    return max( c * ca + cross( g, c ) * sa + g * dot( g, c ) * ( 1.0 - ca ), 0.0 );
}

/**  The normal of a surface seen from above.
 *
 * @param slope  How it rises to the right and upward. (in)
 *
 * @return
 *   The normal, z toward the viewer.
 **/
vec3 matNormal( vec2 slope )
{
    return normalize( vec3( -slope, 1.0 ) );
}

/**  What a shining surface reflects: a room of the photo's own soft light and two long windows, upper left and right.
 *
 * @param n      The normal. (in)
 * @param rough  0 a mirror, 1 a dull sheen. (in)
 *
 * @return
 *   The light.
 **/
vec3 matRoom( vec3 n, float rough )
{
    vec3 r = reflect( vec3( 0.0, 0.0, -1.0 ), n );
    vec3 c = imgLod( 0.5 + 0.42 * r.xy, 5.5 + 1.5 * rough );
    c = mix( vec3( luma( c ) ), c, 0.65 ); // a passing red patch must not tint every white
    float up = 0.5 + 0.5 * dot( r.xy, vec2( -0.5, 0.86 ) );
    vec2  q = rot2( 0.42 ) * r.xy;
    float w = 0.05 + 0.3 * rough;
    float win = smoothstep( 0.15 + w, 0.15 - w * 0.5, abs( q.x + 0.42 ) )
                * smoothstep( 0.62 + w, 0.62 - w, abs( q.y - 0.22 ) );
    float low = smoothstep( 0.07 + w, 0.07 - w * 0.5, abs( q.x - 0.66 ) )
                * smoothstep( 0.5 + w, 0.5 - w, abs( q.y + 0.1 ) );
    return c * ( 0.25 + 0.6 * up ) + vec3( 1.0, 0.97, 0.92 ) * ( 1.5 * win + 0.45 * low ) / ( 1.0 + 1.6 * rough );
}

/**  Lacquer, glaze, polished stone: the colour under a clear shining coat.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param rough  0 lacquer, 0.4 china, 1 matt paint. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matGloss( vec3 base, vec3 n, float rough )
{
    float dif = max( dot( n, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    float f = 0.16 + 0.84 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 3.0 );
    return base * ( 0.30 + 1.05 * dif ) + matRoom( n, rough ) * f * ( 1.0 - 0.75 * rough ) * 1.5;
}

/**  Metal: only the room's light, in the metal's colour.
 *
 * @param tint   The metal's colour: palOf(4) silver, (1.0, 0.76, 0.36) gold, (0.95, 0.55, 0.38) copper. (in)
 * @param n      The normal. (in)
 * @param rough  0 polished, 1 brushed. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matMetal( vec3 tint, vec3 n, float rough )
{
    vec3 room = matRoom( n, rough );
    return tint * ( 0.10 + 0.8 * room + 0.35 * vec3( luma( room ) ) );
}

/**  The colours of a thin film (soap, nacre, beetle, tempered steel).
 *
 * @param path  The film's thickness times the view's cosine, in turns of green light: 0.8..3 is colourful. (in)
 *
 * @return
 *   The colour, mean 0.5.
 **/
vec3 matFilm( float path )
{
    return 0.5 - 0.5 * cos( 6.2831853 * path * vec3( 0.84, 1.0, 1.2 ) );
}

/**  A pale thing's shade takes the colour of what stands round it: ivory lit, blue or rose where the lamp does not
 * reach, never the grey of a dirty white.
 *
 * @param col  The lit colour. (in)
 *
 * @return
 *   The colour.
 *
 * And the shade of gold and yellow goes to orange and copper, as a painter has it, not to a muddy olive.  Other colours
 * and full light are left as they are.
 **/
vec3 matShade( vec3 col )
{
    float hi = max( col.r, max( col.g, col.b ) ),
          pale = 1.0 - smoothstep( 0.14, 0.40, ( hi - min( col.r, min( col.g, col.b ) ) ) / max( hi, 1e-3 ) );
    vec3  round1 = palOf( 1.0 );
    float gold = smoothstep( 0.52, 0.68, col.g / max( col.r, 1e-3 ) )
                 * ( 1.0 - smoothstep( 0.98, 1.10, col.g / max( col.r, 1e-3 ) ) )
                 * smoothstep( 0.30, 0.60, ( col.r - col.b ) / max( col.r, 1e-3 ) );
    col *= mix( vec3( 1.0 ), vec3( 1.10, 0.80, 0.86 ), gold * ( 1.0 - smoothstep( 0.22, 0.78, hi ) ) );
    return col
           * mix( vec3( 1.0 ), min( round1 / max( luma( round1 ), 0.02 ), 2.6 ),
                  0.34 * pale * smoothstep( 0.02, 0.16, hi ) * ( 1.0 - smoothstep( 0.42, 0.82, hi ) ) );
}

/**  The last step of a scene of materials: like finish(), but light colours stay light (white comes out at 0.9, not
 * at 0.74).
 *
 * @param col  The picture. (in)
 **/
void matFinish( vec3 col )
{
    vec3 t = matShade( max( col, 0.0 ) * ( 0.94 + 0.1 * audioLevel ) );
    t /= 1.0 + 0.12 * max( t.r, max( t.g, t.b ) );
    float over = max( max( t.r, max( t.g, t.b ) ) - 0.8, 0.0 );
    t = mix( t, vec3( luma( t ) ), 0.35 * over / ( 0.3 + over ) );
    fragColor = vec4( clamp( t / ( 1.0 + 0.4 * over ), 0.0, 1.0 ), 1.0 );
}

uniform vec3 startSeed;                      ///< Three random numbers of this appearance.
const float  Tau = 6.2831853;                ///< A full turn.
const vec3   Gold = vec3( 1.0, 0.75, 0.35 ); ///< The settings' metal.
mat2         gBack;                          ///< From behind the mirrors to the picture.
float        gPx;                            ///< A pixel.

/**  Folds a place into the mirrors' triangle.
 *
 * @param w     The place. (in)
 * @param a     The triangle's long side. (in)
 * @param back  The turn, mirrored or not, that leads a direction back. (out)
 *
 * @return
 *   The place in the triangle: its sharp corner lies at the origin, the right angle at (a, 0).
 **/
vec2 mirrors( vec2 w, float a, out mat2 back )
{
    vec2  S = 2.0 * a * vec2( 1.0, 1.7320508 ), c1 = floor( w / S + 0.5 ) * S, c2 = ( floor( w / S ) + 0.5 ) * S;
    vec2  q = dot( w - c1, w - c1 ) < dot( w - c2, w - c2 ) ? w - c1 : w - c2;
    float k = floor( atan( q.y, q.x ) / ( Tau / 6.0 ) + 0.5 ) * Tau / 6.0;
    vec2  e = vec2( cos( k ), sin( k ) ), f = vec2( -e.y, e.x );
    float y = dot( q, f ), s = y < 0.0 ? -1.0 : 1.0;
    back = mat2( e, s * f );
    return vec2( dot( q, e ), abs( y ) );
}

/**  Where a piece is at the moment.
 *
 * @param i  Its number. (in)
 * @param a  The triangle's long side. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   Its place.
 **/
vec2 wayOf( float i, float a, float t )
{
    vec2 h = hash22( vec2( i + 3.0, floor( 5.0 * pathP ) + 1.0 ) ), v = 0.16 + 0.12 * h;
    return a * ( vec2( 0.52, 0.20 ) + vec2( 0.50, 0.36 ) * sin( v * t + Tau * h.yx + Tau * startSeed.xy ) );
}

/**  Lays a lit piece over the picture.
 *
 * @param col  The picture. (inout) (in,out)
 * @param lit  The piece's colour. (in)
 * @param d    The distance to its outline, positive inside. (in)
 **/
void put( inout vec3 col, vec3 lit, float d )
{
    col = mix( col * mix( 0.40, 1.0, smoothstep( 0.0, 0.016, -d ) ), lit, smoothstep( -0.7 * gPx, 0.7 * gPx, d ) );
}

/**  A normal from a slope behind the mirrors.
 *
 * @param s  The slope. (in)
 *
 * @return
 *   The normal in the picture.
 **/
vec3 norm1( vec2 s )
{
    return matNormal( gBack * s );
}

/**  A twisted golden or enamelled cord.
 *
 * @param x     Across, -1..1. (in)
 * @param s     Along, in half breadths. (in)
 * @param side  The way across. (in)
 * @param c1    One strand's colour. (in)
 * @param c2    The other's; the third is gold. (in)
 * @param see   How well its strands are seen, 0..1. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 cordOf( float x, float s, vec2 side, vec3 c1, vec3 c2, float see )
{
    vec2  run = vec2( -side.y, side.x );
    float w = s / 1.55 + 0.62 * asin( clamp( x, -0.99, 0.99 ) ), k = floor( w ), f = 2.0 * ( w - k ) - 1.0,
          id = mod( k + 900.0, 3.0 );
    vec3 n = norm1( side * -1.15 * x / sqrt( max( 1.0 - 0.9 * x * x, 0.12 ) ) - ( run + 0.7 * side ) * 0.75 * f * see );
    vec3  c = id < 0.5 ? matMetal( Gold, n, 0.28 ) + 0.10 * Gold : matGloss( id < 1.5 ? c1 : c2, n, 0.12 );
    return c * mix( 1.0, 0.30 + 0.70 * smoothstep( 1.0, 0.62, abs( f ) ), see )
           * ( 0.45 + 0.55 * smoothstep( 1.0, 0.7, abs( x ) ) );
}

/**  The shadow of a thing that lies above.
 *
 * @param d  How far the place lies inside the thing's shadow. (in)
 * @param w  How soft the shadow's edge is. (in)
 *
 * @return
 *   What is left of the light, 0.44 to 1.
 **/
float shadeOf( float d, float w )
{
    return mix( 0.44, 1.0, smoothstep( 0.010, -w, d ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float a = mix( 0.50, 0.72, sizeP ), t = 0.85 * sceneTime + 1.4 * audioAdvance,
          ang = Tau * startSeed.z + 0.014 * sceneTime;
    float bass = clamp( audioBassSlow, 0.0, 1.0 ), swell = clamp( audioSwell, 0.0, 1.0 );
    gPx = 1.0 / resolution.y;
    float px = gPx;
    vec2  w = rot2( ang ) * screenP() + vec2( 0.35, 0.22 ) * a + vec2( 0.010, 0.006 ) * sceneTime;
    mat2  back, to_s = rot2( -ang ), b2;
    vec2  lamp_w = rot2( ang ) * vec2( -0.55, 0.75 ), q = mirrors( w, a, back ),
          qs = mirrors( w + lamp_w * 0.030, a, b2 ), qh = mirrors( w + lamp_w * 0.050, a, b2 );
    gBack = to_s * back;
    vec3 c0 = palOf( 0.0 ), c1 = palOf( 1.0 ), c2 = palOf( 2.0 ), c3 = palOf( 3.0 ), c4 = palOf( 4.0 );
    // the pieces' places
    vec2  m_band = wayOf( 1.0, a, t ), m_rose = wayOf( 2.0, a, t ), m_ring = wayOf( 3.0, a, 1.2 * t ),
          m_gem = wayOf( 4.0, a, 1.25 * t ), m_sun = wayOf( 5.0, a, 0.8 * t );
    float r_band = a * ( 0.56 + 0.10 * sin( 0.17 * t + 1.0 ) ), h_band = 0.050,
          r_ring = a * ( 0.36 + 0.07 * sin( 0.21 * t + 4.0 ) ), h_ring = 0.019;
    float a1 = 0.105 * t + Tau * startSeed.y, a2 = -0.085 * t + Tau * startSeed.x + 1.0;
    vec2  n1 = vec2( cos( a1 ), sin( a1 ) ), n2 = vec2( cos( a2 ), sin( a2 ) ), mid = a * vec2( 0.62, 0.20 );
    float o1 = 0.22 * a * sin( 0.19 * t ), o2 = 0.26 * a * sin( 0.16 * t + 2.0 ), h_cord = 0.026, h_pearl = 0.021,
          r_gem = 0.088, r_rose = 0.185 * ( 0.9 + 0.2 * swell );
    // the ground: one great enamelled rosette round a wandering middle; a wreath of tongues, a row of round stones, a
    // wreath of tongues that look inward and a plain moulding follow one another, so it is never a wall of bricks
    vec2        v = q - m_sun;
    float       r = max( length( v ), 1e-4 ), th = atan( v.y, v.x );
    const float H = 0.080;
    vec2        o = v / r, si = vec2( -o.y, o.x );
    float       ib = floor( r / H + 0.5 ), sort1 = mod( ib, 4.0 ), N = max( 6.0 * ib, 1.0 ),
                way1 = mod( ib, 2.0 ) < 0.5 ? 1.0 : -1.0, A = N * ( th / Tau + way1 * 0.030 * t / max( ib, 1.0 ) ),
                ia = floor( A ), dc, inner = 1.0;
    vec2 cu = vec2( ( A - ia - 0.5 ) * Tau * ib * H / N, r - ib * H ), hs = vec2( Tau * ib * H / N, H ) * 0.5 - 0.0035,
         up;
    vec3        base1;
    if ( ib < 0.5 || sort1 == 1.0 )
    {
        // a round stone, high and smooth
        vec2  e = ib < 0.5 ? vec2( 0.0, r ) / 0.040 : cu / vec2( 0.92 * hs.x, 0.86 * hs.y );
        float l = length( e );
        dc = ( 1.0 - l ) * 0.86 * hs.y;
        up = e * 1.35 * l * l;
        base1 = ib > 0.5 && mod( ia, 6.0 ) < 0.5 ? c3 : c2;
    }
    else if ( sort1 == 3.0 )
    {
        // a plain moulding, half round
        float y = cu.y / hs.y;
        dc = hs.y - abs( cu.y );
        up = vec2( 0.0, 1.25 * y / sqrt( max( 1.0 - 0.88 * y * y, 0.12 ) ) );
        base1 = mix( c1, c0, 0.45 );
    }
    else
    {
        // a tongue with a round end and a drop set into it
        float s1 = sort1 < 0.5 ? 1.0 : -1.0, y = s1 * cu.y, y0 = hs.y - hs.x, side1 = cu.x < 0.0 ? -1.0 : 1.0;
        bool  end1 = y > y0;
        float wide = hs.x - abs( cu.x ), foot = y + hs.y;
        dc = end1 ? hs.x - length( vec2( cu.x, y - y0 ) ) : min( wide, foot );
        up = end1          ? vec2( cu.x, y - y0 ) / max( length( vec2( cu.x, y - y0 ) ), 1e-5 )
             : wide < foot ? vec2( side1, 0.0 )
                           : vec2( 0.0, -1.0 );
        up *= 1.15 * smoothstep( 0.016, 0.0, dc );
        vec2  e = vec2( cu.x / 0.46, ( y - 0.10 * hs.y ) / ( 0.62 + 0.20 * clamp( -y / hs.y, -1.0, 1.0 ) ) ) / hs.y;
        float l = length( e ), in1 = smoothstep( 1.0 + px / ( 0.5 * hs.y ), 1.0 - px / ( 0.5 * hs.y ), l );
        up = mix( up, vec2( e.x, e.y ) * 1.25 * l, in1 );
        inner = 0.45 + 0.55 * smoothstep( 0.0, 0.16, abs( l - 1.0 ) );
        base1 = c1 * mix( sort1 < 0.5 ? 1.0 : 0.72, sort1 < 0.5 ? 1.30 : 1.05, in1 );
        up.y *= s1;
    }
    vec3 col = matGloss( base1, norm1( ( si * up.x + o * up.y ) * -1.0 ), 0.20 ) * inner;
    // each piece in a thin golden wire, deep enamel between the wires
    vec3 bed = mix( mix( c0, c1, 0.45 ) * 0.50, matMetal( Gold, norm1( o * 0.3 ), 0.4 ) * 0.75,
                    smoothstep( -0.0032 - px, -0.0032 + px, dc ) );
    col = mix( bed, col, smoothstep( -px, px, dc ) ) * ( 0.45 + 0.55 * smoothstep( -0.001, 0.010, abs( dc ) ) );
    // what lies above throws its shadow, one after the other
    // the band of stones
    v = q - m_band;
    r = max( length( v ), 1e-4 );
    o = v / r;
    si = vec2( -o.y, o.x );
    th = atan( v.y, v.x );
    float d = h_band - abs( r - r_band );
    col *= shadeOf( h_band - abs( length( qs - m_band ) - r_band ), 0.040 );
    if ( d > -px )
    {
        float M = stonesP < 0.5 ? 21.0 : 27.0, st = M / Tau * th + 0.32 * t, k = floor( st ),
              y = ( r - r_band ) / h_band, len = Tau * r_band / M;
        vec2  e = vec2( ( st - k - 0.5 ) * len, r - r_band ), rad = vec2( 0.43 * len, 0.70 * h_band );
        float l = length( e / rad ), id = mod( k + 900.0, 3.0 ), ds = ( 1.0 - l ) * min( rad.x, rad.y );
        vec2  way = e / ( rad * rad );
        way = ( si * way.x + o * way.y ) / max( length( way ), 1e-4 );
        vec3 lit = matGloss( mix( c0, c1, 0.30 ), norm1( o * 0.7 * y ), 0.3 );
        put( lit, matMetal( Gold, norm1( way * 1.0 ), 0.3 ), ds + 0.006 );
        put( lit, matGloss( id < 0.5 ? c3 : id < 1.5 ? c4 * 0.92
                                                     : c2,
                            norm1( -way * ( 1.3 + 0.4 * bass ) * l * l * l ), 0.06 )
                      * ( 0.5 + 0.5 * smoothstep( 1.0, 0.75, l ) ),
             ds );
        float rim = 0.0075, g = abs( abs( y ) * h_band - h_band + rim ) - rim;
        lit = mix( lit * mix( 0.45, 1.0, smoothstep( 0.0, 0.012, g ) ),
                   matMetal( Gold,
                             norm1( o * sign( y ) * ( h_band - abs( y ) * h_band - rim ) / rim * -1.2
                                    * smoothstep( 0.8, 2.5, rim / px ) * -1.0 ),
                             0.3 ),
                   smoothstep( px, -px, g ) );
        put( col, lit, d );
    }
    // the first cord
    float x = dot( q - mid, n1 ) - o1;
    col *= shadeOf( h_cord - abs( dot( qs - mid, n1 ) - o1 ), 0.038 );
    if ( abs( x ) < h_cord + px )
        put( col,
             cordOf( x / h_cord, ( dot( q - mid, vec2( -n1.y, n1.x ) ) + 0.05 * t ) / h_cord, n1, c2, c4 * 0.9,
                     smoothstep( 3.0, 7.0, h_cord / px ) ),
             h_cord - abs( x ) );
    // the leafed rosette: eight leaves over eight
    v = q - m_rose;
    r = max( length( v ), 1e-4 );
    vec2  vs = qs - m_rose;
    float spin = 0.16 * t;
    for ( int k = 0; k < 2; ++k )
    {
        float turn = ( k == 0 ? 1.0 : -1.0 ) * spin + ( k == 0 ? 0.0 : 0.3926991 ),
              L = r_rose * ( k == 0 ? 1.0 : 0.70 ), sec = Tau / 8.0;
        th = atan( v.y, v.x ) - turn;
        float kk = floor( th / sec + 0.5 ), f = th - kk * sec, u = r * cos( f ), z = r * sin( f ),
              m = clamp( u / L, 0.0, 1.0 );
        float wide = 0.40 * L * pow( max( 4.0 * m * ( 1.0 - m ), 0.0 ), 0.65 ) * ( 1.15 - 0.4 * m )
                     * ( 0.85 + 0.2 * swell );
        d = min( ( wide - abs( z ) ) * 0.85, L - u );
        float ts = atan( vs.y, vs.x ) - turn, fs = ts - floor( ts / sec + 0.5 ) * sec, us = length( vs ) * cos( fs ),
              ms = clamp( us / L, 0.0, 1.0 );
        col *= shadeOf( min( ( 0.40 * L * pow( max( 4.0 * ms * ( 1.0 - ms ), 0.0 ), 0.65 ) * ( 1.15 - 0.4 * ms )
                               - abs( length( vs ) * sin( fs ) ) )
                                 * 0.85,
                             L - us ),
                        0.030 );
        if ( d > -px )
        {
            float an = kk * sec + turn, sg = z < 0.0 ? -1.0 : 1.0, vw = 0.026, ve = ( u - 0.8 * abs( z ) ) / vw,
                  vf = 2.0 * ( ve - floor( ve ) ) - 1.0, sv = smoothstep( 3.0, 7.0, vw / px );
            vec2  ax = vec2( cos( an ), sin( an ) ), ay = vec2( -ax.y, ax.x );
            vec3  tone = ( k == 0 ? c2 : c1 ) * ( 0.78 + 0.35 * m ),
                  lit = matGloss(
                      tone,
                      norm1( ax * ( 0.4 * vf * sv - 0.35 )
                             + ay * sg * ( 0.95 * exp( -abs( z ) / 0.010 ) - 0.95 * abs( z ) / max( wide, 1e-3 ) ) ),
                      0.14 );
            lit *= mix( 1.0, 0.55 + 0.45 * smoothstep( 1.0, 0.65, vf ), sv );
            float rim = 0.006;
            lit = mix(
                lit,
                matMetal( Gold, norm1( ay * sg * -1.0 * ( d - rim ) / rim * smoothstep( 0.8, 2.5, rim / px ) ), 0.3 ),
                smoothstep( px, -px, abs( d - rim ) - rim ) );
            put( col, lit, d );
        }
    }
    d = 0.036 - r;
    put( col, matMetal( Gold, norm1( v / r * 1.2 ), 0.3 ), d + 0.010 );
    put( col, matGloss( c3, norm1( -v / 0.036 * 1.4 ), 0.06 ), d );
    // the golden ring, a cord
    v = q - m_ring;
    r = max( length( v ), 1e-4 );
    col *= shadeOf( h_ring - abs( length( qs - m_ring ) - r_ring ), 0.034 );
    d = h_ring - abs( r - r_ring );
    if ( d > -px )
    {
        const float turns = 48.0; // threefold, or the strands' colours would not close
        put( col,
             cordOf( ( r - r_ring ) / h_ring, ( atan( v.y, v.x ) / Tau * turns - 0.5 * t ) * 1.55, v / r, Gold * 0.8,
                     c1, smoothstep( 3.0, 7.0, h_ring / px ) ),
             d );
    }
    // the string of pearls
    x = dot( q - mid, n2 ) - o2;
    col *= shadeOf( h_pearl - abs( dot( qs - mid, n2 ) - o2 ), 0.034 );
    if ( abs( x ) < h_pearl + px )
    {
        float P = 2.12 * h_pearl, s = ( dot( q - mid, vec2( -n2.y, n2.x ) ) - 0.06 * t ) / P, k = floor( s ), l;
        vec2  e = vec2( x, ( s - k - 0.5 ) * P );
        l = length( e ) / h_pearl;
        vec2 way = n2 * e.x + vec2( -n2.y, n2.x ) * e.y;
        vec3 n = norm1( -way / h_pearl * 1.4 * l ),
             pearl = mod( k + 900.0, 5.0 ) < 0.5
                         ? c3
                         : c4 * 0.95 * mix( vec3( 1.0 ), 0.6 + 0.8 * matFilm( 1.1 + 0.9 * ( 1.0 - n.z ) ), 0.3 );
        put( col, matMetal( Gold, norm1( n2 * -1.0 * x / 0.007 ), 0.3 ), 0.007 - abs( x ) );
        put( col, matGloss( pearl, n, 0.08 ) * ( 0.5 + 0.5 * smoothstep( 1.0, 0.7, l ) ), h_pearl * ( 1.0 - l ) );
    }
    // the great stone
    v = q - m_gem;
    r = max( length( v ), 1e-4 );
    o = v / r;
    col *= mix( 0.45, 1.0, smoothstep( -0.01, 0.060, length( qh - m_gem ) - r_gem - 0.020 ) );
    d = r_gem - r;
    if ( d > -0.03 )
    {
        float M = 20.0, st = M / Tau * atan( v.y, v.x ) - 0.2 * t, k = floor( st ), br = 0.0125, rb = r_gem + 0.010;
        vec2  e = vec2( ( st - k - 0.5 ) * Tau / M * rb, r - rb );
        float l = length( e );
        put( col, matMetal( Gold, norm1( o * 0.6 ), 0.3 ), 0.024 + d );
        put( col, matMetal( Gold, norm1( ( vec2( -o.y, o.x ) * e.x + o * e.y ) / br * -1.2 ), 0.25 ), br - l );
        float e1 = r / r_gem, sec = Tau / 16.0, an = atan( v.y, v.x ) + 0.1 * t, f = abs( mod( an, 2.0 * sec ) - sec ),
              star = cos( f ) * e1, fw = ( floor( an / ( 2.0 * sec ) ) + 0.5 ) * 2.0 * sec - 0.1 * t;
        // cut in facets round a table
        vec2 fd = vec2( cos( fw ), sin( fw ) ), lamp_f = transpose( gBack ) * vec2( -0.55, 0.75 );
        bool table = star < 0.50;
        vec3 n = norm1( table ? -o * 0.12 : -fd * ( star < 0.78 ? 0.55 : 1.15 ) );
        vec3 stone = matGloss( c3 * ( table ? 0.80 : 0.58 + 0.80 * abs( fract( 2.0 * f / sec ) - 0.5 ) ), n, 0.03 )
                     + c3 * 0.30 * pow( max( dot( -o * e1, normalize( lamp_f ) ), 0.0 ), 2.0 );
        stone *= 0.55 + 0.45 * smoothstep( 0.0, 0.010, min( abs( star - 0.50 ), abs( star - 0.78 ) ) );
        put( col, stone, d );
    }
    matFinish( col );
}
