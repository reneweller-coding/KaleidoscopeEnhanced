#version 330 core
/*****************************************************************************\
 *                              PrecessionStarRosette.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRECESSION STAR ROSETTE: precession: the celestial pole circles the pole of the ecliptic in 26,000 years, and
 *  the stars draw rosettes; the picture shows concentric circles of photo stars whose centres wander.
 *
 *  Eighteen circles of stars have centres that move on small circles of their own, the stars run round their
 *  circles at their own speed, and every star takes its colour from the photo where it stands.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the centres wander round the pole: a chord change carries them on (integrated)
 *    sceneAdvance     -> the stars run round: the music carries most of the run (integrated)
 *    audioKick        -> the stars flare (light only)
 *
 *  Knobs: sizeP (the size of the stars), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.12 + vec3( 0.005, 0.008, 0.02 );
    float t = 0.3 * audioHarmAdvance + 0.012 * sceneTime;
    float run = 0.012 * sceneTime + 0.4 * sceneAdvance;
    float kick = clamp( audioKick, 0.0, 1.0 );
    float sr = 0.008 + 0.01 * clamp( sizeP, 0.0, 1.0 );
    for ( int k = 0; k < 18; ++k )
    {
        float fk = float( k );
        float R = 0.05 + 0.032 * fk;
        vec2  cen = 0.06 * ( 0.3 + 0.07 * fk )
                    * vec2( cos( t * ( 1.0 + 0.05 * fk ) + 0.6 * fk ), sin( t * ( 1.0 + 0.05 * fk ) + 0.6 * fk ) );
        vec2  d = p - cen;
        float r = length( d );
        float ring = abs( r - R );
        if ( ring > 0.03 )
            continue;
        float n = floor( R * 160.0 );
        float a = atan( d.y, d.x ) - run * ( 0.6 + 0.4 * hash11( fk ) ) * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 );
        float u = a / 6.2831853 * n;
        float kk = floor( u + 0.5 );
        float ac = kk / n * 6.2831853 + run * ( 0.6 + 0.4 * hash11( fk ) ) * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 );
        vec2  sp = cen + R * vec2( cos( ac ), sin( ac ) );
        float ds = length( p - sp );
        float tw = ( 0.7 + 0.3 * sin( 2.0 * sceneTime + kk * 3.0 ) ) * ( 1.0 + 0.6 * kick );
        vec3  c = imgLod( sp * 0.85 + 0.5, 1.0 );
        c = mix( vec3( luma( c ) ), c, 1.5 ) * 1.6 + 0.2;
        col += c * exp( -ds * ds / ( sr * sr ) ) * tw * 1.2;
    }
    finish( col );
}
