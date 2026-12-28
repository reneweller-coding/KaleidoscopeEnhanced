#version 330 core
/*****************************************************************************\
 *                              GosperRiver.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GOSPER RIVER: a river along the flowsnake, the curve that fills the plane in islands of seven hexagons.
 *
 *  It never crosses itself and never leaves a place out, so it parts the whole plane into two lands that reach into
 *  each other like the teeth of two zips, one colour on its left bank and one on its right.  The eye sinks into it
 *  without an end: as the banks draw apart every straight reach begins to wind, seven bends to a reach, until it is
 *  the flowsnake again; then its bends begin to wind.  The river stays equally broad on the screen, and the world
 *  in it flows at one steady speed through all the turns.  Where a place lies along the river is counted exactly,
 *  in numbers to the base seven.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the way in and with it the river's flow (integrated)
 *    audioSwell     -> how broad the river is
 *    audioBassSlow  -> how steeply the banks rise from it
 *
 *  Knobs: sizeP (how large the bends are), broadP (the river's breadth), bankP (terraces on the banks), hueP.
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

uniform float sizeP;  ///< Size knob, 0..1.
uniform float broadP; ///< Broad knob: the river's breadth, 0..1.
uniform float bankP;  ///< Bank knob: terraces on the banks, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/// The seven places in an island: the six ways 60 degrees apart, and its middle (whole numbers for 1 and exp(i pi/3)).
const int PlaceX[7] = int[7]( 1, 0, -1, -1, 0, 1, 0 );
const int PlaceY[7] = int[7]( 0, 1, 1, 0, -1, -1, 0 ); ///< ... and the second coordinates.
const int PlaceOf[7] = int[7]( 6, 0, 2, 1, 4, 5, 3 );  ///< Which of them a cell is, from (a + 3 b) mod 7.
const int Order[7] = int[7]( 6, 1, 0, 3, 4, 5, 2 );    ///< When the river comes to it.
const int Sort[7] = int[7]( 0, 1, 1, 0, 0, 0, 1 ); ///< On which side of the cell it passes there (0 left, 1 right) ...
const int Veer[7] = int[7]( 0, 5, 3, 4, 0, 0, 1 );     ///< ... and which way, in steps of 60 degrees.
/// The corners of the seven bends that a reach of length 1 turns into.
const vec2 Bend[8] = vec2[8]( vec2( 0.0 ), vec2( 0.3571429, 0.1237179 ), vec2( 0.6428571, -0.1237179 ),
                              vec2( 0.2857143, -0.2474358 ), vec2( 0.2142857, -0.6185896 ),
                              vec2( 0.5714286, -0.4948717 ), vec2( 0.9285714, -0.3711537 ), vec2( 1.0, 0.0 ) );
const int  Levels = 5; ///< So many islands stand in each other round the screen.

/**  The product of two complex numbers.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  How the river passes a cell of the hexagon lattice.
 *
 * @param c    The cell, counted from the eye's place. (in)
 * @param odd  Whether the depth of the island round everything is odd. (in)
 *
 * @return
 *   x on which side of the cell it passes (0 left, 1 right), y its way in steps of 60 degrees, z the cell's number
 *   along it.
 **/
ivec3 passing( ivec2 c, bool odd )
{
    int at[Levels];
    for ( int i = 0; i < Levels; ++i )
    { // up: which island, and which place in it
        int m = c.x + 3 * c.y + 700000;
        m -= m / 7 * 7;
        int e = PlaceOf[m];
        at[i] = e;
        c -= ivec2( PlaceX[e], PlaceY[e] );
        ivec2 up = ivec2( 2 * c.x - c.y, c.x + 3 * c.y ); // whole multiples of seven
        c = ivec2( floor( vec2( up ) / 7.0 + 0.5 ) );
    }
    int side = odd ? 1 : 0, way = odd ? 3 : 0, n = 0;
    for ( int i = Levels - 1; i >= 0; --i )
    { // and down again: side, way and number
        int e = at[i];
        int r = e == 6 ? 6 : e - way - 3 * side + 12;
        if ( e != 6 )
            r -= r / 6 * 6;
        int k = Order[r];
        n = n * 7 + ( side == 1 ? 6 - k : k );
        side = Sort[k] == 1 ? 1 - side : side;
        way = way + Veer[k];
        way -= way / 6 * 6;
    }
    return ivec3( side, way, n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float a0 = 0.15 + 0.07 * clamp( sizeP, 0.0, 1.0 ); // a reach's length on the screen when it begins to wind
    float z = 0.043 * sceneTime + 0.07 * audioAdvance + 0.4;
    float lap = floor( z ), f = z - lap;
    float grown = pow( 7.0, 0.5 * f ); // since then all has grown by this
    float turn = -0.3334731 * lap + 0.021 * sceneTime + 0.03 * audioPhase;
    vec2  p = screenP() - vec2( 0.17, 0.06 );
    vec2  x = rot2( -turn ) * p / ( a0 * grown ); // in the lattice of the hexagons
    vec2  ab = vec2( x.x - x.y / 1.7320508, x.y / 0.8660254 );
    ivec2 low = ivec2( floor( ab ) ), cell = low;
    float best = 1e3;
    for ( int i = 0; i < 4; ++i )
    {
        ivec2 c = low + ivec2( i & 1, i >> 1 );
        vec2  v = x - vec2( float( c.x ) + 0.5 * float( c.y ), 0.8660254 * float( c.y ) );
        if ( dot( v, v ) < best )
        {
            best = dot( v, v );
            cell = c;
        }
    }
    int   under = int( lap ) - Levels + 1000;
    bool  odd = ( under & 1 ) == 1;
    ivec3 here = passing( ivec2( 0 ), odd ); // the eye's own cell: all is counted from it
    int   home = here.z;
    float first = here.x == 1 ? 4.0 : 2.0;    // the next eye's cell is this one of its seven bends
    float wind = smoothstep( 0.02, 0.98, f ); // how far the reaches have become seven bends
    float far = 1e3, along = 0.0, hand = 1.0;
    vec2  to_river = vec2( 0.0, 1.0 );
    for ( int i = 0; i < 7; ++i )
    {
        ivec2 c = cell + ivec2( PlaceX[i], PlaceY[i] );
        ivec3 way = passing( c, odd );
        float a = 1.0471976 * float( way.y );
        vec2  dir = vec2( cos( a ), sin( a ) );
        vec2  start = vec2( float( c.x ) + 0.5 * float( c.y ), 0.8660254 * float( c.y ) )
                      + cmul( vec2( -0.5, way.x == 1 ? -0.2886751 : 0.2886751 ), dir );
        vec2  q = cmul( x - start, vec2( dir.x, -dir.y ) ); // from the reach's start, along it and to its left
        vec2  from = vec2( 0.0 );
        for ( int j = 1; j < 8; ++j )
        {
            vec2  corner = way.x == 1 ? vec2( 1.0, 0.0 ) - Bend[7 - j] : Bend[j];
            vec2  to = mix( vec2( float( j ) / 7.0, 0.0 ), corner, wind );
            vec2  e = to - from, v = q - from;
            float t = clamp( dot( v, e ) / dot( e, e ), 0.0, 1.0 );
            vec2  off = v - e * t;
            float d = length( off ), cross1 = e.x * v.y - e.y * v.x;
            float rank = d - 2e-4 * abs( cross1 ) / ( length( e ) * max( length( v ), 1e-4 ) + 1e-4 );
            if ( rank < far )
            {
                far = rank;
                along = float( way.z - home ) + ( float( j ) - 1.0 + t ) / 7.0;
                hand = cross1 < 0.0 ? -1.0 : 1.0;
                to_river = cmul( off, dir );
            }
            from = to;
        }
    }
    float d = length( to_river ) * a0 * grown; // on the screen
    vec2  away = rot2( turn ) * to_river / max( length( to_river ), 1e-5 );
    float broad = a0 * ( 0.17 + 0.07 * clamp( broadP, 0.0, 1.0 ) + 0.06 * clamp( audioSwell, 0.0, 1.0 ) );
    float px = 1.0 / resolution.y;
    float fh = famHue();
    // the world in the river: two scales of it, seven to one, that take over from each other; each stands still in
    // the growing river but for a flow that is exactly as fast as the screen wants it
    const float Once = 0.26, Flow = 1.1;
    float       take = smoothstep( 0.32, 0.68, f );
    float       over = hand * d / broad;
    float       lod_r = log2( 1024.0 * Once * px / a0 );
    float       shrink = pow( 7.0, -f );
    // (beside the photo's middle line: there the mirror worlds have their hearts, which beat with the kick, and every
    // bend would show one; and never magnified, or the beat's push grows with the picture)
    vec2  uv0 = vec2( 0.24 + 0.11 * over, Once * along + Flow * shrink );
    vec2  uv1 = vec2( 0.24 + 0.11 * over, Once * ( 7.0 * along - first ) + 7.0 * Flow * shrink );
    vec3  river = mix( richOf( uv0, clamp( lod_r + 0.9, 0.7, 6.0 ) ),
                       richOf( uv1, clamp( lod_r + 3.3 - 2.4 * f, 0.7, 6.0 ) ), take );
    float lr = luma( river );
    river = mix( river, famLight( fh, 0.5, 0.25 ) * ( 0.42 + 0.8 * lr ), 0.8 ) * 1.12;
    vec2 lamp = vec2( -0.6, 0.8 );
    river *= 0.62 + 0.5 * sqrt( max( 1.0 - over * over, 0.0 ) ) - 0.25 * over * hand * dot( away, lamp );
    // the two lands: the world lies on them, in two scales as well
    vec2        x_next = cmul( x, vec2( 2.5, -0.8660254 ) );
    const float Land = 0.24;
    float       lod_b = log2( 1024.0 * Land * px / a0 );
    vec2        own = hand > 0.0 ? vec2( 0.13, 0.41 ) : vec2( 0.71, 0.87 );
    vec3        land = mix( richOf( own + Land * x, clamp( lod_b + 0.9 - 1.4 * f, 0.7, 6.0 ) ),
                            richOf( own + Land * x_next, clamp( lod_b + 2.3 - 1.4 * f, 0.7, 6.0 ) ), take );
    float       ll = luma( land );
    vec3        tint = hand > 0.0 ? famCol( fract( fh + 0.42 ), 0.4 ) * 0.85 : famCol( fract( fh + 0.08 ), 0.2 ) * 0.4;
    land = mix( land * ( hand > 0.0 ? 0.9 : 0.45 ), tint * ( 0.42 + 0.95 * ll ), 0.74 );
    float up = d - broad;
    float stair = 0.042 + 0.035 * clamp( bankP, 0.0, 1.0 ); // terraces, each a little lighter than the one below
    float level = up / stair, whole = floor( level ), part = level - whole;
    float climb = whole + smoothstep( 0.0, 0.45, part );
    float steep = ( 0.3 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 ) ) * ( 1.0 - smoothstep( 0.35, 0.5, part ) );
    land *= ( 0.72 + 0.13 * min( climb, 5.0 ) ) * ( 1.0 - steep * dot( away, lamp ) );
    land *= 0.3 + 0.7 * smoothstep( 0.0, 0.02, up );
    vec3 col = mix( river, land, smoothstep( -px, px, up ) );
    col *= 1.0 - 0.7 * exp( -abs( up ) / ( 0.004 + px ) );
    finish( col );
}
