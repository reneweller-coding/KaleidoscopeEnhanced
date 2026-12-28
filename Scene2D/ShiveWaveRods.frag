#version 330 core
/*****************************************************************************\
 *                              ShiveWaveRods.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHIVE WAVE RODS: the wave machine of the physics hall, over the whole plane.
 *
 *  Broad flat rods sit across long torsion wires, each a little turned against the next; along every wire half
 *  twists travel, some to the left and some to the right, and pass through each other unharmed, because on a wire
 *  like that turns simply add up.  The rods of neighbouring wires reach between each other like fingers: lying flat
 *  they close to a floor, and wherever a twist comes by they stand up, show their narrow edge, and lie down on
 *  their other side.  Solid boxes in perspective, cut exactly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the twists' way (integrated)
 *    audioSwell    -> small waves on top of the twists
 *    audioBassSlow -> how thick the rods are
 *
 *  Knobs: rodP (the rods' size), twistP (how short the twists are), slantP (how far the twists lag from wire to
 *  wire), hueP.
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

uniform float rodP;   ///< Rod knob: the rods' size.
uniform float twistP; ///< Twist knob, 0..1.
uniform float slantP; ///< Slant knob: how far the twists lag from wire to wire.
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

uniform vec3 startSeed;                         ///< Three random numbers of this appearance.
const vec3   Lamp = vec3( -0.44, 0.58, 0.686 ); ///< The direction to the lamp.
const float  Pi = 3.14159265;                   ///< Pi.
float        gStep;                             ///< From one rod to the next, over both kinds of wires.
float        gWire;                             ///< From wire to wire: also half a rod's length.
float        gWay;                              ///< The twists' way.

/**  A staircase with rounded steps.
 *
 * @param x  The place, one step to every whole number. (in)
 * @param w  How much of a tread the climb takes. (in)
 *
 * @return
 *   The height.
 **/
float stairs( float x, float w )
{
    float n = floor( x ), f = clamp( ( x - n - 0.5 ) / w + 0.5, 0.0, 1.0 );
    return n + f * f * f * ( f * ( 6.0 * f - 15.0 ) + 10.0 );
}

/**  How far a rod is turned about its wire.
 *
 * @param m  The rod's column. (in)
 * @param j  Its wire. (in)
 *
 * @return
 *   The angle: a multiple of pi lies flat.
 **/
float turnOf( float m, float j )
{
    float x = m * gStep, w = 0.95 - 0.30 * clamp( twistP, 0.0, 1.0 ), lag = 0.07 + 0.16 * clamp( slantP, 0.0, 1.0 );
    float a = stairs( 0.82 * x - gWay + lag * j, w ), b = stairs( 0.63 * x + 0.81 * gWay - 0.7 * lag * j + 0.31, w );
    float ripple = ( 0.10 + 0.22 * clamp( audioSwell, 0.0, 1.0 ) ) * sin( 5.1 * x - 3.1 * gWay + 1.1 * j );
    return Pi * ( a + b ) + ripple;
}

/**  Cuts a ray with a rod.
 *
 * @param o     The ray's start, from the rod's middle. (in)
 * @param d     The ray's direction. (in)
 * @param ang   The rod's turn about the wire. (in)
 * @param h     The rod's half width, length and thickness. (in)
 * @param hit   Where on the box it enters, -1..1 in each of its axes. (out)
 * @param deep  How long the ray runs inside. (out)
 *
 * @return
 *   How far the box is, or 1e3 if the ray misses it.
 **/
float rodHit( vec3 o, vec3 d, float ang, vec3 h, out vec3 hit, out float deep )
{
    float c = cos( ang ), s = sin( ang );
    vec3 a = vec3( o.x, c * o.y + s * o.z, -s * o.y + c * o.z ), b = vec3( d.x, c * d.y + s * d.z, -s * d.y + c * d.z );
    b = mix( b, vec3( 1e-5 ), vec3( lessThan( abs( b ), vec3( 1e-5 ) ) ) );
    vec3  m = -a / b, k = h / abs( b ), t0 = m - k, t1 = m + k;
    float tn = max( max( t0.x, t0.y ), t0.z ), tf = min( min( t1.x, t1.y ), t1.z );
    deep = tf - tn;
    hit = ( a + tn * b ) / h;
    return tf > tn && tf > 0.0 ? tn : 1e3;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float slope = 0.27; // the wires run a little uphill
    gStep = 0.098 + 0.034 * clamp( rodP, 0.0, 1.0 );
    gWire = 1.75 * gStep;
    gWay = 0.105 * sceneTime + 0.13 * audioAdvance + 9.0 * startSeed.x;
    float eye = 1.55;
    vec3  h = vec3( 0.465 * gStep, 0.985 * gWire, 0.012 + 0.012 * clamp( audioBassSlow, 0.0, 1.0 ) );
    vec2  g = rot2( slope ) * p;
    vec2  drift = vec2( 0.018, 0.024 ) * sceneTime + 9.0 * startSeed.yz;
    vec3  ro = vec3( drift, eye ), rd = normalize( vec3( g, -eye ) );
    vec3  lamp = vec3( rot2( slope ) * Lamp.xy, Lamp.z );
    vec2  x = g + drift;
    float best = 1e3, best_m = 0.0, best_j = 0.0, best_ang = 0.0, deep;
    vec3  best_hit = vec3( 0.0 ), hit;
    float m0 = floor( x.x / gStep + 0.5 );
    for ( int c = -1; c <= 1; ++c )
    {
        float m = m0 + float( c ), odd = m - 2.0 * floor( 0.5 * m );
        float j0 = 2.0 * floor( ( x.y / gWire - odd ) * 0.5 + 0.5 ) + odd; // the nearest wire that carries this column
        float up = x.y > j0 * gWire ? 2.0 : -2.0;
        for ( int k = 0; k < 2; ++k )
        {
            float j = j0 + up * float( k ), ang = turnOf( m, j );
            float t = rodHit( ro - vec3( m * gStep, j * gWire, 0.0 ), rd, ang, h, hit, deep );
            if ( t < best )
            {
                best = t;
                best_hit = hit;
                best_m = m;
                best_j = j;
                best_ang = ang;
            }
        }
    }
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp( log2( 1024.0 * 1.35 / resolution.y ) + 0.3, 0.5, 5.0 );
    // the ground far below
    const float Down = 0.30;
    float       tg = ( eye + Down ) / -rd.z;
    vec3        at = ro + tg * rd;
    vec3        photo = richOf( 0.7 * at.xy + 0.1, lod + 1.0 );
    photo /= 1.0 + 0.3 * luma( photo );
    vec3  col = mix( photo, famCol( fract( fh + 0.5 ), 0.5 ) * ( 0.2 + luma( photo ) ), 0.7 ) * 0.50;
    vec3  n = vec3( 0.0, 0.0, 1.0 );
    float glint = 0.0;
    if ( best < 1e2 )
    {
        at = ro + best * rd;
        vec3  a = abs( best_hit );
        float c = cos( best_ang ), s = sin( best_ang ), who = hash21( vec2( best_m, best_j ) + 0.5 );
        vec3  e1 = vec3( 0.0, c, s ), e2 = vec3( 0.0, -s, c );
        if ( a.z >= a.x && a.z >= a.y )
        {
            float front = best_hit.z > 0.0 ? 1.0 : 0.0;
            n = e2 * ( front > 0.5 ? 1.0 : -1.0 );
            // the picture runs on from rod to rod: one large world on the fronts, another on the backs
            vec2 uv = vec2( best_m * gStep + best_hit.x * h.x, best_j * gWire + best_hit.y * h.y );
            photo = richOf( front > 0.5 ? 0.95 * uv : 0.95 * uv.yx + 0.37, lod );
            photo /= 1.0 + 0.3 * luma( photo );
            vec3 tint = front > 0.5 ? famCol( fh, 0.25 + 0.5 * who )
                                    : mix( famCol( fract( fh + 0.45 ), 0.5 ), vec3( 1.0, 0.92, 0.78 ), 0.38 );
            col = mix( photo, tint * ( 0.18 + 1.2 * luma( photo ) ), 0.60 ) * ( front > 0.5 ? 0.86 : 1.08 );
            vec2 r = ( 1.0 - a.xy ) * h.xy; // the rounded rim
            n = normalize( n + 0.75 * vec3( 1.0, 0.0, 0.0 ) * sign( best_hit.x ) * exp( -r.x / 0.007 )
                           + 0.75 * e1 * sign( best_hit.y ) * exp( -r.y / 0.007 ) );
            float hub = length( best_hit.xy * h.xy ); // where the wire holds it
            col = mix( col, famLight( fh, 0.5, 0.5 ) * 0.55, smoothstep( 0.014 + px, 0.014 - px, hub ) );
        }
        else
        {
            n = a.x > a.y ? vec3( sign( best_hit.x ), 0.0, 0.0 ) : e1 * sign( best_hit.y );
            col = famLight( fract( fh + 0.05 ), 0.5, 0.7 ) * 0.95;
        }
        glint = pow( max( dot( n, normalize( lamp - rd ) ), 0.0 ), 40.0 );
    }
    // what stands between the place and the lamp
    float shade = 0.0;
    vec3  from = at + 0.004 * n;
    float s0 = floor( ( from.x + 0.5 * lamp.x * 0.2 ) / gStep + 0.5 );
    for ( int c = -1; c <= 1; ++c )
    {
        float m = s0 + float( c ), odd = m - 2.0 * floor( 0.5 * m );
        float yy = from.y + lamp.y * 0.12, j0 = 2.0 * floor( ( yy / gWire - odd ) * 0.5 + 0.5 ) + odd;
        for ( int k = 0; k < 2; ++k )
        {
            float j = j0 + ( yy > j0 * gWire ? 2.0 : -2.0 ) * float( k );
            if ( best < 1e2 && m == best_m && j == best_j )
                continue;
            float t = rodHit( from - vec3( m * gStep, j * gWire, 0.0 ), lamp, turnOf( m, j ), h, hit, deep );
            if ( t < 1e2 )
                shade = max( shade, smoothstep( 0.0, 0.035, deep ) );
        }
    }
    float lit = max( dot( n, lamp ), 0.0 ) / lamp.z;
    col *= 0.27 + 0.80 * lit * ( 1.0 - 0.78 * shade );
    col += famLight( fh, 0.5, 0.8 ) * 0.22 * glint * ( 1.0 - shade );
    finish( col * 1.1 );
}
