#version 330 core
/*****************************************************************************\
 *                              MeshKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment stage for MeshKaleidoscope: the twelve copies of the model lit by one key light plus a rim that is the
 *  palette's colour, alternating copies tinted warm/cool so the mirror symmetry reads; the sky shell is a dark
 *  velvet with the photo as a soft glow behind the wreath.
 *
 *  Audio Reactivity: audioKick flashes the rim; audioSwell brightens the key;
 *                    audioChromaHue drives the tint via the palette.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vCopy;   ///< Copy (from the vertex stage).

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

/**  Exposure that brings the material's average brightness to a common level.
 *
 * @param tex  The material texture array (layer 0 is the albedo). (in)
 *
 * @return
 *   The exposure factor, 0.3..2.
 **/
float materialExposure( sampler2DArray tex )
{
    vec3  avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    float l = dot( avg, vec3( 0.299, 0.587, 0.114 ) );
    return clamp( 0.20 / max( l, 0.02 ), 0.30, 2.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    if ( vBg > 0.5 )
    {
        // Velvet backdrop: the photo as a soft, dark glow around the axis.
        vec3  d = normalize( vPos );
        float axis = exp( -( d.x * d.x + d.y * d.y ) * 3.0 );
        vec3  col = imgPalette( hue * 0.159 + 0.6 ) * 0.04 + img( clamp( d.xy * 0.4 + 0.5, 0.0, 1.0 ) ) * 0.12 * axis;
        fragColor = vec4( col, 1.0 );
        return;
    }

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.6;
    if ( texMeshMaterialLayers >= 2 )
        roughness = texture( texMeshMaterial, vec3( vUV, 1.0 ) ).g;

    vec3  n = normalize( vNormal );
    vec3  view_dir = normalize( -vPos );
    vec3  light_dir = normalize( vec3( 0.3, 0.7, -0.6 ) );
    float diff = max( dot( n, light_dir ), 0.0 );
    float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, 1.0, 0.0 ) );
    vec3  half_v = normalize( light_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 64.0, 6.0, roughness ) );

    float expose = materialExposure( texMeshMaterial );
    vec3  col = base.rgb * expose * ( 0.5 + diff * ( 1.2 + 0.5 * audioSwell ) + fill * 0.35 );
    col += vec3( 1.0 ) * spec * 0.5;
    // Alternating copies warm/cool, so the mirror symmetry reads.
    float odd = mod( vCopy, 2.0 );
    vec3  tint = mix( imgPalette( hue * 0.159 + 0.1 ), imgPalette( hue * 0.159 + 0.6 ), odd );
    col = mix( col, col * tint * 2.0, 0.35 );
    float fresnel = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += tint * fresnel * ( 0.2 + 0.4 * audioSwell + 0.8 * audioKick );
    col *= 0.8 + 0.4 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
