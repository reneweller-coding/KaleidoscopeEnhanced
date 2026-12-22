#version 330 core
/*****************************************************************************\
 *                              Spaceship.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" SHOWCASE: a real loaded 3D model (config attribute model=, see Source/MeshImport.h) tumbling through
 *  a real backdrop -- a dust nebula + starfield painted onto the sky shell Scene3DShader:: buildGeometry() appends
 *  after the loaded mesh (see Spaceship.vert) -- vBg selects shell vs. hull.
 *
 *  Lit from its own baked material plus a shield-flicker rim; no photo-tinting on the hull itself, the nebula
 *  carries the color.
 *
 *    audioAdvance -> tumble speed
 *    audioKick    -> vertical bob (vertex stage) + shield-flicker flashes
 *    audioSwell   -> key light / rim glow intensity
 *
 *  Per-activation variety:
 *    hueP float palette offset (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< layer 0 = baseColor+opacity, layer 1 = (unused,roughness,metallic)
uniform int            texMeshMaterialLayers; ///< 1 = base color only, 2 = + metallic-roughness

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in vec3  vLight;  ///< Direction to the star, view space (from the vertex stage).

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

// ---- Sky shell: shared hash/noise/fbm + a dust nebula ----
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
 * @param dir  The view direction (unit length). (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir )
{
    float n1 = fbm( dir * 2.1 + vec3( time * 0.004, 0.0, 0.0 ) );
    float n2 = fbm( dir * 5.2 - vec3( 0.0, time * 0.003, 0.0 ) );
    vec3  tint = vec3( 0.25, 0.18, 0.45 );
    // The beat lives HERE now. The hulls hold still (their kick hops and
    // the camera's swell-dolly are gone), so the backgrounds carry the
    // music: a kick pulse on the dominant glow, sized to read clearly
    // without breaking the temporal budget's full-frame brightness cap.
    vec3 cloud = mix( tint * 0.15, tint * 1.3, smoothstep( 0.35, 0.75, n1 ) ) * ( 0.5 + 0.6 * n2 )
                 * ( 0.82 + 0.30 * audioKick );
    return cloud + vec3( 1.0 ) * starsField( dir, 0.0018 );
}

/**  AUTO-EXPOSURE against the material's own average brightness.
 *
 * @param tex  The material texture array (layer 0 is the albedo). (in)
 *
 * @return
 *   The exposure factor, 0.3..2.
 *
 * This asset set is not uniform: measured base-colour luma runs from 0.14 (dark station hulls) to 0.67 (a near-white
 * Culture GSV) -- a factor of more than four. A single fixed lighting gain therefore cannot serve both; tuned for the
 * dark hulls it blows the bright ones out to a featureless white blob, which is exactly how they were rendering. The
 * COARSEST MIP of the material array is the texture's average, so one extra fetch buys a per-model exposure with no CPU
 * side and no new uniform.
 **/
float materialExposure( sampler2DArray tex )
{
    vec3  avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb; // lod clamps to the last level
    float l = dot( avg, vec3( 0.299, 0.587, 0.114 ) );
    return clamp( 0.20 / max( l, 0.02 ), 0.30, 2.0 );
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
    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ) ), 1.0 );
        return;
    }

    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    // This pass draws opaque/depth-tested (see Scene3DShader::draw()'s
    // GEOM_MESH branch) with GL_BLEND off, so a partial alpha can't fade --
    // treat the opacity map as a cutout mask instead (hull grating, thin
    // antenna mesh) rather than silently ignoring it.
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.6, metallic = 0.1;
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

    // A single distant key light plus a soft fill, standing in for the
    // system's star -- there is no scene-wide light rig to hook into here,
    // every Scene3D scene fakes its own.
    vec3  light_dir = normalize( vLight ); // fixed in the world: the camera orbits the ship
    float diff = max( dot( n, light_dir ), 0.0 );
    float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, 1.0, 0.0 ) );

    vec3  half_v = normalize( light_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 64.0, 4.0, roughness ) );
    spec *= shade;
    vec3 spec_color = mix( vec3( 1.0 ), base.rgb, metallic );

    // The hull's own albedo is a very dark "gunmetal" (near-black by
    // design, see this ship's spec) -- measured directly against the
    // decoded texture, its lit contribution alone stays under ~0.15 even at
    // full diffuse. A generous ambient/fill floor is what makes the shape
    // and panel-line detail actually read as a ship instead of a silhouette.
    float expose = materialExposure( texMeshMaterial );
    vec3  col = base.rgb * expose * ( 0.55 + diff * ( 1.4 + 0.6 * audioSwell ) + fill * 0.35 );
    col += spec_color * spec * ( 0.6 + 0.8 * ( 1.0 - roughness ) );

    col += lamps * ( 1.5 + 0.5 * audioSwell );

    // Rim glow + shield-flicker: a fixed cool tint, kept deliberately modest
    // -- an edge accent, not a wash across the whole hull. The nebula
    // outside now carries the color variety, not a photo-tinted hull.
    float fresnel = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += vec3( 0.55, 0.5, 0.85 ) * fresnel * ( 0.15 + 0.35 * audioSwell + 0.5 * audioKick );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
