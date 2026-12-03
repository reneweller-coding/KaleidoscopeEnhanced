#version 330 core
/*****************************************************************************\
 *                              RadarAmbiguityRidgeLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RADAR AMBIGUITY RIDGE LATTICE: the ambiguity function of radar: range against Doppler shows peaks and ridges
 *  that depend on the signal; the picture shows a lattice of ridges in the colours of the photo that bend with the
 *  form of the pulse.
 *
 *  The ambiguity surface of a chirped pulse train: a ridge along range plus chirp times Doppler, repeated at the
 *  pulse repetition interval, with the sinc lobes of the train.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the chirp rate (the pulse form) (smoothed)
 *    audioAdvance -> the lattice drifts (integrated)
 *
 *  Knobs: sizeP (the pulse repetition), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The cardinal sine sin(x)/x.
 *
 * @param x  The argument. (in)
 *
 * @return
 *   The value.
 **/
float sinc( float x )
{
    return abs( x ) < 1e-3 ? 1.0 : sin( x ) / x;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float pri = 0.22 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float beta = 2.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    vec2  q = p + 0.05 * vec2( sin( 0.01 * audioAdvance + 0.02 * sceneTime ), cos( 0.012 * audioAdvance ) );
    float tau = q.x;
    float nu = q.y * 3.5;
    float k = floor( tau / pri + 0.5 );
    float tl = tau - k * pri;
    float T = pri * 0.48;
    float tri = clamp( 1.0 - abs( tl ) / T, 0.0, 1.0 );
    float arg = 3.1415927 * ( nu * 1.6 + beta * tl * 4.0 ) * ( 0.5 + 0.5 * tri );
    float chirp = abs( sinc( arg ) );
    float train = abs( sinc( 3.1415927 * 2.0 * nu * 0.5 + 1e-3 ) );
    float env = exp( -abs( k ) * 0.35 );
    float v = pow( chirp * tri, 1.2 ) * ( 0.35 + 0.65 * train ) * env;
    float ridge = smoothstep( 0.1, 0.8, v );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 col = c * ( 0.14 + 1.6 * ridge ) + vec3( 0.9, 0.95, 1.0 ) * pow( v, 3.0 ) * 0.3
               + imgLod( p * 0.85 + 0.5, 2.5 ) * 0.08;
    finish( col );
}
