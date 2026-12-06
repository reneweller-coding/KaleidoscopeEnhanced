#version 330 core
/*****************************************************************************\
 *                              HangingBulbGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HANGING BULB GRID: a grid of bare light bulbs hangs in the dark, row behind row into the distance, each on its
 *  cord, and waves of brightness run through them in time with the beat; with every phrase the waves take another
 *  form.
 *
 *  The bulbs hang in rows across the view at their depths; a place on the screen tries the nearest bulb of every
 *  row, drawn with a glowing filament and a soft glass halo.  A bulb's brightness is a wave of the beats counted in
 *  a small field of the scene's own -- rings from the middle, a sweep across, or a diagonal -- cross-faded at the
 *  start of every phrase.  The glow is warm shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase -> waves of brightness run through the bulbs, one a beat (counted)
 *    audioPhrasePos -> every phrase the waves take another form (cross-faded at its start)
 *    audioSwell     -> the bulbs' glow
 *
 *  Knobs: spacingP (the grid's spacing), dimP (how dark the resting bulbs are), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float spacingP; ///< Spacing knob: the grid's spacing, 0..1.
uniform float dimP;     ///< Dim knob: how dark the resting bulbs are, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: the beats and the phrases counted.
 *
 * @return
 *   x the beats so far, y the last beat phase, z the phrases so far, w the last phrase position.
 **/
vec4 stateStep()
{
    float bp = clamp( audioBeatPhase, 0.0, 1.0 ), pp = clamp( audioPhrasePos, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( 0.0, bp, 0.0, pp );
    vec4  old = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float d = fract( bp - old.y + 1.0 );
    if ( d > 0.5 )
        d = 0.0;
    float ph = old.z + ( pp < old.w - 0.5 ? 1.0 : 0.0 );
    return vec4( mod( old.x + d, 4096.0 ), bp, mod( ph, 4096.0 ), pp );
}

/**  A wave's distance for a bulb, by the form.
 *
 * @param g     The bulb's place in the grid (column, row). (in)
 * @param kind  The form (0 rings, 1 a sweep, 2 a diagonal). (in)
 *
 * @return
 *   The distance in bulbs.
 **/
float waveD( vec2 g, float kind )
{
    float j = mod( kind, 3.0 );
    return j < 0.5 ? length( g ) : j < 1.5 ? g.x
                                           : 0.7 * ( g.x + g.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2        p = screenP();
    float       fh = famHue();
    const float F = 1.1, Y = 0.55;
    vec4        st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float       dl = fract( clamp( audioBeatPhase, 0.0, 1.0 ) - st.y + 1.0 );
    float       beats = st.x + ( dl < 0.5 ? dl : 0.0 ); // the count carried on to this frame
    float       S = 0.45 + 0.25 * clamp( spacingP, 0.0, 1.0 );
    float       m = smoothstep( 0.0, 0.08, clamp( audioPhrasePos, 0.0, 1.0 ) );
    float       rest = 0.04 + 0.12 * ( 1.0 - clamp( dimP, 0.0, 1.0 ) );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        warm = famLight( fh, 0.8, 0.45 );
    vec3        col = famCol( fh, 0.3 ) * 0.015;
    for ( int r = 11; r >= 0; --r )
    {
        float z = 1.0 + float( r ) * S;
        float xw = p.x * z / F;
        float ci = floor( xw / S + 0.5 );
        for ( int dc = -1; dc <= 1; ++dc )
        {
            float c = ci + float( dc );
            float bob = 0.05 * sin( 0.6 * sceneTime + 1.3 * c + 0.7 * float( r ) );
            float tier = mod( c + float( r ), 3.0 ) - 1.0; // three heights, staggered
            vec3  b = vec3( c * S, 0.45 * tier * z * 0.35 + 0.1 * sin( 0.9 * c + 1.7 * float( r ) ) + bob, z );
            vec2  sc = b.xy / b.z * F;
            float rs = 0.05 / b.z * F;
            float d = length( p - sc );
            vec2  g = vec2( c, float( r ) - 5.0 );
            float w_a = pow( 0.5 + 0.5 * cos( 6.2831853 * ( waveD( g, st.z - 1.0 ) / 4.0 - beats ) ), 4.0 );
            float w_b = pow( 0.5 + 0.5 * cos( 6.2831853 * ( waveD( g, st.z ) / 4.0 - beats ) ), 4.0 );
            float lit = rest + ( 1.0 - rest ) * mix( w_a, w_b, m );
            float fil = exp( -pow( d / ( 0.25 * rs ), 2.0 ) ) * 1.6;
            float glass = ( 1.0 - smoothstep( 0.85 * rs, rs, d ) ) * 0.25 + exp( -d / ( 1.6 * rs ) ) * 0.35;
            float cord = exp( -pow( ( p.x - sc.x ) / ( 0.6 / resolution.y + 0.002 / b.z ), 2.0 ) )
                         * step( sc.y + rs, p.y ) * 0.06;
            col += warm * ( fil + glass ) * lit * glow * exp( -0.08 * b.z ) + warm * cord * exp( -0.08 * b.z );
        }
    }
    finish( famExpose( col, 2.15, 0.70, 0.00, fh ) );
}
