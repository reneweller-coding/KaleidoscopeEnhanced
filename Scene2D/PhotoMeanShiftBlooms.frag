#version 330 core
/*****************************************************************************\
 *                              PhotoMeanShiftBlooms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO MEAN SHIFT BLOOMS: mean-shift segmentation in motion -- every point climbs, a few steps, toward the
 *  densest crowd of like colours around it in place and colour together, and takes the colour it arrives at.
 *
 *  The picture gathers into blooms of flat colour that draw together and open again as the reach of the climb
 *  swells and shrinks; the photo drifts beneath, so the blooms keep finding new shapes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the climb's reach: the blooms draw together on loud passages
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: reachP (the base reach), likeP (how alike colours must be to gather), photoP (photo share), hueP.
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

uniform float reachP; ///< Reach knob: the base reach, 0..1.
uniform float likeP;  ///< Like knob: how alike colours must be to gather, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    vec2  drift = 0.04 * vec2( sin( 0.016 * sceneTime + 0.01 * audioAdvance ), cos( 0.012 * sceneTime ) );
    vec2  x = p * 0.5 + 0.5 + drift;
    float hs = ( 0.016 + 0.02 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.5 + 1.1 * clamp( audioSwell, 0.0, 1.0 ) )
               * ( 0.8 + 0.4 * sin( 0.21 * sceneTime ) );
    float hr = 0.08 + 0.25 * clamp( likeP, 0.0, 1.0 );
    vec3  c = imgLod( x, 1.0 );
    for ( int it = 0; it < 5; ++it )
    {
        vec2  sx = vec2( 0.0 );
        vec3  sc = vec3( 0.0 );
        float sw = 0.0;
        for ( int k = 0; k < 8; ++k )
        {
            float a = 0.7853982 * float( k ) + 0.39 * float( it );
            vec2  y = x + hs * vec2( cos( a ), sin( a ) );
            vec3  cy = imgLod( y, 1.8 );
            vec3  d = cy - c;
            float w = exp( -dot( d, d ) / ( hr * hr ) );
            sx += y * w;
            sc += cy * w;
            sw += w;
        }
        sw += 1.0;
        sx += x;
        sc += c; // the point itself
        x = sx / sw;
        c = sc / sw;
    }
    vec3 col = mix( c, imgLod( p * 0.5 + 0.5 + drift, 0.0 ), 0.15 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.07 );
}
