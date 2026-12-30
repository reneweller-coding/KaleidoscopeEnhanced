#version 330 core
/*****************************************************************************\
 *                              HoleDive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A dive through sponge after sponge of bent laminated wood: every lattice is glued from many veneers that run
 *  round its holes and carved along every hole with a border of eggs, cut lozenges or slanting flutes; through its
 *  holes lie the next ones, ever smaller, down to a warm light.
 *
 *  A lattice comes up, its holes widen, its webs grow slender, the eye slips through one of its holes, and at the
 *  bottom a new one opens.
 *
 *  Why it works: the holes are the cells of a lattice's own scattered points with their corners filled in, so the
 *  webs run
 *  on without an end and no hole ever tears into another; and the lines at even distance from the webs' middle are
 *  the
 *  veneers.  How wide a hole is follows from how near the lattice has come: shut at the bottom, wide open at the
 *  eye.
 *  Every one is laid so that the middle of a hole comes to the picture's middle in the moment it reaches the eye;
 *  then
 *  nearly all of it has already left the picture, and the last of its webs run out thin.  The carved borders are
 *  counted by the
 *  angle round the hole, a whole number of pieces each, so they close and may run slowly round it.
 *
 *  The music: the beats' energy carries the dive (integrated); the slow bass swells the webs; the swell opens the
 *  holes;
 *  the lattices turn slowly against each other.
 *
 *  Knobs: sizeP the holes' size, webP how stout the webs are, plyP how the veneers follow each other, schemeP the
 *  palette.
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
uniform float webP;    ///< Web knob, 0..1.
uniform float plyP;    ///< Ply knob, 0..1.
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

uniform vec3 startSeed;    ///< Three random numbers of this appearance.
const float  Plates = 7.0; ///< So many plates lie between the ground and the eye.

/**  The middle of a hole: every one wanders a little round a place of its own.
 *
 * @param c     The hole's cell, whole numbers. (in)
 * @param seed  The plate's own number. (in)
 *
 * @return
 *   The place.
 **/
vec2 spotOf( vec2 c, float seed )
{
    vec2 h = hash22( c + seed ),
         w = fract( vec2( 0.0334, 0.0302 ) * sceneTime + 6.366 * h + vec2( 0.0, 0.25 ) ) * 2.0 - 1.0;
    return c + 0.5 + 0.30 * ( 2.0 * h - 1.0 ) - 0.24 * w * ( 1.0 - abs( w ) ); // two parabolas, as good as a sine
}

/**  One hole of a plate: the way to its wall, with rounded corners.
 *
 * @param p     The place on the plate. (in)
 * @param k     The plate's number. (in)
 * @param soft  How round the corners are. (in)
 * @param out2  The way toward the nearest webs. (out)
 * @param wide  The same, but it dies away toward the middle of the hole, so nothing jumps there. (out)
 * @param who   The hole's number, 0..1. (out)
 * @param v     The place from the hole's middle. (out)
 *
 * @return
 *   The distance to the middle line of the webs, rounded.
 **/
float holeOf( vec2 p, float k, float soft, out vec2 out2, out vec2 wide, out float who, out vec2 v )
{
    ivec2 g = ivec2( floor( p ) );
    float seed = 7.0 * mod( k, 32.0 ) + 3.0, best = 1e3;
    vec2  mid = p;
    ivec2 bc = g;
    for ( int i = 0; i < 9; ++i )
    {
        ivec2 c = g + ivec2( i - i / 3 * 3, i / 3 ) - 1;
        vec2  spot = spotOf( vec2( c ), seed ), d = p - spot;
        if ( dot( d, d ) < best )
        {
            best = dot( d, d );
            bc = c;
            mid = spot;
        }
    }
    who = hash21( vec2( bc ) + seed + 50.0 );
    v = p - mid;
    float sum = 0.0;
    float sum2 = 0.0;
    vec2  lean = vec2( 0.0 ), lean2 = vec2( 0.0 );
    for ( int i = 0; i < 25; ++i )
    {
        ivec2 o = ivec2( i - i / 5 * 5, i / 5 ) - 2;
        if ( i == 12 || abs( o.x * o.y ) == 4 )
            continue; // itself, and the far corners, which never touch it
        vec2  s = spotOf( vec2( bc + o ), seed );
        vec2  to = s - mid;
        float l = length( to ), d = 0.5 * l - dot( v, to ) / l, w = exp( -d / soft ), w2 = exp( -d / 0.20 );
        sum += w;
        lean += w * to / l;
        sum2 += w2;
        lean2 += w2 * to / l;
    }
    out2 = lean / max( sum, 1e-9 );
    wide = lean2 / max( sum2, 1e-9 );
    return -soft * log( max( sum, 1e-9 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float      way = 0.16 * sceneTime + 0.36 * audioAdvance + 20.0 * startSeed.x;
    float      lap = floor( way ), part = way - lap;
    vec2       sp = screenP();
    vec2       eye = 0.16 * vec2( sin( 0.071 * sceneTime + 6.28 * startSeed.y ), cos( 0.057 * sceneTime ) );
    const vec2 Lamp = vec2( -0.6, 0.8 );
    float      light = 1.0, done = 0.0;
    vec3       col = vec3( 0.0 );
    vec3       warm = palOf( 4.0 ) * vec3( 1.35, 1.0, 0.62 );
    for ( int i = 0; i < 8; ++i )
    {
        // from the eye downward: plate i has the age 1 .. 0
        float a = ( Plates - float( i ) + part ) / Plates;
        if ( a > 1.0 )
            continue;
        float k = lap + float( i ), kind = mod( k, 4.0 );      // its number for ever
        float zoom = mix( 9.5, 7.2, sizeP ) * exp( -3.5 * a ); // so much of the plate the picture's height shows
        float ta = 6.2831853 * hash11( mod( k, 64.0 ) + 9.0 ) + ( mod( k, 2.0 ) < 0.5 ? 0.03 : -0.03 ) * sceneTime;
        vec2  p = rot2( ta ) * ( sp - eye * ( 1.0 - a ) ) * zoom;
        // the eye goes through the middle of one of its holes, and steers there from beside it
        vec2 door = hash22( vec2( mod( k, 64.0 ), 4.0 ) );
        p += spotOf( floor( 37.0 * door ), 7.0 * mod( k, 32.0 ) + 3.0 )
             + 1.35 * ( 1.0 - a ) * ( 1.0 - a ) * ( fract( 91.0 * door ) - 0.5 ); // well before the eye it is on the
                                                                                  // way, so no beam stands in the
                                                                                  // middle
        float px = zoom / resolution.y, who;
        vec2  out2, wide, v;
        float soft = 0.075, d = holeOf( p, k, soft, out2, wide, who, v );
        // the webs: shut at the bottom, gone at the eye
        float stay = 1.0 - smoothstep( 0.92, 1.0, a ); // right before the eye it goes out of the picture
        float web = mix( 0.56, 0.060, pow( a, 0.40 ) )
                    + ( mix( -0.03, 0.05, webP ) + 0.05 * clamp( audioBassSlow, 0.0, 1.0 )
                        - 0.05 * clamp( audioSwell, 0.0, 1.0 ) )
                          * ( 1.0 - a );
        web -= 0.12 * smoothstep( 0.86, 1.0, a ); // the last thin webs run out before they reach the eye
        float e = web - d;                        // positive on the plate
        float seen = smoothstep( -px, px, e );
        vec2  to_web = rot2( -ta ) * out2;
        to_web /= max( length( to_web ), 1e-3 );
        if ( seen > 0.001 )
        {
            // the web's cross-section is round, and every veneer stands a little proud of the next
            float x = clamp( e / max( web, 0.02 ), 0.0, 1.0 ), u = 1.0 - x, pu = px / max( web, 0.02 );
            vec3  c1 = palOf( 1.0 ), c2 = palOf( 2.0 ), c3 = palOf( 3.0 ), c4 = palOf( 4.0 ),
                  high1 = c1 * 0.80 / max( c1.r, max( c1.g, c1.b ) );
            // four plans that follow each other, each led by another colour
            vec3 broad = kind < 0.5 ? c1 : kind < 1.5 ? c2
                                       : kind < 2.5   ? high1
                                                      : mix( c4 * vec3( 1.05, 0.97, 0.86 ), high1, 0.16 ),
                 other = kind < 0.5 ? c3 : kind < 1.5 ? c1
                                       : kind < 2.5   ? c2
                                                      : c1,
                 thin = kind < 2.5 ? c4 : c1;
            // the ivory is only the carved border: the web's broad back takes the second colour there, or the accent
            // where that is a yellow, which goes to mustard in the shade
            vec3 back1 = kind < 2.5 ? broad * 0.86
                                    : mix( c2, c3, smoothstep( 0.56, 0.66, c2.g ) * smoothstep( 0.70, 0.80, c2.r ) );
            // from the hole inward: another colour, a thin pale line, the broad veneer, a second thin line, the back
            float b1 = mix( 0.16, 0.30, plyP ), b2 = b1 + 0.07, b3 = mix( 0.74, 0.62, plyP ), b4 = b3 + 0.05;
            // the carved border on the broad veneer runs round every hole: eggs, slanting flutes, cut lozenges, flutes
            bool  fluted = kind == 1.0 || kind == 3.0;
            float bm = 0.5 * ( b2 + b3 ), bh = 0.5 * ( b3 - b2 ), y = ( x - bm ) / bh, count = fluted ? 40.0 : 28.0,
                  tall = bh * web / zoom;
            float grown = smoothstep( 0.010, 0.026, tall ) * smoothstep( 0.02, 0.08, d ),
                  g = count * ( atan( v.y, v.x ) * 0.15915494 + ( mod( k, 2.0 ) < 0.5 ? 0.008 : -0.008 ) * sceneTime )
                      + ( fluted ? 0.75 * y : 0.0 );
            float f = 2.0 * fract( g ) - 1.0,
                  q = fluted       ? max( abs( y ) / 0.93, 0.0 )
                      : kind < 0.5 ? length( vec2( f / 0.84, y / 0.80 ) )
                                   : abs( f ) / 0.96 + abs( y ) / 0.92,
                  py = max( pu / bh, px * count / 3.0 );
            float body = smoothstep( 1.0 + py, 1.0 - py, q ) * grown;
            vec2  runs = vec2( -to_web.y, to_web.x ),
                  carved = fluted       ? runs * -f * ( 0.35 + 0.75 * f * f ) * 1.15 - to_web * 0.9 * y * y * y * y * y
                           : kind < 0.5 ? -( runs * f + to_web * y ) * 1.25
                                        : -( runs * sign( f ) * smoothstep( 0.0, 0.12, abs( f ) )
                                             + to_web * sign( y ) * smoothstep( 0.0, 0.12, abs( y ) ) )
                                              * 0.46;
            vec3  wood = mix( other, thin, smoothstep( -pu, pu, x - b1 ) );
            wood = mix( wood, broad, smoothstep( -pu, pu, x - b2 ) );
            wood = mix( wood, mix( thin, back1, smoothstep( 0.86, 0.95, a ) ), smoothstep( -pu, pu, x - b3 ) );
            wood = mix( wood, back1, smoothstep( -pu, pu, x - b4 ) );
            float lod = clamp( log2( 400.0 * px ) + 1.5, 2.0, 6.0 );
            wood = matGrain( wood, 0.5 + 0.23 * p, lod, 0.06 );
            wood = mix( wood, kind < 0.5 ? c3 : kind < 1.5 ? c2
                                            : kind < 2.5   ? c4
                                                           : broad,
                        body );
            // the glue lines of the thinner sheets
            float ply = 60.0 * e,
                  ply_on = smoothstep( 0.30, 0.12, 60.0 * px ) * ( 1.0 - grown * smoothstep( 1.25, 1.05, abs( y ) ) );
            wood *= 1.0 - 0.16 * ply_on * smoothstep( 0.30, 0.50, abs( fract( ply ) - 0.5 ) );
            float step1 = x < b1 ? x / b1 : x < b2 ? ( x - b1 ) / ( b2 - b1 )
                                        : x < b3   ? ( x - b2 ) / ( b3 - b2 )
                                        : x < b4   ? ( x - b3 ) / ( b4 - b3 )
                                                   : ( x - b4 ) / ( 1.0 - b4 );
            vec2  slope = to_web
                          * ( 0.95 * u / sqrt( max( 1.0 - 0.86 * u * u, 0.02 ) )
                              + 0.35 * smoothstep( 0.30, 0.0, step1 ) * smoothstep( 0.040, 0.012, pu ) )
                          * smoothstep( 0.0, 0.16, max( d, 0.0 ) + 0.02 );
            slope = mix( slope, 0.45 * slope + carved, body );
            vec3 n = matNormal( slope );
            vec3 face = matGloss( wood, n, 0.24 ) + 0.10 * wood;
            // the ground of the border lies deeper, and every flute ends in a groove
            face *= mix( 1.0,
                         fluted ? 0.42 + 0.58 * smoothstep( 1.0, 0.72, abs( f ) )
                                : mix( 0.55, 1.0, max( smoothstep( 1.0, 0.80, q ), smoothstep( 1.0, 1.9, q ) ) ),
                         grown * smoothstep( 1.0 + py, 1.0 - py, abs( y ) ) );
            // what is light takes the colour of the wood round it in its shadows
            if ( kind == 2.0 )
                face += body * 0.26 * broad;
            if ( kind == 3.0 )
                face = max( face, 0.0 ) * ( 1.0 + 0.30 * smoothstep( 0.75, 0.25, a ) ) + 0.05 * high1;
            // where one veneer ends the next lies in its shadow
            face *= mix( 1.0, 0.62,
                         smoothstep( 0.14, 0.0, step1 ) * step( 0.5 * b1, x ) * smoothstep( 0.040, 0.012, pu ) );
            // the light from below reaches the lips, and all of the lowest plates
            face += warm * ( 0.25 + wood ) * 0.8 * smoothstep( 0.10, 0.0, e ) * ( 1.0 - smoothstep( 0.1, 0.6, a ) );
            float shine = 1.0 - smoothstep( 0.02, 0.40, a );
            face = mix( face, warm * ( 0.55 + 0.45 * smoothstep( 0.3, 0.0, a ) ), 0.85 * shine );
            col += ( 1.0 - done ) * seen * light * face;
            done += ( 1.0 - done ) * seen;
        }
        if ( done > 0.998 )
            break;
        // the shadow it throws on the plate below, longer on the lamp's side
        float reach = ( 0.10 + 0.34 * smoothstep( -0.25, 1.0, dot( rot2( -ta ) * wide, Lamp ) ) );
        light *= mix( 1.0, mix( mix( 0.90, 0.60, smoothstep( 0.15, 0.6, a ) ), 1.0, smoothstep( 0.0, reach, -e ) ),
                      stay );
    }
    col += ( 1.0 - done ) * light * warm;
    matFinish( 0.80 * col );
}
