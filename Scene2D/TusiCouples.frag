#version 330 core
/*****************************************************************************\
 *                              TusiCouples.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TUSI COUPLES: when a circle rolls inside one twice its size, every point of its rim runs to and fro on a
 *  straight line.
 *
 *  In every large wheel of the plane two wheels of half its size roll side by side, set with broad studs, and each
 *  stud keeps to its own slot of a star of straight slots, although nothing here turns but wheels in wheels.  In
 *  each of the two lies a smaller plate that turns against it.  Neighbouring large wheels are half a round apart,
 *  so whenever a stud comes to the place where two of them touch, a stud of the neighbour comes to it from the
 *  other side: they meet at rest and part again, as if the one had been handed over for the other.  Wheels and
 *  studs are pieces of the photo's world, carried round.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the rolling of the large pairs (integrated)
 *    audioHarmAdvance         -> the plates on the small wheels turn on with the harmony (integrated)
 *    audioBassSlow            -> the size of the studs
 *    audioSwell               -> how wide the slots are
 *
 *  Knobs: sizeP (how large the wheels are), studP (two or three studs on a wheel), slotP (how deep the slots'
 *  colour is), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float studP; ///< Stud knob: two or three studs on a wheel.
uniform float slotP; ///< Slot knob: how deep the slots' colour is.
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
const float Pi = 3.1415927;              ///< Half a turn.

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
    float studs = 2.0 + floor( 1.99 * clamp( studP, 0.0, 1.0 ) );
    float one = 0.3 + 0.04 * ( studs - 2.0 ) + 0.07 * clamp( sizeP, 0.0, 1.0 ); // a large wheel's radius on the screen
    float lean = 0.35 + 0.01 * sceneTime;
    vec2  p = ( rot2( lean ) * screenP() + vec2( 0.015, 0.012 ) * sceneTime ) / one, lamp = rot2( lean ) * Lamp;
    float run = 0.27 * sceneTime + 0.36 * audioAdvance + 0.18 * audioPhase;
    float run2 = 0.35 * sceneTime + 0.3 * audioAdvance + 0.7 * audioHarmAdvance;
    float px = 1.0 / ( one * resolution.y );
    float fh = famHue();
    vec2  cell = floor( 0.5 * p + 0.5 ), z = p - 2.0 * cell;
    float who = hash21( cell + 0.5 );
    float big = ( 0.25 - 0.03 * ( studs - 2.0 ) ) * ( 0.78 + 0.34 * clamp( audioBassSlow, 0.0, 1.0 ) );
    float slot = big * ( 0.45 + 0.25 * clamp( audioSwell, 0.0, 1.0 ) );

    // the studs of the four wheels around: a stud in the outermost place lies half on the neighbour's plate
    float stud_d = -1.0, stud_kind = 0.0, stud_who = 0.0, shade = 1.0;
    vec2  stud_at = vec2( 0.0 ), stud_own = vec2( 0.0 ), base = floor( 0.5 * p );
    for ( int i = 0; i < 4; ++i )
    {
        vec2  g = base + vec2( float( i & 1 ), float( i >> 1 ) ), q = p - 2.0 * g;
        float odd = mod( g.x + g.y, 2.0 );
        for ( int j = 0; j < 2; ++j )
        {
            float f = run + Pi * odd + Pi * float( j ), part = 2.0 * Pi / studs, off = float( j ) * 0.5 * part;
            vec2  v = rot2( -f ) * ( q - 0.5 * vec2( cos( f ), sin( f ) ) ); // the wheel turns back by as much as it
                                                                             // goes round
            float s = floor( ( atan( v.y, v.x ) - off ) / part + 0.5 ), at = s * part + off;
            vec2  b = v - 0.5 * vec2( cos( at ), sin( at ) ), up = rot2( f ) * b; // the light stands still while the
                                                                                  // stud turns
            float d = big - length( b );
            if ( d > stud_d )
            {
                stud_d = d;
                stud_kind = odd;
                stud_who = hash21( g * 3.0 + vec2( mod( s + studs, studs ), 7.0 * float( j ) ) + 0.3 );
                stud_at = up;
                stud_own = b;
            }
            shade = min( shade, 0.4 + 0.6 * smoothstep( -0.03, 0.09, length( up + 0.08 * lamp ) - big ) );
        }
    }
    vec3 col;
    if ( dot( z, z ) > 0.985 * 0.985 )
    {
        // the four-cornered room between the wheels, and the idler in it
        vec2  gc = floor( 0.5 * p ), g = p - 2.0 * gc - 1.0;
        float r = length( g ), d = 0.385 - r, w2 = hash21( gc + 7.3 );
        float a = ( mod( gc.x + gc.y, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * 1.3 * run;
        vec3  ground = skin( 0.16 * p + vec2( 0.05, 0.03 ) * run, 2.4, famCol( fh, 0.3 ) * 0.7, 0.6 )
                       * ( 0.4 + 0.5 * smoothstep( 0.0, 0.12, length( z ) - 0.985 ) );
        ground *= 0.4 + 0.6 * smoothstep( -0.03, 0.07, length( g + 0.05 * lamp ) - 0.385 );
        vec3 idle = skin( vec2( fract( 17.0 * w2 ), fract( 91.0 * w2 ) ) + 0.36 * ( rot2( a ) * g ), 1.7,
                          famCol( fract( fh + 0.55 ), 0.5 ), 0.55 );
        idle *= 1.0 + 0.9 * dot( g / max( r, 1e-3 ), lamp ) * exp( -pow( d / 0.05, 2.0 ) );
        col = mix( ground, idle * ( 0.15 + 0.85 * smoothstep( 0.0, 2.0 * px, d ) ), smoothstep( -px, px, d ) );
    }
    else
    {
        // the large wheel, and the two that roll in it
        float r = length( z ), in1 = 0.985 - r, f = run + Pi * mod( cell.x + cell.y, 2.0 );
        vec2  dir = vec2( cos( f ), sin( f ) );
        float j = dot( z, dir ) > 0.0 ? 0.0 : 1.0; // two of half its size lie side by side in it
        dir *= 1.0 - 2.0 * j;
        vec2  v = z - 0.5 * dir;
        float rv = length( v ), dw = 0.5 - rv;
        if ( dw < 0.0 )
        {
            // the plate with its star of slots, one for each stud
            float part = 0.5 * Pi / studs, an = atan( z.y, z.x ),
                  ds = slot - r * abs( sin( an - part * floor( an / part + 0.5 ) ) );
            col = skin( vec2( fract( 17.3 * who ), fract( 91.7 * who ) ) + 0.36 * z, 1.8,
                        famCol( fract( fh + 0.03 ), 0.4 ) * 0.8, 0.55 );
            col *= 1.0 + 0.95 * dot( z / max( r, 1e-3 ), lamp ) * exp( -pow( in1 / 0.045, 2.0 ) );
            vec3 deep = skin( vec2( who, 0.3 ) + 0.15 * z, 2.5, famCol( fract( fh + 0.5 ), 0.3 ), 0.8 )
                        * ( 0.25 + 0.4 * clamp( slotP, 0.0, 1.0 ) );
            col = mix( col, deep, smoothstep( -px, px, ds ) );
            col *= 1.0 - 0.6 * exp( -abs( ds ) / 0.014 );
            float fall = min( length( z - 0.5 * dir + 0.07 * lamp ), length( z + 0.5 * dir + 0.07 * lamp ) ) - 0.5;
            col *= ( 0.45 + 0.55 * smoothstep( -0.03, 0.1, fall ) )
                   * ( 0.15 + 0.85 * smoothstep( 0.0, 2.2 * px, in1 ) );
        }
        else
        {
            // a wheel of half the size: it turns back by as much as it goes round; the plate on it turns the other way
            const float Plate = 0.31;
            float       w2 = fract( who * 31.7 + 0.37 * ( j + 1.0 ) ), in2 = rv - Plate;
            vec2        up = v / max( rv, 1e-3 ), own = rot2( -f ) * v, on = rot2( run2 + 6.28 * w2 ) * v;
            col = skin( vec2( fract( 17.3 * w2 ), fract( 91.7 * w2 ) ) + 0.45 * own, 1.8,
                        j < 0.5 ? famCol( fract( fh + 0.46 ), 0.4 ) : famLight( fh, 0.4, 0.55 ), 0.55 );
            vec3 c = skin( vec2( fract( 53.3 * w2 ), fract( 29.9 * w2 ) ) + 0.6 * on, 1.7,
                           j < 0.5 ? famLight( fh, 0.4, 0.7 ) : famCol( fract( fh + 0.46 ), 0.6 ), 0.5 );
            c *= 1.0 + 0.8 * dot( up, lamp ) * exp( -pow( in2 / 0.03, 2.0 ) );
            col *= 0.55 + 0.45 * smoothstep( -0.02, 0.08, length( v + 0.05 * lamp ) - Plate );
            col = mix( c, col, smoothstep( -px, px, in2 ) );
            col *= 1.0 - 0.6 * exp( -abs( in2 ) / 0.008 );
            col *= 1.0 + 0.95 * dot( up, lamp ) * exp( -pow( dw / 0.035, 2.0 ) );
            col *= 0.15 + 0.85 * smoothstep( 0.0, 2.2 * px, dw );
        }
    }
    col *= shade;
    if ( stud_d > -px )
    {
        float r = length( stud_at ), q = r / big, rim = 0.68;
        vec3  hue = stud_kind < 0.5 ? famLight( fh, 0.5, 0.8 ) : famCol( fract( fh + 0.46 ), 0.5 );
        vec3  c = skin( vec2( stud_who, fract( stud_who * 17.0 ) ) + 0.4 * stud_own, 1.6, hue, 0.6 );
        vec2  up = stud_at / max( r, 1e-3 ), light = rot2( lean ) * Lamp;
        c *= 1.0 + 0.9 * dot( up, light ) * exp( -pow( stud_d / 0.035, 2.0 ) );
        c = mix( c,
                 skin( vec2( fract( stud_who * 5.0 ), stud_who ) + 0.5 * stud_own, 1.6,
                       stud_kind < 0.5 ? famCol( fract( fh + 0.46 ), 0.5 ) : famLight( fh, 0.5, 0.8 ), 0.65 ),
                 smoothstep( rim * big + px, rim * big - px, r ) );
        c *= 1.0 - 0.9 * dot( up, light ) * exp( -pow( ( r - rim * big ) / 0.02, 2.0 ) );
        c *= 0.15 + 0.85 * smoothstep( 0.0, 2.4 * px, stud_d );
        col = mix( col, c, smoothstep( -px, px, stud_d ) );
    }
    finish( col );
}
