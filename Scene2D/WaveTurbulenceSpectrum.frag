#version 330 core
/*****************************************************************************\
 *                              WaveTurbulenceSpectrum.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVE TURBULENCE SPECTRUM: capillary wave turbulence -- a water surface covered with ripples of every size at
 *  once, each scale running at its own speed (omega ~ k^(3/2)).
 *
 *  The music's spectrum is the ripples' spectrum: every band of the analyser drives one octave of wavelengths, bass
 *  the long swells, treble the fine shivers.  The surface refracts the photo beneath it and glints where the
 *  ripples peak.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpectrum   -> each band's level is the height of one octave of ripples (structure: the texture follows
 *    the
 *                       timbre)
 *    audioKick       -> the glints flash (light)
 *
 *  Knobs: depthP (how strongly the water refracts), fineP (the finest ripples' scale), glintP (the glints' share),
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

uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;        ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.

uniform float depthP; ///< Depth knob, 0..1.
uniform float fineP;  ///< Fine knob: the finest ripples' scale, 0..1.
uniform float glintP; ///< Glint knob: the glints' share, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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

/**  The surface's height: eight octaves of ripples, each a few waves in fixed random directions, scaled by the
 * spectrum band that drives it (smoothed over neighbouring bands).
 *
 * @param x  The point. (in)
 *
 * @return
 *   The height.
 **/
float surface( vec2 x )
{
    float h = 0.0;
    float k0 = 8.0 + 8.0 * clamp( fineP, 0.0, 1.0 );
    for ( int o = 0; o < 8; ++o )
    {
        float fo = float( o );
        int   b = o * 4;
        float lvl = 0.25 * ( audioSpectrum[b] + audioSpectrum[b + 1] + audioSpectrum[b + 2] + audioSpectrum[b + 3] );
        float amp = ( 0.15 + 1.4 * clamp( lvl, 0.0, 1.0 ) ) * pow( 0.62, fo );
        float k = k0 * exp2( fo * 0.75 );
        float om = 0.6 * pow( k / k0, 1.5 );
        for ( int j = 0; j < 3; ++j )
        {
            float a = 6.2831853 * hash11( fo * 7.3 + float( j ) * 1.9 );
            h += amp
                 * sin( k * dot( x, vec2( cos( a ), sin( a ) ) ) - om * sceneTime
                        + 6.2831853 * hash11( fo + float( j ) * 3.1 ) );
        }
    }
    return h;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = surface( p );
    vec2  g = vec2( dFdx( h ), dFdy( h ) ) * resolution.y;
    vec2  uv = p * 0.75 + 0.5 + g * ( 0.0015 + 0.004 * clamp( depthP, 0.0, 1.0 ) );
    vec3  photo = imgLod( uv, 0.3 );
    vec3  n = normalize( vec3( -g * 0.02, 1.0 ) );
    float spec = pow( max( dot( reflect( -normalize( vec3( 0.4, 0.5, 1.0 ) ), n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ),
                      16.0 );
    vec3  tone = imgPalette( 0.5 + 0.1 * h + 0.03 * audioPhase );
    vec3  col = photo * ( 0.85 + 0.15 * h )
                + mix( tone, vec3( 1.0 ), 0.7 ) * spec * ( 0.2 + 0.8 * clamp( glintP, 0.0, 1.0 ) )
                      * ( 0.6 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
