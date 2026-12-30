#version 330 core
/*****************************************************************************\
 *                              GlassBlisters.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A flight through a cloud of glass balls: weights with ribbons drawn into a whirl under their domes, ribbed balls
 *  of deep coloured glass, and clear ones, in which all that lies behind them stands upside down and small; they
 *  come out of a dark depth as beads, clear to the last one, swell to the size of half the picture and pass by at
 *  the sides.
 *
 *  Why it works: the balls hang in layers whose sizes shrink by one factor from layer to layer, so after one step
 *  the picture
 *  is made like the one before.  In every layer the way of the eye goes through a gap between four balls; that gap
 *  grows with
 *  the layer until it is wider than the picture, so a layer leaves at the sides and nothing need be taken away.  A
 *  clear ball
 *  turns the look and lets it go on to the next layers: a true lens, for the price of one multiplication.
 *
 *  The music: the beat's energy carries the flight and turns the whirls (integrated); the slow bass draws the
 *  ribbons deeper; the
 *  swell bends the clear balls' look farther.
 *
 *  Knobs: stepP how closely the layers follow, clearP how many balls are clear, ribsP how many ribbons, schemeP the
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

uniform float stepP;   ///< Step knob, 0..1.
uniform float clearP;  ///< Clear knob, 0..1.
uniform float ribsP;   ///< Ribs knob, 0..1.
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

uniform vec3 startSeed;       ///< Three random numbers of this appearance.
const float  Tau = 6.2831853; ///< A turn.

/**  A ball of a layer.
 *
 * @param g  Its cell. (in)
 * @param k  Its layer. (in)
 * @param h  Three numbers of its own, 0..1. (out)
 *
 * @return
 *   Its middle and its radius, in the layer's measure; it never leaves its cell.  Below nought: no ball here.
 **/
vec3 ballAt( vec2 g, float k, out vec3 h )
{
    vec2 a = hash22( g + 17.0 * mod( k, 53.0 ) + 3.0 ), b = hash22( g * 1.3 + 11.0 * mod( k, 53.0 ) + 40.0 );
    h = vec3( b, hash21( g + 7.0 * mod( k, 53.0 ) + 90.0 ) );
    float r = mix( 0.30, 0.47, sqrt( a.x ) );
    vec2  c = ( 0.5 - r ) * vec2( cos( Tau * a.y ), sin( Tau * a.y ) ), m = g + 0.5;
    // the four round the eye's way keep off it
    if ( abs( m.x ) < 1.0 && abs( m.y ) < 1.0 )
    {
        r = min( r, 0.40 );
        c = ( 0.5 - r ) * sign( m ) * 0.9;
    }
    if ( hash21( g * 1.7 + 23.0 * mod( k, 53.0 ) + 61.0 ) > 0.80 )
        r = -1.0; // an empty place: air between the balls
    return vec3( m + c, r );
}

/**  A colour for glass: full, never too dark to let light through.
 *
 * @param role  The role in the palette. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glassOf( float role )
{
    vec3  c = palOf( role );
    float l = luma( c );
    return max( mix( vec3( l ), c, 1.15 ), 0.0 ) * clamp( 0.18 / max( l, 0.01 ), 1.0, 1.9 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float      t = 0.5 * sceneTime + 1.0 * audioAdvance, step1 = mix( 0.46, 0.58, stepP ),
               way = 0.215 * t + 50.0 * startSeed.x;
    vec2 eye = 0.16
               * vec2( cos( 0.031 * sceneTime + Tau * startSeed.y ), sin( 0.043 * sceneTime + Tau * startSeed.z ) ),
         p = screenP() - eye;
    float      px = 1.0 / resolution.y, k0 = ceil( way - log( 6.0 ) / step1 );
    vec3       col = vec3( 0.0 ), through = vec3( 1.0 ), A = glassOf( 1.0 ), B = glassOf( 2.0 ), light = palOf( 4.0 ),
               hot = glassOf( 3.0 ), far1;
    const vec3 Lamp = vec3( -0.45, 0.60, 0.66 );
    // the depth is dark and clear, no haze: what is far takes on the deep colour and keeps its drawing
    vec3 deep_tint = mix( vec3( 0.74 ), 1.5 * A / max( max( A.r, max( A.g, A.b ) ), 0.2 ), 0.30 ) * 0.74;
    far1 = A * 0.20 + 0.006;
    float shade = 1.0;
    bool  open1 = true;
    for ( int j = 0; j < 14 && open1; ++j )
    {
        float k = k0 + float( j ), s = exp( step1 * ( way - k ) ), mist = smoothstep( 0.056, 0.042, s ),
              deep = smoothstep( 0.42, 0.045, s );
        if ( s < 0.042 )
            break;
        float dir = mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0, th = 2.4 * mod( k, 64.0 ) + dir * 0.022 * t;
        vec2  P = rot2( th ) * p / s, base = floor( P - 0.5 );
        vec3  h, own = vec3( 0.0 ), hit = vec3( 0.0 );
        float near1 = 1e3;
        for ( int i = 0; i < 4; ++i )
        {
            vec3  b = ballAt( base + vec2( i % 2, i / 2 ), k, h );
            float d = length( P - b.xy ) - b.z;
            if ( d < near1 )
            {
                near1 = d;
                hit = b;
                own = h;
            }
        }
        float R = hit.z * s, fuzz = px / R;                 // a pixel, in the ball's own measure
        mist = max( mist, smoothstep( 0.12, 0.35, fuzz ) ); // at a lens's rim whole crowds shrink to dust: there only
                                                            // the deep colour is left
        if ( near1 > 0.0 )
        {
            shade *= mix( 1.0, mix( 0.58, 1.0, smoothstep( 0.0, 0.16, near1 ) ), smoothstep( 5.8, 3.0, s ) ); // the
                                                                                                              // look
                                                                                                              // goes
                                                                                                              // by;
                                                                                                              // what
                                                                                                              // follows
                                                                                                              // lies in
                                                                                                              // the
                                                                                                              // ball's
                                                                                                              // shade
            continue;
        }
        vec2 w = ( P - hit.xy ) / hit.z, v = rot2( -th ) * w; // the place on the ball, with its layer's turn and
                                                              // without
        float x = min( length( w ), 1.0 ), z = sqrt( max( 1.0 - x * x, 0.0 ) ), ang = atan( w.y, w.x );
        vec2  o = v / max( x, 1e-4 );
        vec3  n = normalize( vec3( v * 0.96, max( z, 0.18 ) ) );
        vec3  body, tint = own.x < 0.42 ? A : own.x < 0.82 ? B
                                                           : hot,
                    mate = own.x < 0.42 ? B : A;
        float cover = smoothstep( 0.0, 2.0 * fuzz, 1.0 - x ), rim_dark = mix( 0.35, 1.0, cover ),
              leave = max( dot( n, vec3( -Lamp.xy, 0.55 ) ), 0.0 );
        float f = 0.05 + 0.62 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 2.2 );
        vec3 rim_tint = mix( vec3( 1.0 ), 1.5 * tint + 0.06, smoothstep( 0.62, 0.92, x ) ); // at the rim the light runs
                                                                                            // through the glass and
                                                                                            // takes its colour
        vec3 shine = matRoom( n, 0.0 ) * f * 1.25 * rim_tint;
        shine += vec3( 1.0, 0.98, 0.94 ) * 0.75
                 * smoothstep( 0.045, 0.030,
                               length( rot2( 0.656 ) * ( v - vec2( -0.40, 0.52 ) ) * vec2( 0.42, 1.0 ) ) - 0.055 );
        vec3 bright = shade * mix( vec3( 1.0 ), deep_tint, deep );
        if ( own.z < 0.22 + 0.22 * clearP )
        {
            // clear: a deep rim, a gathering of light on the far side; then the look goes on, turned over
            vec3  pale = mix( vec3( 1.0 ), tint * 1.5 + 0.10, 0.45 + 0.40 * x * x );
            float bow = smoothstep( 0.80, 0.93, x ) * smoothstep( 1.0, 0.95, x );
            col += through
                   * mix( shine * rim_dark * bright + tint * bow * ( 0.22 + 0.75 * leave * leave ) * bright, far1,
                          mist );
            through *= pale * mix( 1.0, 0.18, smoothstep( 0.80, 0.99, x ) ) * rim_dark * ( 1.0 - mist ) * 0.96;
            float bend = 1.0 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) + 2.6 * x * x * x * x;
            p = p - v * R * ( 1.0 + bend );          // through the middle and out on the other side
            px *= 1.0 + bend + 10.4 * x * x * x * x; // how much smaller the lens shows what lies behind it, there
            if ( max( through.r, max( through.g, through.b ) ) < 0.03 )
                open1 = false;
            continue;
        }
        if ( own.z < 0.80 )
        {
            // a weight: ribbons that run down a funnel; the dome makes the middle large
            float rin = x * ( 0.62 + 0.38 * x * x * x ),
                  num = 6.0 + 2.0 * floor( ribsP * 1.999 ) + 2.0 * floor( own.y * 2.999 ),
                  wind = mix( 0.9, 2.2, own.y ) * ( own.x < 0.5 ? 1.0 : -1.0 );
            float c = num * ang / Tau + wind * log( rin + 0.015 ) * 1.4 - dir * 0.17 * t, m = mod( floor( c ), num ),
                  y = fract( c ), fz = fuzz * num / ( Tau * max( rin, 0.02 ) ) * 1.3;
            float e = min( y, 1.0 - y ), odd = mod( m, 2.0 );
            vec3  one = odd < 0.5 ? tint : mix( light, hot, 0.16 ) * 0.94,
                  dark1 = odd < 0.5 ? tint * tint * 0.6 : mate * 0.55;
            // a ribbon stands on edge: light on one side, deep on the other
            float roll = smoothstep( 0.0, 0.75, y ) * smoothstep( 1.0, 0.86, y );
            body = mix( dark1, one, roll );
            body = mix( body, hot * 1.1,
                        smoothstep( 0.050 + fz, 0.050 - fz, abs( y - 0.93 ) ) * step( 0.5, odd ) * 0.9 );
            // come near, a ribbon shows the canes it was drawn from
            float close1 = smoothstep( 0.16, 0.34, R ), cane = y * 3.0, cf = fract( cane ) - 0.5;
            body *= mix( 1.0, 0.78 + 0.32 * cos( Tau * cf ), 0.8 * close1 * smoothstep( 0.10, 0.04, fz ) );
            body = mix( body, ( odd < 0.5 ? light : tint ) * 0.85,
                        close1 * smoothstep( 0.16 + 3.0 * fz, 0.16 - 3.0 * fz, abs( cf ) ) * step( 1.0, cane )
                            * step( cane, 2.0 ) );
            body = mix( body, 0.45 * tint + 0.35 * light, smoothstep( 0.25, 0.8, fz ) );
            float down = smoothstep( 0.0, 0.42 + 0.15 * clamp( audioBassSlow, 0.0, 1.0 ), rin );
            body *= mix( 0.22, 1.0, down ) * ( 0.60 + 0.75 * leave );
            // a bubble of air sits at the bottom
            float br = rin / 0.085;
            body = mix( body,
                        ( 0.75 * matRoom( normalize( vec3( o * br, 0.7 ) ), 0.15 ) + 0.42 ) * light
                            * ( 1.0 - 0.5 * br * br * br ),
                        smoothstep( 1.0 + 8.0 * fuzz, 1.0 - 8.0 * fuzz, br ) );
            // the clear coat's rim
            float coat = smoothstep( 0.84, 0.95, x );
            body = mix( body, tint * ( 0.20 + 1.5 * leave * leave ), coat );
        }
        else
        {
            // ribbed: deep glass, every rib a lens for the light behind it
            float num = 12.0 + 4.0 * floor( own.y * 2.999 ),
                  c = num * ang / Tau + 1.6 * x * ( own.x < 0.5 ? 1.0 : -1.0 ), y = fract( c ) - 0.5,
                  amp = smoothstep( 0.10, 0.45, x );
            vec2  side = vec2( -o.y, o.x );
            n = normalize( n + vec3( side * sin( Tau * y ) * 0.38 * amp, 0.0 ) );
            float lens = exp( -y * y * 22.0 );
            body = tint * ( 0.30 + 0.95 * max( dot( n, vec3( -Lamp.xy, 0.55 ) ), 0.0 ) )
                   + tint * 0.75 * lens * amp * ( 0.35 + leave );
            // come near, a light thread lies in every rib
            float th1 = smoothstep( 0.16, 0.34, R ), ty = fuzz * num / ( Tau * max( x, 0.05 ) );
            body = mix( body, light * ( 0.35 + 0.75 * leave ),
                        th1 * amp * smoothstep( 0.055 + ty, 0.055 - ty, abs( y ) ) * smoothstep( 0.97, 0.88, x ) );
            shine = matRoom( n, 0.05 ) * ( 0.06 + 0.50 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 2.2 ) ) * 1.10 * rim_tint;
        }
        body = matGrain( body, 0.5 + 0.2 * w + own.xy, 3.6, 0.12 );
        col += through * mix( ( body + shine ) * rim_dark * bright, far1, mist );
        open1 = false;
    }
    if ( open1 )
        col += through * far1 * mix( 0.75, 1.0, shade );
    matFinish( col );
}
