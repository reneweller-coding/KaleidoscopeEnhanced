#version 330 core
/*****************************************************************************\
 *                              EvertingRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fat glossy rings lie side by side to the horizon of the picture and turn inside out without end: gadroons,
 *  scales, quilted lozenges and strings of pearls well up at the outer rim, sweep over the crest and vanish in the
 *  hole, or come out of it; one ring after another opens wide and shows the flower, the melon or the small ring in
 *  its heart, and shuts over it again.
 *
 *  Why it works: a ring that rolls through its own hole keeps its shape, only its skin moves, so the picture is
 *  still and
 *  everything on it streams.  What goes round the ring a whole number of times while it goes round the tube closes
 *  up and
 *  makes a pinwheel; neighbours turn opposite ways, as wheels that touch must.  The packing has three classes of
 *  which no two
 *  alike touch, and each has a skin of its own.  A ring that grows fatter keeps touching its neighbours, so only
 *  its hole
 *  shuts.  The plane is bent by a map that keeps angles: circles stay all but circles, touching, at every size.
 *
 *  The music: the beat's energy rolls the rings and opens and shuts them (integrated); the slow bass blows the
 *  tubes up; the
 *  swell winds the skins more slanting.
 *
 *  Knobs: sizeP how many, bendP how different the sizes are, armsP how many to a ring, schemeP the palette.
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
uniform float bendP;   ///< Bend knob, 0..1.
uniform float armsP;   ///< Arms knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
const vec2   Lamp2 = vec2( -0.60, 0.80 );    ///< Toward the lamp, in the picture.
const vec3   Gold = vec3( 1.0, 0.76, 0.36 ); ///< The gold.

/**  A product of complex numbers.
 *
 * @param a  One. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  The map that swells the plane here and there, and its derivative.
 *
 * @param z    The place on the screen. (in)
 * @param t    The clock. (in)
 * @param der  The derivative, a complex number. (out)
 *
 * @return
 *   The place among the rings.
 **/
vec2 swellMap( vec2 z, float t, out vec2 der )
{
    float s = mix( 1.55, 2.25, sizeP ), a = mix( 0.105, 0.165, bendP );
    vec2  w = s * z, d = vec2( s, 0.0 );
    for ( int i = 0; i < 2; ++i )
    {
        float b = i == 0 ? 1.5 : 1.85, an = i == 0 ? 0.5 : 2.0;
        vec2  k = b * vec2( cos( an ), sin( an ) ),
              u = cmul( k, z ) + vec2( ( i == 0 ? 0.12 : -0.09 ) * t + 2.0 * float( i ), 0.0 );
        float e = exp( u.y ), ch = 0.5 * ( e + 1.0 / e ), sh = 0.5 * ( e - 1.0 / e );
        w += a * s / b * vec2( sin( u.x ) * ch, cos( u.x ) * sh );
        d += a * s / b * cmul( k, vec2( cos( u.x ) * ch, -sin( u.x ) * sh ) );
    }
    der = d;
    return w;
}

/**  A round body's colour in the light, seen from above.
 *
 * @param base  Its colour. (in)
 * @param at    The place on it in the picture, -1..1 in both ways. (in)
 *
 * @return
 *   The colour.
 **/
vec3 ballOf( vec3 base, vec2 at )
{
    return matGloss( base, normalize( vec3( 1.02 * at, sqrt( max( 1.05 - dot( at, at ), 0.05 ) ) ) ), 0.06 );
}

/**  Gold that stays gold when the room it reflects is dark: a share of the lamp's own light on it.
 *
 * @param n      The normal. (in)
 * @param rough  0 polished, 1 brushed. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 ore( vec3 n, float rough )
{
    float dif = max( dot( n, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    return 0.60 * matMetal( Gold, n, rough ) + Gold * ( 0.05 + 0.50 * dif * dif );
}

/**  A golden knob in the light, seen from above.
 *
 * @param at  The place on it in the picture, -1..1 in both ways. (in)
 *
 * @return
 *   The colour.
 **/
vec3 knobOf( vec2 at )
{
    return ore( normalize( vec3( 1.02 * at, sqrt( max( 1.05 - dot( at, at ), 0.05 ) ) ) ), 0.30 );
}

/**  A round tube's skin in the light.
 *
 * @param u       The place across the tube as seen, -1..1, outward. (in)
 * @param dir     The way outward from the ring's middle, in the picture. (in)
 * @param an      The angle round the ring. (in)
 * @param round1  The ring's radius here, in the tube's radii. (in)
 * @param skin    0 gadroons, 1 scales, 2 quilted lozenges, 3 gadroons and strings of pearls. (in)
 * @param ca      The first colour. (in)
 * @param cb      The second. (in)
 * @param arms    So many pairs go round the ring; negative: they wind the other way. (in)
 * @param roll    How far the skin has rolled. (in)
 * @param pu      A pixel in u. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tubeSkin( float u, vec2 dir, float an, float round1, int skin, vec3 ca, vec3 cb, float arms, float roll, float pu )
{
    float up = sqrt( max( 1.0 - u * u, 0.0 ) ), th = atan( u, up ), slant = 1.25 + 0.6 * clamp( audioSwell, 0.0, 1.0 ),
          T = th + roll, pt = pu / max( up, 0.2 );
    // the slope of the skin on the tube: round the ring, and round the tube
    vec2  sl = vec2( 0.0 );
    vec3  c = mix( ca, cb, 0.5 );
    float shade = 1.0, edge = 0.0;
    if ( skin == 1 )
    {
        // scales in rows, every row under the next one
        float N = 2.0 * abs( arms ) + 2.0, rows = 2.1, y = -sign( arms ) * T * rows, row = floor( y ),
              asp = N / ( rows * round1 * Tau ), over = 1.0;
        float fine = smoothstep( 0.30, 0.12, max( pt * rows, pu * N / ( Tau * round1 ) ) );
        for ( int i = 0; i < 3; ++i )
        {
            float j = row + 1.0 - float( i ), x = fract( an * N / Tau + 0.5 * ( j - 2.0 * floor( 0.5 * j ) ) ) - 0.5,
                  below = max( j + 0.5 - y, 0.0 ) * clamp( asp, 0.45, 0.80 );
            float l = length( vec2( x, below ) ), d = 0.5 - l;
            if ( d > 0.0 || i == 2 )
            {
                vec3 c0 = j - 2.0 * floor( 0.5 * j ) < 0.5 ? ca : cb;
                // vaulted, with a rib along the middle and a rolled hem
                float hem = smoothstep( 0.10, 0.080, d ) * smoothstep( 0.02, 0.12, below );
                sl = vec2( -2.0 * x + 0.55 * sign( x ) * exp( -abs( x ) * 26.0 ),
                           sign( arms ) * ( -1.7 * below + 0.35 ) )
                     * 1.05;
                edge = hem;
                c = mix( c, c0, fine );
                shade = mix( 0.80, over * ( 0.62 + 0.38 * smoothstep( 0.0, 0.16, d ) ), fine );
                break;
            }
            over = 1.0 - 0.60 * smoothstep( -0.20, 0.0, d ); // the next lies in the shade of this one
        }
        sl *= fine;
        edge *= fine;
    }
    else
    {
        // spiral gadroons; and a second set across them for the lozenges (the swell slants the skin, never the way it
        // has rolled: that only grows)
        float tilt1 = 2.0 * slant, wound = tilt1 * th + 3.1 * roll, g1 = ( arms * an + wound ) / 3.14159265,
              g2 = ( arms * an - wound ) / 3.14159265;
        vec2  G1 = vec2( arms / round1, tilt1 ) / 3.14159265, G2 = vec2( G1.x, -G1.y );
        float pg = pu * length( vec2( G1.x, G1.y / max( up, 0.2 ) ) ), fine = smoothstep( 0.50, 0.20, pg ),
              k1 = floor( g1 ), f1 = 2.0 * ( g1 - k1 ) - 1.0, p1 = k1 - 2.0 * floor( 0.5 * k1 );
        if ( skin == 2 )
        {
            float k2 = floor( g2 ), f2 = 2.0 * ( g2 - k2 ) - 1.0, p2 = k2 - 2.0 * floor( 0.5 * k2 ),
                  m = max( abs( f1 ), abs( f2 ) );
            sl = -( normalize( G1 ) * f1 * ( 0.35 + 0.65 * f1 * f1 )
                    + normalize( G2 ) * f2 * ( 0.35 + 0.65 * f2 * f2 ) )
                 * 0.95;
            c = mix( c, abs( p1 - p2 ) < 0.5 ? ca : cb, fine );
            shade = mix( 0.85, 0.42 + 0.58 * smoothstep( 1.0, 0.80, m ), fine );
            // a gold stud where four pillows meet
            float st = length( vec2( 1.0 - abs( f1 ), 1.0 - abs( f2 ) ) );
            edge = smoothstep( 0.34 + 2.0 * pg, 0.34 - 2.0 * pg, st );
            if ( edge > 0.0 )
            {
                sl = mix( sl,
                          ( normalize( G1 ) * sign( f1 ) * ( abs( f1 ) - 1.0 )
                            + normalize( G2 ) * sign( f2 ) * ( abs( f2 ) - 1.0 ) )
                              * -3.0,
                          edge );
                shade = mix( shade, 1.0, edge );
            }
        }
        else
        {
            bool strung = skin == 3 && p1 > 0.5;
            sl = -normalize( G1 ) * f1 * ( 0.30 + 0.80 * f1 * f1 ) * ( strung ? -0.6 : 1.15 );
            c = mix( c, p1 < 0.5 ? ca : cb, fine );
            shade = mix( 0.85, 0.40 + 0.60 * smoothstep( 1.0, 0.74, abs( f1 ) ), fine );
            if ( strung )
            {
                // a string of pearls lies in the hollow stripe
                float half1 = 0.5 / length( G1 ), n = 1.7 * tilt1 / 3.14159265, y = wound * 0.8658,
                      fy = fract( y ) - 0.5,
                      l = length(
                              vec2( f1 * half1, fy / ( 1.6 * n ) * length( G1 ) / max( G1.x * sign( G1.x ), 0.2 ) ) )
                          / ( 0.72 * half1 );
                float is = smoothstep( 1.0 + 3.0 * pg, 1.0 - 3.0 * pg, l );
                shade *= mix( 1.0, 0.55, smoothstep( 1.45, 1.0, l ) );
                sl = mix( sl,
                          vec2( normalize( G1 ) * f1 + normalize( vec2( -G1.y, G1.x ) ) * fy * 2.0 * sign( arms ) )
                              * -1.5,
                          is );
                c = mix( c, palOf( 4.0 ), is * fine );
                shade = mix( shade, 0.55 + 0.45 * smoothstep( 1.0, 0.6, l ), is );
            }
        }
        sl *= fine;
        edge *= fine;
    }
    vec2 side = vec2( -dir.y, dir.x );
    vec3 N0 = vec3( dir * u, up ),
         n = normalize( N0 - 0.80 * ( sl.y * vec3( dir * up, -u ) + sl.x * vec3( side, 0.0 ) ) );
    n.z = max( n.z, 0.08 );
    vec3 col = mix( matGloss( c, normalize( n ), 0.07 ) + 0.06 * c, ore( normalize( n ), 0.25 ), edge );
    return col * shade * smoothstep( 0.0, 2.5 * pu, 1.0 - abs( u ) ) * mix( 0.62, 1.0, smoothstep( 0.0, 0.45, up ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.8 * sceneTime + 1.4 * audioAdvance, ang = 6.28 * startSeed.x + 0.010 * sceneTime;
    vec2  z = rot2( ang ) * screenP(), der, w = swellMap( z, t, der ) + 9.0 * startSeed.yz + vec2( 0.05, 0.03 ) * t;
    float mag = length( der ), px = mag / resolution.y;
    vec2  c = der / mag;
    mat2  to_s = rot2( -ang ) * mat2( c.x, -c.y, c.y, c.x );
    // the nearest ring of a hexagonal packing with the step 1
    const vec2 S = vec2( 1.0, 1.7320508 );
    vec2       a = floor( w / S + 0.5 ), b = floor( w / S ) + 0.5, id, q;
    if ( dot( w - a * S, w - a * S ) < dot( w - b * S, w - b * S ) )
    {
        id = a;
        q = w - a * S;
    }
    else
    {
        id = b;
        q = w - b * S;
    }
    float r = length( q ), an = atan( q.y, q.x ), who = hash21( id * 2.0 + 41.0 ), who2 = hash21( id * 2.0 + 77.0 );
    vec2  cell = id * 2.0, dir = to_s * q / max( r, 1e-4 ); // whole numbers; the way outward in the picture
    float tri = floor( 0.5 * ( cell.x - cell.y ) + 0.5 ) - cell.y;
    tri -= 3.0 * floor( tri / 3.0 ); // three classes, no two alike touch
    float way = mod( cell.y, 2.0 ) < 0.5 ? 1.0 : -1.0, turns = way * ( who < 0.5 ? 1.0 : -1.0 );
    // every ring opens and shuts in its turn
    float open = sin( 0.42 * t + Tau * who ),
          tube = clamp( 0.160 + 0.068 * open + 0.030 * clamp( audioBassSlow, 0.0, 1.0 ), 0.09, 0.238 ), R = 0.5 - tube;
    vec3  c1 = palOf( 1.0 ), c2 = palOf( 2.0 ), c3 = palOf( 3.0 ), c4 = palOf( 4.0 ),
          deep1 = mix( palOf( 0.0 ), c1, 0.50 );
    int   skin = tri < 0.5 ? ( who2 < 0.55 ? 0 : 3 ) : tri < 1.5 ? 1
                                                                 : ( who2 < 0.70 ? 2 : 0 );
    vec3  ca = tri < 0.5 ? c1 : tri < 1.5 ? c2
                                          : ( who2 < 0.70 ? c1 : c3 ),
          cb = tri < 0.5 ? ( who2 < 0.55 ? c4 : deep1 ) : tri < 1.5 ? ( who2 < 0.5 ? c4 : c3 )
                                                                    : ( who2 < 0.70 ? c3 : c2 );
    float arms = way * ( 4.0 + floor( mix( 2.0, 5.0, armsP ) * fract( who * 17.0 ) + 0.5 * mix( 2.0, 6.0, armsP ) ) );
    float u = ( r - R ) / tube;
    vec3  col;
    if ( abs( u ) < 1.0 )
    {
        col = tubeSkin( u, dir, an, r / tube, skin, ca, cb, arms, turns * 0.50 * t, px / tube );
        // the neighbour toward the lamp shades the lowest part of the flank
        col *= 1.0 - 0.40 * smoothstep( 0.62, 1.0, u ) * smoothstep( -0.2, 0.8, dot( dir, Lamp2 ) );
    }
    else if ( u > 0.0 )
    {
        // the gaps between three rings: a fluted setting with a stone or a golden ball in it
        vec2 best = vec2( 9.0 );
        for ( int i = 0; i < 6; ++i )
        {
            float f = Tau * ( float( i ) + 0.5 ) / 6.0;
            vec2  o = q - 0.5773503 * vec2( cos( f ), sin( f ) );
            if ( dot( o, o ) < dot( best, best ) )
                best = o;
        }
        vec2 spot = floor( ( w - best ) * vec2( 2.0, 3.4641016 ) + 0.5 ); // the gap's own number, alike seen from all
                                                                          // three rings
        float l = length( best ), rib = 2.0 * fract( atan( best.y, best.x ) * 18.0 / Tau ) - 1.0;
        vec2  out1 = to_s * best / max( l, 1e-4 ), at = to_s * best / 0.058;
        col = matGloss( mix( palOf( 0.0 ), c2, 0.65 ),
                        normalize( vec3( out1 * -0.5 + vec2( -out1.y, out1.x ) * 0.7 * rib, 0.8 ) ), 0.2 )
              * ( 0.60 + 0.40 * smoothstep( 1.0, 0.6, abs( rib ) ) );
        col = mix( col, ore( normalize( vec3( out1 * clamp( ( l - 0.062 ) / 0.011, -1.0, 1.0 ), 0.6 ) ), 0.20 ),
                   smoothstep( px, -px, abs( l - 0.062 ) - 0.011 ) );
        col = mix( col, ballOf( hash21( spot + 5.0 ) < 0.5 ? c3 : c4, at ), smoothstep( px, -px, l - 0.053 ) );
        col *= mix( 0.45, 1.0, smoothstep( 0.0, 0.035, r - 0.5 ) );
    }
    else
    {
        // in the hole: a smaller ring that rolls the other way and a ball in it, or a flower, or a melon
        float hole = R - tube, small = smoothstep( 9.0, 22.0, hole / px ), xh = r / max( hole, 1e-3 ),
              ph = px / max( hole, 1e-3 );
        int   heart = who2 < 0.34 ? 0 : who2 < 0.67 ? 1
                                                    : 2;
        if ( heart == 0 )
        {
            float t2 = 0.33 * hole, R2 = hole - t2, u2 = ( r - R2 ) / t2;
            if ( abs( u2 ) < 1.0 )
                col = tubeSkin( u2, dir, an, r / t2, 0, tri < 0.5 ? c2 : c1, c4, -way * 5.0, -turns * 0.55 * t,
                                px / t2 );
            else
                col = knobOf( dir * r / max( hole - 2.0 * t2, 1e-3 ) ) * smoothstep( 0.0, 3.0 * ph, 1.0 - 3.0 * xh );
        }
        else if ( heart == 1 )
        {
            // eight vaulted petals round a golden button
            float sec = Tau / 16.0, aa = an + turns * 0.22 * t, k = mod( aa + sec, 2.0 * sec ) - sec,
                  tt = clamp( ( xh - 0.20 ) / 0.78, 0.0, 1.0 );
            float broad = 0.93 * sec * xh * sqrt( max( 1.0 - pow( abs( 2.0 * tt - 1.0 ), 3.0 ), 0.0 ) ),
                  d = broad - abs( k ) * xh, on = smoothstep( -ph, ph, d );
            vec2  side = vec2( -dir.y, dir.x );
            vec3  leaf = tri < 0.5 ? c3 : tri < 1.5 ? c1
                                                    : c2;
            col = deep1 * 0.7;
            col = mix(
                col,
                ( matGloss( mix( leaf, c4, 0.35 * smoothstep( 0.75, 0.2, tt ) ),
                            normalize( vec3( side * ( k / sec ) * 0.95 + dir * ( 1.5 * tt - 0.75 ), 0.8 ) ), 0.08 )
                  + 0.08 * leaf )
                    * ( 0.55 + 0.45 * smoothstep( 0.0, 0.08, d ) ),
                on );
            col = mix( col, knobOf( dir * xh / 0.25 ), smoothstep( ph, -ph, xh - 0.25 ) );
        }
        else
        {
            // a melon of twisted gores in a golden collar
            float gore = an * 10.0 / Tau + 0.8 * xh * xh + turns * 0.35 * t, gk = floor( gore ),
                  gx = 2.0 * ( gore - gk ) - 1.0;
            vec2  side = vec2( -dir.y, dir.x );
            vec3  base = gk - 2.0 * floor( 0.5 * gk ) < 0.5 ? ( tri < 0.5 ? c3 : c1 ) : c4;
            col = ballOf( base, dir * min( xh / 0.86, 1.0 ) * 0.95 + side * 0.42 * gx * smoothstep( 0.1, 0.5, xh ) )
                  * ( 0.50 + 0.50 * smoothstep( 1.0, 0.75, abs( gx ) ) );
            col = mix( col, ore( normalize( vec3( dir * clamp( ( xh - 0.92 ) / 0.08, -1.0, 1.0 ), 0.6 ) ), 0.20 ),
                       smoothstep( -ph, ph, xh - 0.84 ) );
        }
        // too small to be seen, it is one calm knob
        col = mix( ballOf( c3, dir * xh ), col, small );
        // it lies in the shade of the large one
        float sh = smoothstep( -0.05, 0.05, hole - length( q + transpose( to_s ) * Lamp2 * 0.055 ) );
        col *= mix( 0.42, 1.0, sh ) * mix( 0.40, 1.0, smoothstep( 0.0, 0.035, hole - r ) );
    }
    matFinish( col );
}
