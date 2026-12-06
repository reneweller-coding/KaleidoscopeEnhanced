#version 330 core
/*****************************************************************************\
 *                              MoroccanLampTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOROCCAN LAMP TUNNEL: inside the light of a Moroccan pierced-metal lamp: its pattern of light points -- rosettes
 *  of dots, rings within rings, joined by little stars -- covers every wall of an endless tunnel, turning slowly as
 *  the lamp turns, the light breathing with the music.
 *
 *  The wall is cut into cells with a whole number around; each cell holds a rosette (a centre, a ring of eight and
 *  a ring of twelve points) and shares a point at every corner; each point is a round soft spot, the nearest one of
 *  every ring found from the angle.  The lamp's turning moves the whole pattern round the tunnel.  The light is
 *  warm shades of one colour family, tinted by the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase   -> the lamp turns: the pattern moves round the tunnel (integrated)
 *    audioAdvance -> the flight (integrated)
 *    audioSwell   -> the light's strength, flickering a little
 *
 *  Knobs: cellP (the rosettes' size), spotP (the points' size), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP; ///< Cell size knob, 0..1.
uniform float spotP; ///< Spot knob: the points' size, 0..1.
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

/**  The glow of a ring of points round a rosette's centre.
 *
 * @param l   The place in the cell (centre at 0). (in)
 * @param n   The number of points. (in)
 * @param R   The ring's radius. (in)
 * @param rs  A point's radius. (in)
 * @param px  A pixel in cells. (in)
 *
 * @return
 *   The glow.
 **/
float ring( vec2 l, float n, float R, float rs, float px )
{
    float th = atan( l.y, l.x );
    float k = floor( th / 6.2831853 * n + 0.5 );
    float tk = k * 6.2831853 / n;
    float d = length( l - R * vec2( cos( tk ), sin( tk ) ) );
    return ( 1.0 - smoothstep( rs - px, rs + px, d ) ) + 0.25 * exp( -d / ( 2.5 * rs ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.22 * sceneTime + 0.8 * audioAdvance;
    float       M = floor( 7.0 + 5.0 * ( 1.0 - clamp( cellP, 0.0, 1.0 ) ) ); // rosettes around
    float       cw = 6.2831853 * R0 / M;
    float       turn = 0.02 * sceneTime + 0.25 * audioPhase;
    vec2        q = vec2( ( a + turn ) / 6.2831853 * M, ( z + fly ) / cw );
    vec2        cell = floor( q );
    vec2        l = fract( q ) - 0.5;
    float       px = max( R0 / ( r * r * resolution.y ), cw * M / ( 6.2831853 * r * resolution.y * cw ) ) / cw;
    float       rs = 0.028 + 0.02 * clamp( spotP, 0.0, 1.0 );
    float       g = ring( l, 8.0, 0.22, rs, px ) + ring( l, 12.0, 0.36, rs * 0.8, px );
    g += ( 1.0 - smoothstep( rs * 1.4 - px, rs * 1.4 + px, length( l ) ) ) + 0.25 * exp( -length( l ) / ( 3.0 * rs ) );
    vec2 corner = l - sign( l ) * 0.5; // the point shared at the nearest corner
    g += ( 1.0 - smoothstep( rs - px, rs + px, length( corner ) ) ) + 0.2 * exp( -length( corner ) / ( 2.5 * rs ) );
    // the little stars between: four points round each edge's middle
    vec2 em = abs( l.x ) > abs( l.y ) ? vec2( sign( l.x ) * 0.5, 0.0 ) : vec2( 0.0, sign( l.y ) * 0.5 );
    g += ring( l - em, 4.0, 0.07, rs * 0.7, px );
    float detail = 1.0 - smoothstep( 0.03, 0.09, px );
    float flick = 0.92 + 0.08 * valueNoise2( vec2( 1.7 * sceneTime, mod( cell.x, M ) * 3.1 + cell.y ) );
    float glow = ( 0.55 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * flick;
    vec3  tint = mix( famLight( fh, 0.7, 0.4 ), imgLod( vec2( 0.5 + 0.3 * cos( a ), 0.5 + 0.3 * sin( a ) ), 5.0 ),
                      0.25 );
    vec3  col = famCol( fh, 0.3 ) * 0.03 + tint * mix( 0.12, g * 0.8, detail ) * glow;
    col = mix( col, famCol( fh, 0.6 ) * 0.25 * glow, smoothstep( 6.0, 18.0, z ) );
    col += tint * exp( -r * 8.0 ) * 0.35 * glow;
    finish( col );
}
