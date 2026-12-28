#version 330 core
/*****************************************************************************\
 *                              JacobsLadderCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JACOB'S LADDER CASCADE: the wooden toy over the whole picture.
 *
 *  Tablets hang under each other in columns, held by ribbons, and a tablet seems to tumble down the ladder end over
 *  end; in truth each one only turns to its other side when the wave comes by.  So a slot changes its face at the
 *  one moment when the tumbling tablet lies flat on it, and nobody sees the exchange.  Several waves run down every
 *  column, one behind the other, the next column runs upwards.  The tumbling tablets are solid boxes seen in
 *  perspective, cut exactly by every pixel's ray, and throw their shadows.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the tumbling (integrated)
 *    audioBassSlow -> how thick the tablets are
 *    audioSwell    -> how deep the shadows reach
 *
 *  Knobs: slotP (the tablets' height), gapP (how many slots lie between two waves), eyeP (how close the eye
 *  stands), hueP.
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float slotP; ///< Slot knob: the tablets' height.
uniform float gapP;  ///< Gap knob: how many slots lie between two waves.
uniform float eyeP;  ///< Eye knob: how close the eye stands.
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
const vec3   Lamp = vec3( -0.44, 0.60, 0.668 ); ///< The direction to the lamp.

/**  How a column runs.
 *
 * @param i    The column's number. (in)
 * @param way  The waves' way in slots. (out)
 * @param dir  1: upwards, -1: downwards. (out)
 *
 * @return
 *   How far the whole column has drifted, in slots.
 **/
float columnOf( float i, out float way, out float dir )
{
    float odd = i - 2.0 * floor( 0.5 * i );
    dir = odd < 0.5 ? -1.0 : 1.0;
    way = 0.23 * sceneTime + 0.28 * audioAdvance + 17.0 * hash11( i + 0.3 ) + 6.0 * startSeed.x;
    return -( 0.055 + 0.03 * hash11( i + 4.1 ) ) * sceneTime + 9.0 * hash11( i + 9.7 );
}

/**  A tablet's face: a piece of the photo's world, a bevelled rim, and the ribbons that lie on it.
 *
 * @param u     Across the tablet, -1..1. (in)
 * @param v     Along the tablet, -1..1. (in)
 * @param side  0: one broad ribbon in the middle, 1: two at the sides. (in)
 * @param who   The face's own number. (in)
 * @param fh    The family's hue. (in)
 * @param lod   The picture's mip level. (in)
 * @param dir   Which way the column runs, for the lamp. (in)
 *
 * @return
 *   The face's colour, lit for a flat tablet.
 **/
vec3 faceOf( float u, float v, float side, float who, float fh, float lod, float dir )
{
    vec2 own = vec2( hash11( who * 0.37 + 1.7 ), hash11( who * 0.73 + 4.4 ) );
    vec3 photo = richOf( own + vec2( 0.17 * u, 0.15 * v ), lod );
    photo /= 1.0 + 0.3 * luma( photo );
    float l = luma( photo );
    vec3  tint = side < 0.5 ? famCol( fh, 0.2 + 0.6 * hash11( who + 0.2 ) )
                            : mix( famCol( fract( fh + 0.47 ), 0.5 ), vec3( 1.0, 0.92, 0.8 ), 0.25 );
    vec3  c = mix( photo, tint * ( 0.14 + 1.25 * l ), 0.62 ) * ( side < 0.5 ? 0.78 : 1.15 );
    // the bevel, from the rounded rim
    vec2 d = vec2( 1.0 - abs( u ), ( 1.0 - abs( v ) ) * 0.85 );
    vec2 s = vec2( u < 0.0 ? -1.0 : 1.0, v < 0.0 ? -1.0 : 1.0 );
    vec2 rim = vec2( exp( -d.x / 0.045 ), exp( -d.y / 0.045 ) ) * s;
    c *= clamp( 1.0 + 1.1 * dot( rim, vec2( Lamp.x, Lamp.y * dir ) ), 0.25, 1.9 );
    // the ribbons
    float at = side < 0.5 ? abs( u ) : abs( abs( u ) - 0.62 );
    float w = side < 0.5 ? 0.17 : 0.11;
    float in1 = smoothstep( w + 0.012, w - 0.012, at );
    c *= 1.0 - 0.45 * smoothstep( w + 0.10, w, at );
    vec3 band = famLight( fract( fh + ( side < 0.5 ? 0.45 : 0.02 ) ), 0.5, 0.35 )
                * ( 0.72 + 0.35 * cos( 1.4 * at / w ) );
    return mix( c, band, in1 );
}

/**  The tumbling tablet: cuts a ray with the box that swings round the joint between two slots.
 *
 * @param ro    The ray's start in the column: across, along in slots, up. (in)
 * @param rd    The ray's direction. (in)
 * @param at    Across: the column's middle; along: the joint. (in)
 * @param ang   The swing: 0 lying before the joint, pi behind it. (in)
 * @param size  The tablet's half width, length and thickness. (in)
 * @param hit   Where on the box it enters, -1..1 in each of its axes. (out)
 * @param far1  How long the ray runs inside. (out)
 *
 * @return
 *   How far the box is, or 1e3 if the ray misses it.
 **/
float tumble( vec3 ro, vec3 rd, vec2 at, float ang, vec3 size, out vec3 hit, out float far1 )
{
    float c = cos( ang ), s = sin( ang );
    vec3  o = ro - vec3( at.x, at.y, 0.5 * size.z );
    // the box's own axes: across, from the joint outwards, and out of its upper face
    vec3 a = vec3( o.x, -c * o.y + s * o.z - 0.5 * size.y, s * o.y + c * o.z );
    vec3 b = vec3( rd.x, -c * rd.y + s * rd.z, s * rd.y + c * rd.z );
    b = mix( b, vec3( 1e-5 ), vec3( lessThan( abs( b ), vec3( 1e-5 ) ) ) );
    vec3  h = 0.5 * size * vec3( 1.0, 0.95, 1.0 );
    vec3  m = -a / b, k = h / abs( b );
    vec3  t0 = m - k, t1 = m + k;
    float tn = max( max( t0.x, t0.y ), t0.z ), tf = min( min( t1.x, t1.y ), t1.z );
    far1 = tf - tn;
    hit = ( a + tn * b ) / h;
    return tf > tn && tf > 0.0 ? tn : 1e3;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float high = 0.24 + 0.10 * clamp( slotP, 0.0, 1.0 );         // a slot's height
    float wide = 0.285;                                          // a column's width
    float apart = 2.0 + floor( 1.99 * clamp( gapP, 0.0, 1.0 ) ); // slots from wave to wave
    float eye = 1.9 - 0.7 * clamp( eyeP, 0.0, 1.0 );
    float thick = 0.035 + 0.035 * clamp( audioBassSlow, 0.0, 1.0 );
    float fh = famHue(), px = 1.0 / resolution.y;
    float lod = clamp( log2( 1024.0 * 0.34 / ( 0.9 * wide * resolution.y ) ) + 1.0, 1.0, 5.0 );
    float side0 = 0.045 * sceneTime + 9.0 * startSeed.y; // all columns wander slowly sideways
    vec3  ro = vec3( side0, 0.0, eye ), rd = normalize( vec3( p, -eye ) );
    vec3  size = vec3( 0.92 * wide, high, thick );
    float best = 1e3, best_col = 0.0, best_shut = 0.0, best_who = 0.0, best_ang = 0.0;
    vec3  best_hit = vec3( 0.0 );
    float col0 = floor( ( p.x + side0 ) / wide );
    float lean = p.x > 0.0 ? -1.0 : 1.0; // what stands up leans away from the middle
    for ( int c = 0; c < 2; ++c )
    {
        float i = col0 + lean * float( c ), way, dir;
        float drift = columnOf( i, way, dir );
        vec3  o = vec3( ro.x, dir * ro.y - drift * high, ro.z ), d = vec3( rd.x, dir * rd.y, rd.z );
        float y = ( dir * p.y ) / high - drift, now = floor( way ), f = way - now;
        float ang = 3.14159265 * ( f - 0.11 * sin( 6.2831853 * f ) );
        float m0 = floor( ( y - now ) / apart );
        for ( int k = 0; k < 2; ++k )
        {
            float m = m0 + ( dir * p.y > 0.0 ? -1.0 : 1.0 ) * float( k ), slot = now + m * apart;
            vec3  h;
            float fr, t = tumble( o, d, vec2( ( i + 0.5 ) * wide, ( slot + 1.0 ) * high ), ang, size, h, fr );
            if ( t < best )
            {
                best = t;
                best_hit = h;
                best_col = i;
                best_who = m;
                best_shut = dir;
                best_ang = ang;
            }
        }
    }
    vec3 col;
    // the ladder itself: tablets at rest in their slots, their faces changed by every wave that has passed
    float way, dir;
    float drift = columnOf( col0, way, dir );
    float y = ( dir * p.y ) / high - drift, slot = floor( y ), now = floor( way );
    float passed = floor( ( now - slot ) / apart );
    float u = 2.0 * ( p.x + side0 - ( col0 + 0.5 ) * wide ) / ( 0.92 * wide ), v = 2.0 * ( y - slot - 0.5 ) / 0.95;
    float kind = slot + passed;
    kind -= 2.0 * floor( 0.5 * kind );
    float who = slot * 3.17 + passed * 7.31 + 41.0 * col0;
    col = faceOf( clamp( u, -1.0, 1.0 ), clamp( v, -1.0, 1.0 ), kind, who, fh, lod, dir );
    vec3  dark = famCol( fh, 0.3 ) * 0.03;
    float gap = max( abs( u ) - 1.0, 0.0 ) * 0.46 * wide;
    col = mix( col, dark, smoothstep( 0.0, 2.0 * px, gap ) );
    // between two tablets the ribbons cross from one side to the other
    float slit = ( abs( v ) - 1.0 ) * 0.475 * high;
    if ( slit > 0.0 && abs( u ) < 1.0 )
    {
        float w1 = smoothstep( 0.182, 0.158, abs( u ) ), w2 = smoothstep( 0.122, 0.098, abs( abs( u ) - 0.62 ) );
        vec3  b = dark + famLight( fract( fh + 0.45 ), 0.5, 0.35 ) * 0.4 * w1
                  + famLight( fract( fh + 0.02 ), 0.5, 0.35 ) * 0.4 * w2;
        col = mix( col, b, smoothstep( 0.0, 1.5 * px, slit ) );
    }
    // the shadows of the tumbling tablets on it
    float shade = 0.0;
    vec3  foot = vec3( p.x + side0, dir * p.y - drift * high, 0.0 );
    for ( int c = 0; c < 2; ++c )
    {
        float i = col0 - float( c ), way_s, dir_s;
        float drift_s = columnOf( i, way_s, dir_s );
        vec3  o = vec3( foot.x, dir_s * p.y - drift_s * high, 0.0 ), d = vec3( Lamp.x, dir_s * Lamp.y, Lamp.z );
        float y_s = ( dir_s * p.y ) / high - drift_s, now_s = floor( way_s ), f = way_s - now_s;
        float ang = 3.14159265 * ( f - 0.11 * sin( 6.2831853 * f ) );
        float m0 = floor( ( y_s - now_s ) / apart );
        for ( int k = 0; k < 2; ++k )
        {
            vec3  h;
            float fr,
                t = tumble( o, d,
                            vec2( ( i + 0.5 ) * wide, ( now_s + ( m0 + dir_s * float( k ) ) * apart + 1.0 ) * high ),
                            ang, size, h, fr );
            if ( t < 1e2 )
                shade = max( shade, smoothstep( 0.0, 0.05, fr ) * smoothstep( -0.002, 0.012, t + fr ) );
        }
    }
    col *= 1.0 - ( 0.5 + 0.28 * clamp( audioSwell, 0.0, 1.0 ) ) * shade;
    // the tumbling tablet that lies before it
    if ( best < 1e2 )
    {
        vec3  a = abs( best_hit ), n;
        float c = cos( best_ang ), s = sin( best_ang ), up = best_hit.z > 0.0 ? 1.0 : -1.0;
        float now_b, way_b, dir_b;
        columnOf( best_col, way_b, dir_b );
        now_b = floor( way_b );
        vec3 lamp_b = vec3( Lamp.x, dir_b * Lamp.y, Lamp.z );
        if ( a.z > a.x && a.z > a.y )
        {
            float even = now_b - 2.0 * floor( 0.5 * now_b ); // which of its two faces lay up when it last lay flat
            float kind_b = up > 0.0 ? even : 1.0 - even;
            col = faceOf( best_hit.x, best_hit.y * ( up > 0.0 ? -1.0 : 1.0 ), kind_b,
                          best_who * 5.3 + 77.0 * best_col + 300.0 * kind_b, fh, lod, dir_b );
            n = up * vec3( 0.0, s, c );
        }
        else
        {
            vec3 wood = famLight( fract( fh + 0.04 ), 0.5, 0.55 );
            col = wood * ( 0.8 + 0.2 * sin( 26.0 * best_hit.z ) );
            n = a.y > a.x ? vec3( 0.0, -c, s ) * ( best_hit.y > 0.0 ? 1.0 : -1.0 )
                          : vec3( best_hit.x > 0.0 ? 1.0 : -1.0, 0.0, 0.0 );
        }
        col *= 0.30 + 0.95 * max( dot( n, lamp_b ), 0.0 ) / Lamp.z * 0.75 + 0.12 * s;
    }
    finish( col * 1.05 );
}
