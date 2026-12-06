#version 330 core
/*****************************************************************************\
 *                              ScriabinColourOrgan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCRIABIN COLOUR ORGAN: Scriabin's colour keyboard as large, soft fields of colour: the sounding key and the
 *  chord's notes give the colours after his mapping of keys to colours -- C red, G orange, D yellow, A green, E sky
 *  blue, B blue, F sharp violet blue and so on -- one main colour in wide calm fields at any moment, a second
 *  sliding in at their edges, the fields pushing into one another as the chords change; the photo gives the fields
 *  their texture.
 *
 *  The pitch classes' strengths are smoothed over a second or so in a small field of the scene's own; the main
 *  colour is a soft maximum over them (strengths to the fourth power), the second a broader blend, so a change of
 *  chord glides from colour to colour and never shows all colours at once.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma[12] -> the colours: the strongest pitch classes, after Scriabin's key colours (smoothed)
 *    audioAdvance    -> the fields drift and push into one another (integrated)
 *
 *  Knobs: fieldP (the fields' size), textureP (how much of the photo's texture shows).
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

uniform float fieldP;   ///< Field knob: the fields' size, 0..1.
uniform float textureP; ///< Texture knob: how much of the photo's texture shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 12 1 60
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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The state pass: each pitch class's strength smoothed over a second or so.
 *
 * @return
 *   This pitch class's smoothed strength, 0, 0, 1.
 **/
vec4 stateStep()
{
    int   k = stCell().x;
    float c = clamp( audioChroma[k], 0.0, 1.0 );
    float old = stateFrame < 0.5 ? c : texelFetch( texState, ivec2( k, 0 ), 0 ).r;
    return vec4( mix( old, c, 0.03 ), 0.0, 0.0, 1.0 );
}

/**  Scriabin's colour for a pitch class.
 *
 * @param k  The pitch class, 0 = C .. 11 = B. (in)
 *
 * @return
 *   The colour.
 **/
vec3 scriabin( int k )
{
    if ( k == 0 )
        return vec3( 1.0, 0.08, 0.05 );
    if ( k == 1 )
        return vec3( 0.55, 0.2, 0.9 );
    if ( k == 2 )
        return vec3( 1.0, 0.92, 0.2 );
    if ( k == 3 )
        return vec3( 0.55, 0.6, 0.72 );
    if ( k == 4 )
        return vec3( 0.6, 0.82, 1.0 );
    if ( k == 5 )
        return vec3( 0.6, 0.05, 0.12 );
    if ( k == 6 )
        return vec3( 0.3, 0.38, 1.0 );
    if ( k == 7 )
        return vec3( 1.0, 0.55, 0.2 );
    if ( k == 8 )
        return vec3( 0.6, 0.3, 0.85 );
    if ( k == 9 )
        return vec3( 0.2, 0.8, 0.35 );
    if ( k == 10 )
        return vec3( 0.6, 0.62, 0.7 );
    return vec3( 0.35, 0.5, 1.0 );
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
    float sc = 0.8 + 0.8 * clamp( fieldP, 0.0, 1.0 );
    float tex = 0.3 + 0.5 * clamp( textureP, 0.0, 1.0 );
    float run = 0.02 * sceneTime + 0.08 * audioAdvance;
    vec3  main_c = vec3( 0.0 ), sec_c = vec3( 0.0 );
    float wm = 0.0, ws = 0.0;
    for ( int k = 0; k < 12; ++k )
    {
        float c = texelFetch( texState, ivec2( k, 0 ), 0 ).r;
        float a = pow( c, 4.0 ) + 1e-4, b = c + 1e-4;
        main_c += a * scriabin( k );
        wm += a;
        sec_c += b * scriabin( k );
        ws += b;
    }
    main_c /= wm;
    sec_c /= ws;
    // the fields: a wide main field with the second colour pushing in at its edges
    vec2  w = p / sc + 0.4 * ( vec2( fbm( p * 0.9 + vec2( run, 0.0 ) ), fbm( p * 0.9 + vec2( 4.1, -run ) ) ) - 0.5 );
    float edge = smoothstep( 0.42, 0.62, fbm( w * 1.3 + 0.3 * run ) );
    vec3  field = mix( main_c, sec_c, edge * 0.7 );
    float photo = luma( imgLod( p * 0.5 + 0.5, 3.0 ) );
    vec3  col = field * ( 1.0 - tex + tex * ( 0.4 + 1.2 * photo ) ) * 0.75;
    finish( col );
}
