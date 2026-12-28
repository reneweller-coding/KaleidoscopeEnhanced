#version 330 core
/*****************************************************************************\
 *                              ParquetDeformation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARQUET DEFORMATION: a parquet whose tiles change their outline from place to place: waved squares here,
 *  whirling arms further on, then bricks, then fans that stand on each other, and every shape grows out of the one
 *  before.
 *
 *  The slope itself wanders across the plane, so every tile goes through all the shapes in turn while its
 *  neighbours are a little ahead of it or behind.  Two neighbours always share their edge exactly, because no
 *  outline is drawn at all: the plane is sheared and wound by maps that take every square of the lattice to the
 *  next one, and a tile is what falls into one square.  Two colours take turns as on a chessboard; each tile
 *  carries its piece of the photo's world, bent with it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the shapes' way across the plane (integrated)
 *    audioSwell     -> how strongly all outlines are bent
 *    audioBassSlow  -> how far the whirls are wound up
 *
 *  Knobs: sizeP (the tiles' size), slopeP (how fast one shape turns into the next along the way), pairP (how far
 *  the two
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

uniform float sizeP;  ///< Size knob, 0..1.
uniform float slopeP; ///< Slope knob: how fast one shape turns into the next along the way.
uniform float pairP;  ///< Pair knob: how far the two colours lie apart.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A soft square wave with the period 1.
 *
 * @param x     The place. (in)
 * @param hard  How steep its flanks are. (in)
 *
 * @return
 *   -1 .. 1.
 **/
float softSquare( float x, float hard )
{
    float s = sin( 6.2831853 * x );
    return s * hard / sqrt( 1.0 + ( hard * hard - 1.0 ) * s * s );
}

/**  Winds the plane round the points of a lattice, by turns to the left and to the right.
 *
 * @param q     The place. (in)
 * @param much  The angle in the middle of a whirl. (in)
 *
 * @return
 *   The place after the winding.
 **/
vec2 wound( vec2 q, float much )
{
    vec2  c = floor( q + 0.5 ), v = q - c;
    float r = min( 2.0 * length( v ), 1.0 );
    float a = much * ( 1.0 - r * r ) * ( 1.0 - r * r ) * ( mod( c.x + c.y, 2.0 ) < 0.5 ? 1.0 : -1.0 );
    return c + rot2( a ) * v;
}

/**  The map of the plane that makes the outlines: the squares of its lattice are the tiles.
 *
 * @param q     The place on the parquet. (in)
 * @param from  The parquet's way over the screen. (in)
 *
 * @return
 *   The place in the lattice of squares.
 **/
vec2 parquet( vec2 q, vec2 from )
{
    float slope = 0.38 + 0.26 * clamp( slopeP, 0.0, 1.0 );
    vec2  at = q - from;
    float u = slope * dot( at, vec2( 0.83, 0.55 ) )
              + 0.35 * sin( 0.7 * dot( at, vec2( -0.55, 0.83 ) ) + 0.11 * sceneTime ) - 0.21 * sceneTime
              - 0.36 * audioAdvance;
    vec4  w = 0.5 + 0.5 * cos( u - vec4( 0.0, 1.5707963, 3.1415927, 4.712389 ) ); // waves, whirls, bricks, fans
    w *= w * w;
    float strong = 0.75 + 0.45 * clamp( audioSwell, 0.0, 1.0 );
    q.x += w.z * 0.25 * softSquare( 0.5 * q.y, 7.0 ); // every other row slides by half a tile
    q.x += w.x * 0.2 * strong * sin( 6.2831853 * q.y );
    q.y += w.x * 0.2 * strong * sin( 6.2831853 * q.x );
    q = wound( q, w.y * ( 1.9 + 0.9 * clamp( audioBassSlow, 0.0, 1.0 ) ) * strong );
    float arch = cos( 3.1415927 * q.x );
    q.y += w.w * strong * 0.42 * ( 0.64 - sqrt( arch * arch + 0.004 ) );
    q.x += w.w * strong * 0.13 * sin( 6.2831853 * q.y );
    return q;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float       many = 5.0 - 1.6 * clamp( sizeP, 0.0, 1.0 ); // tiles over the screen's height
    float       lean = 0.35 + 0.018 * sceneTime;
    vec2        from = vec2( 0.09, 0.06 ) * sceneTime + vec2( 0.14, -0.1 ) * audioAdvance;
    vec2        q = rot2( -lean ) * screenP() * many + from;
    const float E = 0.012;
    vec2        w = parquet( q, from ), wx = ( parquet( q + vec2( E, 0.0 ), from ) - w ) / E,
                wy = ( parquet( q + vec2( 0.0, E ), from ) - w ) / E;
    vec2        tile = floor( w ), f = w - tile;
    // how far the outline is on the parquet: the distance in the lattice over the map's slope
    vec2  gx = vec2( wx.x, wy.x ), gy = vec2( wx.y, wy.y );
    float sx = max( length( gx ), 0.3 ), sy = max( length( gy ), 0.3 );
    float dx = min( f.x, 1.0 - f.x ) / sx, dy = min( f.y, 1.0 - f.y ) / sy;
    vec2  nx = gx / sx * ( f.x < 0.5 ? -1.0 : 1.0 ), ny = gy / sy * ( f.y < 0.5 ? -1.0 : 1.0 );
    float soft = 0.05;
    float ex = exp( -dx / soft ), ey = exp( -dy / soft );
    vec2  n = rot2( lean ) * ( nx * ex + ny * ey );
    float deep = min( dx, dy );
    float odd = mod( tile.x + tile.y, 2.0 );
    float who = hash21( tile + 41.0 );
    float fh = famHue(), px = many / resolution.y;
    float uv_scale = 0.2;
    vec3  photo = richOf( vec2( fract( who * 17.3 ), fract( who * 91.7 ) )
                              + rot2( 6.2831853 * fract( who * 41.3 ) ) * ( f - 0.5 ) * uv_scale,
                          clamp( log2( 1024.0 * uv_scale * px * max( sx, sy ) ) + 0.3, 0.4, 5.0 ) );
    float l = luma( photo ), apart = 0.25 + 0.25 * clamp( pairP, 0.0, 1.0 );
    vec3  tint = odd < 0.5 ? famLight( fh, 0.4, 0.45 + 0.3 * fract( who * 5.3 ) )
                           : famCol( fract( fh + apart ), fract( who * 7.1 ) ) * 0.38;
    vec3  col = mix( photo * ( odd < 0.5 ? 1.0 : 0.5 ), tint * ( 0.22 + 1.25 * l ), odd < 0.5 ? 0.6 : 0.68 );
    col *= 1.0 + 0.7 * dot( n, vec2( -0.6, 0.8 ) );
    float gap = 0.012;
    col = mix( famCol( fh, 0.4 ) * 0.04, col, smoothstep( gap - px, gap + px, deep ) );
    finish( col );
}
