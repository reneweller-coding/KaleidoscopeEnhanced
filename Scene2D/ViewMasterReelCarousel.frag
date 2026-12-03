#version 330 core
/*****************************************************************************\
 *                              ViewMasterReelCarousel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VIEW MASTER REEL CAROUSEL: the picture disc of a stereo viewer: seven image pairs in a ring, each made of two
 *  slightly shifted views, so the photo appears as a wreath of pairs with a little parallax that slides through an
 *  eyepiece and fuses in the beat of the turn.
 *
 *  The wreath turns slowly, and the pair at the front is the biggest.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the wreath turns (integrated)
 *    audioSwell   -> the strength of the parallax between the two views
 *
 *  Knobs: sizeP (the size of the pairs), hueP.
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
    float rot = 0.04 * audioAdvance + 0.03 * sceneTime;
    float R0 = 0.3;
    float sz = 0.11 + 0.07 * clamp( sizeP, 0.0, 1.0 );
    float par = 0.015 + 0.03 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.5 + 0.5, 3.5 ) * 0.18;
    for ( int k = 0; k < 7; ++k )
    {
        float ak = rot + 6.2831853 * float( k ) / 7.0;
        vec2  cen = R0 * vec2( cos( ak ), sin( ak ) ) * vec2( 1.55, 1.0 );
        float depth = 0.5 + 0.5 * sin( ak - 1.5708 );
        float s = sz * ( 0.75 + 0.5 * depth );
        for ( int e = 0; e < 2; ++e )
        {
            float side = float( e ) - 0.5;
            vec2  c2 = cen + vec2( side * 2.1 * s, 0.0 );
            vec2  d = ( p - c2 ) / s;
            if ( abs( d.x ) < 1.0 && abs( d.y ) < 1.0 )
            {
                vec2  uv = d * 0.5 * 0.55 + 0.5 + vec2( side * par * 2.0, 0.0 )
                           + 0.05 * vec2( cos( float( k ) * 2.0 ), sin( float( k ) * 2.0 ) );
                vec3  c = imgLod( uv, 0.5 );
                float vig = 1.0 - 0.45 * dot( d, d ) * 0.5;
                float fr = smoothstep( 0.0, 0.08, 1.0 - max( abs( d.x ), abs( d.y ) ) );
                col = mix( col, c * vig * ( 0.7 + 0.5 * depth ), fr );
            }
        }
    }
    finish( col * 1.25 );
}
