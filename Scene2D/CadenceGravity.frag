#version 330 core
/*****************************************************************************\
 *                              CadenceGravity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CADENCE GRAVITY: a field of gravity whose wells are the steps of the key -- the tonic's well in the middle, the
 *  deepest, the other six steps round it, the fifth and the fourth deeper than the rest.
 *
 *  The music's tension (how far the sounding chord stands from the tonic triad) tilts the field toward the tonic:
 *  under a dominant the photo is drawn hard into the middle, on the resolution it springs back into its own shape.
 *  The key itself is found on the state pass (the chroma held against the twenty-four key profiles), so the wells
 *  glide round with every change of key.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma     -> the key (found on the state pass) and the tension of the chord
 *    audioPhase      -> the field turns slowly (integrated)
 *    audioKick       -> the wells flash (light)
 *
 *  Knobs: pullP (how hard the tension pulls), wellP (the wells' width), photoP (photo share), hueP.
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

uniform float pullP;  ///< Pull knob: how hard the tension pulls, 0..1.
uniform float wellP;  ///< Well knob: the wells' width, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 2 1 30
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


/**  The Krumhansl-Kessler major (or minor) profile for a step above the tonic.
 *
 * @param s      The step in semitones (0..11). (in)
 * @param minor  True for the minor profile. (in)
 *
 * @return
 *   The weight.
 **/
float kkProfile( int s, bool minor )
{
    if ( !minor )
    {
        if ( s == 0 )
            return 6.35;
        if ( s == 1 )
            return 2.23;
        if ( s == 2 )
            return 3.48;
        if ( s == 3 )
            return 2.33;
        if ( s == 4 )
            return 4.38;
        if ( s == 5 )
            return 4.09;
        if ( s == 6 )
            return 2.52;
        if ( s == 7 )
            return 5.19;
        if ( s == 8 )
            return 2.39;
        if ( s == 9 )
            return 3.66;
        if ( s == 10 )
            return 2.29;
        return 2.88;
    }
    if ( s == 0 )
        return 6.33;
    if ( s == 1 )
        return 2.68;
    if ( s == 2 )
        return 3.52;
    if ( s == 3 )
        return 5.38;
    if ( s == 4 )
        return 2.60;
    if ( s == 5 )
        return 3.53;
    if ( s == 6 )
        return 2.54;
    if ( s == 7 )
        return 4.75;
    if ( s == 8 )
        return 3.98;
    if ( s == 9 )
        return 2.69;
    if ( s == 10 )
        return 3.34;
    return 3.17;
}

/**  The state pass: texel 0 holds the key (tonic, minor) found by profile correlation, held unless another key wins
 * clearly; texel 1 the smoothed tension and the wells' angle, gliding the short way round to the key.
 *
 * @return
 *   Texel 0: the tonic (r), minor (g), the score (b); texel 1: the tension (r), the angle (g).
 **/
vec4 stateStep()
{
    int   i = int( gl_FragCoord.x );
    vec4  c = texelFetch( texState, ivec2( i, 0 ), 0 );
    float sum = 0.0;
    for ( int k = 0; k < 12; ++k )
        sum += clamp( audioChroma[k], 0.0, 1.0 );
    if ( i == 0 )
    {
        float best = -1e9, bt = 0.0, bm = 0.0;
        for ( int m = 0; m < 2; ++m )
            for ( int t = 0; t < 12; ++t )
            {
                float sc = 0.0;
                for ( int k = 0; k < 12; ++k )
                    sc += clamp( audioChroma[k], 0.0, 1.0 ) * kkProfile( ( k - t + 12 ) % 12, m == 1 );
                if ( sc > best )
                {
                    best = sc;
                    bt = float( t );
                    bm = float( m );
                }
            }
        if ( stateFrame < 0.5 )
            return vec4( bt, bm, best, 1.0 );
        float held = 0.0;
        for ( int k = 0; k < 12; ++k )
            held += clamp( audioChroma[k], 0.0, 1.0 ) * kkProfile( ( k - int( c.r ) + 12 ) % 12, c.g > 0.5 );
        if ( sum > 0.5 && best > held * 1.08 )
            return vec4( bt, bm, best, 1.0 ); // a clear new key
        return vec4( c.r, c.g, held, 1.0 );
    }
    vec4  key = texelFetch( texState, ivec2( 0, 0 ), 0 );
    int   t = int( key.r );
    int   third = key.g > 0.5 ? 3 : 4;
    float triad = clamp( audioChroma[t], 0.0, 1.0 ) + clamp( audioChroma[( t + third ) % 12], 0.0, 1.0 )
                  + clamp( audioChroma[( t + 7 ) % 12], 0.0, 1.0 );
    float tension = sum > 0.3 ? clamp( 1.0 - triad / max( sum * 0.5, 0.3 ), 0.0, 1.0 ) : 0.0;
    float target = 6.2831853 * key.r / 12.0;
    if ( stateFrame < 0.5 )
        return vec4( tension, target, 0.0, 1.0 );
    float d_a = target - c.g;
    d_a -= 6.2831853 * floor( d_a / 6.2831853 + 0.5 ); // the short way round
    return vec4( mix( c.r, tension, 0.05 ), c.g + 0.04 * d_a, 0.0, 1.0 );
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
    vec4  key = texelFetch( texState, ivec2( 0, 0 ), 0 );
    vec4  tk = texelFetch( texState, ivec2( 1, 0 ), 0 );
    float tension = tk.r;
    float pull = ( 0.8 + 1.2 * clamp( pullP, 0.0, 1.0 ) ) * ( 0.45 + tension );
    float wd = 0.08 + 0.08 * clamp( wellP, 0.0, 1.0 );
    float rot = 0.01 * audioPhase + tk.g;
    // the wells: the tonic in the middle, the other six steps on a ring; depth by stability
    vec2  disp = vec2( 0.0 );
    float glow_w = 0.0;
    for ( int k = 0; k < 7; ++k )
    {
        float fk = float( k );
        vec2  c = k == 0 ? vec2( 0.0 )
                         : 0.3
                               * vec2( cos( rot + 6.2831853 * ( fk - 1.0 ) / 6.0 ),
                                       sin( rot + 6.2831853 * ( fk - 1.0 ) / 6.0 ) );
        float depth = k == 0 ? 1.0 : ( ( k == 4 || k == 5 ) ? 0.6 : 0.35 ); // the tonic, then the fifth and fourth
        vec2  d = p - c;
        float r2 = dot( d, d );
        disp += depth * d * exp( -r2 / ( wd * wd * 4.0 ) ) * ( k == 0 ? 1.0 + tension : 1.0 );
        glow_w += depth * exp( -r2 / ( wd * wd * 0.3 ) );
    }
    vec2 uv = p * 0.55 + 0.5 + disp * pull * 0.5 + 0.02 * vec2( sin( 0.02 * sceneTime ), cos( 0.017 * sceneTime ) );
    vec3 col = imgLod( uv, 0.3 );
    vec3 tone = imgPalette( tk.g / 6.2831853 + 0.03 * audioPhase );
    col = mix( col * tone * 1.6, col, 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
    col *= 0.85 + 0.35 * glow_w; // the wells shine through
    col += mix( tone, vec3( 1.0 ), 0.5 ) * glow_w * 0.12 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
