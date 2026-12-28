#version 330 core
/*****************************************************************************\
 *                              HyperCellDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPER CELL DRIFT: a plane that sinks through four-dimensional space.
 *
 *  That space is packed without a gap with 24-cells (the cells of the lattice D4, every one with twenty-four
 *  neighbours); where the plane cuts one there is a polygon, and as the plane sinks and turns, polygons open out of
 *  a point, grow, change their number of corners, shove each other aside and close again, everywhere at once and
 *  never twice the same.  The cells come in four colours, and no two of one colour ever touch.  Every cell is a
 *  cushion with a piece of the photo's world.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the way through the fourth dimension (integrated)
 *    audioHarmAdvance -> the plane turns in four-dimensional space (integrated)
 *    audioSwell      -> how high the cushions stand
 *    audioBass       -> how wide the joints between them open
 *
 *  Knobs: sizeP (the cells' size), jointP (the joints), softP (how round the cushions are), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBass;        ///< Bass band level (60-150 Hz), 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float jointP; ///< Joint knob: the joints, 0..1.
uniform float softP;  ///< Soft knob: how round the cushions are, 0..1.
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
/**  Turns two coordinates of a four-dimensional vector against each other.
 *
 * @param v  The vector. (in)
 * @param i  The first coordinate. (in)
 * @param j  The second coordinate. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   The turned vector.
 **/
vec4 turn4( vec4 v, int i, int j, float a )
{
    float c = cos( a ), s = sin( a ), x = v[i], y = v[j];
    v[i] = c * x - s * y;
    v[j] = s * x + c * y;
    return v;
}

/**  A direction of the plane in four-dimensional space.
 *
 * @param v  The direction before the turns. (in)
 *
 * @return
 *   The direction now.
 **/
vec4 leaned( vec4 v )
{
    float t = 0.021 * sceneTime + 0.05 * audioHarmAdvance + 6.2831853 * startSeed.x;
    v = turn4( v, 0, 2, 0.62 + 0.35 * sin( t ) );
    v = turn4( v, 1, 3, 0.81 + 0.35 * sin( 0.83 * t + 1.0 ) );
    v = turn4( v, 0, 3, 0.4 + 0.3 * sin( 0.71 * t + 2.0 ) );
    return turn4( v, 1, 2, 0.5 + 0.3 * sin( 0.59 * t + 4.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float many = 3.7 - 1.3 * clamp( sizeP, 0.0, 1.0 ); // lattice steps over the screen's height
    vec4  e1 = leaned( vec4( 1.0, 0.0, 0.0, 0.0 ) ), e2 = leaned( vec4( 0.0, 1.0, 0.0, 0.0 ) );
    float way = 0.11 * sceneTime + 0.24 * audioAdvance;
    vec4  x = many * ( p.x * e1 + p.y * e2 ) + way * vec4( 0.47, 0.31, 0.71, -0.55 )
              + vec4( 6.28 * startSeed.y, 10.7 * startSeed.z, 3.1, 0.4 );
    // the lattice point it belongs to: whole numbers with an even sum
    vec4 c = floor( x + 0.5 ), d = x - c;
    if ( mod( c.x + c.y + c.z + c.w, 2.0 ) > 0.5 )
    {
        vec4  a = abs( d );
        float m = max( max( a.x, a.y ), max( a.z, a.w ) );
        vec4 s = vec4( d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0, d.z < 0.0 ? -1.0 : 1.0, d.w < 0.0 ? -1.0 : 1.0 );
        c += a.x == m ? vec4( s.x, 0.0, 0.0, 0.0 ) : a.y == m ? vec4( 0.0, s.y, 0.0, 0.0 )
                                                 : a.z == m   ? vec4( 0.0, 0.0, s.z, 0.0 )
                                                              : vec4( 0.0, 0.0, 0.0, s.w );
        d = x - c;
    }
    // how far the nearest walls are, in the plane; the slope toward them lights the cushion
    float near1 = 1e3;
    vec2  lean = vec2( 0.0 );
    float soft = 0.1 + 0.12 * clamp( softP, 0.0, 1.0 );
    for ( int i = 0; i < 3; ++i )
    {
        for ( int j = i + 1; j < 4; ++j )
        {
            for ( int k = 0; k < 4; ++k )
            {
                float si = ( k & 1 ) == 0 ? 1.0 : -1.0, sj = ( k & 2 ) == 0 ? 1.0 : -1.0;
                vec2  n = vec2( si * e1[i] + sj * e1[j], si * e2[i] + sj * e2[j] );
                float l = max( length( n ), 1e-3 ), h = ( 1.0 - si * d[i] - sj * d[j] ) / l;
                near1 = min( near1, h );
                lean += n / l * exp( -h / soft );
            }
        }
    }
    vec4  even = mod( c, 2.0 );
    float kind = even.x == even.y && even.y == even.z && even.z == even.w ? 0.0 : even.x == even.y ? 1.0
                                                                              : even.x == even.z   ? 2.0
                                                                                                   : 3.0;
    vec2  q = vec2( dot( d, e1 ), dot( d, e2 ) ); // the place from the cell's middle
    float who = hash21( c.xy + 13.0 * c.zw + 0.5 );
    vec2  own = vec2( fract( who * 17.3 ), fract( who * 91.7 ) );
    float fh = famHue(), l = 0.0;
    vec3  photo = richOf( own + rot2( 6.2831853 * fract( who * 41.3 ) ) * q * 0.3, 1.8 );
    l = luma( photo );
    vec3  tint = kind < 0.5 ? famCol( fh, 0.5 ) : kind < 1.5 ? famCol( fract( fh + 0.16 ), 0.5 )
                                              : kind < 2.5   ? famCol( fract( fh + 0.5 ), 0.5 )
                                                             : famLight( fh, 0.6, 0.75 );
    vec3  col = mix( photo, tint * ( 0.18 + 1.3 * l ), 0.5 ) * ( kind < 0.5 ? 0.7 : kind < 2.5 ? 1.0
                                                                                               : 1.12 );
    float high = 0.5 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    col *= clamp( 0.95 + high * dot( -lean, vec2( -0.55, 0.835 ) ), 0.25, 1.9 );
    float px = 1.4 * many / resolution.y;
    float joint = 0.02 + 0.045 * clamp( jointP, 0.0, 1.0 ) + 0.05 * clamp( audioBass, 0.0, 1.0 );
    col *= 0.6 + 0.4 * smoothstep( joint, joint + 0.13, near1 );
    col = mix( famCol( fh, 0.3 ) * 0.06, col, smoothstep( joint - px, joint + px, near1 ) );
    finish( col );
}
