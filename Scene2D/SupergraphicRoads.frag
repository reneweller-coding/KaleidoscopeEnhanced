#version 330 core
/*****************************************************************************\
 *                              SupergraphicRoads.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERGRAPHIC ROADS: the painted walls of the seventies without an end: broad roads of parallel stripes that run
 *  straight, turn in quarter circles and pass over and under each other, one net above another.
 *
 *  Every row and every column of the plan has a direction of its own; so in every tile one road comes in lying and
 *  one standing, and they either cross or exchange their ways.  That keeps all roads whole and gives each of them a
 *  direction, for ever.  The stripes change their colour in long round-headed runs that travel along the road, each
 *  stripe at its own pace.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the colours run along the roads (integrated)
 *    audioBassSlow -> the roads grow broader, the gaps between them narrower
 *    audioSwell    -> how far a run of the second colour reaches
 *
 *  Knobs: sizeP (the plan's size), stripesP (stripes to a road), turnP (how many tiles let the roads turn), hueP.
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

uniform float sizeP;    ///< Size knob, 0..1.
uniform float stripesP; ///< Stripes knob: stripes to a road.
uniform float turnP;    ///< Turn knob: how many tiles let the roads turn.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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

/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the
 * picture's mean by no more than a ninth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull goes by the sine of the way between the two hues: nothing when they are the same or opposite, so it never
 * flips.  famHue() beside a mirror world works the same way about the hue knob; here the hue is the appearance's own
 * and the harmony moves it only a little, since every colour of the frame hangs on it.
 **/
float steadyHue()
{
    vec3  a = textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, b = textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb;
    float own = 6.2831853 * fract( 7.3 * sizeP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  A stripe's colour.
 *
 * @param h  The family's hue. (in)
 * @param k  Which one, counted round in seven. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stripePaint( float h, float k )
{
    k = mod( k + 0.5, 7.0 );
    if ( k < 1.0 )
        return hsv2rgb( vec3( fract( h - 0.06 ), 0.9, 0.62 ) );
    if ( k < 2.0 )
        return hsv2rgb( vec3( fract( h ), 0.88, 0.95 ) );
    if ( k < 3.0 )
        return hsv2rgb( vec3( fract( h + 0.07 ), 0.75, 1.0 ) );
    if ( k < 4.0 )
        return mix( vec3( 1.0, 0.94, 0.84 ), hsv2rgb( vec3( fract( h + 0.1 ), 0.6, 1.0 ) ), 0.22 );
    if ( k < 5.0 )
        return hsv2rgb( vec3( fract( h + 0.44 ), 0.6, 0.9 ) );
    if ( k < 6.0 )
        return hsv2rgb( vec3( fract( h + 0.5 ), 0.85, 0.6 ) );
    return hsv2rgb( vec3( fract( h + 0.56 ), 0.85, 0.24 ) );
}

/**  One road at a place: the stripes with their travelling runs of colour.
 *
 * @param v     Across the road: to the left of its way, in tiles. (in)
 * @param s     Along the road through this tile, 0..1. (in)
 * @param len   The way through this tile, in tiles. (in)
 * @param from  The phase where the road comes in. (in)
 * @param to    The phase where it leaves. (in)
 * @param wide  The road's width, in tiles. (in)
 * @param many  Stripes to a road. (in)
 * @param run   How far the colours have run. (in)
 * @param h     The family's hue. (in)
 * @param salt  Which net. (in)
 * @param px    A pixel, in tiles. (in)
 *
 * @return
 *   The colour.
 **/
vec3 roadAt( float v, float s, float len, float from, float to, float wide, float many, float run, float h, float salt,
             float px )
{
    float x = clamp( ( v / wide + 0.5 ) * many, 0.0, many - 0.001 );
    float i = floor( x ), w = wide / many, mid = ( x - i - 0.5 ) * w;
    float inc = 1.0 + to - from;                         // a whole round, and what the two ends differ by
    float pace = 0.7 + 0.3 * mod( i * 2.0 + salt, 3.0 ); // 0.7, 1.0, 1.3
    float ph = from + s * inc;
    float d = abs( fract( ph - pace * run + 0.137 * i ) - 0.5 ); // 0 in the middle of a run
    float reach = 0.2 + 0.16 * clamp( audioSwell, 0.0, 1.0 );
    float unit = len / inc;                                  // the length of a whole round, in tiles
    float past = max( ( d - reach ) * unit + 0.5 * w, 0.0 ); // the head is round
    float head = length( vec2( past, mid ) ) - 0.5 * w + 0.02 * w;
    float second = smoothstep( px, -px, head ) * ( mod( i + salt, 2.0 ) < 0.5 ? 1.0 : 0.0 ); // every other stripe has
                                                                                             // them
    float tri = abs( 2.0 * fract( ph - run ) - 1.0 );
    vec3  photo = richOf(
        vec2( hash11( i + 7.0 * salt + 0.4 ), hash11( i + 3.0 * salt + 5.2 ) ) + vec2( 0.3 * tri, 0.4 * v ), 2.8 );
    vec3 tint = mix( stripePaint( h, i + salt ), stripePaint( h, i + salt + 3.0 ), second );
    vec3 c = mix( photo, tint * ( 0.7 + 0.5 * min( luma( photo ), 2.0 ) ), 0.85 );
    c *= 1.0 - 0.45 * second * smoothstep( -0.3 * w, 0.0, head );
    c *= 0.6 + 0.4 * smoothstep( 0.0, 1.5 * px, 0.5 * w - abs( mid ) );
    return c * ( 0.86 + 0.28 * smoothstep( -0.5, 0.5, mid / w * -1.0 ) );
}

/**  A net of roads.
 *
 * @param q     The place, in tiles. (in)
 * @param wide  The roads' width, in tiles. (in)
 * @param many  Stripes to a road. (in)
 * @param run   How far the colours have run. (in)
 * @param h     The family's hue. (in)
 * @param salt  Which net. (in)
 * @param px    A pixel, in tiles. (in)
 * @param edge  How far the nearest road is, in tiles; below zero on it. (out)
 *
 * @return
 *   The colour of the upper road there.
 **/
vec3 netOf( vec2 q, float wide, float many, float run, float h, float salt, float px, out float edge )
{
    ivec2 c = ivec2( floor( q ) );
    vec2  f = q - vec2( c ) - 0.5;
    float d = hash11( float( c.y ) * 1.37 + salt ) < 0.5 ? -1.0 : 1.0,
          e = hash11( float( c.x ) * 2.11 + salt + 40.0 ) < 0.5 ? -1.0 : 1.0;
    vec2  g = f * vec2( d, e ); // now the one road enters at the left, the other from below
    float o = d * e;
    float lf = 0.7 * hash21( vec2( c ) + salt ), rt = 0.7 * hash21( vec2( c + ivec2( 1, 0 ) ) + salt );
    float dn = 0.7 * hash21( vec2( c ) + salt + 71.0 ), up = 0.7 * hash21( vec2( c + ivec2( 0, 1 ) ) + salt + 71.0 );
    float h_in = d > 0.0 ? lf : rt, h_out = d > 0.0 ? rt : lf, v_in = e > 0.0 ? dn : up, v_out = e > 0.0 ? up : dn;
    float v1, v2, s1, s2, l1 = 1.0, l2 = 1.0, out1 = h_out, out2 = v_out;
    if ( hash21( vec2( c ) + 17.0 + salt ) < 0.35 + 0.4 * clamp( turnP, 0.0, 1.0 ) )
    { // they exchange their ways
        float k = 0.55 * max( 0.5 - 0.5 * wide, 0.0 );
        vec2  a = vec2( g.x + 0.5, 0.5 - g.y ), b = vec2( g.y + 0.5, 0.5 - g.x );
        float ra = a.x < k ? a.y : a.y < k ? a.x
                                           : k + length( a - k ),
              rb = b.x < k ? b.y : b.y < k ? b.x
                                           : k + length( b - k );
        v1 = ( 0.5 - ra ) * o;
        v2 = ( rb - 0.5 ) * o;
        float arc_a = max( ra - k, 0.0 ), arc_b = max( rb - k, 0.0 );
        l1 = 2.0 * k + 1.5707963 * arc_a;
        l2 = 2.0 * k + 1.5707963 * arc_b;
        s1 = a.x < k ? a.x : a.y < k ? l1 - a.y
                                     : k + arc_a * atan( a.x - k, a.y - k );
        s2 = b.x < k ? b.x : b.y < k ? l2 - b.y
                                     : k + arc_b * atan( b.x - k, b.y - k );
        s1 /= max( l1, 1e-3 );
        s2 /= max( l2, 1e-3 );
        out1 = v_out;
        out2 = h_out;
    }
    else
    {
        v1 = g.y * o;
        v2 = -g.x * o;
        s1 = g.x + 0.5;
        s2 = g.y + 0.5;
    }
    float d1 = abs( v1 ) - 0.5 * wide, d2 = abs( v2 ) - 0.5 * wide;
    edge = min( d1, d2 );
    bool  over = ( ( c.x + c.y ) & 1 ) == 0;
    float dt = over ? d1 : d2;
    vec3  c1 = roadAt( v1, s1, l1, h_in, out1, wide, many, run, h, salt, px ),
          c2 = roadAt( v2, s2, l2, v_in, out2, wide, many, run, h, salt, px );
    vec3  top = over ? c1 : c2, low = over ? c2 : c1;
    low *= 1.0 - 0.7 * exp( -max( dt, 0.0 ) * 15.0 ); // the upper road's shadow
    return mix( low, top, smoothstep( px, -px, dt ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float size = 0.5 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float many = 4.0 + floor( 2.99 * clamp( stripesP, 0.0, 1.0 ) );
    float wide = 0.58 + 0.2 * clamp( audioBassSlow, 0.0, 1.0 );
    float run = 0.13 * sceneTime + 0.28 * audioAdvance;
    float fh = steadyHue(), turn = 0.4 + 0.009 * sceneTime + 3.7 * sizeP;
    vec2  q = rot2( turn ) * p / size + vec2( 0.1, 0.045 ) * sceneTime + 40.0;
    vec2  r = rot2( turn + 0.7853982 ) * p / ( 1.5 * size ) + vec2( -0.03, 0.06 ) * sceneTime + 90.0;
    float px = 1.0 / resolution.y, edge, deep;
    vec3  col = netOf( r, 0.999, many + 1.0, 0.6 * run, fract( fh + 0.5 ), 3.0, px / ( 1.5 * size ), deep );
    col *= 0.9;
    vec3 top = netOf( q, wide, many, run, fh, 1.0, px / size, edge );
    col *= 1.0 - 0.6 * exp( -max( edge, 0.0 ) * 12.0 );
    col = mix( col, top * ( 0.45 + 0.55 * smoothstep( 0.0, -0.02, edge ) ), smoothstep( px / size, -px / size, edge ) );
    finish( col );
}
