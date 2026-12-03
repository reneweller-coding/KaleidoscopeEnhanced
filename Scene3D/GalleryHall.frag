#version 330 core
/*****************************************************************************\
 *                              GalleryHall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a gallery wall of gold-framed photo crops (vKind < 0.5) under warm spotlighting, plus soft white ceiling
 *  light-strip bars (vKind >= 0.5); each frame samples a per-instance seeded crop (vSeed) of the current slideshow
 *  photo.
 *
 *  audioChromaHue rotates the gold frame's hue slightly, and audioDrop
 *  punches the whole scene brighter on a musical drop. audioLevel and
 *  audioKick were added specifically to this fragment stage because the
 *  vertex-side coupling barely moved any pixels (measured near-zero
 *  reactivity), so here they directly scale the final brightness alongside
 *  the per-instance vLight term.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// Frag-side music pulse (added by the deaf-scene pass: reactivity
// measured ~0 -- the vert-side coupling barely moved any pixels).
uniform float audioLevel; ///< Overall loudness, 0..1.
uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
// GalleryHall.frag — gold-framed image crops under warm gallery light;
// ceiling strips are soft white bars.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.

in vec2  vUV;    ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec4  vSeed;  ///< Per-instance random seed (from the vertex stage).
in float vLight; ///< Light (from the vertex stage).
in float vKind;  ///< Element kind (from the vertex stage).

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
    vec3 col;
    if ( vKind < 0.5 )
    {
        // Seeded crop of the image inside a gold frame.
        vec2 crop = vSeed.xy * 0.5;
        col = img( crop + vUV * 0.5 );

        vec2  b = min( vUV, 1.0 - vUV );
        float frame = 1.0 - smoothstep( 0.045, 0.09, min( b.x, b.y ) );
        vec3  gold = hueRot( vec3( 0.85, 0.62, 0.22 ),
                             audioChromaHue * 0.3 )
                     * 0.9;
        col = mix( col, gold, frame );

        // Warm spotlight falls from above.
        col *= vLight * mix( 1.15, 0.75, vUV.y ) * vec3( 1.06, 1.0, 0.9 );
    }
    else
    {
        // Ceiling light strip: soft-edged white bar.
        vec2  b = min( vUV, 1.0 - vUV );
        float body = smoothstep( 0.0, 0.25, min( b.x, b.y ) );
        col = vec3( 1.0, 0.97, 0.9 ) * body * vLight;
    }

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.28 * audioDrop;
    fragColor = vec4( col * 1.8 * ( 0.85 + 0.30 * audioLevel + 0.35 * audioKick ), 1.0 );
}
