#version 330 core
/*****************************************************************************\
 *                              JuliaSliceSweep4D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JULIA SLICE SWEEP 4D: a quaternion Julia set lives in four dimensions; a three-dimensional slice through it
 *  wanders along the fourth, and of the slice only its glowing rim is seen -- the edge where the surface turns away
 *  from the eye -- a shape of light that swells, splits and closes as the slice moves.
 *
 *  The distance estimate is 0.5 |q| log |q| / |q'| with the derivative carried as 2 |q| |q'|.  One colour family
 *  from the photo; the rim's shade follows how far the orbit got.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the slice's place along the fourth dimension (integrated): the body morphs; and the orbit
 *    audioChromaHue -> the key tilts the Julia constant
 *    audioSwell     -> the rim widens
 *
 *  Knobs: rimP (how thin the rim), sliceP (how far the slice swings), hueP.  Distinct from
 *  QuaternionicJulia4DFlight, which shows the bodies.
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

uniform float rimP;   ///< Rim knob: how thin the rim, 0..1.
uniform float sliceP; ///< Slice knob: how far the slice swings, 0..1.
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

/**  The quaternion square.
 *
 * @param q  The quaternion. (in)
 *
 * @return
 *   q^2.
 **/
vec4 qsq( vec4 q )
{
    return vec4( q.x * q.x - dot( q.yzw, q.yzw ), 2.0 * q.x * q.yzw );
}

/**  The quaternion Julia set's distance in the slice w = w0.
 *
 * @param p   The point in the slice. (in)
 * @param w0  The slice's place along the fourth axis. (in)
 * @param c   The Julia constant. (in)
 * @param it  Returns how many steps the orbit took. (out)
 *
 * @return
 *   The distance estimate.
 **/
float juliaDE( vec3 p, float w0, vec4 c, out float it )
{
    vec4  q = vec4( p, w0 );
    float md = 1.0;
    it = 0.0;
    for ( int i = 0; i < 11; ++i )
    {
        md *= 2.0 * length( q );
        q = qsq( q ) + c;
        it += 1.0;
        if ( dot( q, q ) > 16.0 )
            break;
    }
    float r = length( q );
    return 0.5 * r * log( max( r, 1e-6 ) ) / max( md, 1e-6 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float w0 = ( 0.25 + 0.3 * clamp( sliceP, 0.0, 1.0 ) ) * sin( 0.11 * audioAdvance + 0.012 * sceneTime );
    vec4  c = vec4( -0.29, -0.4, 0.34, 0.24 )
              + vec4( 0.05 * sin( audioChromaHue ), 0.04 * cos( audioChromaHue ), 0.0, 0.0 );
    float rim_pow = 2.0 + 3.0 * clamp( rimP, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float orbit = 0.03 * sceneTime + 0.1 * audioAdvance;
    vec3  ro = 1.45 * vec3( cos( orbit ), 0.4 * sin( 0.7 * orbit ), sin( orbit ) );
    vec3  fw = normalize(
        -ro + 0.35 * vec3( sin( 0.05 * sceneTime ), 0.3 * cos( 0.04 * sceneTime ), cos( 0.05 * sceneTime ) ) );
    vec3  rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up = cross( rt, fw );
    vec3  rd = normalize( fw * 1.0 + rt * p.x + up * p.y );
    vec3  col = vec3( 0.0 );
    float t = 0.05, it = 0.0, glow = 0.0;
    bool  hit = false;
    for ( int i = 0; i < 110; ++i )
    {
        float d = juliaDE( ro + rd * t, w0, c, it );
        glow += exp( -30.0 * max( d, 0.0 ) ) * 0.02;
        if ( d < 0.0008 )
        {
            hit = true;
            break;
        }
        t += d * 0.8;
        if ( t > 4.5 )
            break;
    }
    if ( hit )
    {
        vec3       x = ro + rd * t;
        const vec2 e = vec2( 0.0015, 0.0 );
        float      i1;
        vec3       n = normalize( vec3( juliaDE( x + e.xyy, w0, c, i1 ) - juliaDE( x - e.xyy, w0, c, i1 ),
                                        juliaDE( x + e.yxy, w0, c, i1 ) - juliaDE( x - e.yxy, w0, c, i1 ),
                                        juliaDE( x + e.yyx, w0, c, i1 ) - juliaDE( x - e.yyx, w0, c, i1 ) ) );
        float      rim = pow( 1.0 - abs( dot( n, rd ) ), rim_pow - 1.2 * swell );
        col += famLight( fh, clamp( length( x ) * 0.7, 0.0, 1.0 ), 0.4 * rim ) * rim * 1.4;
    }
    col += famCol( fh, 0.4 ) * glow * ( 0.5 + 0.6 * swell );
    col += famCol( fh, 0.5 ) * 0.012;
    finish( famExpose( col, 1.15, 1.00, 0.00, fh ) );
}
