#version 330 core
/*****************************************************************************\
 *                              LaserGraphicsFog.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LASER GRAPHICS FOG: laser projectors draw rosettes and Lissajous figures into layers of fog standing one behind
 *  the other: each figure glows where the beam crosses its fog layer, the beams' fans run from the projectors
 *  through the fog, and the lines leave a soft afterglow.
 *
 *  A figure is a closed parametric curve (x = sin(a t + d), y = sin(b t)), drawn as the distance to its polyline;
 *  each layer is further away, so its figure is smaller and fainter.  Two laser colours: the photo's family tone
 *  and its neighbour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the figures' frequency ratios glide with the chord changes (3:2, 5:4, 4:3, 5:3)
 *    audioLevel       -> how many layers carry a figure (loud music fills the fog)
 *    audioAdvance     -> the figures' phases run (integrated)
 *
 *  Knobs: lineP (the lines' width), fanP (the fans' brightness), hueP.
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

uniform float lineP; ///< Line knob: the lines' width, 0..1.
uniform float fanP;  ///< Fan knob: the fans' brightness, 0..1.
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

/**  The ratio of a step in the cycle 3:2, 5:4, 4:3, 5:3.
 *
 * @param k  The step. (in)
 *
 * @return
 *   (a, b).
 **/
vec2 ratioOf( float k )
{
    float m = mod( k, 4.0 );
    return m < 0.5 ? vec2( 3.0, 2.0 ) : m < 1.5 ? vec2( 5.0, 4.0 )
                                    : m < 2.5   ? vec2( 4.0, 3.0 )
                                                : vec2( 5.0, 3.0 );
}

/**  The distance to a Lissajous figure.
 *
 * @param p      The point. (in)
 * @param ab     The ratio. (in)
 * @param ph     The phase. (in)
 * @param scale  The figure's size. (in)
 *
 * @return
 *   The distance.
 **/
float lissajous( vec2 p, vec2 ab, float ph, float scale )
{
    float best = 1e9;
    vec2  prev = scale * vec2( sin( ph ), 0.0 );
    for ( int i = 1; i <= 72; ++i )
    {
        float t = 6.2831853 * float( i ) / 72.0;
        vec2  cur = scale * vec2( sin( ab.x * t + ph ), sin( ab.y * t ) );
        vec2  e = cur - prev;
        float h = clamp( dot( p - prev, e ) / dot( e, e ), 0.0, 1.0 );
        best = min( best, length( p - prev - e * h ) );
        prev = cur;
    }
    return best;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float layers = 1.5 + 2.5 * clamp( audioLevel, 0.0, 1.0 );
    float w = ( 0.004 + 0.004 * clamp( lineP, 0.0, 1.0 ) );
    float ph = 0.1 * sceneTime + 0.4 * audioAdvance;
    vec3  col = vec3( 0.0 );
    for ( int L = 3; L >= 0; --L )
    {
        float fl = float( L );
        float on = clamp( layers - fl, 0.0, 1.0 );
        if ( on <= 0.0 )
            continue;
        float sc = 0.42 / ( 1.0 + 0.45 * fl );
        vec2  q = p - vec2( 0.25 * sin( 1.7 * fl ), 0.1 * cos( 2.3 * fl ) ) / ( 1.0 + 0.3 * fl );
        float d_a = lissajous( q, ratioOf( hk + fl ), ph * ( 1.0 + 0.2 * fl ) + fl, sc );
        float d_b = lissajous( q, ratioOf( hk + fl + 1.0 ), ph * ( 1.0 + 0.2 * fl ) + fl, sc );
        float g = ( 1.0 - hm ) * exp( -pow( d_a / w, 2.0 ) ) + hm * exp( -pow( d_b / w, 2.0 ) );
        float glow = ( 1.0 - hm ) * exp( -d_a / ( w * 10.0 ) ) + hm * exp( -d_b / ( w * 10.0 ) );
        vec3  laser = famLight( fh, mod( fl, 2.0 ) > 0.5 ? 0.25 : 0.7, 0.35 * g );
        col += laser * ( g * 1.2 + glow * 0.25 ) * on * ( 1.0 - 0.15 * fl );
    }
    // the beam fans from the projectors below, through the fog
    float fan = 0.0;
    for ( int i = 0; i < 3; ++i )
    {
        vec2  src = vec2( -0.6 + 0.6 * float( i ), -0.62 );
        vec2  d = p - src;
        float ang = atan( d.x, d.y );
        float rays = pow( 0.5 + 0.5 * cos( ang * 40.0 + 3.0 * ph + float( i ) ), 30.0 );
        fan += rays * smoothstep( 0.6, 0.0, abs( ang ) ) * exp( -length( d ) * 1.2 );
    }
    col += famLight( fh, 0.5, 0.2 ) * fan * ( 0.1 + 0.3 * clamp( fanP, 0.0, 1.0 ) );
    // the fog itself
    col += famCol( fh, 0.45 ) * 0.03 * ( 0.6 + 0.4 * fbm( p * 2.0 + vec2( 0.02 * sceneTime, 0.0 ) ) );
    finish( col );
}
