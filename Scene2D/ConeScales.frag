#version 330 core
/*****************************************************************************\
 *                              ConeScales.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Big cones seen from above, their scales in crossing spirals; a wave runs along the spirals, the scales it
 *  reaches part and lift, and in the gaps lie pairs of bright seeds.
 *
 *  Why it works: scales grow as on a real cone, each at the golden angle to the one before.  On a globe in
 *  Mercator's map
 *  their places form a square lattice, so that a place finds its scale by two multiplications; the younger scale
 *  always
 *  lies on the older one.  They are born at the crown and wander down to the rim, for ever.
 *
 *  The music: the beat's energy lets them grow and drives the wave (integrated); the swell opens them wider, the
 *  slow bass raises
 *  the knobs on them.
 *
 *  Knobs: sizeP how large the cones, fineP few broad scales or many small ones, waveP how many waves run at once,
 *  schemeP the palette.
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
uniform float fineP;   ///< Fine knob, 0..1.
uniform float waveP;   ///< Wave knob.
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

/**  Takes the glare out of a pale colour: it grows a little deeper and more coloured, so that it stays a colour in
 * the light.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper( vec3 c )
{
    float l = luma( c ), k = smoothstep( 0.45, 0.90, l );
    return max( mix( vec3( l ), c, 1.0 + 0.8 * k ), 0.0 ) * mix( 1.0, 0.76, k );
}

/**  One cone of one depth.
 *
 * @param l    The depth, 0 the front. (in)
 * @param id   Its cell. (in)
 * @param R    Its radius in cells; 0: this cell is empty. (out)
 * @param who  Its number. (out)
 *
 * @return
 *   Its middle in cells.
 **/
vec2 coneAt( int l, vec2 id, out float R, out float who )
{
    vec2 h = hash22( id + 19.0 * float( l ) + 11.0 );
    who = hash21( id + 43.0 * float( l ) + 6.0 );
    float s = fract( who * 57.0 );
    R = l == 0 ? ( h.x + h.y < 1.18 ? mix( 0.42, 0.56, s ) : 0.0 ) : l == 1 ? mix( 0.52, 0.66, s )
                                                                            : mix( 0.64, 0.76, s );
    return id + 0.5 + 0.26 * ( h - 0.5 );
}

/**  A place in a cone's own round: the cones are longer one way than the other.
 *
 * @param q    The place from its middle. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   The place on the globe the cone would be.
 **/
vec2 egg( vec2 q, float who )
{
    return rot2( 6.2831853 * fract( who * 77.0 ) ) * q * vec2( 0.92, 1.12 );
}

/**  One of the three depths: its cells and how far it has gone.
 *
 * @param l     The depth. (in)
 * @param cell  The cell's side. (out)
 *
 * @return
 *   Its way.
 **/
vec2 driftOf( int l, out float cell )
{
    cell = l == 0 ? 1.95 : l == 1 ? 1.22
                                  : 0.80;
    return ( 0.80 * clockNow() + 0.50 * audioAdvance )
           * ( l == 0   ? vec2( 0.040, 0.030 )
               : l == 1 ? vec2( -0.036, 0.022 )
                        : vec2( 0.012, -0.040 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.32, 1.85, sizeP ), px = scale / resolution.y, grow = 0.90 * clockNow() + 0.60 * audioAdvance;
    vec2  p = screenP() * scale + 9.0, b_q = vec2( 9.0 ), go;
    float cell, b_r = 0.0, b_who = 0.0, b_cell = 1.0, R, who;
    int   depth = 3;
    for ( int l = 0; l < 3; ++l )
    {
        go = driftOf( l, cell );
        vec2 P = ( p - go ) / cell, base = floor( P );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 q = P - coneAt( l, base + vec2( i, j ), R, who );
                q = egg( q, who );
                if ( dot( q, q ) < R * R && who > b_who )
                {
                    b_who = who;
                    b_r = R;
                    b_q = q;
                    depth = l;
                    b_cell = cell;
                }
            }
        if ( depth < 3 )
            break;
    }
    float soft = 1.0, foot = 1.0, line = 1.0;
    for ( int l = 0; l < 3; ++l )
    {
        if ( l > depth )
            break;
        go = driftOf( l, cell );
        vec2 P = ( p - go ) / cell, base = floor( P );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 q = P - coneAt( l, base + vec2( i, j ), R, who );
                if ( R <= 0.0 || ( l == depth && who <= b_who ) )
                    continue;
                float at = 0.9 * ( length( egg( q, who ) ) - R ) * cell,
                      over = 0.9 * ( length( egg( q + vec2( -0.10, 0.13 ) * ( l < depth ? 1.5 : 1.0 ), who ) ) - R )
                             * cell;
                soft = min( soft, mix( 0.46, 1.0, smoothstep( -0.10, 0.14, over ) ) );
                foot = min( foot, 0.42 + 0.58 * smoothstep( 0.0, 0.07, at ) );
                line *= smoothstep( -0.5 * px, 1.5 * px, at );
            }
    }
    float dark = soft * foot * line;
    vec3  c0 = palOf( 0.0 ), c1 = deeper( palOf( 1.0 ) ), c2 = deeper( palOf( 2.0 ) ), c3 = deeper( palOf( 3.0 ) ),
          c4 = deeper( palOf( 4.0 ) );
    if ( depth == 3 )
    {
        matFinish( mix( c0, c1, 0.25 ) * dark );
        return;
    }
    float rw = b_r * b_cell, r = length( b_q ) / b_r, z = sqrt( max( 1.0 - r * r, 0.0 ) );
    vec3  N = vec3( b_q / b_r, z );
    // the crown leans over a little and goes slowly round
    float la = 6.2831853 * fract( b_who * 91.0 ) + 0.07 * clockNow() * ( fract( b_who * 5.0 ) < 0.5 ? -1.0 : 1.0 ),
          lean = 0.18 + 0.38 * fract( b_who * 23.0 );
    vec3  o3 = vec3( sin( lean ) * cos( la ), sin( lean ) * sin( la ), cos( lean ) ),
          o1 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), o3 ) ), o2 = cross( o3, o1 );
    vec3  o = vec3( dot( N, o1 ), dot( N, o2 ), dot( N, o3 ) );
    float si = sqrt( max( 1.0 - o.z * o.z, 1e-5 ) ), X = -0.5 * log( ( 1.0 + o.z + 1e-5 ) / ( 1.0 - o.z + 1e-5 ) ),
          lon = atan( o.y, o.x );
    // the lattice: steps of 5 and 8 scales, or of 8 and 13
    bool  few = fineP < 0.7;
    float m1 = few ? 5.0 : 8.0, m2 = few ? 8.0 : 13.0, a1 = few ? -0.56655 : 0.35014, a2 = few ? 0.35014 : -0.21641,
          dn = few ? 0.0704 : 0.02698, S = few ? 0.665 : 0.411;
    float det = m1 * dn * a2 - m2 * dn * a1, T = grow * ( few ? 1.0 : 2.0 ) + 50.0 * b_who, xt = X - dn * T;
    vec2  L = vec2( xt * a2 - lon * m2 * dn, lon * m1 * dn - xt * a1 ) / det, L0 = floor( L );
    vec2  A = vec2( m1 * dn, a1 ) / S, B = vec2( m2 * dn, a2 ) / S, b_e = vec2( 0.0 );
    float wide = 0.62 + 0.36 * clamp( audioSwell, 0.0, 1.0 ), waves = 1.0 + floor( 2.99 * waveP ),
          w_t = 0.80 * clockNow() + 0.55 * audioAdvance;
    float b_num = 1e9, b_open = 0.0, b_d = 0.0, cover = 1.0, aa = 1.3 * px / ( rw * si * S * max( N.z, 0.3 ) );
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  g = L0 + vec2( i, j ), f = L - g, e = f.x * A + f.y * B;
            float num = m1 * g.x + m2 * g.y, xn = dn * ( num + T ), ln = 6.2831853 * fract( num * 0.38196601 );
            float w = 0.5 + 0.5 * sin( 1.7 * xn - w_t + waves * ln + 9.0 * b_who ),
                  open = wide * w * w * ( 3.0 - 2.0 * w ) * smoothstep( -3.6, -2.4, xn );
            vec2  ax = vec2( 1.02, 0.80 * ( 1.0 - 0.55 * open ) );
            e.x -= 0.10 * open;
            vec2  y = abs( e ) / ax;
            float d = 1.0 - pow( pow( y.x, 1.7 ) + pow( y.y, 1.7 ), 0.588235 );
            if ( num < b_num && d > 0.0 )
            {
                b_num = num;
                b_e = e;
                b_open = open;
                b_d = d;
            }
        }
    // the shade of the younger scales round it
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  g = L0 + vec2( i, j ), f = L - g, e = f.x * A + f.y * B;
            float num = m1 * g.x + m2 * g.y;
            if ( num >= b_num )
                continue;
            float xn = dn * ( num + T ), ln = 6.2831853 * fract( num * 0.38196601 );
            float w = 0.5 + 0.5 * sin( 1.7 * xn - w_t + waves * ln + 9.0 * b_who ),
                  open = wide * w * w * ( 3.0 - 2.0 * w ) * smoothstep( -3.6, -2.4, xn );
            vec2  ax = vec2( 1.02, 0.80 * ( 1.0 - 0.55 * open ) );
            e.x -= 0.10 * open;
            vec2  y = abs( e ) / ax;
            float d = pow( pow( y.x, 1.7 ) + pow( y.y, 1.7 ), 0.588235 ) - 1.0;
            cover *= mix( 0.40, 1.0, smoothstep( 0.0, 0.24 + 0.40 * open, d ) ) * smoothstep( -0.3 * aa, 1.2 * aa, d );
        }
    vec3 tw = vec3( -o.y, o.x, 0.0 ) / si, td = -vec3( -o.z * o.xy / si, si ); // along the parallels, away from the
                                                                               // crown
    float kind = fract( b_who * 7.0 ), own = hash11( b_num * 0.317 + 5.0 * b_who ), show = rw * si * S / px;
    vec3  body = kind < 0.45 ? c1 : kind < 0.80 ? c2
                                                : mix( c0, c1, 0.55 ),
          edge = kind < 0.45 ? mix( c2, c4, 0.30 ) : kind < 0.80 ? c4
                                                                 : c2,
          knob_c = kind < 0.80 ? c3 : c4;
    // the scale: dark at its foot, ribbed toward the tip, with a pale border; a cross keel and a knob
    float x = b_e.x, y = b_e.y, tip = smoothstep( -0.25, 0.75, x ), rib = sin( 26.0 * y / ( 0.55 + 0.6 * x + 0.35 ) ),
          fine = smoothstep( 30.0, 70.0, show );
    vec3  col = mix( mix( c0, body, 0.60 ), body, smoothstep( -0.05, 0.42, x ) );
    float band = smoothstep( 0.165 + aa, 0.165 - aa, b_d );
    col = mix( col, edge, band );
    vec2 slope = vec2( 0.42 - 0.5 * smoothstep( 0.35, 0.75, x ), -0.65 * clamp( y / 0.35, -1.0, 1.0 ) * tip );
    vec2 ax = vec2( 1.02, 0.80 * ( 1.0 - 0.55 * b_open ) ),
         d_out = normalize( sign( b_e ) * pow( abs( b_e ) / ax, vec2( 0.7 ) ) / ax + 1e-4 );
    slope += -d_out * matRound( b_d, 0.15 ) * 0.85;
    slope.y += 0.16 * rib * fine * ( 1.0 - band ) * smoothstep( -0.1, 0.3, x );
    float shade = mix( 0.62, 1.0, smoothstep( 0.0, 0.05, abs( b_d - 0.165 ) ) );
    vec2  k = ( b_e - vec2( 0.46, 0.0 ) ) / vec2( 0.150, 0.185 );
    float kd = length( k ), on = smoothstep( 1.0 + aa / 0.16, 1.0 - aa / 0.16, kd ) * smoothstep( 7.0, 14.0, show ),
          gloss = 0.32;
    shade *= mix( 1.0, 0.50 + 0.50 * smoothstep( 0.95, 1.6, kd ), 1.0 - on );
    shade = mix( shade, 1.0, on );
    col = mix( col, knob_c, on );
    slope = mix( slope,
                 -( 0.95 + 0.45 * clamp( audioBassSlow, 0.0, 1.0 ) ) * k
                     / sqrt( max( 1.0 - 0.9 * min( kd * kd, 1.0 ), 0.1 ) ),
                 on );
    gloss = mix( gloss, 0.20, on );
    // the seeds: two on every scale's foot, seen when the younger ones have parted
    vec2  s = ( vec2( x, abs( y ) ) - vec2( 0.02, 0.235 ) ) / vec2( 0.27, 0.150 );
    float sd = length( s ), seed = smoothstep( 1.0 + aa / 0.2, 1.0 - aa / 0.2, sd ) * smoothstep( 9.0, 16.0, show );
    // (coloured ones, and satin instead of mirrors: white, sharply glinting seeds covered every cone with the same
    // blots)
    vec3 seed_c = kind < 0.45 ? c2 : kind < 0.80 ? c1
                                                 : c3;
    col = mix( col, seed_c, seed );
    slope = mix( slope, vec2( 1.0, sign( y ) ) * -s / sqrt( max( 1.0 - 0.9 * min( sd * sd, 1.0 ), 0.1 ) ), seed );
    gloss = mix( gloss, 0.30, seed );
    col *= 0.90 + 0.20 * own;
    vec3 no = normalize( o - td * slope.x - tw * slope.y ), n = normalize( no.x * o1 + no.y * o2 + no.z * o3 );
    n = normalize( vec3( rot2( -6.2831853 * fract( b_who * 77.0 ) ) * ( n.xy * vec2( 0.92, 1.12 ) ), n.z ) );
    n = normalize( vec3( n.xy, max( n.z, 0.03 ) ) );
    col = matGrain( col, 0.5 + 0.30 * o.xy + own, 3.5, 0.25 );
    vec3  lit = matGloss( col, n, gloss );
    float ball = max(
        dot( vec3( rot2( -6.2831853 * fract( b_who * 77.0 ) ) * N.xy, N.z ), vec3( -0.4243, 0.5657, 0.7071 ) ), 0.0 );
    lit *= ( 0.72 + 0.44 * ball ) * mix( 0.62, 1.0, smoothstep( 0.0, 0.45, z ) ) * shade * cover
           * smoothstep( 0.0, 1.7 * aa, b_d ) * ( 1.0 + 0.25 * b_open * tip );
    // the crown: a polished bud in a ring of pearls
    float way = acos( clamp( o.z, -1.0, 1.0 ) ), rc = 0.20;
    if ( way < 1.6 * rc )
    {
        float ac = 1.3 * px / ( rw * max( N.z, 0.25 ) ), sec = 0.69813170, fa = ( fract( lon / sec ) - 0.5 ) * sec;
        vec2  g = vec2( way * cos( fa ) - 0.80 * rc, way * sin( fa ) ) / ( 0.25 * rc );
        float dg = length( g ), db = way / ( 0.56 * rc ),
              on_g = smoothstep( 1.0 + ac / ( 0.25 * rc ), 1.0 - ac / ( 0.25 * rc ), dg ),
              on_b = smoothstep( 1.0 + ac / ( 0.56 * rc ), 1.0 - ac / ( 0.56 * rc ), db ),
              in0 = smoothstep( rc + ac, rc - ac, way );
        vec2  sl = mix( -g / sqrt( max( 1.0 - 0.9 * min( dg * dg, 1.0 ), 0.1 ) ) * on_g,
                        vec2( -1.1 * db / sqrt( max( 1.0 - 0.9 * min( db * db, 1.0 ), 0.1 ) ), 0.0 ), on_b );
        vec3  bud = mix( mix( 0.5 * c0, edge, on_g ), knob_c, on_b );
        no = normalize( o - td * sl.x - tw * sl.y );
        n = normalize( no.x * o1 + no.y * o2 + no.z * o3 );
        n = normalize(
            vec3( rot2( -6.2831853 * fract( b_who * 77.0 ) ) * ( n.xy * vec2( 0.92, 1.12 ) ), max( n.z, 0.03 ) ) );
        lit = mix( lit * ( 0.45 + 0.55 * smoothstep( rc, 1.6 * rc, way ) ),
                   matGloss( bud, n, 0.08 ) * mix( 0.55 + 0.45 * smoothstep( 1.0, 1.5, db ), 1.0, max( on_b, on_g ) ),
                   in0 );
    }
    lit *= dark * ( depth == 0 ? 1.0 : depth == 1 ? 1.0
                                                  : 0.95 )
           * smoothstep( 0.0, 2.0 * px, rw * ( 1.0 - r ) );
    lit = max( mix( vec3( luma( lit ) ), lit, 1.32 ), 0.0 ); // so many small highlights wash a palette out
    matFinish( 1.50 * lit );
}
