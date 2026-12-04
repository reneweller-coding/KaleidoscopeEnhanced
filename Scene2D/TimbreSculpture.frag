#version 330 core
/*****************************************************************************\
 *                              TimbreSculpture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TIMBRE SCULPTURE: the sound's colour as a shape -- a surface whose ripples are the spectrum: every one of
 *  thirty-two bands raises a wave train of its own wavelength and direction, the low bands long swells, the high
 *  bands fine ripples, each as high as its band is loud (smoothed on the state pass).
 *
 *  So a mellow sound makes broad gentle dunes, a bright one a crisp fine-grained skin, a noisy one a turbulent sea;
 *  the surface tiles without end and drifts, and the photo lies on it, lit by its slopes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpectrum   -> each band's wave train (32, smoothed on the state pass)
 *    audioAdvance    -> the surface drifts and its waves travel (integrated)
 *
 *  Knobs: reliefP (how high the waves stand), detailP (how fine the high bands are), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;        ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.

uniform float reliefP; ///< Relief knob, 0..1.
uniform float detailP; ///< Detail knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 32 1 60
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


/**  The state pass: each band smoothed over about half a second.
 *
 * @return
 *   The smoothed band, 0, 0, 1.
 **/
vec4 stateStep()
{
    int   i = int( gl_FragCoord.x );
    float v = clamp( audioSpectrum[i], 0.0, 1.5 );
    if ( stateFrame < 0.5 )
        return vec4( v, 0.0, 0.0, 1.0 );
    return vec4( mix( texelFetch( texState, ivec2( i, 0 ), 0 ).r, v, 0.04 ), 0.0, 0.0, 1.0 );
}

/**  The surface's height and slope: thirty-two wave trains, one per band.
 *
 * @param x     The point. (in)
 * @param tw    The waves' travel. (in)
 * @param fine  How fine the high bands are. (in)
 *
 * @return
 *   The height (x) and its gradient (yz).
 **/
vec3 surface( vec2 x, float tw, float fine )
{
    vec3 hg = vec3( 0.0 );
    for ( int i = 0; i < 32; ++i )
    {
        float fi = float( i );
        float amp = texelFetch( texState, ivec2( i, 0 ), 0 ).r / ( 1.0 + 0.12 * fi );
        float k = 4.0 * pow( 1.0 + 0.12 * fine, fi ) + 2.0 * fi; // the wave number grows with the band
        float a = 2.399963 * fi;                                 // golden-angle directions
        vec2  dir = vec2( cos( a ), sin( a ) );
        float ph = k * dot( x, dir ) - tw * ( 1.0 + 0.1 * fi ) + 1.7 * fi;
        hg += amp * vec3( sin( ph ) / k * 4.0, cos( ph ) * dir * 4.0 );
    }
    return hg;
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
    float relief = 0.6 + 1.2 * clamp( reliefP, 0.0, 1.0 );
    float fine = 0.5 + 1.0 * clamp( detailP, 0.0, 1.0 );
    float tw = 0.4 * sceneTime + 1.5 * audioAdvance;
    vec2  x = p + vec2( 0.02 * sceneTime + 0.05 * audioAdvance, 0.01 * sceneTime );
    vec3  s = surface( x, tw, fine );
    vec2  g = s.yz * relief * 0.22;
    vec3  n = normalize( vec3( -g, 1.0 ) );
    float la = 0.03 * sceneTime;
    vec3  l = normalize( vec3( cos( la ), sin( la ), 0.8 ) );
    float diff = 0.15 + 1.1 * max( dot( n, l ), 0.0 );
    float spec = pow( max( dot( reflect( -l, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 30.0 );
    vec3  photo = imgLod( x * 0.5 + 0.5 + g * 0.06, 0.4 );
    vec3  tone = imgPalette( 0.4 + s.x * 0.1 + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.3, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * diff + spec * 0.35;
    finish( col );
}
