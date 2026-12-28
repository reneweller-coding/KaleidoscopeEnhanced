#version 330 core
/*****************************************************************************\
 *                              PrintRollers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRINT ROLLERS: broad ink rollers cross the plane, side by side in lanes, every second one from the other end,
 *  and each prints its own pattern in its own colours over whatever was there.
 *
 *  When a set is through, the next one comes from another direction.  A roller is a real cylinder: its relief comes
 *  over the top twice as fast as the roller goes, and the same figure that dips under it stands on the ground
 *  behind it, wet at first, then drying.  For every place the moment when each roller passed is known, and the last
 *  one wins; no picture is kept.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the rollers' way (integrated)
 *    audioBassSlow            -> how fat the printed figures are
 *    audioSwell               -> how long the ink stays wet
 *
 *  Knobs: laneP (how broad the lanes are), figureP (which figures are cut into the rollers), turnP (the directions
 *  they come from), hueP.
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

uniform float laneP;   ///< Lane knob: how broad the lanes are.
uniform float figureP; ///< Figure knob: which figures are cut into the rollers.
uniform float turnP;   ///< Turn knob: the directions they come from.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
const float Roll = 0.105;                ///< A roller's radius on the screen.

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

/**  The figure cut into a roller, as a height: above 0 is ink.
 *
 * @param u     Along the way, in rounds of the roller. (in)
 * @param v     Across the lane, -0.5..0.5. (in)
 * @param kind  Which figure. (in)
 * @param fat   How fat it is, 0 the usual. (in)
 *
 * @return
 *   The height, about -1..1.
 **/
float figureOf( float u, float v, float kind, float fat )
{
    if ( kind < 0.5 )
    { // broad chevrons
        float s = fract( 3.0 * u + 1.3 * abs( v ) );
        return 0.32 + fat - 1.35 * abs( s - 0.5 ) * 2.0 + 0.35;
    }
    if ( kind < 1.5 )
    { // discs in rows, every second row set off, with an eye
        float row = floor( 4.0 * u ), s = 4.0 * u - row - 0.5, t = 2.0 * v + 0.5 * mod( row, 2.0 );
        t = t - floor( t + 0.5 );
        float r = length( vec2( 0.36 * s, 0.5 * t ) ) / 0.2;
        return min( 1.0 + fat - r, 3.0 * ( r - 0.42 ) );
    }
    if ( kind < 2.5 )
    { // scales with rings, row over row, six rows to a round
        float g = -1.0;
        for ( int i = 2; i >= 0; --i )
        {
            float row = floor( 6.0 * u ) - float( i ), t = v + 0.5 * mod( row, 2.0 );
            t -= floor( t + 0.5 );
            float r = length( vec2( ( 6.0 * u - row ) * 0.33, t ) ) / 0.57;
            if ( r < 1.0 )
            {
                g = cos( Pi * 4.0 * r + 0.4 ) + 1.2 * fat + 0.15;
                break;
            }
        }
        return g;
    }
    // waves that run on from lane edge to lane edge
    float s = fract( 2.0 * u + 0.16 * sin( 4.0 * Pi * v ) + 1.0 * v );
    return 1.0 + fat - 3.4 * abs( s - 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       lane = 0.27 + 0.12 * clamp( laneP, 0.0, 1.0 );
    float       beat = 0.12 * sceneTime + 0.14 * audioAdvance + 0.05 * audioPhase;
    float       px = 1.0 / resolution.y;
    float       fh = famHue();
    float       set_no = floor( beat );
    const float From = 1.2;  // the rollers start and end outside the picture
    const float Pace = 1.15; // their way in one set
    float       fat = 0.5 * clamp( audioBassSlow, 0.0, 1.0 ) - 0.12;

    float best = -1e4, best_s = 0.0, best_v = 0.0, best_who = 0.0, best_kind = 0.0, best_edge = 0.0;
    float over = 0.0, over_y = 0.0, over_u = 0.0, over_v = 0.0, over_who = 0.0, over_kind = 0.0, shade = 1.0;
    vec2  over_dir = vec2( 1.0, 0.0 );
    for ( int e = 0; e < 10; ++e )
    {
        float m = set_no - float( e / 2 ), late = float( e & 1 );
        float th = 6.2831853 * clamp( turnP, 0.0, 1.0 ) + 2.0 * m + 0.5 * sin( 1.7 * m );
        vec2  d = vec2( cos( th ), sin( th ) );
        float lat = dot( p, vec2( -d.y, d.x ) ) / lane + fract( 0.37 * m ), l = floor( lat );
        if ( mod( l + 1000.0, 2.0 ) != late )
            continue; // the other rollers' lane
        float s = dot( p, d ) * ( late < 0.5 ? 1.0 : -1.0 ), v = lat - l - 0.5;
        float who = hash21( vec2( l + 0.5, m + 0.25 ) );
        float wait = 0.75 * who;                     // they do not start all at once
        float pass = m + wait + ( s + From ) / Pace; // the moment when the roller was here
        if ( pass <= beat && pass > best )
        {
            best = pass;
            best_s = s;
            best_v = v;
            best_who = who;
            best_kind = floor( 4.0 * fract( 0.618 * ( m + 3.0 * late ) + 0.5 * l + clamp( figureP, 0.0, 1.0 ) ) );
            best_edge = ( 0.5 - abs( v ) ) * lane;
        }
        if ( e < 8 && over < 0.5 )
        {
            float y = ( pass - beat ) * Pace; // so far it is ahead of the axle
            if ( abs( y ) < Roll )
            {
                over = 1.0;
                over_y = y / Roll;
                over_u = ( s - y + Roll * ( Pi - asin( over_y ) ) ) / ( 2.0 * Pi * Roll );
                over_v = v;
                over_who = who;
                over_kind = floor( 4.0 * fract( 0.618 * ( m + 3.0 * late ) + 0.5 * l + clamp( figureP, 0.0, 1.0 ) ) );
                over_dir = d * ( late < 0.5 ? 1.0 : -1.0 );
            }
            float gone = abs( y + 0.03 * dot( d, Lamp ) ) - Roll;
            shade = min( shade, 0.45 + 0.55 * smoothstep( -0.02, 0.09, gone ) );
        }
    }
    vec3 col;
    if ( over > 0.5 )
    {
        float g = figureOf( over_u, over_v, over_kind, fat ), up = sqrt( max( 1.0 - over_y * over_y, 0.0 ) );
        vec3  tint = over_who < 0.5 ? famLight( fh, 0.5, 0.65 ) : famLight( fract( fh + 0.45 ), 0.5, 0.45 );
        float ink = smoothstep( -0.12, 0.12, g );
        vec2  uv = vec2( over_who * 7.0 + abs( fract( over_u ) - 0.5 ) * 0.75, 0.42 * over_v + 3.0 * over_who );
        col = skin( uv, 3.2, tint, 0.8 ) * mix( 0.62, 1.0, ink );
        float slope = clamp( 8.0 * ( figureOf( over_u + 0.012, over_v, over_kind, fat ) - g ), -1.0, 1.0 );
        col *= 1.0 - 0.2 * slope;
        float facing = dot( vec3( over_dir * over_y, up ), normalize( vec3( Lamp, 0.9 ) ) );
        col *= 0.42 + 0.8 * max( facing, 0.0 ) + 0.3 * pow( max( facing, 0.0 ), 10.0 );
        float side = ( 0.5 - abs( over_v ) ) * lane;
        col *= 0.15 + 0.85 * smoothstep( 0.002, 0.009, side );
        col *= 0.35 + 0.65 * smoothstep( 0.0, 0.45, up );
    }
    else
    {
        float round1 = best_s / ( 2.0 * Pi * Roll );
        float g = figureOf( round1, best_v, best_kind, fat );
        float soft = 0.03 + 6.0 * px, ink = smoothstep( -soft, soft, g );
        float pick = fract( best_who * 5.3 );
        vec3  low = pick < 0.34   ? famCol( fract( fh + 0.03 ), 0.4 ) * 0.5
                    : pick < 0.67 ? famCol( fract( fh + 0.45 ), 0.4 ) * 0.65
                                  : famCol( fract( fh + 0.55 ), 0.6 ) * 0.5;
        vec3  top = pick < 0.34   ? famLight( fract( fh + 0.45 ), 0.5, 0.45 )
                    : pick < 0.67 ? famLight( fh, 0.5, 0.75 )
                                  : famCol( fract( fh + 0.02 ), 0.5 );
        vec2  uv = vec2( best_who * 7.0 + abs( fract( round1 ) - 0.5 ) * 0.75, 0.42 * best_v + 3.0 * best_who );
        col = mix( skin( uv + 0.4, 3.0, low, 0.8 ), skin( uv, 3.0, top, 0.86 ), ink );
        float age = ( beat - best ) * Pace; // its way since then
        float wet = exp( -age / ( 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
        // the ink stands up a little while it is wet
        float slope = clamp( 7.0 * ( figureOf( round1 + 0.012, best_v, best_kind, fat ) - g ), -1.0, 1.0 );
        col *= ( 0.8 + 0.4 * wet ) * ( 1.0 + ( 0.12 + 0.3 * wet ) * slope );
        col *= 0.55 + 0.45 * smoothstep( 0.0, 0.006, best_edge );
        col *= shade;
    }
    finish( col );
}
