#version 330 core
/*****************************************************************************\
 *                              HornGearBraid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HORN GEAR BRAID: the machine that braids ropes, seen from above and without an end.
 *
 *  Notched wheels stand on a square lattice, neighbours turning opposite ways, and hand bobbins to each other
 *  wherever they touch: a bobbin rides a quarter round on one wheel, changes over, rides a quarter round the other
 *  way on the next, and so winds across the plane in a long serpentine.  Four families go to the four corners at
 *  once and pass each other on the same wheels without ever meeting, because at any moment only every second wheel
 *  is loaded.  Every bobbin draws its broad ribbon behind it, and whatever was laid last lies on top: over one,
 *  under the next.  How long ago a place was passed is known in closed form (the wheel's beat less the place's
 *  angle), so ribbon, order and identity follow without a memory.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase     -> the wheels' turning, and with it all the bobbins (integrated)
 *    audioBassSlow, audioHighSlow -> how broad the ribbons of the two pairs of families are
 *    audioSwell                   -> how long the ribbons trail
 *
 *  Knobs: sizeP (how large the wheels are), wideP (how broad the ribbons are), bandP (how the ribbons are striped),
 *  hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float wideP; ///< Wide knob: how broad the ribbons are.
uniform float bandP; ///< Band knob, 0..1.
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

const vec2  Lamp = vec2( -0.55, 0.835 ); ///< Where the light comes from.
const float HalfPi = 1.5707963;          ///< A quarter of a turn.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float one = 0.165 + 0.055 * clamp( sizeP, 0.0, 1.0 ); // a wheel's radius on the screen, up to the touching point
    float lean = 0.42 + 0.011 * sceneTime;
    vec2  p = ( rot2( lean ) * screenP() + vec2( -0.013, 0.016 ) * sceneTime ) / one, lamp = rot2( lean ) * Lamp;
    float beat = 0.3 * sceneTime + 0.42 * audioAdvance + 0.18 * audioPhase; // one step: a quarter round
    float px = 1.0 / ( one * resolution.y );
    float fh = famHue();
    float trail = 1.6 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float broad = 0.27 + 0.07 * clamp( wideP, 0.0, 1.0 );
    vec2  widths = broad * ( vec2( 0.8 ) + 0.42 * clamp( vec2( audioBassSlow, audioHighSlow ), 0.0, 1.0 ) );

    vec2  base = floor( 0.5 * p );
    vec4  ages = vec4( 9.0 ), across = vec4( 0.0 ), kinds = vec4( 0.0 ), names = vec4( 0.0 ), outs = vec4( 1.0 );
    float head = -1.0, head_kind = 0.0, head_name = 0.0, head_shade = 1.0;
    vec2  head_at = vec2( 0.0 );
    float wheel_d = -1.0, wheel_r = 0.0, wheel_hand = 1.0, wheel_who = 0.0;
    vec2  wheel_q = vec2( 0.0 ), wheel_n = vec2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        vec2  g = base + vec2( float( i & 1 ), float( i >> 1 ) ), q = p - 2.0 * g;
        float par = mod( g.x + g.y, 2.0 ), hand = par < 0.5 ? -1.0 : 1.0; // even wheels turn clockwise and are loaded
                                                                          // in even steps
        float r = length( q ), th = hand * atan( q.y, q.x ) / HalfPi;
        float quarter = floor( th ), f = th - quarter;
        quarter = mod( quarter + 4.0, 4.0 );
        float fam = par < 0.5 ? mod( quarter + 2.0, 4.0 ) : 3.0 - quarter; // to the NE, SE, SW, NW
        float since = beat - par - f, step_no = 2.0 * floor( 0.5 * since ) + par;
        float age = since - 2.0 * floor( 0.5 * since );
        float half1 = mod( fam, 2.0 ) < 0.5 ? widths.x : widths.y;
        float w = half1 * sqrt( max( smoothstep( trail, trail - 0.75, age ), 0.0 ) );
        float plus = g.x + g.y, minus = g.x - g.y;
        float along = fam < 0.5 ? plus : fam < 1.5 ? minus
                                     : fam < 2.5   ? -plus
                                                   : -minus;
        float line = fam < 0.5 ? floor( 0.5 * ( minus + 1.0 ) ) : fam < 1.5 ? floor( 0.5 * plus )
                                                              : fam < 2.5   ? floor( 0.5 * minus )
                                                                            : floor( 0.5 * ( plus + 1.0 ) );
        float name = hash21( vec2( step_no - along + 0.5, 4.0 * line + fam + 0.25 ) );
        float off = abs( r - 1.0 ) - w;
        outs[i] = age < trail ? off : 1.0;
        ages[i] = outs[i] < 0.0 ? age : 9.0;
        across[i] = -hand * ( r - 1.0 ) / max( w, 1e-3 );
        kinds[i] = fam;
        names[i] = name;
        // the bobbins now on this wheel
        float own = beat - par, now = own - 2.0 * floor( 0.5 * own );
        if ( now < 1.0 )
        {
            float j = floor( th - now + 0.5 ); // the nearest of the four
            float an = hand * ( j + now ) * HalfPi;
            vec2  c = vec2( cos( an ), sin( an ) ), v = q - c;
            float d = 0.27 - length( v );
            float qu = mod( j + 4.0, 4.0 ), fa = par < 0.5 ? mod( qu + 2.0, 4.0 ) : 3.0 - qu;
            float al = fa < 0.5 ? plus : fa < 1.5 ? minus
                                     : fa < 2.5   ? -plus
                                                  : -minus;
            float li = fa < 0.5 ? floor( 0.5 * ( minus + 1.0 ) ) : fa < 1.5 ? floor( 0.5 * plus )
                                                               : fa < 2.5   ? floor( 0.5 * minus )
                                                                            : floor( 0.5 * ( plus + 1.0 ) );
            if ( d > head )
            {
                head = d;
                head_at = v;
                head_kind = fa;
                head_name = hash21( vec2( 2.0 * floor( 0.5 * own ) + par - al + 0.5, 4.0 * li + fa + 0.25 ) );
            }
            head_shade = min( head_shade, 0.4 + 0.6 * smoothstep( -0.03, 0.1, length( v + 0.09 * lamp ) - 0.27 ) );
        }
        // the wheel itself: notched where the bobbins sit
        if ( r < 1.0 )
        {
            float turn = beat - par, an = th - turn;
            an -= floor( an + 0.5 );
            vec2  z = r * vec2( cos( an * HalfPi ), sin( an * HalfPi ) );
            float notch = length( z - vec2( 1.0, 0.0 ) ) - 0.31, rim = 0.93 - r, d = min( notch, rim );
            if ( d > wheel_d )
            {
                wheel_d = d;
                wheel_r = r;
                wheel_hand = hand;
                wheel_who = hash21( g + 3.7 );
                wheel_q = rot2( hand * turn * HalfPi ) * q;
                wheel_n = notch < rim ? ( vec2( 1.0, 0.0 ) - z ) / max( length( z - vec2( 1.0, 0.0 ) ), 1e-3 )
                                      : vec2( 1.0, 0.0 );
                float bend = hand * ( th - an ) * HalfPi;
                wheel_n = notch < rim ? rot2( -bend ) * vec2( wheel_n.x, hand * wheel_n.y ) : q / max( r, 1e-3 );
            }
        }
    }
    // the ground, and the wheels on it
    vec3 col = skin( 0.13 * p + vec2( 0.03, -0.02 ) * beat, 2.6, famCol( fract( fh + 0.25 ), 0.3 ) * 0.9, 0.6 ) * 0.6;
    if ( wheel_d > -px )
    {
        vec3 c = skin( vec2( fract( 17.3 * wheel_who ), fract( 91.7 * wheel_who ) ) + 0.2 * wheel_q, 1.8,
                       wheel_hand < 0.0 ? famCol( fract( fh + 0.02 ), 0.4 ) * 0.85 : famLight( fh, 0.4, 0.5 ) * 0.7,
                       0.5 );
        c *= 1.0 + 0.9 * dot( wheel_n, lamp ) * exp( -pow( wheel_d / 0.05, 2.0 ) );
        float hub = 0.3 - wheel_r;
        c *= 1.0 - 0.7 * exp( -abs( hub ) / 0.014 );
        c *= hub > 0.0 ? 1.25 : 1.0;
        c *= 0.12 + 0.88 * smoothstep( 0.0, 2.2 * px, wheel_d );
        col = mix( col, c, smoothstep( -px, px, wheel_d ) );
    }
    // the ribbons: what was laid last lies on top, and throws its shadow on what lies under it
    float best = min( min( ages.x, ages.y ), min( ages.z, ages.w ) ), shade = 1.0;
    if ( best < 8.0 )
    {
        int   i = ages.x == best ? 0 : ages.y == best ? 1
                                   : ages.z == best   ? 2
                                                      : 3;
        float fam = kinds[i], v = across[i], w = max( -outs[i], 0.0 ) / max( 1.0 - abs( v ), 1e-3 );
        vec3  tint = fam < 0.5 ? famCol( fract( fh + 0.47 ), 0.3 ) : fam < 1.5 ? famLight( fh, 0.5, 0.6 )
                                                                 : fam < 2.5   ? famCol( fract( fh + 0.55 ), 0.7 )
                                                                               : famCol( fract( fh + 0.03 ), 0.6 );
        vec3  c = skin( vec2( names[i], fract( names[i] * 37.0 ) ) + vec2( 0.42 * best, 0.12 * v ), 1.6, tint, 0.62 );
        float lines = 1.0 + floor( 2.99 * clamp( bandP, 0.0, 1.0 ) );
        float fine = abs( fract( 0.5 * ( v + 1.0 ) * lines + 0.5 ) - 0.5 ) / lines * 2.0 * w;
        c *= 1.0 - 0.45 * exp( -abs( fine - 0.0 ) / 0.014 ) * smoothstep( 0.05, 0.12, w );
        c *= 0.62 + 0.55 * sqrt( max( 1.0 - v * v, 0.0 ) ); // it lies slightly bowed
        c *= 0.12 + 0.88 * smoothstep( 0.0, 2.2 * px, -outs[i] );
        for ( int j = 0; j < 4; ++j )
        {
            if ( j != i && outs[j] > 0.0 && outs[j] < 0.2 )
            {
                // an edge of another ribbon beside it: is that one the younger?
                vec2  g = base + vec2( float( j & 1 ), float( j >> 1 ) ), q = p - 2.0 * g;
                float par = mod( g.x + g.y, 2.0 ), hand = par < 0.5 ? -1.0 : 1.0, th = hand * atan( q.y, q.x ) / HalfPi;
                float s = beat - par - ( th - floor( th ) );
                s -= 2.0 * floor( 0.5 * s );
                shade *= mix( 1.0, 0.5 + 0.5 * smoothstep( 0.0, 0.13, outs[j] ), smoothstep( 0.0, 0.25, best - s ) );
            }
        }
        col = mix( 0.4 * col, c * shade, smoothstep( 0.0, px, -outs[i] ) );
    }
    else
    {
        float gap = min( min( outs.x, outs.y ), min( outs.z, outs.w ) );
        col *= 0.4 + 0.6 * smoothstep( 0.0, 0.16, gap );
    }
    // the bobbins
    col *= head_shade;
    if ( head > -px )
    {
        float r = 0.27 - head, fam = head_kind;
        vec3  tint = fam < 0.5 ? famCol( fract( fh + 0.47 ), 0.3 ) : fam < 1.5 ? famLight( fh, 0.5, 0.6 )
                                                                 : fam < 2.5   ? famCol( fract( fh + 0.55 ), 0.7 )
                                                                               : famCol( fract( fh + 0.03 ), 0.6 );
        vec2  up = head_at / max( r, 1e-3 );
        vec3  c = skin( vec2( fract( head_name * 5.3 ), head_name ) + 0.3 * head_at, 1.5,
                        mix( tint, vec3( 1.0, 0.95, 0.86 ), 0.45 ), 0.7 );
        c *= 1.05 + 0.75 * dot( up, lamp ) * smoothstep( 0.14, 0.25, r )
             - 0.6 * dot( up, lamp ) * smoothstep( 0.07, 0.12, r ) * smoothstep( 0.16, 0.13, r );
        c *= 1.0 - 0.75 * exp( -abs( r - 0.13 ) / 0.012 );
        c = mix( c, famCol( fh, 0.4 ) * 0.12, smoothstep( 0.075 + px, 0.075 - px, r ) );
        c *= 0.12 + 0.88 * smoothstep( 0.0, 2.4 * px, head );
        col = mix( col, c, smoothstep( -px, px, head ) );
    }
    finish( col );
}
