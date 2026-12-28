#version 330 core
/*****************************************************************************\
 *                              BreathingPinwheels.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BREATHING PINWHEELS: four oblongs round a small square, all over the plane.
 *
 *  Every square of a chessboard grows long, by turns lying and standing, at the cost of its neighbours, and where
 *  four of them meet a small square opens between them; it grows, the four oblongs run thinner and thinner, and
 *  when they are gone the small squares are the chessboard, and grow long in their turn.  So every tile is born as
 *  a point, becomes a square, an oblong, a blade, and is gone, for ever, and at every moment the plane is covered
 *  exactly.  The breath crosses the plane as a wave: here the squares are just opening while they close over there;
 *  the tiles' edges bend a little on that slope.  Every tile is a stepped frame round a piece of the photo's world.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the breath (integrated)
 *    audioSwell     -> how far the wave reaches: all of one age, or old and young side by side
 *    audioBassSlow  -> how deep the frames are stepped
 *
 *  Knobs: sizeP (the chessboard's squares), stepsP (how broad the frames are), pairP (how far the colours lie
 *  apart), hueP.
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
uniform float stepsP; ///< Steps knob: how broad the frames are, 0..1.
uniform float pairP;  ///< Pair knob: how far the colours lie apart, 0..1.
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float many = 3.9 - 1.3 * clamp( sizeP, 0.0, 1.0 ); // squares over the screen's height
    vec2  p = screenP();
    float lean = 0.3 + 0.02 * sceneTime;
    vec2  q = rot2( -lean ) * p * many + vec2( 0.05, -0.07 ) * sceneTime + vec2( 0.1, 0.06 ) * audioAdvance;
    // the breath: which half of a life it is here, and how far it has come
    float wave = sin( 2.3 * dot( p, vec2( 0.8, 0.6 ) ) + 0.13 * sceneTime + 6.2831853 * startSeed.x )
                 + sin( 1.9 * dot( p, vec2( -0.5, 0.86 ) ) - 0.17 * sceneTime );
    float age = 0.11 * sceneTime + 0.2 * audioAdvance + ( 0.13 + 0.12 * clamp( audioSwell, 0.0, 1.0 ) ) * wave + 8.0;
    float gen = floor( age ), e = 0.5 * ( age - gen );
    int   lap = int( gen );
    vec2  shift = ( lap & 1 ) == 1 ? vec2( 0.5 ) : vec2( 0.0 ); // the two chessboards that take turns
    vec2  g = q + shift;
    vec2  node = floor( g + 0.5 ), d = g - node;
    vec2  mid = node, size = vec2( e );
    float born = gen;
    if ( max( abs( d.x ), abs( d.y ) ) > e )
    { // not in a small square: in which oblong?
        vec2 base = floor( g );
        born = float( lap - 1 );
        for ( int i = 0; i < 5; ++i )
        {
            vec2 c = base + ( i == 0 ? vec2( 0.0 ) : i == 1 ? vec2( 1.0, 0.0 )
                                                 : i == 2   ? vec2( -1.0, 0.0 )
                                                 : i == 3   ? vec2( 0.0, 1.0 )
                                                            : vec2( 0.0, -1.0 ) );
            bool lies = mod( c.x + c.y + float( lap / 2 ), 2.0 ) < 0.5;
            vec2 s = lies ? vec2( 0.5 + e, 0.5 - e ) : vec2( 0.5 - e, 0.5 + e );
            vec2 v = abs( g - c - 0.5 );
            if ( v.x <= s.x + 1e-5 && v.y <= s.y + 1e-5 )
            {
                mid = c + 0.5;
                size = s;
                break;
            }
        }
    }
    d = g - mid;
    vec2  site = floor( 2.0 * ( mid - shift ) + 0.5 ); // its place and its birth: its name for life
    float who = hash21( site + vec2( 37.0, 11.0 ) * ( born - 5.0 * floor( born / 5.0 ) ) + 3.0 );
    float four = mod( site.x, 2.0 ) + 2.0 * mod( floor( 0.5 * ( site.x + site.y ) ), 2.0 );
    vec2  in1 = size - abs( d ); // how far the edges are, across and up
    float deep = min( in1.x, in1.y );
    vec2  n = in1.x < in1.y ? vec2( d.x < 0.0 ? -1.0 : 1.0, 0.0 ) : vec2( 0.0, d.y < 0.0 ? -1.0 : 1.0 );
    float fh = famHue(), px = many / resolution.y;
    float apart = 0.2 + 0.3 * clamp( pairP, 0.0, 1.0 );
    float uv_scale = 0.3;
    float turn = 1.5707963 * floor( 4.0 * fract( who * 41.3 ) ) + 1.1 * ( size.x - size.y );
    vec3  photo = richOf( vec2( fract( who * 17.3 ), fract( who * 91.7 ) ) + rot2( turn ) * d * uv_scale,
                          clamp( log2( 1024.0 * uv_scale * px ) + 0.3, 0.4, 5.0 ) );
    float l = luma( photo );
    vec3  tint = four < 0.5 ? famCol( fh, 0.2 ) : four < 1.5 ? famLight( fh, 0.6, 0.7 )
                                              : four < 2.5   ? famCol( fract( fh + apart ), 0.5 )
                                                             : famCol( fract( fh + 0.5 * apart ), 0.7 ) * 0.4;
    vec3  col = mix( photo, tint * ( 0.2 + 1.3 * l ), 0.6 );
    // the steps of the frame go down to a plate in the middle
    float step1 = 0.075 + 0.05 * clamp( stepsP, 0.0, 1.0 );
    float t = deep / step1, k = min( floor( t ), 2.0 ), part = t - k;
    vec3  frame = k < 0.5 ? tint * 0.85 : fract( who * 7.7 ) < 0.5 ? famCol( fract( fh + apart ), 0.4 ) * 0.6
                                                                   : famLight( fh, 0.4, 0.5 ) * 0.7;
    col = mix( mix( frame, col, 0.4 ) * 0.95, col, smoothstep( 2.0 * step1 - px, 2.0 * step1 + px, deep ) );
    float high = 0.45 + 0.5 * clamp( audioBassSlow, 0.0, 1.0 );
    vec2  nw = rot2( lean ) * n;
    float lit = dot( nw, vec2( -0.6, 0.8 ) );
    float slope = ( 1.0 - smoothstep( 0.12, 0.3, part ) ) * ( k > 0.5 ? -1.0 : 1.0 );
    col *= 1.0 + high * lit * slope;
    if ( k > 1.5 )
        col *= 1.0 - 0.45 * exp( -( deep - 2.0 * step1 ) / 0.05 ) * smoothstep( -0.2, 0.9, lit );
    float gap = 0.012;
    col = mix( famCol( fh, 0.4 ) * 0.05, col, smoothstep( gap - px, gap + px, deep ) );
    finish( col );
}
