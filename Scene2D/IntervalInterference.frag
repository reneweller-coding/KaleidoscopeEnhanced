#version 330 core
/*****************************************************************************\
 *                              IntervalInterference.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INTERVAL INTERFERENCE: two wave fields in the ratio of the interval being played -- the two strongest pitch
 *  classes give an interval, its just ratio (3:2 for a fifth, 5:4 for a third, 16:15 for a semitone) sets the
 *  second field's wavelength against the first.
 *
 *  Consonant ratios lock the two into a calm, repeating moire; dissonant ones beat, their interference sliding in
 *  slow swells.  The photo is refracted through the combined waves; when the interval changes, the ratio glides to
 *  the new one.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma     -> the interval (the two strongest pitch classes, smoothed on the state pass; the fields of
 *    the
 *                       old and the new ratio cross-fade)
 *    audioPhase      -> the waves run (integrated)
 *    audioKick       -> the crests flash (light)
 *
 *  Knobs: waveP (the wavelength), refractP (how strongly the photo is refracted), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float waveP;    ///< Wave knob.
uniform float refractP; ///< Refract knob: how strongly the photo is refracted, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 13 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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


/**  The just ratio of an interval.
 *
 * @param i  The interval in semitones (0..11). (in)
 *
 * @return
 *   The ratio.
 **/
float justRatio( int i )
{
    if ( i == 0 )
        return 1.0;
    if ( i == 1 )
        return 16.0 / 15.0;
    if ( i == 2 )
        return 9.0 / 8.0;
    if ( i == 3 )
        return 6.0 / 5.0;
    if ( i == 4 )
        return 5.0 / 4.0;
    if ( i == 5 )
        return 4.0 / 3.0;
    if ( i == 6 )
        return 45.0 / 32.0;
    if ( i == 7 )
        return 3.0 / 2.0;
    if ( i == 8 )
        return 8.0 / 5.0;
    if ( i == 9 )
        return 5.0 / 3.0;
    if ( i == 10 )
        return 9.0 / 5.0;
    return 15.0 / 8.0;
}

/**  The state pass: texels 0..11 smooth the chroma; texel 12 holds the ratio shown (r), the ratio it fades to (g) and
 * how far the fade has come (b).
 *
 * @return
 *   The smoothed chroma (r) or the ratios and the fade (r, g, b).
 *
 * A new interval waits until the last fade is done.
 **/
vec4 stateStep()
{
    int  i = int( gl_FragCoord.x );
    vec4 c = texelFetch( texState, ivec2( i, 0 ), 0 );
    if ( i < 12 )
    {
        float v = clamp( audioChroma[i], 0.0, 1.0 );
        return vec4( stateFrame < 0.5 ? v : mix( c.r, v, 0.03 ), 0.0, 0.0, 1.0 );
    }
    float b1 = -1.0, b2 = -1.0;
    int   i1 = 0, i2 = 7;
    for ( int k = 0; k < 12; ++k )
    {
        float v = texelFetch( texState, ivec2( k, 0 ), 0 ).r;
        if ( v > b1 )
        {
            b2 = b1;
            i2 = i1;
            b1 = v;
            i1 = k;
        }
        else if ( v > b2 )
        {
            b2 = v;
            i2 = k;
        }
    }
    float target = justRatio( ( i2 - i1 + 12 ) % 12 );
    if ( stateFrame < 0.5 )
        return vec4( target, target, 1.0, 1.0 );
    // (glided until 04.12.2026: the wave number times a gliding ratio rescaled the rings across the whole frame,
    // a radian and more per frame at the edge when the interval changed -- three jumps on the catalogue bench with
    // the event piece)
    if ( c.b >= 1.0 && abs( target - c.g ) > 1e-3 )
        return vec4( c.g, target, 0.0, 1.0 );
    return vec4( c.r, c.g, min( c.b + 1.0 / 90.0, 1.0 ), 1.0 );
}

/**  The interference of the two sources for one ratio.
 *
 * @param p      The point. (in)
 * @param s1     The first source. (in)
 * @param s2     The second source. (in)
 * @param k      The first wave number. (in)
 * @param ratio  The ratio of the second to the first. (in)
 * @param t      The waves' phase. (in)
 *
 * @return
 *   x the amplitude (-1..1), yz its gradient.
 **/
vec3 interference( vec2 p, vec2 s1, vec2 s2, float k, float ratio, float t )
{
    float d1 = length( p - s1 ), d2 = length( p - s2 );
    float w1 = sin( k * d1 - t ), w2 = sin( k * ratio * d2 - t * ratio );
    vec2  g = 0.5
              * ( k * cos( k * d1 - t ) * ( p - s1 ) / max( d1, 1e-3 )
                  + k * ratio * cos( k * ratio * d2 - t * ratio ) * ( p - s2 ) / max( d2, 1e-3 ) );
    return vec3( 0.5 * ( w1 + w2 ), g );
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
    vec4  rs = texelFetch( texState, ivec2( 12, 0 ), 0 );
    float k = 40.0 + 50.0 * clamp( waveP, 0.0, 1.0 );
    float t = 0.15 * audioPhase + 0.6 * sceneTime;
    vec2  s1 = vec2( -0.45 + 0.1 * sin( 0.05 * sceneTime ), 0.08 * cos( 0.04 * sceneTime ) );
    vec2  s2 = vec2( 0.45 + 0.1 * cos( 0.045 * sceneTime ), -0.08 * sin( 0.035 * sceneTime ) );
    vec3  fa = interference( p, s1, s2, k, rs.r, t ), fb = interference( p, s1, s2, k, rs.g, t );
    vec3  f = mix( fa, fb, smoothstep( 0.0, 1.0, clamp( rs.b, 0.0, 1.0 ) ) );
    float A = f.x;
    vec2  g = f.yz;
    float refr = ( 0.0006 + 0.0012 * clamp( refractP, 0.0, 1.0 ) );
    vec2  uv = p * 0.55 + 0.5 + g * refr;
    vec3  photo = imgLod( uv, 0.3 );
    vec3  tone = imgPalette( 0.3 + 0.2 * A + 0.03 * audioPhase );
    vec3  col = mix( photo * tone * 1.6, photo, 0.55 + 0.4 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.8 + 0.3 * A );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.75, 1.0, A ) * 0.25
           * ( 0.7 + 0.28 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
