#version 330 core
/*****************************************************************************\
 *                              FlowDirectionRelief.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLOW DIRECTION RELIEF: a flow drawn as a relief of light: the direction of the flow at every place shows as a
 *  lit or shaded slope, its speed as brightness, its streamlines as fine streaks running along it -- a landscape of
 *  light that swirls round wandering vortices; each onset stirs in a further vortex that rises and dies away
 *  smoothly.
 *
 *  The velocity is the sum of point vortices and a slow drift; the relief's light is the cosine between the flow's
 *  direction and a light direction; the streaks are noise read at a few points along the local streamline, carried
 *  along it.  The onset's vortex follows the onsets smoothed in a small field of the scene's own.  Two tones of one
 *  colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the vortices wander and the streaks flow (integrated)
 *    audioOnset   -> the onsets stir in a further vortex (smoothed, so it rises and fades)
 *    audioSwell   -> the relief's brightness
 *
 *  Knobs: vortexP (how many vortices), streakP (how fine the streaks are), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float vortexP; ///< Vortex knob: how many vortices, 0..1.
uniform float streakP; ///< Streak knob: how fine the streaks are, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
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


/**  The state pass: the onsets smoothed over about half a second.
 *
 * @return
 *   The smoothed onset, 0, 0, 1.
 **/
vec4 stateStep()
{
    float v = clamp( audioOnset, 0.0, 1.0 );
    float old = stateFrame < 0.5 ? v : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( mix( old, v, 0.05 ), 0.0, 0.0, 1.0 );
}

/**  The flow's velocity at a place.
 *
 * @param p     The place. (in)
 * @param N     The number of vortices. (in)
 * @param run   The wandering's progress. (in)
 * @param kick  The onsets' vortex strength. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 flow( vec2 p, float N, float run, float kick )
{
    vec2 v = vec2( 0.3, 0.05 );
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        if ( fi >= N )
            break;
        vec2  c = vec2( 0.7 * sin( run * ( 0.4 + 0.1 * fi ) + 2.1 * fi ),
                        0.35 * cos( run * ( 0.33 + 0.12 * fi ) + 1.3 * fi ) );
        vec2  r = p - c;
        float G = ( mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * 0.08;
        v += G * vec2( -r.y, r.x ) / ( dot( r, r ) + 0.004 );
    }
    vec2 r = p - vec2( 0.2 * sin( 0.7 * run ), -0.1 );
    v += kick * 0.15 * vec2( -r.y, r.x ) / ( dot( r, r ) + 0.006 );
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float fh = famHue();
    float N = floor( 3.0 + 3.0 * clamp( vortexP, 0.0, 1.0 ) );
    float fine = 30.0 + 40.0 * clamp( streakP, 0.0, 1.0 );
    float run = 0.03 * sceneTime + 0.12 * audioAdvance;
    float kick = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    vec2  v = flow( p, N, run, kick );
    float sp = length( v );
    vec2  dir = v / max( sp, 1e-4 );
    float relief = 0.5 + 0.5 * dot( dir, normalize( vec2( -0.6, 0.8 ) ) );
    // the streaks: noise read along the local streamline and carried along it -- two layers, each carried only a
    // short way before it fades and starts again, so the carrying never runs away (a direction times an unbounded
    // clock would make the noise leap whenever the direction turns)
    float f1 = fract( 4.0 * run ), f2 = fract( 4.0 * run + 0.5 );
    float s1 = 0.0, s2 = 0.0;
    for ( int k = -3; k <= 3; ++k )
    {
        s1 += valueNoise2( ( p + dir * ( float( k ) * 0.012 - 0.05 * f1 ) ) * fine );
        s2 += valueNoise2( ( p + dir * ( float( k ) * 0.012 - 0.05 * f2 ) ) * fine + 13.7 );
    }
    float wl = abs( 1.0 - 2.0 * f1 );
    float s = ( wl * s2 + ( 1.0 - wl ) * s1 ) / 7.0;
    float bright = ( 0.25 + 0.75 * smoothstep( 0.0, 1.5, sp ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = mix( famCol( fh, 0.2 ), famLight( fh, 0.8, 0.3 ), relief ) * bright * ( 0.55 + 0.7 * s );
    finish( col );
}
