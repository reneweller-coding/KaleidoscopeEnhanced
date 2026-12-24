#version 330 core
/*****************************************************************************\
 *                              ShatterSculpture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" FAMILY: a museum piece (marble bust, gargoyle, bronze dancer, terracotta warrior, stone lion) lit
 *  like a gallery at night, which bursts into its own triangles with the music and reassembles.
 *
 *  The shatter itself is done in ShatterSculpture.geom -- see that file for why it needs the geometry stage. This
 *  stage shades the result and lights the fracture: vShard says how far a given shard has flown, and the further
 *  out it is the more it glows from inside, as if the stone were only a shell over something molten.
 *
 *    audioAdvance -> burst cycle (geometry stage)
 *    audioKick    -> extra burst + fracture flash
 *    audioSwell   -> spotlight strength
 *
 *  Per-instance: sizeP (relative scale), burstP (how far it flies),
 *                spinP (shard tumble rate).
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
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vShard;  ///< Shard (from the vertex stage).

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

// ---- Sky shell: a darkened gallery. Not a starfield -- this piece is
// indoors, and the room should read as an enclosing space, so the backdrop
// is a soft warm pool low down (the plinth lighting bouncing off the floor)
// falling away to near-black overhead, with dust drifting in the beam. ----
/**  Round specks adrift in front of the sky, 0..1.
 *
 * @param q     The view direction times the number of cells, plus the drift. (in)
 * @param seed  Tells the layers apart. (in)
 *
 * @return
 *   The light of the speck here; 0 between them.
 *
 * Little balls, one in every eighth cell of a grid in space, off its middle by chance: the shell of directions cuts
 * them, so they are round, and one that drifts through it grows and shrinks.  (Until 24.12.2026 the tops of a value
 * noise, which are angular patches.)
 **/
float motes( vec3 q, float seed )
{
    ivec3 cell = ivec3( floor( q ) );
    vec3  id = vec3( cell ) + seed;
    if ( hash13( id ) > 0.125 )
        return 0.0;
    float radius = 0.08 + 0.14 * hash13( id + 7.3 );
    vec3  off = vec3( hash13( id + 11.1 ), hash13( id + 23.7 ), hash13( id + 37.9 ) ) - 0.5;
    float d = length( q - vec3( cell ) - 0.5 - off * ( 1.0 - 2.0 * radius ) );
    return ( 1.0 - smoothstep( 0.35 * radius, radius, d ) ) * ( 0.4 + 0.6 * hash13( id + 51.3 ) );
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
    float h = dir.y * 0.5 + 0.5;
    vec3  col = mix( vec3( 0.055, 0.045, 0.038 ), vec3( 0.006, 0.006, 0.010 ), smoothstep( 0.35, 0.95, h ) );
    // The warm pool sits behind and below the piece.
    float pool = pow( max( 1.0 - abs( dir.y + 0.18 ) * 3.4, 0.0 ), 2.0 );
    col += vec3( 0.16, 0.11, 0.07 ) * pool * ( 0.6 + 0.5 * audioSwell );
    // Dust motes, drifting slowly upward through the light.
    vec3  sway = vec3( 0.8 * sin( time * 0.09 ), 0.0, 0.6 * cos( time * 0.07 ) );
    float dust = motes( dir * 70.0 + sway - vec3( 0.0, time * 0.18, 0.0 ), 0.0 )
                 + 0.7 * motes( dir * 125.0 + sway - vec3( 0.0, time * 0.15, 0.0 ), 101.0 );
    col += vec3( 0.35, 0.30, 0.24 ) * dust * pool * 1.4;
    return col;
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
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.7, metallic = 0.1;
    if ( texMeshMaterialLayers >= 2 )
    {
        vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
        roughness = mr.g;
        metallic = mr.b;
    }

    vec3 n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );

    // Gallery spotlight: one hard warm key from high front-left, a very dim
    // cool fill so the shadow side is readable rather than black.
    vec3  key_dir = normalize( vec3( -0.45, 0.75, -0.5 ) );
    float key = max( dot( n, key_dir ), 0.0 );
    float fill = 0.5 + 0.5 * dot( n, vec3( 0.3, -0.4, -0.6 ) );

    vec3  half_v = normalize( key_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 60.0, 10.0, roughness ) );
    vec3  spec_color = mix( vec3( 1.0, 0.96, 0.9 ), base.rgb, metallic );

    vec3 col = base.rgb * vec3( 1.0, 0.96, 0.9 ) * ( 0.30 + key * ( 1.5 + 0.5 * audioSwell ) );
    col += base.rgb * vec3( 0.35, 0.42, 0.6 ) * fill * 0.22;
    col += spec_color * spec * ( 0.5 + 0.7 * ( 1.0 - roughness ) );

    // The fracture glow: the further a shard has travelled, the more it is
    // lit from within. Backfaces (the freshly exposed inner surface of the
    // stone) take the most of it, which is what sells the break -- the
    // outside stays stone, the inside is molten.
    if ( vShard > 0.001 )
    {
        float inner = gl_FrontFacing ? 0.35 : 1.0;
        vec3  core = mix( vec3( 1.0, 0.42, 0.12 ), vec3( 1.0, 0.85, 0.45 ), audioKick );
        col += core * vShard * inner * ( 0.55 + 1.1 * audioKick );
        // Cool the stone slightly as it flies, so shards read as separate
        // objects against the warm-lit body still standing.
        col = mix( col, col * vec3( 0.85, 0.9, 1.05 ), vShard * 0.4 );
    }

    float fresnel = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += vec3( 0.9, 0.85, 0.75 ) * fresnel * ( 0.10 + 0.18 * audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.15 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
