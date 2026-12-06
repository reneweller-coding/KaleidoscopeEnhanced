#version 330 core
/*****************************************************************************\
 *                              ChoreographyOrbitTrails.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHOREOGRAPHY ORBIT TRAILS: a tiled space, each cell holding an n-body choreography -- five to twenty bodies
 *  chasing each other along one shared path -- whose trails weave into a carpet of light.
 *
 *  The paths: the figure eight (Chenciner-Montgomery, here as Gerono's lemniscate), a three-lobed rosette and a
 *  circle; the bodies sit at equal spacing along the path and leave short glowing trails.  The bodies' colours are
 *  shades of one colour family from the photo; the shared path glows faintly beneath.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section changes the choreography (the paths' light cross-faded over six
 *    seconds)
 *    audioAdvance       -> the bodies run (integrated: the tempo of the music, the speed of the dance)
 *    audioSwell         -> the trails' length
 *
 *  Knobs: bodyP (how many bodies), cellP (the cells' size), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float bodyP; ///< Body class knob of the 3D chain, 0..1.
uniform float cellP; ///< Cell size knob, 0..1.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/**  A point of a choreography's path.
 *
 * @param t     The path parameter (0..2 pi). (in)
 * @param kind  0 figure eight, 1 three-lobed rosette, 2 circle. (in)
 *
 * @return
 *   The point (cell units, about -0.4..0.4).
 **/
vec2 path( float t, float kind )
{
    if ( kind < 0.5 )
        return 0.4 * vec2( sin( t ), sin( t ) * cos( t ) );
    if ( kind < 1.5 )
        return 0.3 * vec2( cos( t ) + 0.35 * cos( 2.0 * t ), sin( t ) - 0.35 * sin( 2.0 * t ) );
    return 0.33 * vec2( cos( t ), sin( t ) );
}

/**  A choreography's light at a point of the cell.
 *
 * @param q      The point. (in)
 * @param kind   The path. (in)
 * @param n      The bodies. (in)
 * @param run    The run's phase. (in)
 * @param trail  The trails' length (radians). (in)
 * @param fh     The colour family. (in)
 *
 * @return
 *   The light.
 **/
vec3 dance( vec2 q, float kind, float n, float run, float trail, float fh )
{
    // the shared path, faintly
    float dp = 1e9;
    vec2  prev = path( 0.0, kind );
    for ( int i = 1; i <= 64; ++i )
    {
        vec2 cur = path( 6.2831853 * float( i ) / 64.0, kind );
        vec2 e = cur - prev;
        dp = min( dp, length( q - prev - e * clamp( dot( q - prev, e ) / dot( e, e ), 0.0, 1.0 ) ) );
        prev = cur;
    }
    vec3 col = famCol( fh, 0.4 ) * ( exp( -pow( dp / 0.006, 2.0 ) ) * 0.35 + exp( -dp / 0.03 ) * 0.08 );
    // the bodies and their trails: where along its trail the point is nearest
    for ( int b = 0; b < 20; ++b )
    {
        float fb = float( b );
        if ( fb >= n )
            break;
        float t0 = run + 6.2831853 * fb / n;
        float best = 1e9, age = 0.0;
        vec2  pv = path( t0, kind );
        for ( int k = 1; k <= 6; ++k )
        {
            float tk = t0 - trail * float( k ) / 6.0;
            vec2  cur = path( tk, kind );
            vec2  e = cur - pv;
            float h = clamp( dot( q - pv, e ) / max( dot( e, e ), 1e-8 ), 0.0, 1.0 );
            float d = length( q - pv - e * h );
            if ( d < best )
            {
                best = d;
                age = ( float( k ) - 1.0 + h ) / 6.0;
            }
            pv = cur;
        }
        float head = exp( -pow( length( q - path( t0, kind ) ) / 0.022, 2.0 ) );
        col += famLight( fh, fb / n, 0.4 ) * ( exp( -pow( best / 0.012, 2.0 ) ) * ( 1.0 - age ) * 1.1 + head * 1.4 );
    }
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float n = floor( 5.0 + 15.0 * clamp( bodyP, 0.0, 1.0 ) );
    float S = 0.36 + 0.2 * clamp( cellP, 0.0, 1.0 );
    float run = 0.3 * sceneTime + 1.2 * audioAdvance;
    float trail = 0.8 + 1.0 * clamp( audioSwell, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    vec2  cid = floor( p / S + 0.5 );
    vec2  q = ( p - cid * S ) / S;
    float hc = fract( sin( dot( cid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    q = rot2( 6.2831853 * hc + 0.02 * sceneTime ) * q;
    float r = run * ( 0.8 + 0.4 * hc );
    float k_a = mod( max( audioSectionPrev, 0.0 ) + floor( hc * 3.0 ), 3.0 ),
          k_b = mod( max( audioSectionId, 0.0 ) + floor( hc * 3.0 ), 3.0 );
    vec3  col = dance( q, k_b, n, r, trail, fh );
    if ( m < 0.999 && k_a != k_b )
        col = mix( dance( q, k_a, n, r, trail, fh ), col, m );
    finish( famExpose( col, 4.84, 0.90, 0.03, fh ) );
}
