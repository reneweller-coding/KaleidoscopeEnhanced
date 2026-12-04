#version 330 core
/*****************************************************************************\
 *                              StainedGlassTubeFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STAINED GLASS TUBE FLIGHT: a flight through a tube of stained glass lit from outside: panes of the photo's
 *  colours between dark leads, a light circling round the tube so the panes glow in turn, and their colours falling
 *  softly on the haze inside; the tracery changes as the harmony moves.
 *
 *  The panes are a Voronoi tiling of the unrolled wall with a whole number of cells around, so it closes; the leads
 *  are the cells' borders (the distance to the nearest border, measured to the bisectors).  The light outside turns
 *  with the integrated phase.  A chord change cross-fades to another tiling (other seeds), as light.  The panes
 *  take the photo's colours, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase       -> the light outside circles round the tube (integrated)
 *    audioHarmAdvance -> the tracery: a chord change brings another tiling (cross-faded)
 *    audioAdvance     -> the flight (integrated)
 *    audioSwell       -> the light's strength
 *
 *  Knobs: paneP (the panes' size), hazeP (how much colour the haze takes), hueP.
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

uniform float paneP; ///< Pane knob: the panes' size, 0..1.
uniform float hazeP; ///< Haze knob: how much colour the haze takes, 0..1.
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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  The stained glass at a place on the unrolled wall, in cells.
 *
 * @param q     The place (x around, in cells; y along, in cells). (in)
 * @param M     The cells around. (in)
 * @param seed  The tiling's seed. (in)
 * @param px    A pixel in cells. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   rgb the glass's colour, a how much lead covers it.
 **/
vec4 glass( vec2 q, float M, float seed, float px, float fh )
{
    vec2  ip = floor( q );
    float d1 = 9.0;
    vec2  best = vec2( 0.0 ), bid = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = ip + vec2( float( i ), float( j ) );
            vec2  id = vec2( mod( c.x, M ), c.y );
            vec2  g = c + 0.15 + 0.7 * hash22( id + seed );
            float d = dot( q - g, q - g );
            if ( d < d1 )
            {
                d1 = d;
                best = g;
                bid = id;
            }
        }
    float edge = 9.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 c = ip + vec2( float( i ), float( j ) );
            vec2 g = c + 0.15 + 0.7 * hash22( vec2( mod( c.x, M ), c.y ) + seed );
            vec2 dg = g - best;
            if ( dot( dg, dg ) < 1e-6 )
                continue;
            vec2 n = normalize( dg );
            edge = min( edge, dot( 0.5 * ( best + g ) - q, n ) );
        }
    vec3  pane = tone( imgLod( fract( vec2( bid.x / M, bid.y * 0.137 ) ) * 0.8 + 0.1, 3.0 ), fh );
    float lead = 1.0 - smoothstep( 0.03, 0.03 + 2.0 * px, edge );
    return vec4( pane * ( 0.85 + 0.3 * hash21( bid + seed + 3.0 ) ), lead );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       M = floor( 9.0 + 7.0 * clamp( paneP, 0.0, 1.0 ) );
    float       cw = 6.2831853 * R0 / M; // a cell's size
    vec2        q = vec2( a / 6.2831853 * M, ( z + fly ) / cw );
    float       px = R0 / ( r * r * resolution.y ) / cw;
    float       detail = 1.0 - smoothstep( 0.1, 0.3, px );
    float       h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    vec4        g_a = glass( q, M, mod( hk, 5.0 ) * 7.31, px, fh );
    vec4        g_b = glass( q, M, mod( hk + 1.0, 5.0 ) * 7.31, px, fh );
    vec4        g = mix( g_a, g_b, m );
    float       la = 0.03 * sceneTime + 0.4 * audioPhase;
    float       lit = 0.3 + 1.1 * pow( max( cos( a - la ), 0.0 ), 2.0 )
                      + 0.4 * pow( max( cos( a - la - 3.14159265 ), 0.0 ), 4.0 );
    float       glow = ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * lit;
    vec3        col = mix( g.rgb * glow, vec3( 0.015 ), g.a * detail );
    col = mix( col, tone( imgLod( vec2( 0.5 + 0.3 * cos( a ), 0.5 + 0.3 * sin( a ) ), 5.0 ), fh ) * 0.4 * glow,
               1.0 - detail );
    // the haze inside takes the panes' colours, more toward the lit side
    vec3 haze = tone( imgLod( vec2( 0.5 + 0.3 * cos( la ), 0.5 + 0.3 * sin( la ) ), 6.0 ), fh );
    col += haze * ( 0.05 + 0.2 * clamp( hazeP, 0.0, 1.0 ) ) * ( 1.0 - exp( -0.15 * z ) )
           * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    col = mix( col, famCol( fh, 0.5 ) * 0.3, smoothstep( 6.0, 20.0, z ) );
    finish( col );
}
