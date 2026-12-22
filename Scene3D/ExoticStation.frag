#version 330 core
/*****************************************************************************\
 *                              ExoticStation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" STATION FAMILY: the five one-off stations that don't fit the other families (agri-biosphere, neutral
 *  diplomatic seat, solar collector, luxury border post, smuggler hideout), each shown against its own backdrop
 *  painted onto the sky shell Scene3DShader::buildGeometry() appends after the loaded mesh (see ExoticStation.vert)
 *  -- vBg selects shell vs. hull.
 *
 *  Unlike the other families, these five are meant to look DELIBERATELY different from each other -- tintP is a
 *  fixed per-instance accent hue (independent of the per-activation hueP drift below) that colors BOTH the hull's
 *  own small accent glow and the backdrop, bgTypeP picks which of three backdrop styles (0=nebula, 1=asteroid
 *  field, 2=starfield with a bright nearby star/sun), and glowP is each instance's own accent brightness, so one
 *  shader covers a glowing green greenhouse, a gold pagoda and a barely-lit smuggler's den without five separate
 *  files.
 *
 *    audioSwell   -> key-light + accent-glow strength
 *    audioKick    -> accent-glow flicker
 *    audioAdvance -> tumble speed (vertex stage)
 *
 *  Per-instance: sizeP (relative scale), tintP (fixed accent hue, radians),
 *                glowP (accent brightness -- turn this low for something
 *                meant to look dim/covert), bgTypeP (0/1/2, see above).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioBass;    ///< Bass band level, 0..1.
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP;   ///< Tint knob, 0..1.
uniform float glowP;   ///< Glow / afterglow knob, 0..1.
uniform float bgTypeP; ///< Bg type knob: 0/1/2, see above, 0..2.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec4 K = vec4( 1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0 );
    vec3 p = abs( fract( c.xxx + K.xyz ) * 6.0 - K.www );
    return c.z * mix( K.xxx, clamp( p - K.xxx, 0.0, 1.0 ), c.y );
}

// ---- Sky shell: shared hash/noise/fbm + three backdrop styles, all tinted
// by this instance's own accent_color so the environment and the hull's
// accent glow read as one coherent identity. ----
/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise3( vec3 x )
{
    ivec3 i = ivec3( floor( x ) ); // whole numbers: a corner is the same number seen from every cell round it
    vec3  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float n000 = hash13( vec3( i + ivec3( 0, 0, 0 ) ) ), n100 = hash13( vec3( i + ivec3( 1, 0, 0 ) ) );
    float n010 = hash13( vec3( i + ivec3( 0, 1, 0 ) ) ), n110 = hash13( vec3( i + ivec3( 1, 1, 0 ) ) );
    float n001 = hash13( vec3( i + ivec3( 0, 0, 1 ) ) ), n101 = hash13( vec3( i + ivec3( 1, 0, 1 ) ) );
    float n011 = hash13( vec3( i + ivec3( 0, 1, 1 ) ) ), n111 = hash13( vec3( i + ivec3( 1, 1, 1 ) ) );
    return mix( mix( mix( n000, n100, f.x ), mix( n010, n110, f.x ), f.y ),
                mix( mix( n001, n101, f.x ), mix( n011, n111, f.x ), f.y ), f.z );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec3 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise3( p );
        p = p * 2.03 + 7.1;
        a *= 0.5;
    }
    return v;
}
/**  Star field brightness for a direction.
 *
 * @param dir      The view direction. (in)
 * @param density  Share of grid cells with a star, 0..1. (in)
 *
 * @return
 *   The star brightness, 0..1.
 **/
float starsField( vec3 dir, float density )
{
    float h = hash13( floor( dir * 500.0 ) );
    return smoothstep( 1.0 - density, 1.0, h );
}
/**  The sky colour for a direction.
 *
 * @param dir     The view direction (unit length). (in)
 * @param tint    Tint of the backdrop. (in)
 * @param bgType  The backdrop: 0 nebula, 1 asteroid field, 2 starfield with a nearby sun. (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir, vec3 tint, float bgType )
{
    if ( bgType < 0.5 ) // nebula
    {
        float n1 = fbm( dir * 2.2 + vec3( time * 0.005, 0.0, 0.0 ) );
        float n2 = fbm( dir * 5.0 - vec3( 0.0, 0.0, time * 0.003 ) );
        // The beat lives HERE now. The hulls hold still (their kick hops and
        // the camera's swell-dolly are gone), so the backgrounds carry the
        // music: a kick pulse on the dominant glow, sized to read clearly
        // without breaking the temporal budget's full-frame brightness cap.
        vec3 cloud = mix( tint * 0.12, tint * 1.3, smoothstep( 0.35, 0.75, n1 ) ) * ( 0.5 + 0.6 * n2 )
                     * ( 0.82 + 0.30 * audioKick );
        return cloud + vec3( 1.0 ) * starsField( dir, 0.0018 );
    }
    else if ( bgType < 1.5 ) // asteroid field -- a hidden, covert backdrop
    {
        float haze = fbm( dir * 1.6 );
        vec3  col = tint * 0.05 * haze * ( 0.80 + 0.30 * audioBass );
        float rocks = smoothstep( 0.56, 0.63, fbm( dir * 9.0 ) );
        col += tint * 0.3 * rocks;
        return col + vec3( 1.0 ) * starsField( dir, 0.001 ) * ( 1.0 - rocks );
    }
    else // starfield with a bright nearby star -- for the solar collector
    {
        vec3  sun_dir = normalize( vec3( -0.3, 0.15, 1.0 ) );
        float d = max( dot( dir, sun_dir ), 0.0 );
        vec3  sun = tint * pow( d, 400.0 ) * 8.0 + tint * pow( d, 8.0 ) * 0.6;
        return vec3( 0.01 ) + sun + vec3( 1.0 ) * starsField( dir, 0.0015 );
    }
}

// ---- normal mapping ------------------------------------------------------
/**  Layer 2 of the material array is a tangent-space normal map, present on the assets whose generator run produced a
 * usable one (about a fifth of them).
 *
 * @param N   The surface normal. (in)
 * @param p   The position (world). (in)
 * @param uv  The texture coordinate. (in)
 *
 * @return
 *   The tangent frame (tangent, bitangent, normal) as the columns of a matrix.
 *
 * There are no tangents in the vertex format -- it is a fixed 8 floats shared
 * by every geom kind -- so the frame is rebuilt per fragment from screen-space
 * derivatives of position and UV. That is the standard cotangent-frame trick,
 * and it costs nothing in the vertex stage and no change to the buffer layout.
 * A model WITHOUT a normal map has materialLayers < 3 and this returns the
 * interpolated normal untouched, so every scene works either way.
 **/
mat3 cotangentFrame( vec3 N, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  dp2perp = cross( dp2, N );
    vec3  dp1perp = cross( N, dp1 );
    vec3  T = dp2perp * du1.x + dp1perp * du2.x;
    vec3  B = dp2perp * du1.y + dp1perp * du2.y;
    float inv = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-12 ) );
    // The world is left-handed (z runs away from the camera), which turns both axes round; the loader has turned the
    // map's green already (MeshImport.cpp), so only T is left to turn back.
    return mat3( -T * inv, B * inv, N );
}

/**  The normal tilted by the material's normal map.
 *
 * @param tex       The material texture array. (in)
 * @param layers    Its layer count (the normal map is layer 2). (in)
 * @param uv        Material texture coordinate. (in)
 * @param n         The surface normal. (in)
 * @param wpos      World position (for the tangent frame). (in)
 * @param strength  Strength of the normal map. (in)
 *
 * @return
 *   The tilted normal (unit length); n itself without a normal map.
 **/
vec3 perturbNormal( sampler2DArray tex, int layers, vec2 uv, vec3 n, vec3 wpos, float strength )
{
    if ( layers < 3 )
        return n;
    vec3 m = texture( tex, vec3( uv, 2.0 ) ).rgb * 2.0 - 1.0;
    // A degenerate tap (an all-black texel from a failed decode) would
    // normalize to garbage and pit the whole surface.
    if ( dot( m, m ) < 1e-4 )
        return n;
    m.xy *= strength;
    return normalize( cotangentFrame( n, wpos, uv ) * normalize( m ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.01 ? hueP : 0.0 );
    float tint = tintP; // 0 is a valid, meaningful hue -- no fallback
    float gp = ( glowP > 0.01 ? glowP : 1.0 );
    vec3  accent_color = hsv2rgb( vec3( tint / 6.2831853, 0.55, 1.0 ) );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), accent_color, bgTypeP ), 1.0 );
        return;
    }

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.55, metallic = 0.25;
    float lamp = 0.0, faux = 1.0; // the texel's own light; 0 if the model has lights of its own (MeshImport.h)
    if ( texMeshMaterialLayers >= 2 )
    {
        vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
        roughness = mr.g;
        metallic = mr.b;
        lamp = mr.r;
        faux = mr.a;
    }

    float shade = min( length( vNormal ), 1.0 ); // how much of the sky this spot sees, 1 for a model without it
    // Windows, floodlights, drives: the model's own lights.  lamp holds how bright they are, the base colour gives
    // only their hue -- as a factor it dimmed them a second time, and far away, where a window is a part of a texel
    // of hull, to nothing.
    vec3 lamps = base.rgb * ( lamp / max( max( base.r, max( base.g, base.b ) ), 0.02 ) );
    base.rgb *= shade;
    vec3 n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );

    vec3  light_dir = normalize( vec3( 0.35, 0.55, -0.55 ) );
    float diff = max( dot( n, light_dir ), 0.0 );
    float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, 1.0, 0.0 ) );

    vec3  half_v = normalize( light_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 50.0, 8.0, roughness ) );
    spec *= shade;
    vec3 spec_color = mix( vec3( 1.0 ), base.rgb, metallic );

    vec3 col = base.rgb * ( 0.5 + diff * ( 1.3 + 0.4 * audioSwell ) + fill * 0.3 );
    col += spec_color * spec * ( 0.5 + 0.6 * ( 1.0 - roughness ) );

    // The one deliberately shared trick: the accent color comes from
    // tintP, so each instance's XML entry picks its own signature color
    // (greenhouse green, gold, muted grey, ...) without touching this file.
    // It rides the same "bright baked patches glow" idea as the other
    // families' window/vent/docking accents.
    float luma = dot( base.rgb, vec3( 0.299, 0.587, 0.114 ) );
    float accent_mask = smoothstep( 0.18, 0.45, luma ) * faux;
    col += accent_color * accent_mask * gp * ( 0.4 + 0.5 * audioSwell ) * ( 0.85 + 0.3 * audioKick );

    // On a model with lights of its own they carry the colour, half way.
    col += lamps * mix( vec3( 1.0 ), accent_color, 0.5 ) * ( 1.5 + 0.5 * audioSwell );

    // Fixed accent_color rim -- tintP is this instance's whole identity, so
    // the hull's own rim stays that color rather than picking up whatever
    // the backdrop happens to be doing at that exact pixel.
    float fresnel = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += accent_color * fresnel * ( 0.1 + 0.2 * audioSwell ) * gp;

    if ( hue > 0.001 )
        col = hueRot( col, 0.15 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
