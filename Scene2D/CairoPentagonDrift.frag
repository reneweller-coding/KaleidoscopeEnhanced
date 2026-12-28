#version 330 core
/*****************************************************************************\
 *                              CairoPentagonDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAIRO PENTAGON DRIFT: the pentagons that pave Cairo's streets, not as one tiling but as a whole family that
 *  flows through itself.
 *
 *  Every square of a hidden lattice holds a short bar, by turns lying and standing, whose ends are tied to the
 *  square's corners; the four fields round the bar join with those of the next squares into pentagons.  Only the
 *  bars' lengths change, as waves that cross the plane: where they are short the floor is a lattice of slanted
 *  squares, where they are middling it is Cairo, where they are long it is a weave of bricks; and where a bar
 *  shrinks to a point it opens again at a right angle, and the four tiles round it change their neighbours.  There
 *  is no gap at any moment, whatever the lengths.  Four directions, four tones; no two of one tone touch along an
 *  edge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the waves that change the bars (integrated)
 *    audioSwell     -> how far the bars open: from almost square tiles to long bricks
 *    audioBassSlow  -> how deep the joints are cut
 *
 *  Knobs: sizeP (the tiles' size), waveP (how long the waves are), toneP (how far the tones lie apart), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float waveP; ///< Wave knob.
uniform float toneP; ///< Tone knob: how far the tones lie apart, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The bar of a square: its half length, above zero where it lies, below zero where it stands.
 *
 * @param cell   The square. (in)
 * @param drift  The floor's way over the screen, in squares. (in)
 *
 * @return
 *   The signed half length, -0.5 .. 0.5.
 **/
float barOf( vec2 cell, vec2 drift )
{
    vec2  at = cell + 0.5 - drift; // where it is on the screen: the waves are laid out there
    float wide = 0.36 - 0.17 * clamp( waveP, 0.0, 1.0 );
    float t = 0.24 * sceneTime + 0.42 * audioAdvance;
    float s = sin( wide * dot( at, vec2( 0.86, 0.5 ) ) - t )
              + 0.45 * sin( 1.3 * wide * dot( at, vec2( -0.45, 0.89 ) ) - 0.71 * t + 6.2831853 * startSeed.x );
    float full = 0.43 + 0.06 * clamp( audioSwell, 0.0, 1.0 );
    float even = mod( cell.x + cell.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    return even * full * s / sqrt( 0.3 + s * s );
}

/**  The nearest joint of one square.
 *
 * @param f  The place, from the square's middle. (in)
 * @param b  The square's bar (barOf()). (in)
 *
 * @return
 *   xy the way from the nearest joint to the place, z its length.
 **/
vec3 jointOf( vec2 f, float b )
{
    vec2  g = b < 0.0 ? f.yx : f;
    float h = abs( b );
    vec2  q = abs( g ); // a quarter is enough: the bar and one tie
    vec2  on_bar = vec2( max( q.x - h, 0.0 ), q.y );
    vec2  tie = vec2( 0.5 - h, 0.5 ), from = q - vec2( h, 0.0 );
    vec2  on_tie = from - tie * clamp( dot( from, tie ) / dot( tie, tie ), 0.0, 1.0 );
    vec2  v = dot( on_bar, on_bar ) < dot( on_tie, on_tie ) ? on_bar : on_tie;
    v *= vec2( g.x < 0.0 ? -1.0 : 1.0, g.y < 0.0 ? -1.0 : 1.0 );
    v = b < 0.0 ? v.yx : v;
    return vec3( v, length( v ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float many = 4.4 - 1.3 * clamp( sizeP, 0.0, 1.0 ); // squares over the screen's height
    float lean = 0.4 + 0.017 * sceneTime;
    vec2  drift = vec2( 0.13, 0.05 ) * sceneTime + vec2( 0.16, -0.1 ) * audioAdvance;
    vec2  q = rot2( -lean ) * screenP() * many + drift;
    vec2  cell = floor( q ), f = q - cell - 0.5;
    float b = barOf( cell, drift );
    vec2  g = b < 0.0 ? f.yx : f;
    float h = abs( b );
    float roof = ( abs( g.x ) - h ) * 0.5 / max( 0.5 - h, 1e-3 ); // the tie's height here
    bool  over = abs( g.y ) > max( roof, 0.0 );                   // above or below the bar, or beside it
    vec2  to = over ? vec2( 0.0, g.y < 0.0 ? -1.0 : 1.0 ) : vec2( g.x < 0.0 ? -1.0 : 1.0, 0.0 );
    if ( b < 0.0 )
        to = to.yx;                    // the tile lies across this edge of the square
    vec2  mid = cell + 0.5 + 0.5 * to; // the edge's middle: the tile's place and its name
    float bn = barOf( cell + to, drift );
    vec3  j1 = jointOf( f, b ), j2 = jointOf( f - to, bn );
    vec3  j = j1.z < j2.z ? j1 : j2;
    bool  up = abs( to.x ) < 0.5; // it lies across a level edge
    vec2  low = up ? vec2( cell.x, mid.y - 0.5 ) : vec2( mid.x - 0.5, cell.y );
    float par = mod( low.x + low.y, 2.0 );
    float who = hash21( 2.0 * mid + 31.0 );
    vec2  d = q - mid;
    // the picture turns with the tile, as its long side changes
    float swing = ( b - bn ) * ( up ? 1.0 : -1.0 ) * 1.6;
    float fh = famHue(), px = many / resolution.y;
    float uv_scale = 0.27;
    vec3  photo = richOf( vec2( fract( who * 17.3 ), fract( who * 91.7 ) )
                              + rot2( swing + 6.2831853 * fract( who * 41.3 ) ) * d * uv_scale,
                          clamp( log2( 1024.0 * uv_scale * px ) + 0.4, 0.4, 5.0 ) );
    float l = luma( photo ), apart = 0.3 + 0.2 * clamp( toneP, 0.0, 1.0 );
    // one family for the tiles across the level edges, the other for those across the upright ones: two streams that
    // cross
    vec3 warm = famCol( fh, 0.2 ), cold = famCol( fract( fh + apart ), up ? 0.5 : par < 0.5 ? 0.5
                                                                                            : 0.9 );
    warm *= sqrt( warm );
    cold *= sqrt( cold ); // deeper than the family's light tones: a bright photo bleaches them
    vec3 tint = up ? ( par < 0.5 ? warm : famLight( fh, 0.7, 0.45 ) * 0.9 ) : cold * ( par < 0.5 ? 0.85 : 0.4 );
    vec3 col = mix( photo * ( up ? 0.85 : 0.6 ), tint * ( 0.22 + 1.1 * l ), 0.76 );
    // an inlay runs round inside every tile, in the other family's colour
    float inlay = smoothstep( 0.115 - px, 0.115 + px, j.z ) * smoothstep( 0.165 + px, 0.165 - px, j.z );
    vec3  other = up ? cold * 0.6 : famLight( fh, 0.4, 0.3 ) * 0.85;
    col = mix( col, other * ( 0.45 + 0.7 * l ), 0.85 * inlay );
    // a plate with a broad slanted edge, lit from the upper left
    float cut_deep = 0.75 + 0.5 * clamp( audioBassSlow, 0.0, 1.0 );
    float bev = 0.075;
    vec2  nw = rot2( lean ) * ( -j.xy / max( j.z, 1e-4 ) ); // the edge falls away toward the joint
    float edge = 1.0 - smoothstep( 0.7 * bev, 1.15 * bev, j.z );
    col *= 1.0 + 0.62 * cut_deep * edge * dot( nw, vec2( -0.6, 0.8 ) );
    col *= 1.0 + 0.3 * dot( rot2( lean ) * d, vec2( -0.6, 0.8 ) );
    float gap = 0.016 + 0.018 * clamp( audioBassSlow, 0.0, 1.0 );
    col = mix( famCol( fh, 0.4 ) * 0.05, col, smoothstep( gap - px, gap + px, j.z ) );
    finish( col );
}
