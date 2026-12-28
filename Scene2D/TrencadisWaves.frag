#version 330 core
/*****************************************************************************\
 *                              TrencadisWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRENCADIS WAVES: long bending benches, one behind the other, clad with broken tiles.
 *
 *  Waves run along the benches, and the shards ride with them: large ones in the belly of a bench, small ones along
 *  its edges, every row at its own length.  Each shard is a piece of a plate with a pattern of its own and lies a
 *  little askew in its bed, so it takes the light at another moment than its neighbours while the wave lifts and
 *  turns it.  From bench to bench the glaze changes its colours.  The joints are deep: shards are cells about
 *  jittered points, their sides true bisectors.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the waves run, the shards travel (integrated)
 *    audioSwell    -> how high the waves go
 *    audioBassSlow -> the joints open
 *
 *  Knobs: benchP (how broad a bench is), waveP (short or long waves), breakP (how irregular the breaks are), hueP.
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

uniform float benchP; ///< Bench knob: how broad a bench is.
uniform float waveP;  ///< Wave knob.
uniform float breakP; ///< Break knob: how irregular the breaks are.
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
    float own = 6.2831853 * fract( 7.3 * benchP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

const float RowAt[5] = float[5]( 0.075, 0.24, 0.5, 0.76, 0.925 ); ///< Where the rows of shards lie across a bench, 0..1
                                                                  ///< ...
const float RowLong[5] = float[5]( 0.2, 0.31, 0.47, 0.31, 0.2 );  ///< ... and how long their shards are, in benches.

/**  The middle of a shard.
 *
 * @param i      Which shard of the row. (in)
 * @param r      The row, 0..4. (in)
 * @param bench  The bench. (in)
 * @param rough  How far it is out of line, 0..1. (in)
 *
 * @return
 *   Its place along and across, in benches.
 **/
vec2 shardAt( int i, int r, float bench, float rough )
{
    vec2 j = hash22( vec2( float( i ) + 0.5, float( r ) + 5.0 * bench + 0.5 ) ) - 0.5;
    return vec2( ( float( i ) + 0.5 + 0.8 * rough * j.x ) * RowLong[r], RowAt[r] + 0.42 * rough * j.y * RowLong[r] );
}

/**  A glaze's colour.
 *
 * @param h      The family's hue. (in)
 * @param bench  The bench. (in)
 * @param who    The shard's random number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glazeOf( float h, float bench, float who )
{
    float k = mod( bench, 4.0 ), a = fract( who * 13.1 ), b = fract( who * 47.0 );
    float base = k < 1.0 ? 0.0 : k < 2.0 ? 0.5
                             : k < 3.0   ? 0.1
                                         : 0.42;
    if ( a > 0.84 )
        return mix( vec3( 1.0, 0.96, 0.88 ), hsv2rgb( vec3( fract( h + base ), 0.5, 1.0 ) ), 0.3 );
    if ( a > 0.72 )
        return hsv2rgb( vec3( fract( h + base + 0.47 ), 0.8, 0.75 ) );
    return hsv2rgb(
        vec3( fract( h + base + 0.07 * ( b - 0.5 ) ), ( 0.9 - 0.25 * b ), 0.55 + 0.45 * fract( who * 91.0 ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float broad = 0.46 + 0.2 * clamp( benchP, 0.0, 1.0 ), fh = steadyHue();
    float turn = -0.35 + 3.1 * benchP + 0.013 * sceneTime;
    vec2  q = rot2( turn ) * screenP();
    float run = 0.34 * sceneTime + 0.6 * audioAdvance;
    float k1 = 3.1 + 2.2 * clamp( waveP, 0.0, 1.0 ), k2 = 1.7 * k1, high = 0.07 + 0.075 * clamp( audioSwell, 0.0, 1.0 );
    // the benches' edges follow two waves; what is measured across them starts from there
    float a1 = k1 * q.x - run, a2 = k2 * q.x + 0.6 * run + 1.3;
    float lift = high * ( sin( a1 ) + 0.45 * sin( a2 ) );
    float slope = high * ( k1 * cos( a1 ) + 0.45 * k2 * cos( a2 ) );
    float y = ( q.y + lift ) / broad + 0.045 * sceneTime + 9.0, bench = floor( y ), v = y - bench;
    float way = ( mod( bench, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.06 * sceneTime + 0.12 * audioAdvance ) + 3.7 * bench;
    vec2  s = vec2( q.x / broad + way, v );
    float rough = 0.75 + 0.3 * clamp( breakP, 0.0, 1.0 );
    float best = 1e3, who = 0.0;
    vec2  mid = vec2( 0.0 );
    for ( int r = 0; r < 5; ++r )
    {
        int i0 = int( floor( s.x / RowLong[r] ) );
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = shardAt( i0 + i, r, bench, rough ), d = c - s;
            float l = dot( d, d );
            if ( l < best )
            {
                best = l;
                mid = c;
                who = hash21( vec2( float( i0 + i ) + 0.5, float( r ) + 5.0 * bench + 9.5 ) );
            }
        }
    }
    float side = 1e3;
    vec2  toward = vec2( 0.0, 1.0 );
    for ( int r = 0; r < 5; ++r )
    {
        int i0 = int( floor( s.x / RowLong[r] ) );
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  c = shardAt( i0 + i, r, bench, rough ), d = c - mid;
            float l = dot( d, d );
            if ( l > 1e-6 )
            {
                float h = dot( 0.5 * ( c + mid ) - s, d / sqrt( l ) );
                if ( h < side )
                {
                    side = h;
                    toward = d / sqrt( l );
                }
            }
        }
    }
    float ends = min( v, 1.0 - v );
    if ( ends < side )
    {
        side = ends;
        toward = vec2( 0.0, v < 0.5 ? -1.0 : 1.0 );
    }
    float px = 1.0 / ( resolution.y * broad ), joint = 0.006 + 0.012 * clamp( audioBassSlow, 0.0, 1.0 );
    // the bed: the bench is round, the wave tilts it, and every shard lies a little askew
    float round1 = 2.0 * v - 1.0;
    vec2  tilt = 0.75 * ( vec2( fract( who * 31.0 ), fract( who * 77.0 ) ) - 0.5 );
    vec3  n = normalize( vec3( -0.55 * slope + tilt.x, 0.95 * round1 + tilt.y, 1.0 ) );
    float bevel = smoothstep( joint + 0.02, joint, side );
    n = normalize( n + vec3( 1.1 * toward * bevel, 0.0 ) );
    vec3  lamp = normalize( vec3( rot2( turn ) * vec2( -0.55, 0.75 ), 0.75 ) );
    float lit = max( dot( n, lamp ), 0.0 ),
          gloss = pow( max( dot( n, normalize( lamp + vec3( 0.0, 0.0, 1.0 ) ) ), 0.0 ), 38.0 );
    vec2  own = vec2( fract( who * 17.0 ), fract( who * 53.0 ) );
    vec3  photo = richOf( own + rot2( 6.2831853 * fract( who * 5.3 ) ) * ( s - mid ) * 0.7 * broad / 0.5, 2.1 );
    vec3  glaze = glazeOf( fh, bench, who );
    vec3  col = mix( photo, glaze * ( 0.68 + 0.5 * min( luma( photo ), 2.0 ) ), 0.8 ) * ( 0.34 + 1.08 * lit );
    col += famLight( fh, 0.5, 0.85 ) * 0.5 * gloss;
    vec3 bed = mix( famCol( fh, 0.4 ), vec3( 0.8, 0.75, 0.7 ), 0.75 ) * 0.42 * ( 0.25 + lit )
               * ( 0.45 + 0.55 * smoothstep( joint, 0.0, side ) );
    col = mix( bed, col, smoothstep( joint - px, joint + px, side ) );
    col *= 0.4 + 0.6 * smoothstep( 0.0, 0.08, ends );
    finish( col );
}
