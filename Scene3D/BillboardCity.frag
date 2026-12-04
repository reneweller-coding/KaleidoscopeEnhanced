#version 330 core
/*****************************************************************************\
 *                              BillboardCity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades one animated billboard screen in a night-city block: a kaleido-mirrored, slowly sliding crop of the
 *  slideshow photo behind a neon border, each screen carrying its own flicker and per-vertex spectrum band.
 *
 *  audioChromaHue rotates the neon border's hue; audioDrop punches a burst of
 *  extra brightness into every screen on a drop. The per-board brightness
 *  (vBand) and fade-in/out (vFade) are already audio- and lifetime-modulated
 *  per vertex by the companion vertex shader; time drives both the crop's
 *  slow slide and each screen's individual flicker rate.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// BillboardCity.frag — each screen: kaleido-mirrored crop of the image,
// neon border, brightness driven by the board's own spectrum band.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.

in vec2  vUV;   ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec4  vSeed; ///< Per-instance random seed (from the vertex stage).
in float vBand; ///< Band (from the vertex stage).
in float vFade; ///< Fade (from the vertex stage).

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Kaleido-mirrored crop: the screen content subtly slides with time.
    vec2 uv = vSeed.xy * 0.5
              + abs( fract( vUV * ( 1.0 + vSeed.z )
                            + vec2( time * 0.02, 0.0 ) )
                         * 2.0
                     - 1.0 )
                    * 0.5;
    vec3 col = img( uv );

    // The board's spectrum band lights the screen; some boards flicker.
    // (a slow shimmer since 04.12.2026: at 20 to 60 radians a second the boards flickered at three to ten hertz, which
    // thirty frames a second only alias; the band from 0.7 of the light, not 0.45)
    float flicker = 0.95 + 0.05 * sin( time * ( 1.5 + vSeed.w * 3.0 ) );
    col *= ( 0.7 + 0.7 * vBand ) * flicker;

    // Neon border in the board's own hue.
    vec2  b = min( vUV, 1.0 - vUV );
    float border = 1.0 - smoothstep( 0.02, 0.06, min( b.x, b.y ) );
    col = mix( col, hueRot( vec3( 1.0, 0.3, 0.8 ), vSeed.w * 4.0 + audioChromaHue ), border );

    col *= vFade * ( 1.0 + 0.4 * audioDrop ); // (the drop at 40 %: every screen at once)
    fragColor = vec4( col * 1.25, 1.0 );
}
