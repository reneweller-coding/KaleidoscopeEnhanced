#version 330 core
/*****************************************************************************\
 *                              DustRevealsForms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DUST REVEALS FORMS: glowing dust settles on invisible forms and gives them away -- a cluster of spheres, a torus
 *  knot, a wavy sheet -- then a wind blows it off and it drifts until it settles on the next form.
 *
 *  The dust is a fine jittered 3D lattice of grains; a grain shows when it lies near the current form's surface
 *  while the dust is settled, and is carried away along the wind (and faded) as it blows.  The eye circles slowly.
 *  The grains' light is shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos     -> settling and blowing away: the form appears through the phrase's first half and blows
 *                          away through its end (smooth)
 *    audioSectionId/Age -> every new section brings another form (the forms cross-faded over six seconds)
 *    audioAdvance       -> the eye circles (integrated)
 *
 *  Knobs: grainP (how fine the dust is), windP (how far the wind carries it), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).

uniform float grainP; ///< Grain knob: how fine the dust is, 0..1.
uniform float windP;  ///< Wind knob: how far the wind carries it, 0..1.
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

/**  A form's distance.
 *
 * @param x     The point. (in)
 * @param kind  0 spheres, 1 torus, 2 wavy sheet. (in)
 *
 * @return
 *   The distance.
 **/
float formD( vec3 x, float kind )
{
    if ( kind < 0.5 )
    {
        float d = length( x - vec3( 0.25, 0.1, 0.0 ) ) - 0.32;
        d = min( d, length( x - vec3( -0.3, -0.05, 0.15 ) ) - 0.24 );
        return min( d, length( x - vec3( 0.0, 0.3, -0.2 ) ) - 0.18 );
    }
    if ( kind < 1.5 )
        return length( vec2( length( x.xz ) - 0.4, x.y ) ) - 0.13;
    return abs( x.y - 0.15 * sin( 4.0 * x.x ) * cos( 3.0 * x.z ) ) * 0.7 - 0.01 + max( length( x.xz ) - 0.65, 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2       p = screenP();
    float      fh = famHue();
    float      D = 0.03 - 0.01 * clamp( grainP, 0.0, 1.0 );
    float      wind = 0.3 + 0.7 * clamp( windP, 0.0, 1.0 );
    float      settle = smoothstep( 0.0, 0.4, audioPhrasePos ) * ( 1.0 - smoothstep( 0.7, 1.0, audioPhrasePos ) );
    float      blow = smoothstep( 0.65, 1.0, audioPhrasePos );
    float      m = smoothstep( 0.0, 6.0, audioSectionAge );
    float      k_a = mod( max( audioSectionPrev, 0.0 ), 3.0 ), k_b = mod( max( audioSectionId, 0.0 ), 3.0 );
    float      orbit = 0.04 * sceneTime + 0.15 * audioAdvance;
    vec3       ro = 1.05 * vec3( sin( orbit ), 0.25, -cos( orbit ) );
    vec3       fw = normalize( -ro );
    vec3       rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3       up = cross( rt, fw );
    vec3       rd = normalize( fw * 1.1 + rt * p.x + up * p.y );
    vec3       wind_dir = normalize( vec3( 1.0, 0.3, 0.2 ) );
    const mat3 Skew = mat3( 0.9287, 0.0000, -0.3709, 0.1778, 0.8776, 0.4452, 0.3255, -0.4794, 0.8150 );
    vec3       col = vec3( 0.0 );
    float      t = 0.6;
    for ( int i = 0; i < 110; ++i )
    {
        vec3 x = ro + rd * t;
        // the grains are carried by the wind as it blows: look up the grain lattice where they came from
        vec3  xl = x - wind_dir * wind * blow * 0.8;
        vec3  dc = floor( Skew * xl / D );
        float hd = fract( sin( dot( dc, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        vec3  gp = ( ( dc + 0.5 + 0.6 * ( fract( hd * vec3( 3.1, 5.7, 7.3 ) ) - 0.5 ) ) * D ) * Skew;
        vec3  dp = gp + wind_dir * wind * blow * 0.8;
        float d = length( cross( dp - ro, rd ) );
        float near = ( 1.0 - m ) * exp( -pow( formD( gp, k_a ) / 0.02, 2.0 ) )
                     + m * exp( -pow( formD( gp, k_b ) / 0.02, 2.0 ) );
        // Blown away, the dust has gone by the phrase's end: at ( 1 - 0.6 blow ) 40 % of it still shone at the end
        // and vanished in one frame as the next phrase began (02.12.2026).
        float lit = exp( -pow( d / ( 0.16 * D ), 2.0 ) ) * near * max( settle, blow ) * ( 1.0 - blow );
        col += famLight( fh, 0.3 + 0.4 * hd, 0.4 ) * lit * 1.2;
        // The form's own faint shine, there whether the dust lies or not (until 28.12.2026 the frame was black from the
        // blowing at a phrase's end until the next dust had settled).
        float skin = ( 1.0 - m ) * exp( -pow( formD( x, k_a ) / 0.03, 2.0 ) )
                     + m * exp( -pow( formD( x, k_b ) / 0.03, 2.0 ) );
        col += famCol( fh + 0.12 * p.y, 0.6 ) * skin * 0.05;
        t += D * 0.7;
    }
    col += famCol( fh, 0.45 ) * 0.012;
    finish( famExpose( col, 1.75, 1.00, 0.00, fh ) );
}
