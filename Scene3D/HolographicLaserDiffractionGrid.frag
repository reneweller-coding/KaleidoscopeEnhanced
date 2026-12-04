#version 330 core
/*****************************************************************************\
 *                              HolographicLaserDiffractionGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a holographic diffraction-grating surface: a sine-wave interference grating in UV space picks out bright
 *  fringe lines, blended with the current slideshow photo, plus a sharp specular "laser" glint from a fixed light
 *  direction.
 *
 *  This fragment shader declares no audio uniforms directly; its base color
 *  and fringe tint (vCol) are computed per-vertex by the companion vertex
 *  shader, so any audio reactivity arrives already baked into that
 *  per-vertex color.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec4  vCol;      ///< Colour (from the vertex stage).
in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vWorldPos; ///< World position (from the vertex stage).
in float vMotion;   ///< How far the card moves in a frame of 1/30 s, in card widths (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // The photo no finer than the card moves in a frame of the screen (1/60 s, half of vMotion; since 04.12.2026): the
    // mip the pixel needs, or the one whose texel is as wide as that path, whichever is coarser.
    vec2  ts = vec2( textureSize( tex0, 0 ) );
    float lod_px = log2( max( max( fwidth( vUV.x ) * ts.x, fwidth( vUV.y ) * ts.y ), 1.0 ) );
    float lod_mv = log2( max( 0.5 * vMotion * ts.x, 1.0 ) );
    float lod = max( lod_px, lod_mv );
    vec3  photo = ( interpolation * textureLod( tex0, vUV, lod )
                    + ( 1.0 - interpolation ) * textureLod( tex1, vUV, lod ) )
                      .rgb;

    // Holographic diffraction grating line pattern
    vec2  p = vUV * 25.0;
    float grating = sin( p.x ) * sin( p.y );
    float fringe = smoothstep( 0.6, 0.95, abs( grating ) );
    // (faded to its mean where its dots shrink under three pixels since 04.12.2026: on the far cards, a few pixels
    // wide, eight by eight dots per card aliased into a different speckle every frame -- shimmer 1.02-1.03 on the
    // catalogue bench with the event piece; and where the card carries them more than an eighth of their period in a
    // frame, later the same day: on the near rings they slid 0.7 of it)
    float fw = max( max( fwidth( p.x ), fwidth( p.y ) ), 1e-4 );
    float slide = vMotion * 25.0;
    fringe = mix( 0.15, fringe,
                  ( 1.0 - smoothstep( 3.14159 / 6.0, 3.14159 / 3.0, fw ) )
                      * ( 1.0 - smoothstep( 3.14159 / 4.0, 3.14159 / 2.0, slide ) ) );

    // Specular laser glint
    vec3  n = normalize( vNormal );
    vec3  light_dir = normalize( vec3( 0.3, 0.8, -0.5 ) );
    vec3  view_dir = normalize( -vWorldPos );
    float spec = pow( max( dot( view_dir, reflect( -light_dir, n ) ), 0.0 ), 32.0 );

    vec3 col = mix( vCol.rgb * 0.45, photo * 1.4, 0.65 );
    col += fringe * vCol.rgb * 1.6;
    col += spec * vec3( 1.0, 1.0, 1.0 );
    col *= vCol.a; // the card's fade toward the lens (see the vertex stage)

    fragColor = vec4( col, 1.0 );
}
