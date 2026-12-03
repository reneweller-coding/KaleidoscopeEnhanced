#version 330 core
/*****************************************************************************\
 *                              GeothermalFumaroleMineralSpires.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOTHERMAL FUMAROLE MINERAL SPIRES: Deep-sea hydrothermal vent chimneys and volcanic solfatara mineral towers.
 *
 *  Sulfide mineral precipitations, superheated black smoker hydrothermal venting, mineral crust crystalline sheen,
 *  and geothermal photo texturing.  A whole FIELD of chimneys marching away from the camera (see the .vert),
 *  standing against a far curtain of mineral steam.
 *
 *    audioAdvance -> drives hydrothermal fluid convective ascent & gas plume eruption
 *    audioKick    -> flashes superheated hydrothermal steam cavitation bursts
 *    audioSwell   -> widens mineral chimney spire girth & sulfide precipitate density,
 *                    and breathes the far steam curtain
 *    audioCentroid-> shifts mineral sulfide (chalcopyrite/pyrite/sulfur) color spectra
 *
 *  Per-activation variety:
 *    spireScaleP float hydrothermal chimney spire diameter    (0.8..2.2)
 *    ventGlowP   float superheated hydrothermal vent luminance (0.8..2.5)
 *    specularP   float mineral crystal facet sheen gain        (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vCol;      ///< Colour (from the vertex stage).
in float vVentGlow; ///< Vent glow (from the vertex stage).
in float vBack;     ///< Back (from the vertex stage).
in float vFog;      ///< Fog (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float ventGlowP; ///< Vent glow knob: superheated hydrothermal vent luminance (0.8..2.5).
uniform float specularP; ///< Specular knob, 0..1.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 photo = img( vUV );

    // ---- FAR STEAM CURTAIN -------------------------------------------
    // Flat, unlit, deliberately dim: it only lifts the sky off pure black
    // and gives the receding chimneys an atmosphere to fade into.
    if ( vBack > 0.5 )
    {
        float pg = dot( photo, vec3( 0.3333 ) );
        vec3  bg = vCol * ( 0.72 + 0.55 * pg );
        bg += vCol * audioKick * 0.25;
        // Ceiling raised from 0.55: this curtain is the only layer covering the
        // whole frame, and it was sitting under the level at which a tile counts
        // as carrying content at all.
        fragColor = vec4( clamp( bg, 0.0, 0.68 ), 1.0 );
        return;
    }

    vec3  light_dir = normalize( vec3( 0.4, 0.6, 0.7 ) );
    float diff = max( 0.0, dot( vNormal, light_dir ) );
    float spec = pow( max( 0.0, dot( reflect( -light_dir, vNormal ), vec3( 0.0, 0.0, 1.0 ) ) ), 24.0 )
                 * ( specularP > 0.01 ? specularP : 1.2 );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.42 + 0.62 * diff );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vec3( 0.95, 0.95, 1.0 ) * min( spec * ( 1.0 + 0.8 * audioKick ), 1.4 );
    col += vec3( 1.0, 0.6, 0.1 ) * min( vVentGlow * ( ventGlowP > 0.01 ? ventGlowP : 1.3 ) * 2.2, 2.6 );
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Distance haze: the far rows sink into the same mineral steam the
    // curtain is made of, so the field reads as depth instead of as small
    // dark cut-outs on black.
    vec3 haze_col = vec3( 0.20, 0.145, 0.095 ) * ( 0.85 + 0.35 * audioSwell );
    col = mix( col, haze_col, vFog * 0.72 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    col /= 1.0 + 0.45 * max( col.r, max( col.g, col.b ) ); // sulphur terraces clipped flat yellow
    float gf_lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( gf_lum ), col, 0.80 );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
