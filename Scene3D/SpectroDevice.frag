#version 330 core
/*****************************************************************************\
 *                              SpectroDevice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" FAMILY: a real hi-fi prop (boombox, turntable, modular synth, jukebox, tube radio, tape deck)
 *  turning on a showroom turntable in front of a synthwave grid horizon -- and the device's own front panel is a
 *  LIVE display of the music, read straight out of the engine's spectrogram ring (texSpectro, unit 28; declaring
 *  the sampler is the whole opt-in, see EffectShader::usesSpectro()).
 *
 *  The visualizer's own signal ends up rendered on an object inside the visualizer.
 *
 *  The bars are built in OBJECT space (vLocalPos), not screen or world space,
 *  so they stay painted on the device as it turns instead of sliding across
 *  it like a projection. vObjNormal picks out the flat front panel: TRELLIS
 *  builds every mesh from a front-on concept image, so the panel facing the
 *  original camera is reliably the mesh's own +Z.
 *    texSpectro   -> the bars themselves (x = frequency, y = time/history)
 *    audioKick    -> bar flash + a bob (vertex stage)
 *    audioSwell   -> key light, grid brightness
 *    audioAdvance -> turntable rate (vertex stage), horizon scroll
 *
 *  Per-instance: sizeP (relative scale), spinP (turntable rate),
 *                barP (display brightness).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform sampler2D texSpectro;  ///< 32 log-spaced bands across, ~20 s of history down (ring)
uniform float     spectroHead; ///< T coordinate of "now", continuous
uniform float     spectroFill; ///< How full the spectrogram ring texSpectro is, 0..1 (after a scene start).

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float barP; ///< Bar knob: display brightness, 0.8..1.4.

in vec2  vUV;        ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;    ///< Surface normal (from the vertex stage).
in vec3  vPos;       ///< Position (from the vertex stage).
in vec3  vLocalPos;  ///< Object-space position (from the vertex stage).
in vec3  vObjNormal; ///< Obj normal (from the vertex stage).
in float vBg;        ///< Background flag (from the vertex stage).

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

// ---- Sky shell: a synthwave horizon. The grid is a real ray-plane
// intersection against y = -1 rather than a screen-space pattern, so it
// keeps true perspective convergence as the camera sweeps. ----
/**  The sky colour for a direction.
 *
 * @param dir  The view direction (unit length). (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir )
{
    vec3 col;
    if ( dir.y < -0.015 )
    {
        float t = -1.0 / dir.y; // distance to the ground plane
        vec2  g = dir.xz * t;
        g.y += time * 0.8 + audioAdvance * 0.4; // scroll toward the viewer
        vec2  cell = abs( fract( g ) - 0.5 );
        float line = 1.0 - smoothstep( 0.0, 0.045, min( cell.x, cell.y ) );
        float fade = exp( -t * 0.055 ); // horizon haze
        col = vec3( 0.02, 0.01, 0.05 ) * fade;
        col += vec3( 0.95, 0.15, 0.75 ) * line * fade * ( 0.7 + 0.6 * audioSwell );
    }
    else
    {
        // Sky: a vertical gradient, a banded sun, and a few stars up high.
        float h = clamp( dir.y, 0.0, 1.0 );
        col = mix( vec3( 0.34, 0.06, 0.30 ), vec3( 0.03, 0.02, 0.12 ), pow( h, 0.6 ) );
        vec3  sun_dir = normalize( vec3( 0.0, 0.16, 1.0 ) );
        float d = distance( normalize( dir ), sun_dir );
        float disc = 1.0 - smoothstep( 0.16, 0.175, d );
        // The classic horizontal cuts: wider apart toward the top of the disc.
        float band = step( 0.35, fract( dir.y * 42.0 ) );
        float cut = mix( 1.0, band, smoothstep( 0.02, 0.20, dir.y ) );
        col = mix( col, mix( vec3( 1.0, 0.85, 0.25 ), vec3( 1.0, 0.20, 0.55 ), h * 3.2 ), disc * cut );
        col += vec3( 1.0 ) * step( 0.9975, hash13( floor( dir * 420.0 ) ) ) * smoothstep( 0.15, 0.5, h );
    }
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
    float bp = ( barP > 0.01 ? barP : 1.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.5, metallic = 0.3;
    float own = 0.0, plain = 1.0; // the lamps of the device; 1 where the model has none marked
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

    // Warm key from the sun side, cool magenta bounce from the grid below --
    // the prop should look lit BY the scene it stands in.
    vec3  light_dir = normalize( vec3( 0.15, 0.5, -0.7 ) );
    float diff = max( dot( n, light_dir ), 0.0 );
    float bounce = max( -n.y, 0.0 );
    vec3  half_v = normalize( light_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 48.0, 8.0, roughness ) );
    vec3  spec_color = mix( vec3( 1.0, 0.93, 0.82 ), base.rgb, metallic );

    vec3 col = base.rgb * ( 0.42 + diff * ( 1.25 + 0.45 * audioSwell ) );
    col += base.rgb * vec3( 0.9, 0.2, 0.7 ) * bounce * 0.5;
    col += spec_color * spec * ( 0.5 + 0.6 * ( 1.0 - roughness ) );

    // ---- the live display ----
    // Object space is roughly [-0.5,0.5] on the mesh's longest axis (measured
    // across this generator's whole output), so shifting by 0.5 lands the
    // panel in [0,1] without needing per-model calibration.
    vec2 panel = vLocalPos.xy + vec2( 0.5 );
    // Which surfaces count as "the front panel". Kept fairly permissive:
    // these meshes are photogrammetry-style output, so a panel that reads as
    // flat to the eye still has normals wandering a fair way off +Z, and a
    // tight mask left the display showing on almost nothing.
    float front = smoothstep( 0.35, 0.75, abs( normalize( vObjNormal + 1e-6 ).z ) );
    if ( front > 0.001 && panel.x > 0.02 && panel.x < 0.98 && panel.y > 0.02 && panel.y < 0.98 )
    {
        // Thin gaps between bars so it reads as a segmented display, not a
        // smooth graph. 24 columns is close to the ring's own 32 bands
        // without aliasing against them.
        float col24 = floor( panel.x * 24.0 ) / 24.0;
        float gap = smoothstep( 0.06, 0.16, abs( fract( panel.x * 24.0 ) - 0.5 ) * 2.0 - 0.15 );
        float energy = texture( texSpectro, vec2( col24, fract( spectroHead ) ) ).r;
        energy = clamp( energy * 1.35, 0.0, 1.0 ) * min( spectroFill * 4.0, 1.0 );

        float lit = step( panel.y, energy ) * gap * front;
        // Green through amber to red as the bar climbs, like a real VU meter.
        vec3 bar_col = mix( vec3( 0.15, 1.0, 0.35 ), vec3( 1.0, 0.75, 0.1 ), smoothstep( 0.35, 0.7, panel.y ) );
        bar_col = mix( bar_col, vec3( 1.0, 0.15, 0.1 ), smoothstep( 0.72, 0.9, panel.y ) );
        col += bar_col * lit * bp * ( 1.5 + 1.6 * audioKick ) * plain;

        // A dim trace of the history above the live bar, so quiet passages
        // still have something moving on the panel.
        float age_energy = texture( texSpectro, vec2( col24, fract( spectroHead - panel.y * 0.22 ) ) ).r;
        col += vec3( 0.1, 0.5, 0.6 ) * age_energy * gap * front * 0.28 * bp * plain;
    }
    // A device with lamps of its own (24.12.2026) shows the spectrum with THEM: its columns from left to right are the
    // bands from low to high, and each lamp up to the band's level shines brightly, the ones above it dimly.
    if ( own > 0.001 )
    {
        float energy = texture( texSpectro, vec2( clamp( 1.0 - panel.x, 0.02, 0.98 ), fract( spectroHead ) ) ).r;
        energy = clamp( energy * 1.35, 0.0, 1.0 ) * min( spectroFill * 4.0, 1.0 );
        float level = smoothstep( -0.18, 0.12, energy - panel.y + 0.25 );
        col += base.rgb / max( max( base.r, max( base.g, base.b ) ), 0.05 ) * own * bp
               * ( 0.55 + 1.3 * level + 0.4 * audioKick );
    }

    // Neon rim picked up from the grid.
    float fresnel = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += vec3( 0.9, 0.25, 0.8 ) * fresnel * ( 0.15 + 0.3 * audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.15 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
