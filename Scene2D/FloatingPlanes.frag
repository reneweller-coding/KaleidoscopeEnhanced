#version 330 core
/*****************************************************************************\
 *                              FloatingPlanes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLOATING PLANES: plain bodies of colour -- slabs, bars, discs, rings and crosses -- hover in six sheets over
 *  each other and float slantwise past one another, the great ones slowly and almost as large as the picture, the
 *  small ones quickly, each swaying about the one slant that all share, or standing square to it.
 *
 *  Every sheet is an endless field of cells with one body in each, and every body throws a soft shadow on all that
 *  lies below, the softer and the farther off the higher it hovers.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the sheets float on (integrated)
 *    audioBassSlow -> the great slabs and bars grow broader
 *    audioHighSlow -> the small ones grow longer
 *    audioSwell    -> the sheets rise from each other: the shadows move off
 *
 *  Knobs: slantP (which way the sheets float), denseP (how many bodies), roundP (more slabs or more discs), hueP.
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
uniform float audioHighSlow;  ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float slantP; ///< Slant knob: which way the sheets float.
uniform float denseP; ///< Dense knob: how many bodies.
uniform float roundP; ///< Round knob: more slabs or more discs.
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
    float own = 6.2831853 * fract( 7.3 * slantP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  The distance to one body.
 *
 * @param q     The place from its middle, turned with it. (in)
 * @param kind  0 slab, 1 bar, 2 disc, 3 ring, 4 cross. (in)
 * @param s     Its half size, along and across. (in)
 *
 * @return
 *   The distance, below zero inside.
 **/
float bodyAt( vec2 q, int kind, vec2 s )
{
    if ( kind == 2 )
        return length( q ) - s.x;
    if ( kind == 3 )
        return abs( length( q ) - 0.78 * s.x ) - 0.24 * s.x;
    vec2  a = abs( q ), e = a - s;
    float d = length( max( e, 0.0 ) ) + min( max( e.x, e.y ), 0.0 );
    if ( kind == 4 )
    {
        vec2 g = a.yx - s;
        d = min( d, length( max( g, 0.0 ) ) + min( max( g.x, g.y ), 0.0 ) );
    }
    return d;
}

/**  A body's colour.
 *
 * @param h  The family's hue. (in)
 * @param k  Which one, 0..5. (in)
 *
 * @return
 *   The colour.
 **/
vec3 bodyPaint( float h, int k )
{
    if ( k == 0 )
        return hsv2rgb( vec3( fract( h ), 0.9, 0.95 ) );
    if ( k == 1 )
        return hsv2rgb( vec3( fract( h + 0.5 ), 0.85, 0.55 ) );
    if ( k == 2 )
        return hsv2rgb( vec3( fract( h + 0.09 ), 0.85, 1.0 ) );
    if ( k == 3 )
        return hsv2rgb( vec3( fract( h + 0.55 ), 0.6, 0.13 ) );
    if ( k == 4 )
        return mix( vec3( 1.0, 0.96, 0.88 ), hsv2rgb( vec3( fract( h + 0.1 ), 0.5, 1.0 ) ), 0.2 );
    return hsv2rgb( vec3( fract( h + 0.42 ), 0.7, 0.8 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float px = 1.0 / resolution.y, fh = steadyHue(), slant = 6.2831853 * clamp( slantP, 0.0, 1.0 );
    vec3  photo0 = richOf( 0.5 + 0.5 * p + 0.01 * sceneTime, 3.2 );
    vec3 col = mix( photo0,
                    hsv2rgb( vec3( fract( fh + 0.5 ), 0.5, 0.72 ) ) * ( 0.7 + 0.4 * min( luma( photo0 ), 1.8 ) ), 0.9 );
    float way = 0.055 * sceneTime + 0.12 * audioAdvance;
    float swell = clamp( audioSwell, 0.0, 1.0 ), bassy = clamp( audioBassSlow, 0.0, 1.0 ),
          highy = clamp( audioHighSlow, 0.0, 1.0 );
    vec2  lamp = vec2( -0.55, 0.835 );
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        float cell_s = 1.35 * pow( 0.83, fi ); // the cells of this sheet, from 1.35 down to 0.53
        float dir = slant + ( i % 2 == 0 ? 0.0 : 2.6 ) + 0.35 * sin( 2.4 * fi );
        vec2  q = p + vec2( cos( dir ), sin( dir ) ) * way * ( 0.7 + 0.32 * fi ) + vec2( 3.1, 1.7 ) * fi;
        q = rot2( slant ) * q;
        vec2  g = q / cell_s - 0.5, base = floor( g );
        float lift = ( 0.016 + 0.006 * fi ) * ( 0.7 + 1.1 * swell ), blur = 0.6 * lift + 0.004;
        vec2  shift = rot2( slant ) * lamp * lift;
        for ( int j = 0; j < 4; ++j )
        {
            vec2  c = base + vec2( float( j & 1 ), float( j / 2 ) );
            float who = hash21( c + 13.7 * fi + 0.5 ), more = fract( who * 31.7 ), third = fract( who * 113.3 );
            if ( who > ( i == 0 ? 1.1 : 0.86 - 0.075 * fi + 0.16 * clamp( denseP, 0.0, 1.0 ) ) )
                continue;
            vec2  mid = ( c + 0.5 + 0.34 * ( vec2( more, third ) - 0.5 ) ) * cell_s;
            int   kind = more < 0.5 - 0.25 * clamp( roundP, 0.0, 1.0 )    ? 0
                         : more < 0.72 - 0.25 * clamp( roundP, 0.0, 1.0 ) ? 1
                         : more < 0.86 - 0.05 * clamp( roundP, 0.0, 1.0 ) ? 2
                         : more < 0.94                                    ? 3
                                                                          : 4;
            float grow = i < 3 ? 1.0 + 0.25 * bassy : 1.0 + 0.35 * highy;
            vec2  s = kind == 0   ? vec2( 0.5, 0.26 * grow + 0.12 * third )
                      : kind == 1 ? vec2( 0.58 * grow, 0.075 * ( i < 3 ? grow : 1.0 ) )
                      : kind == 4 ? vec2( 0.44, 0.11 * grow )
                                  : vec2( ( 0.3 + 0.1 * third ) * mix( 1.0, grow, 0.5 ) );
            s *= cell_s;
            float spin = ( fract( who * 57.0 ) < 0.5 ? 0.0 : 1.5707963 ) + 0.3 * ( third - 0.5 )
                         + 0.3 * sin( ( 0.1 + 0.16 * more ) * ( sceneTime + 1.5 * audioAdvance ) + 40.0 * third );
            mat2  m = rot2( spin );
            vec2  d = m * ( q - mid ), ds = m * ( q + shift - mid );
            float shade = bodyAt( ds, kind, s ), body = bodyAt( d, kind, s );
            col *= 1.0 - 0.62 * smoothstep( blur, -blur, shade );
            float in1 = smoothstep( px, -px, body );
            if ( in1 > 0.0 )
            {
                vec3 photo = richOf( vec2( more, third ) + 0.6 * d + 0.5, 2.8 );
                vec3 paint = bodyPaint( fh, int( 5.99 * fract( who * 71.3 + 0.17 * fi ) ) );
                vec3 c1 = mix( photo, paint * ( 0.75 + 0.42 * min( luma( photo ), 2.0 ) ), 0.88 );
                c1 *= 0.9 + 0.22 * dot( d * m, lamp ) / cell_s + 0.3 * exp( body * 160.0 );
                col = mix( col, c1, in1 );
            }
        }
    }
    finish( col );
}
