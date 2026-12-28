#version 330 core
/*****************************************************************************\
 *                              AztecDominoDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AZTEC DOMINO DRIFT: domino shuffling without an end.
 *
 *  Dominoes cover a chessboard without a gap; by the way it lies and by the colour of the field it starts on, each
 *  belongs to one of four kinds, and each kind walks its own way, up, down, left or right, one field a step and
 *  never stopping.  Two that would run into each other shrink away together, and where four fields fall empty a new
 *  pair opens.  So four streams of tiles pass through each other for ever, and the plane stays covered: every place
 *  belongs to the domino whose inner line is the nearest, so where one of them turns the corner of another the two
 *  press each other into shape.  Every domino carries a piece of the photo's world along.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell     -> how tightly the dominoes are pressed: from open joints to a closed floor
 *    audioBassSlow  -> how far their backs bulge (and enlarge the picture they carry)
 *    audioSpread    -> whether the new pairs lie or stand (the odds at a birth)
 *    audioAdvance   -> the drift of the whole floor (integrated)
 *
 *  Knobs: sizeP (how large the dominoes are), bevelP (the breadth of their slanted edges), twoP (how far the four
 *  kinds'
 *  colours lie apart), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float bevelP; ///< Bevel knob: the breadth of their slanted edges.
uniform float twoP;   ///< Two knob: how far the four kinds' colours lie apart.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 64 40 0.72 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


// ---- the scene's own field (state pass) ----
/**  An integer hash (Wellons' lowbias32).
 *
 * @param x  The input. (in)
 *
 * @return
 *   A well mixed 32-bit value.
 **/
uint stHashU( uint x )
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}
/**  A cell wrapped into the field (the field is a torus).
 *
 * @param ip  The cell, anywhere. (in)
 *
 * @return
 *   The same cell inside 0..stateRes-1.
 *
 * The wrap uses floor, not %: GLSL leaves % undefined for a negative operand, and NVIDIA's -1 % 200 read a cell in
 * the middle of the field (a rotor-router grew four discs from one source).
 **/
ivec2 stWrap( ivec2 ip )
{
    vec2 s = stateRes;
    return ivec2( vec2( ip ) - s * floor( ( vec2( ip ) + 0.5 ) / s ) );
}
/**  The field at a cell, wrapped around.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cell's state from the last step.
 **/
vec4 stAt( ivec2 ip )
{
    return texelFetch( texState, stWrap( ip ), 0 );
}
/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/// A field of the board: r the way to the domino's other half (0 right, 1 up, 2 left, 3 down), g the domino's number
/// 0..1.

/**  The state before the last step.
 *
 * @param c  The field of the board. (in)
 *
 * @return
 *   Its state one step ago.
 **/
vec4 oldAt( ivec2 c )
{
    return statePass == 1 || stateFrame < 1.5 ? stAt( c ) : texelFetch( texStatePrev, stWrap( c ), 0 ); // at the start
                                                                                                        // there is no
                                                                                                        // step before
}

/**  Which dominoes a block of 2 x 2 fields holds.
 *
 * @param f  The block's lower left field. (in)
 *
 * @return
 *   For the places below, above, left and right: 1 if a domino lies there.
 **/
ivec4 held( ivec2 f )
{
    int a = int( oldAt( f ).r + 0.5 ), b = int( oldAt( f + ivec2( 0, 1 ) ).r + 0.5 ),
        c = int( oldAt( f + ivec2( 1, 0 ) ).r + 0.5 );
    return ivec4( a == 0 ? 1 : 0, b == 0 ? 1 : 0, a == 1 ? 1 : 0, c == 1 ? 1 : 0 );
}

/**  A random number for a block at this step.
 *
 * @param f  The block's lower left field. (in)
 * @param k  Which of its random numbers. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float blockRand( ivec2 f, int k )
{
    ivec2 w = stWrap( f );
    uint  h = stHashU(
        uint( w.x )
        + stHashU( uint( w.y )
                   + stHashU( uint( stateFrame + 0.5 ) * 8u + uint( k ) + uint( 977.0 * sizeP ) * 4099u ) ) );
    return float( h >> 8u ) / 16777216.0;
}

/**  One step of the shuffling for one field of the board.
 *
 * @return
 *   The field's new state.
 **/
vec4 shuffled()
{
    ivec2 c = stCell();
    int   n = int( stateFrame + 0.5 );
    if ( n == 0 )
    { // the start: blocks of two, lying or standing by chance
        ivec2 b = ivec2( c.x / 2 * 2, c.y / 2 * 2 ), o = c - b;
        bool  lies = blockRand( b, 0 ) < 0.5;
        int   way = lies ? ( o.x == 0 ? 0 : 2 ) : ( o.y == 0 ? 1 : 3 );
        return vec4( float( way ), blockRand( b, 1 + ( lies ? o.y : o.x ) ), 0.0, 1.0 );
    }
    bool same = ( ( c.x + c.y + n ) & 1 ) == 0;
    for ( int k = 0; k < 2; ++k )
    { // the two blocks at work that this field is a corner of
        ivec2 f = same ? c - ivec2( k, k ) : c - ivec2( k, 1 - k );
        ivec2 o = c - f;
        ivec4 h = held( f );
        int   many = h.x + h.y + h.z + h.w;
        if ( many == 1 )
        { // one domino: it walks to the other side
            if ( h.x == 1 && o.y == 1 )
                return vec4( o.x == 0 ? 0.0 : 2.0, oldAt( f ).g, 0.0, 1.0 );
            if ( h.y == 1 && o.y == 0 )
                return vec4( o.x == 0 ? 0.0 : 2.0, oldAt( f + ivec2( 0, 1 ) ).g, 0.0, 1.0 );
            if ( h.z == 1 && o.x == 1 )
                return vec4( o.y == 0 ? 1.0 : 3.0, oldAt( f ).g, 0.0, 1.0 );
            if ( h.w == 1 && o.x == 0 )
                return vec4( o.y == 0 ? 1.0 : 3.0, oldAt( f + ivec2( 1, 0 ) ).g, 0.0, 1.0 );
        }
        if ( many == 0 )
        { // an empty block: a new pair
            bool lies = blockRand( f, 0 ) < 0.35 + 0.3 * clamp( audioSpread, 0.0, 1.0 );
            return lies ? vec4( o.x == 0 ? 0.0 : 2.0, blockRand( f, 1 + o.y ), 0.0, 1.0 )
                        : vec4( o.y == 0 ? 1.0 : 3.0, blockRand( f, 1 + o.x ), 0.0, 1.0 );
        }
    }
    return stAt( c );
}

/**  The face of one domino without its joints: its own piece of the photo in the colour of its way, on a bulging
 * back.
 *
 * @param at      The place on it, along and across. (in)
 * @param who     Its number. (in)
 * @param way     Where it walks: up, down, right, left. (in)
 * @param lampAt  The lamp's direction on the board. (in)
 * @param lod     The photo's level. (in)
 *
 * @return
 *   The colour.
 **/
vec3 faceOf( vec2 at, float who, int way, vec2 lampAt, float lod )
{
    float fh = famHue(), apart = 0.12 + 0.38 * clamp( twoP, 0.0, 1.0 );
    float bulge = 1.0
                  - ( 0.18 + 0.3 * clamp( audioBassSlow, 0.0, 1.0 ) )
                        * exp( -3.0 * dot( at * vec2( 0.8, 1.6 ), at * vec2( 0.8, 1.6 ) ) );
    vec2  own = vec2( fract( who * 57.3 ), fract( who * 193.7 ) );
    vec3  photo = richOf( own + rot2( 6.2831853 * fract( who * 11.9 ) ) * at * bulge * 0.2, lod );
    vec3  tint = way == 0 ? famCol( fh, 0.2 ) : way == 1 ? famCol( fract( fh + apart ), 0.8 )
                                            : way == 2   ? famLight( fh, 0.7, 0.75 )
                                                         : famCol( fract( fh + 0.5 * apart ), 0.5 ) * 0.42;
    float high = 0.35 + 0.5 * clamp( audioBassSlow, 0.0, 1.0 );
    return mix( photo, tint * ( 0.2 + 1.25 * luma( photo ) ), 0.66 )
           * ( 1.0 + high * dot( way < 2 ? at : at.yx, lampAt ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = shuffled();
        return;
    }
    vec2  p = screenP();
    float many = 8.6 - 2.6 * clamp( sizeP, 0.0, 1.0 ); // fields over the screen's height
    float lean = 0.35 + 0.012 * sceneTime;
    vec2  q = rot2( -lean ) * p * many + vec2( 0.11, 0.07 ) * sceneTime + vec2( 0.25, -0.16 ) * audioAdvance;
    ivec2 c = ivec2( floor( q ) );
    int   n = int( stateFrame + 0.5 ) - 1; // the last step's number
    float s = n < 1 ? 0.0 : clamp( stateFrac, 0.0, 1.0 );
    float px = many / resolution.y;
    float first = 1e3, second = 1e3, who = 0.0, who2 = 0.0; // the nearest domino, how near the next one is; their
                                                            // numbers
    vec2 at = vec2( 0.0 ), at2 = vec2( 0.0 ), slope1 = vec2( 0.0 ), slope2 = vec2( 0.0 ); // the places on them, along
                                                                                          // and across
    int   way = 0, way2 = 0;
    float round1 = 4.0 * s * ( 1.0 - s ); // half way through a step they turn round, to pass the corners softly
    float back1 = 0.0, back2 = 0.0;       // how far the two stand back, because they are not whole
    for ( int i = 0; i < 16; ++i )
    { // the blocks at work around this field
        ivec2 f = c + ivec2( ( i & 3 ) - 2, ( i >> 2 ) - 2 );
        if ( ( ( f.x + f.y + n ) & 1 ) != 0 )
            continue;
        ivec4 h = held( f );
        int   sum = h.x + h.y + h.z + h.w;
        vec2  m = q - vec2( f ) - 1.0; // from the block's middle
        bool  born = sum == 0;
        bool  lies = born ? int( stAt( f ).r + 0.5 ) == 0 : h.x + h.y > 0;
        float g = sum == 1 ? 1.0 : born ? s
                                        : 1.0 - s;
        for ( int e = 0; e < 2; ++e )
        {
            float side = e == 0 ? -0.5 : 0.5;
            if ( !born && ( lies ? ( e == 0 ? h.x : h.y ) : ( e == 0 ? h.z : h.w ) ) == 0 )
                continue;
            vec2  to = lies ? m : m.yx; // along, across
            float mid = sum == 1 ? side - 2.0 * side * s : side * g;
            vec2  d = vec2( to.x, to.y - mid );
            // how far it is from the domino's inner line, measured almost square; one that shrinks counts as farther
            vec2  a = vec2( max( abs( d.x ) - 0.5 * g, 0.0 ), abs( d.y ) );
            float cube = pow( a.x * a.x * a.x + a.y * a.y * a.y + 1e-6, 0.3333333 ),
                  l = mix( cube, length( a ), round1 );
            float back = 1.05 * ( 1.0 - g ), near1 = l + back;
            if ( near1 > second )
                continue;
            vec2 up = mix( a * a / ( cube * cube ), a / max( length( a ), 1e-4 ), round1 )
                      * vec2( d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0 );
            if ( !lies )
                up = up.yx;
            ivec2 cell = e == 0 ? f : lies ? f + ivec2( 0, 1 )
                                           : f + ivec2( 1, 0 );
            float whose = born ? stAt( cell ).g : oldAt( cell ).g;
            // up, down, right, left; a new pair already has the ways it is going to walk
            int goes = ( lies ? 0 : 2 ) + ( ( e == 0 ) == ( sum == 1 ) ? 0 : 1 );
            if ( sum > 1 )
                goes = ( lies ? 0 : 2 ) + ( n < 1 ? 1 - e : e ); // (before the first step nobody has walked yet)
            if ( near1 > first )
            {
                second = near1;
                slope2 = up;
                back2 = back;
                at2 = d;
                who2 = whose;
                way2 = goes;
                continue;
            }
            second = first;
            slope2 = slope1;
            back2 = back1;
            at2 = at;
            who2 = who;
            way2 = way;
            first = near1;
            slope1 = up;
            back1 = back;
            at = d;
            who = whose;
            way = goes;
        }
    }
    vec2  wall = slope1 - slope2;
    float deep = ( second - first ) / max( length( wall ), 0.6 );
    float fh = famHue();
    float lod = clamp( log2( 1024.0 * 0.2 * px ) + 0.4, 0.4, 5.0 );
    vec2  lamp = vec2( -0.6, 0.8 ), lampAt = rot2( -lean ) * lamp;
    vec3  col = faceOf( at, who, way, lampAt, lod );
    // the last corner of one that goes wears its neighbour's face, and the joints heal round it (a domino's own corner
    // is 0.63 from its inner line: one that stands back by more than that against its neighbour is no longer there)
    float full = smoothstep( 0.02, 0.3, 0.63 - ( back1 - back2 ) );
    if ( full < 1.0 )
        col = mix( faceOf( at2, who2, way2, lampAt, lod ), col, full );
    // cushions: a broad slanted edge in the lamp from the upper left, and a bulging back
    float bev = 0.12 + 0.14 * clamp( bevelP, 0.0, 1.0 );
    vec2  nw = rot2( lean ) * wall / max( length( wall ), 1e-3 );
    float cut = smoothstep( 0.02, 0.3, 0.63 - abs( back1 - back2 ) );
    float edge = ( 1.0 - smoothstep( 0.35 * bev, bev, deep ) ) * cut;
    col *= 1.0 + 0.6 * dot( nw, lamp ) * edge;
    col *= 1.0 - 0.4 * cut * ( 1.0 - smoothstep( 0.0, bev, deep ) );
    float gap = 0.016 + 0.022 * ( 1.0 - clamp( audioSwell, 0.0, 1.0 ) );
    col = mix( famCol( fh, 0.5 ) * 0.045, col, mix( 1.0, smoothstep( gap - px, gap + px, deep ), cut ) );
    finish( col );
}
