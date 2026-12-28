#version 330 core
/*****************************************************************************\
 *                              SpeedMakesDepth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPEED MAKES DEPTH: a flat pattern on which nothing is drawn but itself -- and yet pillars and balls stand there,
 *  turning.
 *
 *  Every place of the pattern moves as fast as the surface of the body that would be there: quickly where it bulges
 *  toward the eye, not at all where it turns away; and the eye builds the bodies from the speeds alone.  Freeze the
 *  picture and they are all but gone.  So that nothing is stretched for ever, two copies of the pattern flow half a
 *  round out of step and hand over to each other; they are mixed as heights, before the flat colours are cut out,
 *  so the shapes melt into each other and no ghost is seen.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the bodies turn (integrated)
 *    audioBassSlow -> the balls grow
 *    audioSwell    -> the bodies bulge: what is near runs faster
 *    audioMidSlow  -> where the heights are cut: which colours spread and which shrink
 *
 *  Knobs: bodyP (how thick the pillars are), grainP (how coarse the pattern is), foldP (a pattern of five, six,
 *  seven directions), hueP.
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
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float bodyP;  ///< Body class knob of the 3D chain, 0..1.
uniform float grainP; ///< Grain knob: how coarse the pattern is.
uniform float foldP;  ///< Fold knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float own = 6.2831853 * fract( 7.3 * bodyP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  The pattern's height: waves from several directions, an ornament that never repeats.
 *
 * @param q      The place in the pattern, in its waves. (in)
 * @param folds  How many directions. (in)
 *
 * @return
 *   The height, about -1..1.
 **/
float heightAt( vec2 q, float folds )
{
    float s = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        if ( float( i ) >= folds )
            break;
        float a = 3.1415927 * float( i ) / folds;
        s += cos( 6.2831853 * dot( q, vec2( cos( a ), sin( a ) ) ) + 1.7 * float( i * i ) );
    }
    return s / sqrt( folds );
}

/**  The pattern's four flat colours, by two heights that know nothing of each other: patches, never rings.
 *
 * @param h  The family's hue. (in)
 * @param a  Whether the first height is above its cut, 0..1. (in)
 * @param b  Whether the second one is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 patchPaint( float h, float a, float b )
{
    vec3 deep = hsv2rgb( vec3( fract( h + 0.54 ), 0.85, 0.2 ) ),
         cool = hsv2rgb( vec3( fract( h + 0.46 ), 0.78, 0.78 ) );
    vec3 warm = hsv2rgb( vec3( fract( h ), 0.88, 0.95 ) ),
         pale = mix( vec3( 1.0, 0.95, 0.86 ), hsv2rgb( vec3( fract( h + 0.08 ), 0.6, 1.0 ) ), 0.3 );
    return mix( mix( deep, cool, a ), mix( warm, pale, a ), b );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float turn = 0.25 + 5.0 * bodyP + 0.017 * sceneTime, fh = steadyHue();
    vec2  q = rot2( turn ) * p + vec2( 0.021, 0.013 ) * sceneTime;
    float thick = 0.34 + 0.16 * clamp( bodyP, 0.0, 1.0 ), clock = 0.26 * sceneTime + 0.42 * audioAdvance;
    float bulge = 0.8 + 0.55 * clamp( audioSwell, 0.0, 1.0 );
    // the pillars, side by side: neighbours turn against each other
    float c = floor( q.x / thick ), x = 2.0 * ( q.x / thick - c ) - 1.0;
    float high = sqrt( max( 1.0 - x * x, 0.0 ) );
    vec2  flow = vec2( mod( c, 2.0 ) < 0.5 ? 1.0 : -1.0, 0.0 ) * high * thick;
    vec2  face = vec2( x, 0.0 );
    float who = hash11( c + 0.7 ), rim = thick * 0.5 * ( 1.0 - abs( x ) );
    // the balls float over them, each turning its own way
    vec2  b = rot2( 0.6 ) * q / 0.74 + vec2( 0.05, -0.031 ) * sceneTime, cb = floor( b ), db = b - cb - 0.5;
    float who_b = hash21( cb + 0.5 );
    db += 0.16 * ( vec2( who_b, fract( who_b * 17.0 ) ) - 0.5 );
    float rad = 0.29 + 0.05 * fract( who_b * 7.1 ) + 0.06 * clamp( audioBassSlow, 0.0, 1.0 ), r = length( db ) / rad;
    float px = 1.0 / resolution.y;
    if ( r < 1.0 )
    {
        high = sqrt( 1.0 - r * r );
        float dir = 6.2831853 * fract( who_b * 29.0 );
        flow = 1.25 * vec2( cos( dir ), sin( dir ) ) * high * rad * 0.74 * 1.6;
        face = transpose( rot2( 0.6 ) ) * db / rad;
        who = who_b;
        rim = ( 1.0 - r ) * rad * 0.74;
    }
    else
        rim = min( rim * 3.0, ( r - 1.0 ) * rad * 0.74 );
    // two copies, half a round out of step
    float one = fract( clock + who ), two = fract( clock + who + 0.5 );
    float w1 = 1.0 - abs( 2.0 * one - 1.0 ), w2 = 1.0 - w1;
    float grain = 2.6 - 0.9 * clamp( grainP, 0.0, 1.0 ), folds = 5.0 + floor( 2.99 * clamp( foldP, 0.0, 1.0 ) );
    vec2  q1 = q - flow * bulge * ( one - 0.5 ), q2 = q - flow * bulge * ( two - 0.5 );
    vec2  skip = vec2( 3.7, 1.9 ) * who;
    float even = 1.0 / sqrt( w1 * w1 + w2 * w2 );
    float high_a = ( w1 * heightAt( q1 * grain + skip, folds ) + w2 * heightAt( q2 * grain + skip + 0.31, folds ) )
                   * even;
    float high_b = ( w1 * heightAt( q1.yx * 0.83 * grain + 5.3 - skip, folds )
                     + w2 * heightAt( q2.yx * 0.83 * grain + 7.7 - skip, folds ) )
                   * even;
    float cut = 0.5 * clamp( audioMidSlow, 0.0, 1.0 ) - 0.25, soft = 5.0 * grain * px;
    vec3  photo = w1 * richOf( 0.5 + 0.7 * q1 + skip, 2.6 ) + w2 * richOf( 0.5 + 0.7 * q2 + skip + 0.31, 2.6 );
    vec3  paint = patchPaint( fh, smoothstep( cut - soft, cut + soft, high_a ),
                              smoothstep( -cut - soft, soft - cut, high_b ) );
    vec3  col = mix( photo, paint * ( 0.8 + 0.32 * min( luma( photo ), 2.0 ) ), 0.9 );
    // the little help: a breath of light and shade
    col *= 0.8 + 0.22 * high + 0.24 * dot( face, rot2( turn ) * vec2( -0.55, 0.835 ) );
    col *= 0.72 + 0.28 * smoothstep( 0.0, 0.03, rim );
    finish( col );
}
