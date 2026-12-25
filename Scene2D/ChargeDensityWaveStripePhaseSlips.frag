#version 330 core
/*****************************************************************************\
 *                              ChargeDensityWaveStripePhaseSlips.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHARGE DENSITY WAVE STRIPE PHASE SLIPS: charge density waves: a periodic modulation that arranges itself in
 *  dislocations and phase slips at impurities; the picture shows the photo modulated by stripes whose phase jumps
 *  at the impurities and then glides again.
 *
 *  Six wandering dislocations each add a winding of the phase; the stripes fork there, and the photo is lit and
 *  shaded by the stripes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the wave number of the stripes (smoothed)
 *    audioAdvance -> the stripes glide and the dislocations wander (integrated)
 *
 *  Knobs: sizeP (the number of dislocations), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float k = 18.0 + 18.0 * clamp( audioSpread, 0.0, 1.0 );
    float t = 0.02 * audioAdvance + 0.03 * sceneTime;
    float ph = k * ( p.x * 0.9 + p.y * 0.4 ) - 6.2831853 * t * 1.5;
    float nd = 3.0 + 3.0 * clamp( sizeP, 0.0, 1.0 );
    for ( int j = 0; j < 6; ++j )
    {
        float fj = float( j );
        float on = clamp( nd - fj, 0.0, 1.0 );
        vec2  h = hash22( vec2( fj, 17.0 ) );
        vec2  c = vec2( 0.7 * ( h.x - 0.5 ) * 1.78 + 0.12 * sin( t * ( 0.5 + h.y ) * 3.0 + 6.28 * h.x ),
                        0.4 * ( h.y - 0.5 ) * 2.0 + 0.1 * cos( t * ( 0.4 + h.x ) * 3.0 + 6.28 * h.y ) );
        float s = ( h.x > 0.5 ? 1.0 : -1.0 );
        // a slip that is not there yet waits far outside and comes in; half a slip would tear the stripes up to the
        // edge
        c += 30.0 * ( 1.0 - on ) * vec2( cos( 2.4 * fj ), sin( 2.4 * fj ) );
        ph += s * atan( p.y - c.y, p.x - c.x );
    }
    float st = 0.5 + 0.5 * cos( ph );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  col = c * ( 0.35 + 1.0 * smoothstep( 0.1, 0.9, st ) );
    float sd = ( 0.5 + 0.5 * cos( ph + 1.5708 ) ) * 0.5;
    col += vec3( 0.9, 0.95, 1.0 ) * pow( st, 8.0 ) * 0.12;
    finish( col * 1.1 );
}
