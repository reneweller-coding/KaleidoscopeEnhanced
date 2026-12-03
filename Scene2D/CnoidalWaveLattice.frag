#version 330 core
/*****************************************************************************\
 *                              CnoidalWaveLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CNOIDAL WAVE LATTICE: two trains of cnoidal waves -- the sharp-crested, flat-troughed waves of shallow water --
 *  crossing at an angle, so their crests build a field of diamonds whose corners peak: the rhombic wave pattern of
 *  a tidal flat.
 *
 *  The angle opens and closes slowly; the water refracts the photo, the crests catch the light.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the crossing angle opens with the swell (slowly)
 *    audioBass       -> the wave height
 *    audioAdvance    -> the trains travel (integrated)
 *    audioKick       -> the peaks flash (light)
 *
 *  Knobs: waveP (the wavelength), sharpP (how sharp the crests are), depthP (how strongly the water refracts),
 *  hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float waveP;  ///< Wave knob.
uniform float sharpP; ///< Sharp knob: how sharp the crests are, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A cnoidal-like profile: flat troughs, sharp crests (a raised power of the cosine).
 *
 * @param s  The phase. (in)
 * @param k  The sharpness exponent. (in)
 *
 * @return
 *   The height, 0..1.
 **/
float cnoidal( float s, float k )
{
    return pow( 0.5 + 0.5 * cos( s ), k );
}

/**  The crossed wave trains' height.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The height.
 **/
float trains( vec2 x )
{
    float hang = 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) + 0.1 * sin( 0.02 * sceneTime );
    vec2  d1 = vec2( cos( hang ), sin( hang ) ), d2 = vec2( cos( hang ), -sin( hang ) );
    float k = 6.2831853 / ( 0.06 + 0.08 * clamp( waveP, 0.0, 1.0 ) );
    float sh = 2.0 + 10.0 * clamp( sharpP, 0.0, 1.0 );
    float t = 0.4 * sceneTime + 0.05 * audioAdvance;
    float amp = 0.5 + 0.8 * clamp( audioBassSlow, 0.0, 1.0 );
    return amp * ( cnoidal( k * dot( x, d1 ) - t, sh ) + cnoidal( k * dot( x, d2 ) - t * 1.07, sh ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = trains( p );
    float e = 0.002;
    vec2  g = vec2( trains( p + vec2( e, 0.0 ) ) - h, trains( p + vec2( 0.0, e ) ) - h ) / e;
    vec2  uv = p * 0.75 + 0.5 + g * ( 0.0005 + 0.002 * clamp( depthP, 0.0, 1.0 ) );
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( 0.45 + 0.15 * h + 0.03 * audioPhase );
    vec3  n = normalize( vec3( -g * 0.01, 1.0 ) );
    float spec = pow( max( dot( reflect( -normalize( vec3( -0.3, 0.6, 1.0 ) ), n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ),
                      24.0 );
    vec3  col = photo * ( 0.7 + 0.25 * h )
                + mix( tone, vec3( 1.0 ), 0.6 )
                      * ( spec * 0.4 + smoothstep( 1.4, 2.2, h ) * 0.35 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) ) );
    finish( col );
}
