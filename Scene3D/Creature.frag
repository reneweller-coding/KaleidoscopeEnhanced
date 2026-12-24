#version 330 core
/*****************************************************************************\
 *                              Creature.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" FAMILY: a sea creature (jellyfish, manta, humpback, squid, seahorse, anglerfish) swimming in an open
 *  water column.
 *
 *  The swimming itself is vertex-stage deformation -- see Creature.vert, which is where the four movement modes
 *  live. This stage lights it the way water does: a hard sunlit top, a dim blue-green bounce from below, caustic
 *  light webs crawling over the upward-facing surfaces, and enough translucency at the silhouette that thin parts
 *  (a bell, a fin) glow rather than going solid black.
 *
 *    audioSwell   -> sunlight strength, caustic brightness
 *    audioKick    -> bioluminescent pulse along the body
 *    audioAdvance -> caustic drift, drift rotation (vertex stage)
 *
 *  Per-instance: sizeP, deformP (movement mode, see Creature.vert),
 *                ampP/freqP (stroke depth and rate), glowP (biolume amount).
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

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float glowP; ///< Glow / afterglow knob, 0..1.

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vLocalPos; ///< Object-space position (from the vertex stage).
in float vBg;       ///< Background flag (from the vertex stage).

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

/**  Caustics: two counter-drifting noise fields, each sharpened to a ridge by folding around 0.5.
 *
 * @param p  The point. (in)
 * @param t  Phase of the layers' drift. (in)
 *
 * @return
 *   The caustic brightness.
 *
 * Where the two ridge sets cross you get the bright knots real caustics show, which a single field never produces.
 **/
float caustic( vec2 p, float t )
{
    float a = 1.0 - abs( valueNoise3( vec3( p * 3.1, t * 0.25 ) ) * 2.0 - 1.0 );
    float b = 1.0 - abs( valueNoise3( vec3( p * 4.7 + 31.7, t * 0.19 ) ) * 2.0 - 1.0 );
    return pow( a * b, 3.5 );
}

// ---- Sky shell: the water column. Bright green-blue toward the surface
// overhead, falling off to near-black below; caustics only where you can
// actually see the surface, plus marine snow drifting through. ----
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
    float up = dir.y;
    vec3  deep = vec3( 0.005, 0.020, 0.045 );
    vec3  mid = vec3( 0.020, 0.090, 0.140 );
    vec3  surface = vec3( 0.14, 0.42, 0.46 );
    vec3  col = mix( deep, mid, smoothstep( -0.7, 0.15, up ) );
    col = mix( col, surface, smoothstep( 0.25, 0.95, up ) );

    if ( up > 0.05 )
    {
        // Project onto the surface plane overhead for true perspective --
        // the caustic cells stretch out toward the horizon exactly the way
        // they do when you look up underwater.
        float t = 1.0 / up;
        vec2  s = dir.xz * t;
        float c = caustic( s * 0.5, time + audioAdvance * 0.3 );
        float fade = smoothstep( 0.05, 0.5, up ) * exp( -t * 0.05 );
        col += vec3( 0.55, 0.95, 0.85 ) * c * fade * ( 1.0 + 0.9 * audioSwell );

        // God rays: bright where the sight line is near-vertical, broken up
        // by the same drifting field so they flicker like real shafts.
        float shaft = pow( max( up, 0.0 ), 3.0 ) * ( 0.4 + 0.6 * valueNoise3( vec3( s * 0.35, time * 0.08 ) ) );
        col += vec3( 0.30, 0.60, 0.60 ) * shaft * 0.55 * ( 0.7 + 0.6 * audioSwell );
    }

    // Marine snow, always sinking, a little to and fro.
    vec3  sway = vec3( 0.7 * sin( time * 0.13 ), 0.0, 0.5 * cos( time * 0.11 ) );
    float snow = motes( dir * 52.0 + sway + vec3( 0.0, time * 0.34, 0.0 ), 0.0 )
                 + 0.7 * motes( dir * 96.0 + sway + vec3( 0.0, time * 0.30, 0.0 ), 101.0 );
    col += vec3( 0.5, 0.62, 0.6 ) * snow * 0.6;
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
    float gp = ( glowP > 0.01 ? glowP : 1.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.45, metallic = 0.0;
    float own = 0.0, plain = 1.0; // light organs of the skin; 1 where the model has none
    if ( texMeshMaterialLayers >= 2 )
    {
        vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
        roughness = mr.g;
        metallic = mr.b;
        own = mr.r;
        plain = mr.a;
    }

    vec3 n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );

    // Sun straight down through the water, cool bounce from the depths.
    vec3  sun_dir = normalize( vec3( 0.12, 1.0, -0.25 ) );
    float diff = max( dot( n, sun_dir ), 0.0 );
    float below_fill = max( -dot( n, sun_dir ), 0.0 );

    vec3  half_v = normalize( sun_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 70.0, 12.0, roughness ) );

    vec3 col = base.rgb * vec3( 0.75, 0.95, 1.0 ) * ( 0.22 + diff * ( 1.35 + 0.5 * audioSwell ) );
    col += base.rgb * vec3( 0.05, 0.22, 0.30 ) * below_fill * 0.5;
    col += vec3( 0.8, 1.0, 1.0 ) * spec * ( 0.35 + 0.45 * ( 1.0 - roughness ) );

    // Caustic light crawling over the upward-facing surfaces. Driven from
    // WORLD xz so the pattern belongs to the water, not to the animal --
    // it should slide across the body as the creature swims through it.
    float up_face = max( n.y, 0.0 );
    float c = caustic( vPos.xz * 0.055, time + audioAdvance * 0.3 );
    col += vec3( 0.45, 0.95, 0.8 ) * c * up_face * ( 0.55 + 0.7 * audioSwell );

    // Translucency: thin, edge-on parts (a bell rim, a fin) let the light
    // through instead of going solid. A fresnel term stands in for real
    // subsurface scattering, which would need thickness data the mesh has
    // no way to carry.
    float rim = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 2.5 );
    col += vec3( 0.35, 0.85, 0.85 ) * rim * ( 0.25 + 0.35 * audioSwell );

    // Bioluminescence: a pulse travelling down the body on the beat.
    float travel = fract( vLocalPos.y * 1.4 - time * 0.35 - audioAdvance * 0.2 );
    float band = smoothstep( 0.0, 0.05, travel ) * ( 1.0 - smoothstep( 0.05, 0.16, travel ) );
    col += vec3( 0.25, 0.95, 1.0 ) * band * gp * ( 0.35 + 1.5 * audioKick ) * mix( own, 1.0, plain );
    // Light organs the model has of its own (24.12.2026): they glow, and the band runs over them alone.
    col += mix( base.rgb, vec3( 0.25, 0.95, 1.0 ), 0.35 ) * own * gp * ( 0.8 + 0.5 * audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Water absorbs red first, so distance shifts everything blue-green --
    // a plain fade to black would look like fog in air instead.
    float dist = length( vPos );
    float depth = clamp( ( dist - 80.0 ) / 130.0, 0.0, 1.0 );
    col = mix( col, vec3( 0.02, 0.09, 0.13 ), depth );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
