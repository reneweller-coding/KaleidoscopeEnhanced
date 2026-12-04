#version 330 core
/*****************************************************************************\
 *                              TractographyFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRACTOGRAPHY FLIGHT: a flight along bundles of nerve fibres, coloured by their direction as in tractography:
 *  thousands of fine glowing strands sweep past and away into the depth, bending and branching, while the branching
 *  changes with the harmony.
 *
 *  The strands run along the flight at their own distances from it, each wandering slowly round; a strand parallel
 *  to the flight looks like a line from the middle outward, so a place on the screen meets each strand at the depth
 *  where its distance appears there, and only the strands of the nearest angle bins are tried. A strand's colour is
 *  its bend -- two shades of the photo's colour family for its two ways, white where it runs straight.  Some
 *  strands split into two after a while; which ones is drawn anew with every chord change (cross-faded).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the branching: every chord change splits other strands (cross-faded)
 *    audioAdvance     -> the flight along the bundles (integrated)
 *    audioSwell       -> the strands' glow
 *
 *  Knobs: bendP (how much the strands wander), widthP (the strands' width), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float bendP;  ///< Bend knob: how much the strands wander, 0..1.
uniform float widthP; ///< Width knob, 0..1.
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

/**  A strand's angle at a depth, and its bend.
 *
 * @param id   The strand. (in)
 * @param zw   The depth along the flight. (in)
 * @param amp  How much the strands wander. (in)
 *
 * @return
 *   x the angle, y its change with depth.
 **/
vec2 strandAt( vec2 id, float zw, float amp )
{
    vec2  h = hash22( id );
    float f1 = 0.25 + 0.2 * h.x, f2 = 0.7 + 0.4 * h.y;
    float ang = amp * ( sin( f1 * zw + 6.2831853 * h.x ) + 0.45 * sin( f2 * zw + 6.2831853 * h.y ) );
    float d = amp * ( f1 * cos( f1 * zw + 6.2831853 * h.x ) + 0.45 * f2 * cos( f2 * zw + 6.2831853 * h.y ) );
    return vec2( ang, d );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float NB = 32.0, K = 4.0;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       fly = 0.4 * sceneTime + 1.4 * audioAdvance;
    float       amp = 0.12 + 0.18 * clamp( bendP, 0.0, 1.0 );
    float       w_w = 0.006 + 0.008 * clamp( widthP, 0.0, 1.0 );
    float       h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        c_a = famLight( fh, 0.2, 0.5 ), c_b = famLight( fh, 0.8, 0.5 );
    vec3        col = famCol( fh, 0.45 ) * 0.02;
    float       b0 = floor( a / 6.2831853 * NB + 0.5 );
    for ( int db = -3; db <= 3; ++db )
    {
        float bin = b0 + float( db );
        for ( int k = 0; k < 4; ++k )
        {
            vec2  id = vec2( mod( bin, NB ), float( k ) );
            float rho = 0.15 + 1.4 * fract( 0.37 * float( k ) + 0.618 * id.x * 0.73 );
            float zv = rho / r; // the depth where this strand shows here
            if ( zv < 0.25 || zv > 30.0 )
                continue;
            float base = ( bin + 0.3 * ( hash21( id + 7.0 ) - 0.5 ) ) * 6.2831853 / NB;
            vec2  sa = strandAt( id, zv + fly, amp );
            float da = a - base - sa.x;
            float fade = smoothstep( 0.25, 0.8, zv ) * exp( -0.07 * zv );
            float wpx = max( w_w / zv, 1.0 / resolution.y );
            float g = exp( -pow( da * r / wpx, 2.0 ) );
            // a branch: some strands split off a second strand after a while (which ones changes with the chords)
            float split = ( 1.0 - m ) * step( hash21( id + mod( hk, 7.0 ) * 3.3 ), 0.35 )
                          + m * step( hash21( id + mod( hk + 1.0, 7.0 ) * 3.3 ), 0.35 );
            float zs = 6.0 * floor( ( zv + fly ) / 6.0 ) + 6.0 * hash21( id + floor( ( zv + fly ) / 6.0 ) );
            float off = 0.12 * ( hash21( id + 2.0 ) - 0.5 ) * smoothstep( 0.0, 2.5, zv + fly - zs );
            float g2 = split * exp( -pow( ( da - off ) * r / wpx, 2.0 ) ) * smoothstep( 0.0, 0.6, zv + fly - zs );
            vec3  tint = mix( c_a, c_b, 0.5 + 0.5 * tanh( sa.y * 6.0 ) );
            tint = mix( tint, vec3( 1.0 ) * luma( tint ) * 1.2, exp( -abs( sa.y ) * 12.0 ) ); // straight ahead: white
            col += tint * ( g + 0.7 * g2 ) * fade * glow * 0.9;
        }
    }
    col += famLight( fh, 0.5, 0.6 ) * exp( -r * 7.0 ) * 0.3;
    finish( col );
}
