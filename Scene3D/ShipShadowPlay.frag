#version 330 core
/*****************************************************************************\
 *                              ShipShadowPlay.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for ShipShadowPlay: the wall (sky shell's back face) is lit by the two coloured lamps; the ship
 *  itself is a dim silhouette; the two projected copies are flat shadows in the complementary colour of the lamp
 *  that casts them (where a red lamp's shadow falls, only the blue lamp lights the wall), overlapping to dark.
 *
 *  Audio Reactivity: audioKick brightens lamp A, audioSnare lamp B (light);
 *                    audioSwell warms both; audioLevel is the wall level.
 *
 *  @author René Weller
 */
out vec4               fragColor;             ///< The pixel's colour (output).
uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;     ///< Snare envelope, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vKind;   ///< Element kind (from the vertex stage).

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

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    // Lamps: mostly steady (a whole wall flickering on every hit is a strobe),
    // a quarter of their light follows the instruments.
    vec3 lamp_a = ( imgPalette( hue * 0.159 + 0.05 ) * 1.6 + 0.3 ) * ( 0.85 + 0.25 * audioKick )
                  * ( 0.8 + 0.3 * audioSwell );
    vec3 lamp_b = ( imgPalette( hue * 0.159 + 0.55 ) * 1.6 + 0.3 ) * ( 0.85 + 0.25 * audioSnare )
                  * ( 0.8 + 0.3 * audioSwell );

    if ( vBg > 0.5 )
    {
        // The wall: the shell's far face, lit by both lamps (a wide soft
        // pool each), the photo faint as its plaster; everything else dark.
        vec3  d = normalize( vPos );
        float wall = smoothstep( 0.55, 0.8, d.z );
        vec2  uv = d.xy / max( d.z, 0.3 ) * 0.5 + 0.5;
        vec3  plaster = img( clamp( uv, 0.0, 1.0 ) ) * 0.3 + 0.45;
        float pool_a = exp( -dot( d.xy - vec2( -0.2, 0.1 ), d.xy - vec2( -0.2, 0.1 ) ) * 2.5 );
        float pool_b = exp( -dot( d.xy - vec2( 0.2, 0.08 ), d.xy - vec2( 0.2, 0.08 ) ) * 2.5 );
        vec3  col = plaster * ( lamp_a * pool_a + lamp_b * pool_b ) * 0.9 * wall * ( 0.8 + 0.4 * audioLevel );
        col += imgPalette( hue * 0.159 + 0.6 ) * 0.015;
        fragColor = vec4( col, 1.0 );
        return;
    }

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    vec3 col;
    if ( vKind < 0.5 )
    {
        // The ship: nearly a silhouette, a little rim from each lamp.
        vec3  n = normalize( vNormal );
        vec3  view_dir = normalize( -vPos );
        float fres = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 3.0 );
        col = base.rgb * 0.12 + ( lamp_a + lamp_b ) * fres * 0.45;
    }
    else
    {
        // A shadow: where lamp k is blocked, the wall keeps only the OTHER
        // lamp's light -- a coloured shadow, dark where both overlap.
        vec3 other = ( vKind < 1.5 ) ? lamp_b : lamp_a;
        // Coloured shadow: the wall under it keeps only the other lamp.
        vec3 plaster = vec3( 0.6 );
        col = plaster * other * 0.9 * ( 0.8 + 0.4 * audioLevel );
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
