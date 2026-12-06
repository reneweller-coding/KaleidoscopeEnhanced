#version 330 core
/*****************************************************************************\
 *                              TextureRoseWindow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE ROSE WINDOW: a great rose window filling the picture, every pane a different piece of the photo with the
 *  light behind it: an inner ring of petals and an outer ring of round lights, set in stone tracery that turns
 *  slowly with the music's phase, and the number of petals changes as the harmony moves.
 *
 *  Each petal is a lancet in its sector, each roundel a circle in the outer ring; a pane shows the photo's piece
 *  for its place, brighter where the light behind it stands, which circles with the tracery.  The light falls out
 *  of the window as soft shafts.  A chord change cross-fades the petal count, as light.  The glass is the photo,
 *  calmed toward one colour family.  Distinct from ChromaRoseWindow, whose petals are the pitch classes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase       -> the tracery turns and the light behind circles (integrated)
 *    audioHarmAdvance -> the number of petals: twelve, sixteen or twenty (cross-faded)
 *    audioSwell       -> the light's strength
 *
 *  Knobs: sizeP (the window's size), traceryP (the tracery's width), hueP.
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

uniform float sizeP;    ///< Size knob, 0..1.
uniform float traceryP; ///< Tracery knob: the tracery's width, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The window at a place, for one petal count.
 *
 * @param p     The place (the window's radius 1). (in)
 * @param n     The petals. (in)
 * @param turn  The tracery's turn. (in)
 * @param tw    The tracery's width. (in)
 * @param px    A pixel. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   rgb the glass's light, a the tracery's cover.
 **/
vec4 rose( vec2 p, float n, float turn, float tw, float px, float fh )
{
    float r = length( p ), a = atan( p.y, p.x ) - turn;
    float sec = 6.2831853 / n;
    float si = floor( a / sec );
    float u = ( a - ( si + 0.5 ) * sec ) / ( 0.5 * sec ); // across the petal, -1..1
    float x = ( r - 0.18 ) / 0.5;                         // along the petal, 0..1
    float half_w = 0.9 * sin( 3.14159265 * clamp( x, 0.0, 1.0 ) );
    float petal = ( half_w - abs( u ) ) * r * 0.5 * sec; // inside the petal (positive)
    petal = x > 0.0 && x < 1.0 ? petal : -1.0;
    // the outer ring of roundels, one between every two petals
    float ao = a - ( floor( a / sec + 0.5 ) ) * sec;
    vec2  qc = r * vec2( cos( ao ), sin( ao ) ) - vec2( 0.84, 0.0 );
    float roundel = 0.09 * ( 12.0 / n ) * 1.6 - length( qc );
    float glass = max( petal, roundel );
    glass = max( glass, 0.15 - r ); // the oculus
    float ang = ( si + 0.5 ) * sec + turn;
    vec2  piece = vec2( 0.5 ) + 0.35 * vec2( cos( ang ), sin( ang ) ) * min( r, 1.0 ) + vec2( u * 0.04, x * 0.06 );
    vec3  c = tone( imgLod( piece, 1.0 ), fh );
    float cover = 1.0 - smoothstep( -tw - px, -tw + px, glass - tw ); // stone where not deep inside a pane
    return vec4( c, clamp( cover + step( 1.0, r ), 0.0, 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float size = 0.95 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / ( 0.5 * size );
    float turn = 0.01 * sceneTime + 0.15 * audioPhase;
    float tw = 0.006 + 0.008 * clamp( traceryP, 0.0, 1.0 );
    float px = 1.0 / ( 0.5 * size * resolution.y );
    float h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    vec4  g_a = rose( q, 12.0 + 4.0 * mod( hk, 3.0 ), turn, tw, px, fh );
    vec4  g_b = rose( q, 12.0 + 4.0 * mod( hk + 1.0, 3.0 ), turn, tw, px, fh );
    vec4  g = mix( g_a, g_b, m );
    float r = length( q ), a = atan( q.y, q.x );
    float la = 3.0 * turn;
    float behind = ( 0.45 + 0.8 * pow( max( cos( a - la ), 0.0 ), 2.0 ) )
                   * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  stone = famCol( fh, 0.3 ) * 0.06 * ( 0.8 + 0.2 * valueNoise2( q * 30.0 ) );
    vec3  col = mix( g.rgb * behind * 1.1, stone, g.a );
    // the shafts falling out of the window
    float shaft = ( 0.55 + 0.45 * valueNoise2( vec2( cos( a ), sin( a ) ) * 9.0 + vec2( 0.0, 0.05 * sceneTime ) ) )
                  * smoothstep( 0.98, 1.05, r ) * exp( -2.0 * ( r - 1.0 ) );
    col += tone( imgLod( vec2( 0.5 ) + 0.3 * vec2( cos( a ), sin( a ) ), 4.0 ), fh ) * shaft * 0.5 * behind;
    finish( famExpose( col, 1.45, 1.00, 0.00, fh ) );
}
