#version 330 core
/*****************************************************************************\
 *                              DLAGlowCrystal3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DLA GLOW CRYSTAL 3D: a crystal grown by diffusion-limited aggregation in space -- glowing particles that
 *  wandered until they stuck -- branching out round the eye like a coral of light, tips still growing; when it has
 *  filled the view it fades and a new one starts from the middle.
 *
 *  The aggregate is drawn as a branching tree of dotted arms (six main arms, each splitting again and again with a
 *  twist, every branch a row of round particles); its growth reveals the branches level by level, the newest
 *  particles brightest.  Two crystals overlap as one fades and the next grows.  The particles' light is shades of
 *  one colour family from the photo, the inner ones deeper and the tips paler.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the supply of particles: the crystal grows faster
 *    audioAdvance -> the growth clock (integrated) and the crystal's slow turn
 *
 *  Knobs: armP (how many main arms), spreadP (how widely the branches fan), hueP.  Distinct from BrownianTreeRain,
 *  which is flat.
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

uniform float armP;    ///< Arm knob: how many main arms, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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


/**  The state pass: a clock whose speed follows the swell, summed step by step (so its speed changes, never its
 * reading).
 *
 * @return
 *   The clock, 0, 0, 1.
 **/
vec4 stateStep()
{
    float prev = stateFrame < 0.5 ? 0.0 : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( prev + ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) ) / 60.0, 0.0, 0.0, 1.0 );
}

/**  The crystal's light at a screen point: its branches, revealed up to a growth radius.
 *
 * @param p      The screen point. (in)
 * @param seed   The crystal's seed. (in)
 * @param grow   How far it has grown (0..1.4). (in)
 * @param arms   The main arms. (in)
 * @param fan    The branches' fan angle. (in)
 * @param turn   The crystal's turn. (in)
 * @param shade  Returns the nearest particle's depth in the tree (0 trunk .. 1 tip). (out)
 *
 * @return
 *   The light.
 **/
float crystal( vec2 p, float seed, float grow, float arms, float fan, float turn, out float shade )
{
    float light = 0.0;
    shade = 0.0;
    for ( int a = 0; a < 8; ++a )
    {
        float fa = float( a );
        if ( fa >= arms )
            break;
        float ang = 6.2831853 * ( fa + 0.3 * fract( seed * 7.0 + fa * 0.37 ) ) / arms + turn;
        vec2  o = vec2( 0.0 );
        float len = 0.16;
        float dir = ang;
        // walk down one path of the binary tree per level, choosing the branch nearer the pixel
        for ( int lv = 0; lv < 6; ++lv )
        {
            float flv = float( lv );
            vec2  e = len * vec2( cos( dir ), sin( dir ) );
            float reach = length( o + e );
            // the particles along this branch: round dots spaced along it, shown up to the growth front
            for ( int k = 0; k < 4; ++k )
            {
                vec2  q = o + e * ( float( k ) + 0.5 ) / 4.0;
                float rq = length( q );
                float shown = smoothstep( grow, grow - 0.05, rq );
                float fresh = exp( -( grow - rq ) / 0.08 ) * step( rq, grow );
                float d = length( p - q );
                float g = smoothstep( 0.009, 0.005, d ) + 0.25 * exp( -d / 0.012 );
                light += g * shown * ( 0.5 + 1.2 * fresh );
                if ( g * shown > 0.3 )
                    shade = flv / 5.0;
            }
            o += e;
            float h = fract( sin( seed * 13.7 + fa * 7.1 + flv * 3.3 + floor( o.x * 9.0 ) ) * 43758.5453 );
            float bend = fan * ( 0.6 + 0.4 * h );
            // pick the child branch on the pixel's side
            vec2  rel = p - o;
            float side = sign( dot( rel, vec2( -sin( dir ), cos( dir ) ) ) + 1e-4 );
            dir += side * bend + 0.2 * ( h - 0.5 );
            len *= 0.78;
            if ( reach > grow + 0.05 )
                break;
        }
    }
    return light;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    float swell_clock = texelFetch( texState, ivec2( 0, 0 ), 0 ).r; // seconds, run faster as the music swells
    vec2  p = screenP();
    float fh = famHue();
    float arms = floor( 5.0 + 3.0 * clamp( armP, 0.0, 1.0 ) );
    float fan = 0.35 + 0.4 * clamp( spreadP, 0.0, 1.0 );
    float clock = 0.06 * swell_clock + 0.1 * audioAdvance;
    float turn = 0.02 * sceneTime + 0.05 * audioAdvance;
    float cyc = floor( clock ), u = clock - cyc;
    vec3  col = famCol( fh, 0.45 ) * 0.012;
    // the current crystal grows; the last one fades
    float s_now, s_old;
    // each crystal keeps the turn it grew with (its number's own offset): the finished one was drawn a radian further
    // on once the next began -- it turned in one frame (the jump screening, 02.12.2026)
    float now = crystal( p, cyc, 1.4 * u, arms, fan, turn + mod( cyc, 6.0 ), s_now );
    float old = crystal( p, cyc - 1.0, 1.4, arms, fan, turn + mod( cyc - 1.0, 6.0 ), s_old )
                * ( 1.0 - smoothstep( 0.0, 0.35, u ) );
    col += famLight( fh, 0.2 + 0.6 * s_now, 0.3 * s_now ) * now * 0.5
           + famLight( fh, 0.2 + 0.6 * s_old, 0.2 ) * old * 0.5;
    finish( famExpose( col, 1.85, 0.70, 0.03, fh ) );
}
