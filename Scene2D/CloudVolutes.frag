#version 330 core
/*****************************************************************************\
 *                              CloudVolutes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Banks of ornamental clouds, lacquered and hemmed with gold, slide past each other; every cloud head is wound of
 *  bands that run in volutes, rise out of pearls, cross over from one curl to the next and vanish under the hem.
 *
 *  Why it works: the bands are the levels of one phase: the soft distance from the cloud's outline plus three times
 *  the
 *  SUM of the angles seen from its curls.  A sum of angles has no seam anywhere -- once round a curl it has grown
 *  by three
 *  whole bands, and the colours repeat after three --, so real spirals of three arms sit in every curl and their
 *  arms
 *  flow into one another by themselves.  The banks lie one before the other; each hangs down far enough to fill the
 *  valleys of the one in front, wherever that has slid to.
 *
 *  The music: the beat's energy winds the bands (integrated); the swell puffs the curls up; the slow bass rounds
 *  the
 *  bands.
 *
 *  Knobs: sizeP how large, bandP how broad the bands, puffP how full the curls, schemeP the palette.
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
uniform float bandP;   ///< Band knob, 0..1.
uniform float puffP;   ///< Puff knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A base colour drawn through with the photo: its light and shade as a calm grain, a breath of its hues; clean
 * where richOf() makes blotches.
 *
 * @param base  The material's colour. (in)
 * @param uv    The place in the photo: give every piece its own, carried along with it. (in)
 * @param lod   The level: 2 fine drawing, 4 soft clouds. (in)
 * @param k     How much of it, 0..1: 0.3 a finish, 0.6 a figured stone. (in)
 *
 * @return
 *   The colour.
 **/
vec3 matGrain( vec3 base, vec2 uv, float lod, float k )
{
    vec3  c = mix( imgLod( uv, lod ), imgLod( uv, lod + 2.0 ), 0.4 );
    float l = luma( c ), m = max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.05 );
    float x = ( l - m ) / ( l + m ); // -1..1, 0 at the photo's mean
    vec3  hue = c / max( l, 0.03 );
    return base * ( 1.0 + 1.1 * k * x ) * mix( vec3( 1.0 ), clamp( hue, 0.4, 1.8 ), 0.45 * k );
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

/**  How steeply a rounded edge falls: the slope toward an edge at the distance d, 0 beyond the width.
 *
 * @param d  The distance to the edge, positive inside. (in)
 * @param w  The rounding's width. (in)
 *
 * @return
 *   The slope, 0..2.5.
 *
 * Times the way away from the edge it gives matNormal() its slope.
 **/
float matRound( float d, float w )
{
    float x = 1.0 - clamp( d / max( w, 1e-4 ), 0.0, 1.0 );
    return min( x / sqrt( max( 1.0 - x * x, 0.13 ) ), 2.5 );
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

/**  Satin, silk, straw, brushed metal: threads that shine across their run, so that the light travels when they turn.
 *
 * @param base   The colour. (in)
 * @param along  The threads' run in the picture (any length). (in)
 * @param n      The normal. (in)
 * @param lamp   Where the lamp stands, an angle; let it go round slowly with a clock or leave it at 2.2. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matSatin( vec3 base, vec2 along, vec3 n, float lamp )
{
    vec3  t = normalize( vec3( along, 0.0 ) - n * dot( vec3( along, 0.0 ), n ) );
    vec3  l = normalize( vec3( cos( lamp ), sin( lamp ), 0.55 ) ), h = normalize( l + vec3( 0.0, 0.0, 1.0 ) );
    float s = dot( t, h ), sheen = pow( max( 1.0 - s * s, 0.0 ), 18.0 ), wide = pow( max( 1.0 - s * s, 0.0 ), 4.0 );
    float dif = max( dot( n, l ), 0.0 );
    return base * ( 0.10 + 0.25 * dif + 0.60 * wide ) + mix( base, vec3( 1.0, 0.96, 0.88 ), 0.4 ) * 0.6 * sheen;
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow()
{
    return sceneTime + 300.0 * startSeed.x;
}

const float Tau = 6.2831853; ///< A turn.
const float K = 17.0;        ///< How sharply the discs of a cloud meet.
vec3        gDisc[4];        ///< A cloud's discs: middle and radius; three curls and the body.

/**  Puts a cloud's discs in place: fills gDisc.
 *
 * @param h     The cloud's two random numbers. (in)
 * @param t     The clock. (in)
 * @param full  How full the curls are. (in)
 **/
void cloud( vec2 h, float t, float full )
{
    float a = 0.33 * t + Tau * h.x, b = 0.27 * t + Tau * h.y, side = h.x < 0.5 ? 1.0 : -1.0,
          big = mix( 0.86, 1.16, h.y );
    gDisc[0] = vec3( vec2( 0.07 * side + 0.05 * sin( a ), 0.21 + 0.04 * sin( b ) ),
                     0.310 + 0.030 * sin( a + 2.0 ) + full )
               * big;
    gDisc[1] = vec3( vec2( 0.37 + 0.04 * sin( b + 1.0 ), -0.03 + 0.05 * cos( a ) ), 0.225 + 0.035 * sin( b ) + full )
               * big;
    gDisc[2] = vec3( vec2( -0.37 + 0.04 * cos( a + 1.0 ), -0.04 + 0.05 * sin( b + 2.0 ) ),
                     0.235 + 0.035 * cos( a ) + full )
               * big;
    gDisc[3] = vec3( 0.0, -0.40, 0.56 );
}

/**  The soft distance to a cloud's outline.
 *
 * @param q  The place from the cloud's middle. (in)
 *
 * @return
 *   The distance, negative inside.
 **/
float outline( vec2 q )
{
    float sum = 0.0;
    for ( int i = 0; i < 4; ++i )
        sum += exp( -K * ( length( q - gDisc[i].xy ) - gDisc[i].z ) );
    return -log( max( sum, 1e-20 ) ) / K;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float       scale = mix( 1.45, 2.15, sizeP ), t = 0.7 * clockNow() + 1.1 * audioAdvance,
                turn = 0.16 * sin( 0.05 * clockNow() + 0.6 );
    vec2        p = rot2( turn ) * screenP() * scale + vec2( 0.0, 0.030 ) * clockNow();
    float       px = scale / resolution.y, full = 0.05 * puffP + 0.045 * clamp( audioSwell, 0.0, 1.0 ),
                way0 = 0.040 * clockNow() + 0.05 * t;
    mat2        back = rot2( -turn );
    const float DY = 0.50; // from bank to bank; in a bank the clouds stand one apart
    float       j0 = ceil( ( p.y - 0.86 ) / DY ), shade = 1.0;
    vec2        q = vec2( 0.0 ), id = vec2( 0.0 ), h = vec2( 0.0 );
    float       e = -1.0;
    for ( int j = 0; j < 5; ++j )
    {
        float row = j0 + float( j ),
              x = p.x + way0 * ( mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.8 + 0.4 * hash11( row + 3.0 ) )
                  - 0.5 * mod( row, 2.0 );
        float i0 = floor( x + 0.5 ), top = -1.0, near1 = 1e3;
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 o = vec2( i0 + float( i ), row ), hh = hash22( o + 13.0 ),
                 qq = vec2( x - o.x, p.y - row * DY ) - vec2( 0.10, 0.09 ) * ( hh - 0.5 );
            cloud( hh, t, full );
            float d = outline( qq ), high = fract( hh.x * 7.0 + hh.y * 3.0 ) + ( mod( o.x, 2.0 ) < 0.5 ? 1.0 : 0.0 );
            if ( d < 0.0 )
            {
                if ( high > top )
                {
                    top = high;
                    q = qq;
                    id = o;
                    h = hh;
                    e = -d;
                }
            }
        }
        if ( top >= 0.0 )
        {
            // what lies higher in the same bank throws its shadow
            for ( int i = -1; i <= 1; ++i )
            {
                vec2  o = vec2( i0 + float( i ), row ), hh = hash22( o + 13.0 ),
                      qq = vec2( x - o.x, p.y - row * DY ) - vec2( 0.10, 0.09 ) * ( hh - 0.5 );
                float high = fract( hh.x * 7.0 + hh.y * 3.0 ) + ( mod( o.x, 2.0 ) < 0.5 ? 1.0 : 0.0 );
                if ( high <= top )
                    continue;
                cloud( hh, t, full );
                shade = min(
                    shade,
                    mix( 0.22, 1.0, smoothstep( -0.01, 0.13, outline( qq - rot2( turn ) * vec2( 0.020, -0.030 ) ) ) ) );
            }
            break;
        }
        // the bank in front: its shadow on the ones behind
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 o = vec2( i0 + float( i ), row ), hh = hash22( o + 13.0 ),
                 qq = vec2( x - o.x, p.y - row * DY ) - vec2( 0.10, 0.09 ) * ( hh - 0.5 );
            cloud( hh, t, full );
            near1 = min( near1, outline( qq ) );
        }
        shade = min( shade, mix( 0.22, 1.0, smoothstep( -0.01, 0.17, near1 ) ) );
    }
    cloud( h, t, full );
    // the phase: the distance, and the sum of the angles seen from the curls
    float turn_sum = 0.0, sum = 0.0, dot1 = 1e3;
    vec2  grad = vec2( 0.0 ), swirl = vec2( 0.0 ), knob = vec2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        vec2  v = q - gDisc[i].xy;
        float r = max( length( v ), 1e-3 ), w = exp( -K * ( r - gDisc[i].z - e ) );
        sum += w;
        grad += w * v / r;
        if ( i == 3 )
            continue;
        float s = i == 0 ? ( h.x < 0.5 ? 1.0 : -1.0 ) : i == 1 ? -1.0
                                                               : 1.0;
        turn_sum += s * atan( v.y, v.x );
        swirl += s * vec2( -v.y, v.x ) / ( r * r );
        if ( r < dot1 )
        {
            dot1 = r;
            knob = v;
        }
    }
    grad /= -max( sum, 1e-9 ); // the way inward: the distance grows along it
    const float Arms = 3.0;    // as many as there are colours
    float       B = mix( 0.062, 0.088, bandP );
    float       phase = e / B + Arms * turn_sum / Tau + 0.42 * t * ( 0.8 + 0.4 * h.y ) + 20.0 * h.x;
    vec2        dir = grad / B + swirl * Arms / Tau;
    float steep = max( length( dir ), 1e-3 ), n = floor( phase ), x = phase - n, wide = 1.0 / steep; // a band's breadth
                                                                                                     // here
    dir /= steep;
    float three = mod( n + 3000.0, 3.0 ), bank = mod( id.y + 300.0, 3.0 ),
          seen = smoothstep( 2.0 * px, 6.0 * px, wide );
    // colours: every bank has its family, one arm of the three is the light one
    vec3 tone = bank < 0.5   ? ( three < 0.5   ? palOf( 1.0 ) * 0.6
                                 : three < 1.5 ? palOf( 1.0 ) * 1.15
                                               : palOf( 4.0 ) * 0.95 )
                : bank < 1.5 ? ( three < 0.5   ? palOf( 2.0 ) * 0.62
                                 : three < 1.5 ? palOf( 2.0 )
                                               : mix( palOf( 2.0 ), palOf( 4.0 ), 0.72 ) )
                             : ( three < 0.5   ? palOf( 1.0 ) * 0.8
                                 : three < 1.5 ? palOf( 3.0 )
                                               : palOf( 2.0 ) );
    tone = matGrain( tone, 0.5 + 0.35 * q + h, 3.5, 0.28 ) * 1.08;
    // each band a rounded roll, the whole cloud a cushion
    float y = 2.0 * x - 1.0, round1 = 0.75 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 );
    vec2  puff = grad * matRound( e, 0.20 ) * 0.55;
    vec2  slope = -dir * y * round1 / sqrt( max( 1.0 - 0.8 * y * y, 0.1 ) ) * seen + puff;
    vec3  nn = matNormal( back * slope );
    vec3 col = mix( matGloss( tone, nn, 0.15 ),
                    matSatin( tone, back * vec2( -dir.y, dir.x ), nn, 2.2 + 0.2 * sin( 0.2 * clockNow() ) ) * 1.4, 0.3 )
               * 1.1;
    float seam = min( x, 1.0 - x ) * wide;
    col *= mix( 1.0, 0.25 + 0.75 * smoothstep( 0.0, 0.008 + px, seam ), seen );
    vec3 gold = vec3( 1.0, 0.76, 0.36 );
    // a golden wire along the light arm
    float lead = three < 0.5 ? x * wide : three > 1.5 ? ( 1.0 - x ) * wide
                                                      : 1e3,
          wire = 0.0075;
    vec3  thread = matMetal(
        gold,
        matNormal( back * dir * ( three < 0.5 ? -1.0 : 1.0 ) * 1.3 * lead / wire * smoothstep( 0.6, 2.6, wire / px )
                   + 0.5 * back * puff ),
        0.3 );
    col = mix( col, thread, smoothstep( wire + px, wire - px, lead ) * smoothstep( 0.02, 0.04, wide ) );
    // the pearl in the curl
    float R = 0.040 + 0.012 * h.y, rim = 0.013;
    vec2  o = knob / max( dot1, 1e-4 );
    col *= mix( 0.3, 1.0,
                smoothstep( -0.2 * R, 0.8 * R, length( knob - rot2( turn ) * vec2( 0.010, -0.015 ) ) - R - rim ) );
    vec3 np = matNormal( back * o * -1.6 * dot1 / R );
    vec3 pearl = matGloss( palOf( 4.0 ) * mix( vec3( 1.0 ), 0.6 + 0.8 * matFilm( 1.1 + 0.9 * ( 1.0 - np.z ) ), 0.35 ),
                           np, 0.15 );
    vec3 ring = matMetal(
        gold,
        matNormal( back * o * -1.5 * ( dot1 - R - 0.5 * rim ) / ( 0.5 * rim ) * smoothstep( 0.6, 2.6, rim / px ) ),
        0.3 );
    col = mix( col, dot1 < R ? pearl : ring, smoothstep( px, -px, dot1 - R - rim ) );
    // the hem
    float hem = 0.026, z = ( e - 0.5 * hem ) / ( 0.5 * hem );
    vec3  edge = matMetal( gold, matNormal( back * -grad * z * 1.5 * smoothstep( 0.6, 2.6, 0.5 * hem / px ) ), 0.3 );
    col *= mix( 0.4, 1.0, smoothstep( 0.0, 0.022, e - hem ) );
    col = mix( col, edge, smoothstep( hem + px, hem - px, e ) );
    col *= mix( 0.35, 1.0, smoothstep( 0.0, 0.004 + px, e ) ) * shade;
    matFinish( col );
}
