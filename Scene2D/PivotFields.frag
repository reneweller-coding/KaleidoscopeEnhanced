#version 330 core
/*****************************************************************************\
 *                              PivotFields.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIVOT FIELDS: round fields that are watered by turning arms, seen from so high above that only their geometry is
 *  left.
 *
 *  Circles of many sizes lie packed as closely as circles can (four large ones, then again and again the largest
 *  that still fits, on a plane that closes on itself), each with one to three arms that sweep round at their own
 *  pace, some this way, some that.  An arm cuts what is ripe: behind it lies bare ground, out of which the next
 *  crop grows in rings that broaden until they touch.  Every arm sows its own colour, so whole sectors of colour go
 *  round, each a slope from dark to full.  The gaps between the circles are cut into fields of stripes that slide.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the arms' turning (integrated)
 *    audioSpectrumSlow        -> how fast the crop of each circle broadens behind the arm: large circles go by the
 *    bass
 *    audioSwell               -> how strongly the rings stand out
 *
 *  Knobs: sizeP (how large the circles are), armsP (more or fewer arms), ringP (how broad the rings are), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float armsP; ///< Arms knob: more or fewer arms.
uniform float ringP; ///< Ring knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

const vec2  Lamp = vec2( -0.55, 0.835 ); ///< Where the light comes from.
const float Pi = 3.1415927;              ///< Half a turn.
const int   Many = 26;                   ///< So many circles lie in one piece of the plane.
/// The circles in a piece of the plane one by one that repeats itself: middle and radius.
const vec3 RoundField[26] = vec3[26](
    vec3( 0.7261, 0.0169, 0.2350 ), vec3( 0.2977, 0.9295, 0.2000 ), vec3( 0.9750, 0.6932, 0.1700 ),
    vec3( 0.8114, 0.4114, 0.1500 ), vec3( 0.3615, 0.4256, 0.3001 ), vec3( 0.0577, 0.1382, 0.1181 ),
    vec3( 0.6933, 0.6709, 0.1126 ), vec3( 0.5268, 0.7681, 0.0802 ), vec3( 0.0236, 0.9325, 0.0742 ),
    vec3( 0.0089, 0.3182, 0.0684 ), vec3( 0.0085, 0.4700, 0.0557 ), vec3( 0.9155, 0.2356, 0.0543 ),
    vec3( 0.1845, 0.7170, 0.0408 ), vec3( 0.4647, 0.1017, 0.0398 ), vec3( 0.6704, 0.2853, 0.0391 ),
    vec3( 0.6751, 0.5293, 0.0302 ), vec3( 0.8071, 0.5889, 0.0276 ), vec3( 0.2039, 0.1376, 0.0282 ),
    vec3( 0.7936, 0.7655, 0.0253 ), vec3( 0.4246, 0.7441, 0.0247 ), vec3( 0.0853, 0.8544, 0.0253 ),
    vec3( 0.5131, 0.8708, 0.0233 ), vec3( 0.0887, 0.0023, 0.0213 ), vec3( 0.9831, 0.0197, 0.0220 ),
    vec3( 0.9433, 0.8815, 0.0209 ), vec3( 0.5614, 0.6747, 0.0194 ) );

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin( vec2 uv, float lod, vec3 tint, float k )
{
    vec3  c = richOf( uv, lod );
    float l = luma( c ), m = 1.4 * l / ( 0.45 + l );
    c = max( mix( vec3( m ), c * ( m / max( l, 0.004 ) ), 1.3 ), 0.0 );
    return mix( c, tint * ( 0.06 + 1.25 * m ), k );
}

/**  One of the crops' colours.
 *
 * @param fh  The family's hue. (in)
 * @param t   Which one, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 crop( float fh, float t )
{
    return t < 0.22 ? famCol( fract( fh + 0.02 ), 0.5 ) : t < 0.45 ? famCol( fract( fh + 0.46 ), 0.4 )
                                                      : t < 0.68   ? famLight( fh, 0.5, 0.75 )
                                                      : t < 0.85   ? famCol( fract( fh + 0.56 ), 0.6 ) * 0.8
                                                                   : famLight( fract( fh + 0.46 ), 0.5, 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float piece = 1.12 + 0.35 * clamp( sizeP, 0.0, 1.0 ); // the piece's size on the screen
    float lean = 0.3 + 0.01 * sceneTime;
    vec2  p = ( rot2( lean ) * screenP() + vec2( 0.017, 0.011 ) * sceneTime ) / piece, lamp = rot2( lean ) * Lamp;
    float run = 0.42 * sceneTime + 0.55 * audioAdvance + 0.25 * audioPhase;
    float px = 1.0 / ( piece * resolution.y );
    float fh = famHue();

    float deep = -1.0, size = 0.1, who = 0.0;
    vec2  v = vec2( 0.0 );
    for ( int i = 0; i < Many; ++i )
    {
        vec2 d = p - RoundField[i].xy, n = floor( d + 0.5 );
        d -= n;
        float e = RoundField[i].z - length( d );
        if ( e > deep )
        {
            deep = e;
            size = RoundField[i].z;
            v = d;
            who = hash21( n * 3.0 + vec2( float( i ) * 1.37, 0.5 ) );
        }
    }
    vec3  col;
    float verge = 0.0045; // the path round every field
    if ( deep > verge )
    {
        float r = length( v ), sgn = who < 0.5 ? 1.0 : -1.0;
        float many = size < 0.05 ? 1.0
                                 : 1.0
                                       + floor( 2.99
                                                * clamp( 0.6 * fract( who * 7.7 ) + 0.4 * clamp( armsP, 0.0, 1.0 ), 0.0,
                                                         1.0 ) );
        float pace = ( 0.34 + 0.5 * fract( who * 13.3 ) ) * mix( 1.5, 0.85, smoothstep( 0.03, 0.25, size ) );
        float th = atan( v.y, v.x ),
              turn = sgn * ( 6.2831853 * fract( who * 3.9 ) - th ) / ( 2.0 * Pi ) + pace * run / ( 2.0 * Pi );
        float s = turn * many, age = fract( s ), arm = mod( floor( s ), many ); // 0 where the arm has just been, 1
                                                                                // where it comes next
        float broad = ( 0.026 + 0.022 * clamp( ringP, 0.0, 1.0 ) ) * mix( 0.6, 1.1, smoothstep( 0.03, 0.2, size ) );
        float rings = max( floor( ( size - verge ) / broad ), 1.0 );
        broad = ( size - verge ) / rings;
        float ring = min( floor( r / broad ), rings - 1.0 ), t = r / broad - ring;
        // the crop broadens from the middle of every ring
        float loud = clamp( 1.5 * audioSpectrumSlow[int( 1.0 + 20.0 * ( 1.0 - smoothstep( 0.02, 0.26, size ) ) )], 0.0,
                            1.0 );
        float grown = 1.0 - exp( -age * ( 2.2 + 4.5 * loud ) * ( 0.75 + 0.5 * hash11( ring + 9.0 * who ) ) );
        float half1 = 0.5 * grown, off = abs( t - 0.5 ), soft = max( 1.2 * px / broad, 0.02 );
        float in1 = smoothstep( half1 + soft, half1 - soft, off );
        float pick = fract( who * 5.1 + 0.37 * arm ),
              pick2 = fract( pick + 0.31 + 0.3 * step( 0.5, fract( who * 23.0 ) ) );
        vec3  ripe = crop( fh, mod( ring, 2.0 ) < 0.5 ? pick : pick2 );
        vec2  own = vec2( fract( who * 17.3 + 0.21 * arm ), fract( who * 91.7 ) );
        col = skin( own + 0.9 * v, 1.9, ripe, 0.58 ) * ( 0.45 + 0.65 * grown );
        float high = 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
        col *= 1.0
               + high * dot( v / max( r, 1e-4 ), lamp ) * ( t < 0.5 ? -1.0 : 1.0 )
                     * smoothstep( 0.0, max( half1, 0.02 ), off );
        vec3 soil = skin( own.yx + 0.7 * v, 2.6, famCol( fract( fh + 0.02 ), 0.3 ) * 0.5, 0.75 ) * 0.32;
        soil += famLight( fh, 0.5, 0.4 ) * 0.18 * exp( -age * many * 9.0 ); // still wet from the arm
        col = mix( soil, col, in1 );
        // the arm: the line the sector ends in
        float an = min( age, 1.0 - age ) / many * 2.0 * Pi, d = an < 1.57 ? r * sin( an ) : r;
        float wide = 0.0035 + 0.012 * size, rod = smoothstep( wide + px, wide - px, d );
        col *= 0.35 + 0.65 * smoothstep( 0.0, 0.028, d );
        float hub = 0.09 * size + 0.004;
        col = mix( col, famLight( fh, 0.5, 0.85 ) * ( 0.85 - 0.4 * smoothstep( 0.0, wide, d ) ), rod );
        col = mix( col, famLight( fract( fh + 0.46 ), 0.5, 0.3 ) * ( 0.7 + 0.5 * dot( v / hub, lamp ) ),
                   smoothstep( hub + px, hub - px, r ) );
        col *= 0.3 + 0.7 * smoothstep( verge, verge + 0.012, deep );
    }
    else if ( deep > 0.0 - px )
    {
        col = famLight( fh, 0.5, 0.6 ) * 0.42;
    }
    else
    {
        // the fields between: stripes that slide, their directions changing from plot to plot
        vec2 q = rot2( 0.6 ) * p * 6.0, c = floor( q ), f = q - c;
        c = mod( c, 97.0 );
        float h = hash21( c + 0.5 ), dir_y = h < 0.5 ? f.x : f.y;
        float s = dir_y * 3.0 + ( fract( h * 7.0 ) < 0.5 ? 1.0 : -1.0 ) * 0.5 * run, stripe = floor( s ),
              t = abs( s - stripe - 0.5 );
        col = skin( 0.4 * p + vec2( h, fract( h * 9.0 ) ), 2.2,
                    crop( fh, fract( h * 5.0 + 0.29 * mod( stripe, 2.0 ) ) ), 0.65 )
              * 0.85;
        col *= 0.55 + 0.45 * smoothstep( 0.5, 0.42, t );
        vec2 e = min( f, 1.0 - f );
        col *= 0.4 + 0.6 * smoothstep( 0.02, 0.05, min( e.x, e.y ) );
        col *= 0.4 + 0.6 * smoothstep( 0.0, 0.012, -deep );
    }
    finish( col );
}
