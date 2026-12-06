#version 330 core
/*****************************************************************************\
 *                              OstinatoRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OSTINATO RINGS: the music's recurring patterns as turning rings of light: each ring shows the onsets of its last
 *  cycle round its circumference -- a beat, half a bar, a bar, two bars -- so a pattern that repeats with the
 *  ring's cycle stands still on it as a fixed figure turning once per cycle, while anything that does not repeat
 *  smears round.
 *
 *  The scene keeps the last four seconds of onsets in a field of its own and also measures the bar's length there;
 *  a place on a ring at an angle behind the ring's turning marker shows the onset as long ago as that share of the
 *  cycle.  The bar's length is smoothed and every ring's turning is integrated there too, so a new measurement
 *  never jumps the markers.  The light is shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset    -> the rings' figures: the onsets of each ring's last cycle (kept for four seconds)
 *    audioBarPhase -> the cycles' lengths (the bar's length, measured) and the rings' turning
 *    audioSwell    -> the rings' glow
 *    audioBeatPhase -> a soft pulse on every beat, so quiet passages with weak onsets keep their light
 *
 *  Knobs: sizeP (the rings' size), widthP (the rings' width), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 256 2 60 32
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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  A ring's cycle: a beat, half a bar, a bar or two bars.
 *
 * @param k    The ring. (in)
 * @param bar  The bar's length (s). (in)
 *
 * @return
 *   The cycle's length (s), at most four seconds.
 **/
float cycleOf( int k, float bar )
{
    return min( bar * ( k == 0 ? 0.25 : k == 1 ? 0.5
                                    : k == 2   ? 1.0
                                               : 2.0 ),
                4.0 );
}

/**  The state pass: row 0 the onsets of the last four seconds (newest in cell 0); row 1, cell 0 the bar's length,
 * cells 1 to 4 the rings' turning.
 *
 * @return
 *   Row 0: the onset; row 1, cell 0: x the bar's length (s), y the time in the bar, z the last bar phase, w the
 *   length smoothed; cells 1 to 4: x the ring's phase.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    if ( c.y == 0 )
    {
        if ( c.x == 0 )
            return vec4( max( clamp( audioOnset, 0.0, 1.0 ), 0.4 * exp( -10.0 * clamp( audioBeatPhase, 0.0, 1.0 ) ) ),
                         0.0, 0.0, 1.0 );
        if ( stateFrame < 0.5 )
            return vec4( 0.0, 0.0, 0.0, 1.0 );
        return texelFetch( texState, ivec2( c.x - 1, 0 ), 0 );
    }
    float bp = clamp( audioBarPhase, 0.0, 1.0 );
    vec4  old = stateFrame < 0.5 ? vec4( 2.0, 0.0, bp, 2.0 ) : texelFetch( texState, ivec2( 0, 1 ), 0 );
    if ( c.x > 0 )
    {
        float ph = stateFrame < 0.5 ? 0.0 : texelFetch( texState, c, 0 ).x;
        return vec4( fract( ph + 1.0 / ( 60.0 * cycleOf( c.x - 1, old.w ) ) ), 0.0, 0.0, 1.0 );
    }
    float t = old.y + 1.0 / 60.0;
    float len = old.x;
    if ( bp < old.z - 0.5 )
    { // a bar has ended
        len = clamp( mix( len, t, 0.3 ), 1.0, 4.0 );
        t = 0.0;
    }
    return vec4( len, t, bp, mix( old.w, len, 0.01 ) );
}

/**  The music's onset as it was a while ago.
 *
 * @param age  How long ago, in seconds. (in)
 *
 * @return
 *   The onset then (0 beyond four seconds).
 **/
float onsetAgo( float age )
{
    return texture( texState, vec2( clamp( age * 60.0 - stateFrac, 0.0, 254.0 ) + 0.5, 0.5 ) / stateRes ).r
           * ( 1.0 - smoothstep( 3.6, 4.2, age ) );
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
    float size = 0.9 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    float wr = 0.03 + 0.03 * clamp( widthP, 0.0, 1.0 );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float bar_len = texelFetch( texState, ivec2( 0, 1 ), 0 ).w;
    float r = length( p ), a = atan( p.y, p.x );
    vec3  col = famCol( fh, 0.45 ) * 0.015;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float P = cycleOf( k, bar_len );
        float R = size * ( 0.14 + 0.15 * fk );
        float ring = exp( -pow( ( r - R ) / wr, 2.0 ) );
        float marker = 6.2831853
                       * fract( texelFetch( texState, ivec2( k + 1, 1 ), 0 ).x + stateFrac / ( 60.0 * P ) ); // "now"
        float back = fract( ( marker - a ) / 6.2831853 ); // how far behind the marker, as a share of the cycle
        float on = onsetAgo( back * P );
        col += famLight( fh, 0.25 + 0.15 * fk, 0.4 + 0.4 * on ) * ring * ( 0.08 + 1.3 * on ) * glow;
        col += famLight( fh, 0.5, 0.9 ) * ring * exp( -pow( back * 6.2831853 * R / 0.01, 2.0 ) ) * 0.4; // the marker
    }
    finish( famExpose( col, 1.55, 1.00, 0.00, fh ) );
}
