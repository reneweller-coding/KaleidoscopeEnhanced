#version 330 core
/*****************************************************************************\
 *                              AtmosphericEntry.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" FAMILY: a ship commits to a descent and burns its way into a planet's atmosphere.
 *
 *  Staged on `sceneProgress` (see the .vert): a beat of vacuum, then the planet swelling to fill the frame while
 *  the hull heats from the leading edges back and drags an ionised wake.
 *
 *  The planet lives on the SKY SHELL, not as geometry. Its apparent size is
 *  driven by growing the angular radius the shell tests against, which is
 *  what approaching actually looks like -- and it sidesteps having to model a
 *  body whose real scale would swamp the depth range for the sake of the one
 *  arc that is ever on screen. The atmosphere is a rim term on that disc, so
 *  the limb glows and the terminator stays soft.
 *    sceneProgress -> descent, planet size, heating, wake (mostly vertex stage)
 *    audioKick     -> airframe judder + plasma flare
 *    audioSwell    -> daylight side brightness
 *
 *  Per-instance: sizeP, shakeP (judder), tintP (planet hue), atmoP (how thick
 *                the atmosphere reads).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneProgress; ///< Progress through this scene's solo time, 0..1.
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP; ///< Tint knob, 0..1.
uniform float atmoP; ///< Atmo knob: how thick the atmosphere reads, 0.8..1.2.

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vLocalPos; ///< Object-space position (from the vertex stage).
in float vBg;       ///< Background flag (from the vertex stage).
in float vEntry;    ///< Entry (from the vertex stage).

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
    return smoothstep( 1.0 - density, 1.0, hash13( floor( dir * 500.0 ) ) );
}

const vec3 SunDir = vec3( 0.55, 0.42, -0.72 ); ///< Direction to the sun (normalised where it is used).

/**  The sky colour for a direction.
 *
 * @param dir   The view direction. (in)
 * @param tint  Tint of the light. (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir, vec3 tint )
{
    // The planet sits below and ahead; its angular radius grows with the
    // descent, which is what "approaching" looks like from inside the shot.
    vec3  p_dir = normalize( vec3( 0.10, -0.62, 0.78 ) );
    float cos_r = mix( 0.86, 0.02, smoothstep( 0.0, 1.0, sceneProgress ) );
    float d = dot( dir, p_dir );

    vec3 col = vec3( 0.006, 0.008, 0.014 ) + vec3( 1.0 ) * starsField( dir, 0.0016 );

    float atmo = ( atmoP > 0.01 ? atmoP : 1.0 );
    // Atmospheric limb: a band just OUTSIDE the disc, brightest where the
    // sun grazes it. This is what makes a flat disc read as a world with air
    // around it rather than a painted circle.
    float limb = smoothstep( cos_r - 0.10 * atmo, cos_r, d ) * ( 1.0 - smoothstep( cos_r, cos_r + 0.012, d ) );
    float sun_face = max( dot( p_dir, normalize( SunDir ) ), 0.0 );
    col += tint * limb * ( 1.4 + 1.2 * sun_face ) * ( 0.7 + 0.5 * audioSwell );

    if ( d > cos_r )
    {
        // Surface. Build a local frame on the disc so the terrain and cloud
        // bands don't smear as the apparent size changes.
        vec3  up = ( abs( p_dir.y ) < 0.99 ) ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
        vec3  rt = normalize( cross( up, p_dir ) );
        vec3  uv3 = normalize( dir - p_dir * d );
        vec2  s = vec2( dot( uv3, rt ), dot( uv3, cross( p_dir, rt ) ) );
        float r = sqrt( max( 0.0, 1.0 - ( 1.0 - d ) / max( 1.0 - cos_r, 1e-4 ) ) ); // 1 at the centre, 0 at the limb

        vec2  q = s * 3.2;
        float land = fbm( vec3( q, 2.7 ) );
        float band = fbm( vec3( q * vec2( 0.6, 2.4 ), 8.3 ) ); // stretched = cloud bands
        vec3  sea = tint * vec3( 0.35, 0.55, 1.0 ) * 0.55;
        vec3  soil = tint * vec3( 1.0, 0.75, 0.45 ) * 0.6;
        vec3  surf = mix( sea, soil, smoothstep( 0.45, 0.62, land ) );
        surf = mix( surf, vec3( 0.95, 0.96, 1.0 ), smoothstep( 0.55, 0.78, band ) * 0.75 );

        // Day/night across the disc, with a soft terminator.
        float lam = clamp( dot( normalize( dir ), normalize( SunDir ) ) * 0.5 + 0.62, 0.0, 1.0 );
        surf *= 0.10 + 1.25 * smoothstep( 0.15, 0.85, lam ) * ( 0.8 + 0.4 * audioSwell );
        // Haze thickens toward the limb, where the sight line runs longest
        // through the air.
        surf = mix( surf, tint * 1.1, ( 1.0 - r ) * 0.45 * atmo );
        col = mix( col, surf, smoothstep( cos_r, cos_r + 0.004, d ) );
    }
    return col;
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
    vec3 tint = hsv2rgb( vec3( tintP / 6.2831853, 0.45, 1.0 ) );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), tint ), 1.0 );
        return;
    }

    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.55, metallic = 0.3;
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

    vec3  light_dir = normalize( SunDir );
    float diff = max( dot( n, light_dir ), 0.0 );
    float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, 1.0, 0.0 ) );
    vec3  half_v = normalize( light_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 50.0, 8.0, roughness ) );
    spec *= shade;

    float expose = materialExposure( texMeshMaterial );
    vec3  col = base.rgb * expose * ( 0.35 + diff * ( 1.2 + 0.4 * audioSwell ) + fill * 0.25 );
    col += mix( vec3( 1.0 ), base.rgb, metallic ) * spec * ( 0.45 + 0.5 * ( 1.0 - roughness ) );
    col += lamps * ( 1.5 + 0.5 * audioSwell );
    // Bounce light off the planet below, which grows as it fills the view.
    col += base.rgb * tint * max( -n.y, 0.0 ) * 0.55 * vEntry;

    // HEATING. Hottest where the surface faces into the airflow: the direction
    // the ship travels in (the offsets in the vertex stage), so nose, belly
    // and leading edges.
    // Using the real normal rather than a fixed part of the model means the
    // glow follows the attitude as it pitches and rolls, instead of being
    // painted on one end of the hull.
    vec3  flow = vec3( 0.332, -0.511, -0.793 );
    float facing = max( dot( n, flow ), 0.0 );
    float heat = pow( facing, 1.6 ) * vEntry;
    float flicker = 0.85 + 0.35 * fbm( vec3( vLocalPos.xy * 9.0, time * 3.5 ) );
    // Metal heat ramp: dull red -> orange -> yellow-white as it builds.
    vec3 hot = mix( vec3( 0.9, 0.12, 0.02 ), vec3( 1.0, 0.55, 0.12 ), smoothstep( 0.2, 0.6, heat ) );
    hot = mix( hot, vec3( 1.0, 0.95, 0.75 ), smoothstep( 0.62, 1.0, heat ) );
    col += hot * heat * flicker * ( 1.3 + 1.1 * audioKick );

    // Ionised sheath standing off the leading edges, strongest at the limb
    // of the silhouette.
    float fres = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 2.6 );
    col += mix( vec3( 1.0, 0.45, 0.15 ), vec3( 0.6, 0.85, 1.0 ), 0.25 )
           * fres * vEntry * ( 1.1 + 0.9 * audioKick );

    // Trailing wake along the aft end's outline, only once it is actually burning.  (It lay over the whole aft
    // surface and made the coolest part of the hull the brightest.)
    float aft = smoothstep( -0.18, -0.48, vLocalPos.z );
    col += vec3( 1.0, 0.6, 0.25 ) * aft * fres * vEntry * ( 0.7 + 1.0 * audioKick );

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
