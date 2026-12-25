#version 330 core
/*****************************************************************************\
 *                              RocheTidalStretch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROCHE TIDAL STRETCH: the Roche limit: a body that comes too close to a planet is torn into strands; the photo is
 *  stretched along the tidal lines and frays as it comes nearer.
 *
 *  The planet is a dark disc at the side; round it the photo's distance from the planet is stretched by a factor
 *  that grows towards the disc, and fine radial strands mark the tearing.  The approach is periodic with the
 *  phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the approach: nearer and farther over the phrase (periodic)
 *    audioAdvance   -> the direction turns slowly (integrated)
 *
 *  Knobs: sizeP (the size of the planet), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float asp = resolution.x / resolution.y;
    float ang = 0.012 * audioAdvance + 0.01 * sceneTime;
    vec2  pl = 0.38 * asp * 0.5 * vec2( -cos( ang ), -sin( ang ) ) * 1.2;
    float rp = 0.12 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  d = p - pl;
    float r = length( d ) + 1e-4;
    float nearness = 0.5 - 0.5 * cos( 6.2831853 * audioPhrasePos );
    float A = 0.15 + 0.7 * nearness;
    float rs = r + A * rp * 3.0 * exp( -( r - rp ) / ( rp * 1.5 ) ) * smoothstep( rp * 0.9, rp * 1.2, r );
    vec2  uvp = pl + d / r * rs;
    // (read on circles, so the strands close round the planet)
    float strand = valueNoise2( d / r * ( 45.0 + 3.0 * r ) ) * 0.6 + valueNoise2( d / r * ( 110.0 + 6.0 * r ) ) * 0.4;
    vec3  c = imgLod( uvp * 0.85 + 0.5, 0.6 + 2.0 * nearness * exp( -( r - rp ) * 5.0 ) );
    float frayed = smoothstep( 0.35, 0.65, strand );
    float tear = nearness * exp( -( r - rp ) / ( rp * 2.0 ) );
    c *= mix( 1.0, 0.45 + 0.9 * frayed, clamp( tear * 1.4, 0.0, 1.0 ) );
    float disc = 1.0 - smoothstep( rp * 0.97, rp * 1.0, r );
    float limb = exp( -pow( ( r - rp ) / ( rp * 0.12 ), 2.0 ) ) * 0.35;
    vec3  col = c * ( 1.0 - disc ) + vec3( 0.01, 0.01, 0.02 ) * disc + vec3( 1.0, 0.8, 0.5 ) * limb;
    finish( col * 1.1 );
}
