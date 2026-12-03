#version 330 core
/*****************************************************************************\
 *                              CavityModeMosaicHotSpots.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAVITY MODE MOSAIC HOT SPOTS: cavity modes: in a hollow space standing waves with hot spots arise; the picture
 *  shows the photo whose brightness wanders with the distribution of modes, with several modes superposed.
 *
 *  Four modes of a rectangular cavity (sines of integer multiples) are added with slowly turning phases, so the hot
 *  spots move; the choice of modes glides with the key.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the choice of modes glides (integrated)
 *    audioAdvance     -> the phases turn (integrated)
 *
 *  Knobs: sizeP (the mode numbers), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    vec2  q = vec2( p.x / asp + 0.5, p.y + 0.5 );
    float base = 2.0 + 4.0 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.03 * audioHarmAdvance + 0.01 * sceneTime;
    float t = 0.03 * audioAdvance + 0.06 * sceneTime;
    float psi = 0.0;
    for ( int m = 0; m < 4; ++m )
    {
        float fm = float( m );
        // the mode numbers glide: each sine is blended between the two whole modes round its place (a floor()
        // switched the whole pattern in a frame -- the jump screening of 02.12.2026)
        float ax = 2.0 * sin( ph + 1.7 * fm ) + 2.0, ay = 2.0 * cos( ph * 1.3 + 2.3 * fm ) + 2.0;
        float mx = base + floor( ax ) + fm, my = base * 0.8 + floor( ay );
        float fx = smoothstep( 0.0, 1.0, fract( ax ) ), fy = smoothstep( 0.0, 1.0, fract( ay ) );
        float sx = mix( sin( 3.1415927 * mx * q.x ), sin( 3.1415927 * ( mx + 1.0 ) * q.x ), fx );
        float sy = mix( sin( 3.1415927 * my * q.y ), sin( 3.1415927 * ( my + 1.0 ) * q.y ), fy );
        float wgt = 0.5 + 0.5 * sin( ph * 2.0 + 1.1 * fm );
        psi += wgt * sx * sy * cos( t * ( 1.0 + 0.5 * fm ) + fm );
    }
    float I = psi * psi;
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    float hot = smoothstep( 0.05, 1.2, I );
    vec3  col = c * ( 0.15 + 1.5 * hot ) + vec3( 1.0, 0.85, 0.6 ) * pow( hot, 4.0 ) * 0.2;
    float wall = smoothstep( 0.0, 0.01, min( min( q.x, 1.0 - q.x ), min( q.y, 1.0 - q.y ) ) );
    finish( col * ( 0.6 + 0.4 * wall ) );
}
