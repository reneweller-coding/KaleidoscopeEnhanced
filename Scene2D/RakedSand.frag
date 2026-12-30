#version 330 core
/*****************************************************************************\
 *                              RakedSand.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RAKED SAND: wide rakes draw their combed grooves through coloured sand, bundle beside bundle, bend round the
 *  stones that lie in their way and close up again behind them; and before they are through, the next ones come
 *  from another side and rake everything over.
 *
 *  The way round a stone is that of water round a pillar: a groove is a line on which the stream function of the
 *  flow keeps its value, so grooves never cross and never end at a stone, and the flow's potential tells for every
 *  place when the rake was there.  The last one wins; no picture is kept.  Round every stone goes a small rake of
 *  its own that draws rings.  Every pass turns up sand of another colour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the way of the rakes (integrated)
 *    audioBassSlow            -> how deep the grooves are
 *    audioSwell               -> how large the stones are
 *
 *  Knobs: laneP (how wide the rakes are), toothP (how far apart their teeth), turnP (where they come from), hueP.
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

uniform float laneP;  ///< Lane knob: how wide the rakes are, 0..1.
uniform float toothP; ///< Tooth knob: how far apart their teeth, 0..1.
uniform float turnP;  ///< Turn knob: where they come from, 0..1.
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

const vec2  Lamp = vec2( -0.72, 0.694 ); ///< Where the light comes from: low, from the side.
const float Pi = 3.1415927;              ///< Half a turn.
const float Apart = 0.82;                ///< The stones' mean distance.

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

/**  A stone.
 *
 * @param g  Its place in the lattice. (in)
 *
 * @return
 *   Its middle and the radius of the rings raked round it.
 **/
vec3 stoneAt( vec2 g )
{
    vec2 h = hash22( g + 0.5 );
    return vec3( ( g + 0.5 + 0.44 * ( h - 0.5 ) ) * Apart, 0.125 + 0.085 * fract( h.x * 7.0 ) );
}

/**  The flow round the stones.
 *
 * @param q  The place. (in)
 * @param d  The direction the flow has far away. (in)
 *
 * @return
 *   The potential (how far along) and the stream function (which groove).
 **/
vec2 flowAt( vec2 q, vec2 d )
{
    vec2 across = vec2( -d.y, d.x ), base = floor( q / Apart );
    vec2 w = vec2( dot( q, d ), dot( q, across ) );
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec3  s = stoneAt( base + vec2( float( i ), float( j ) ) );
            vec2  v = q - s.xy;
            float r2 = max( dot( v, v ), 0.25 * s.z * s.z );
            float k = s.z * s.z / r2 * smoothstep( 0.62 * Apart, 0.3 * Apart, sqrt( r2 ) ); // out of its reach before
                                                                                            // the next one begins
            w += k * vec2( dot( v, d ), -dot( v, across ) );
        }
    }
    return w;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP(), drift = vec2( 0.011, 0.008 ) * sceneTime, q = p + drift;
    float       lane = 0.3 + 0.16 * clamp( laneP, 0.0, 1.0 );
    float       teeth = 7.0 - floor( 2.99 * clamp( toothP, 0.0, 1.0 ) );
    float       beat = 0.085 * sceneTime + 0.14 * audioAdvance + 0.06 * audioPhase;
    float       px = 1.0 / resolution.y;
    float       fh = famHue();
    float       set_no = floor( beat );
    const float From = 1.25; // the rakes start and end outside the picture
    const float Pace = 1.15; // their way in the time from set to set
    float       carve = 0.75 + 0.45 * clamp( audioBassSlow, 0.0, 1.0 );

    // the stone whose rings it lies in, if any
    vec2  base = floor( q / Apart ), sv = vec2( 1.0 );
    float sr = 0.1, sd = 1e3, s_who = 0.0;
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  g = base + vec2( float( i ), float( j ) );
            vec3  s = stoneAt( g );
            float d = length( q - s.xy ) - s.z;
            if ( d < sd )
            {
                sd = d;
                sv = q - s.xy;
                sr = s.z;
                s_who = hash21( g + 0.7 );
            }
        }
    }
    float age, tone, rake_y = 1e3, shade = 1.0, v = 0.0, tooth,
                     stone_r = sr * ( 0.5 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  flow = vec2( 0.0 ), slope_dir = vec2( 1.0, 0.0 ), rake_dir = vec2( 1.0, 0.0 ), own = vec2( 0.0 );
    float phase; // where between two grooves
    if ( sd < 0.0 )
    {
        // the rings: a small rake goes round
        float r = length( sv ), th = atan( sv.y, sv.x ), sgn = s_who < 0.5 ? 1.0 : -1.0;
        float turn = sgn * ( 6.2831853 * s_who - th ) / ( 2.0 * Pi ) + 0.42 * beat;
        age = fract( turn ) / 0.42 * Pace;
        float back = fract( -turn ) / 0.42 * Pace;
        rake_y = min( back, 9.0 ) * r * 2.0;
        rake_dir = sgn * vec2( -sv.y, sv.x ) / max( r, 1e-3 );
        tone = fract( s_who * 3.7 );
        float n = max( floor( 0.45 * sr * teeth / lane + 0.5 ), 2.0 ); // how many rings: by the place's size alone, so
                                                                       // none comes or goes with the swell
        phase = ( r - stone_r ) / ( sr - stone_r ) * n;
        slope_dir = sv / max( r, 1e-3 );
        own = vec2( s_who, fract( s_who * 9.0 ) + 0.7 * r );
        v = 0.0;
        tooth = ( sr - stone_r ) / n;
        flow = vec2( r, 0.0 );
    }
    else
    {
        float best = -1e4, best_set = 0.0, best_lane = 0.0, best_hand = 1.0;
        for ( int m1 = 0; m1 < 5; ++m1 )
        {
            float m = set_no - float( m1 ), th = 6.2831853 * clamp( turnP, 0.0, 1.0 ) + 2.0 * m + 0.5 * sin( 1.7 * m );
            vec2  d = vec2( cos( th ), sin( th ) ), w = flowAt( q, d );
            float lat = w.y / lane + fract( 0.37 * m ), l = floor( lat ), late = mod( l, 2.0 );
            float hand = late < 0.5 ? 1.0 : -1.0, s = ( w.x - dot( drift, d ) ) * hand;
            float who = hash21( vec2( l + 0.5, m + 0.25 ) ), pass = m + 0.75 * who + ( s + From ) / Pace;
            if ( pass <= beat && pass > best )
            {
                best = pass;
                best_set = m;
                best_lane = l;
                best_hand = hand;
                flow = w;
                v = lat - l - 0.5;
            }
            float y = ( pass - beat ) * Pace;
            if ( y > 0.0 && y < rake_y )
            {
                rake_y = y;
                rake_dir = d * hand;
            }
        }
        age = ( beat - best ) * Pace;
        float who = hash21( vec2( best_lane + 0.5, best_set + 0.25 ) ),
              th = 6.2831853 * clamp( turnP, 0.0, 1.0 ) + 2.0 * best_set + 0.5 * sin( 1.7 * best_set );
        vec2  d = vec2( cos( th ), sin( th ) );
        tone = fract( 0.41 * best_set + 0.5 * mod( best_lane, 2.0 ) + 0.17 * who );
        phase = ( v + 0.5 ) * teeth;
        const float E = 0.004;
        slope_dir = vec2( flowAt( q + vec2( E, 0.0 ), d ).y - flow.y, flowAt( q + vec2( 0.0, E ), d ).y - flow.y ) / E;
        tooth = lane / teeth / max( length( slope_dir ), 0.2 );
        slope_dir /= max( length( slope_dir ), 1e-3 );
        own = vec2( who + 0.16 * flow.x, fract( who * 9.0 ) + 0.55 * v * lane );
    }
    vec3 tint = tone < 0.25   ? famCol( fract( fh + 0.02 ), 0.5 ) * 0.9
                : tone < 0.5  ? famCol( fract( fh + 0.46 ), 0.4 )
                : tone < 0.75 ? famLight( fh, 0.5, 0.75 )
                              : famCol( fract( fh + 0.55 ), 0.6 ) * 0.75;
    vec3 col = skin( own, 2.3, tint, 0.62 );
    // ridge and groove, lit from the side; where they are finer than the picture can show they go over into their mean
    float fine = smoothstep( 2.5 * px, 6.0 * px, tooth ), sway = 2.0 * Pi * phase;
    float up = 0.5 - 0.5 * cos( sway ), lean = sin( sway ) / sqrt( 1.0 + 0.6 * cos( sway ) * cos( sway ) );
    float fresh = 0.75 + 0.45 * exp( -1.3 * age );
    col *= mix( 1.0, ( 0.42 + 0.72 * up ) * ( 1.0 - 0.75 * carve * lean * dot( slope_dir, Lamp ) ), fine ) * fresh;
    if ( sd >= 0.0 )
        col *= 1.0 + 0.5 * ( smoothstep( 0.42, 0.47, abs( v ) ) - 1.4 * smoothstep( 0.475, 0.5, abs( v ) ) );
    else
        col *= 0.55 + 0.45 * smoothstep( 0.0, 0.008, -sd );
    // the rake: a bar across the lane, its teeth behind it, sand heaped up before it
    float bar = 0.034;
    if ( sd >= 0.0 || length( sv ) > stone_r + 0.006 )
    {
        shade = 0.45 + 0.55 * smoothstep( bar, bar + 0.06, rake_y );
        col *= rake_y < 5.0 ? shade : 1.0;
        float side = sd >= 0.0 ? 1.0 : 0.0;
        if ( rake_y < bar && side > 0.5 )
        {
            float h = rake_y / bar * 2.0 - 1.0;
            vec3  wood = skin( vec2( 0.3, 0.2 ) + 0.25 * q, 3.0, famLight( fh, 0.5, 0.7 ), 0.7 );
            wood *= 0.55 + 0.6 * sqrt( max( 1.0 - h * h, 0.0 ) ) + 0.35 * h * dot( rake_dir, Lamp );
            col = mix( col, wood, smoothstep( 0.0, 2.0 * px, rake_y ) * smoothstep( bar, bar - 2.0 * px, rake_y ) );
        }
    }
    // the stone, and its shadow
    if ( sd < 0.0 )
    {
        float r = length( sv ), k = r / stone_r;
        float dark = length( sv + 0.035 * Lamp ) - stone_r;
        col *= 0.3 + 0.7 * smoothstep( -0.012, 0.03, dark );
        if ( r < stone_r + px )
        {
            float h = sqrt( max( 1.0 - k * k, 0.0 ) );
            vec3  n = normalize( vec3( sv / stone_r, 0.6 + h ) ),
                  c = skin( vec2( fract( s_who * 31.0 ), s_who ) + 1.3 * sv / ( 0.7 + 0.5 * h ), 1.4,
                            famLight( fract( fh + 0.46 ), 0.5, 0.35 ), 0.4 );
            c *= 0.3 + 1.0 * max( dot( n, normalize( vec3( Lamp, 0.8 ) ) ), 0.0 )
                 + 0.6 * pow( max( dot( n, normalize( vec3( Lamp, 1.6 ) ) ), 0.0 ), 24.0 );
            col = mix( col, c, smoothstep( stone_r + px, stone_r - px, r ) );
        }
    }
    finish( col );
}
