#version 330 core
/*****************************************************************************\
 *                              MeshTerrain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Flying low across a landscape that is really a 3D model blown up two orders of magnitude (the transform is in
 *  the vertex stage).
 *
 *  Grazing light and distance haze do the rest: at that scale, folds become ridges and the eye stops asking what
 *  the object used to be.
 *
 *  Two things make this read as terrain rather than as a big object:
 *
 *   - The light is LOW. A raking sun turns every fold into a lit face and a
 *     dark one, which is how relief is read from the air. Overhead light
 *     flattens the same geometry into a texture.
 *   - Distance HAZE. Aerial perspective is the strongest depth cue there is for
 *     a landscape, and it costs one mix() against the sky colour.
 *
 *    audioAdvance -> flight speed (vertex stage)
 *    audioSwell   -> sun strength, haze density
 *    audioKick    -> a pulse of light along the ridges
 *
 *  Per-instance: sizeP, speedP, heightP (relief), tintP (light hue).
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
uniform float tintP; ///< Tint knob, 0..1.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vDist;   ///< Distance (from the vertex stage).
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
    const vec3 k = vec3( 0.57735 );
    float      ca = cos( a );
    return c * ca + cross( k, c ) * sin( a ) + k * dot( k, c ) * ( 1.0 - ca );
}

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 12.9898 ) * 43758.5453 );
}

/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    float n = i.x + i.y * 57.0;
    return mix( mix( hash11( n ), hash11( n + 1.0 ), f.x ),
                mix( hash11( n + 57.0 ), hash11( n + 58.0 ), f.x ), f.y );
}

/**  Fractal noise: octaves of valueNoise2, each turned against the last.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm2( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p *= 2.03;
        a *= 0.5;
    }
    return v;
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

/// The sun sits just above the horizon, which is both the light and the reason
/// the haze glows brightest toward it.
const vec3 SunDir = vec3( -0.36, 0.11, 0.93 );

/**  The sky colour for a direction.
 *
 * @param dir   The direction. (in)
 * @param tint  Tint. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 skyColour( vec3 dir, vec3 tint )
{
    float h = clamp( dir.y * 0.5 + 0.5, 0.0, 1.0 );
    vec3  col = mix( vec3( 0.30, 0.22, 0.20 ) * 0.55, vec3( 0.05, 0.07, 0.14 ), smoothstep( 0.45, 0.95, h ) );
    vec3  s = normalize( SunDir );
    float d = max( dot( dir, s ), 0.0 );
    col += tint * pow( d, 22.0 ) * 0.40 * ( 0.5 + 0.6 * audioSwell + 0.35 * audioKick ); // beat in the sky, not the
                                                                                         // ground
    col += vec3( 1.0, 0.86, 0.68 ) * pow( d, 2200.0 ) * 5.0;
    // High cloud, moving with the flight so the sky is not a static backdrop.
    float cl = fbm2( dir.xz * 3.0 + vec2( time * 0.01 + audioAdvance * 0.006, 0.0 ) );
    col = mix( col, col + vec3( 0.10, 0.09, 0.10 ), smoothstep( 0.55, 0.85, cl ) * smoothstep( 0.05, 0.4, dir.y ) );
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
    float hue = ( hueP > 0.01 ? hueP : 0.0 );
    vec3  tint = hueRot( vec3( 1.0, 0.62, 0.34 ), tintP );
    vec3  dir = normalize( vPos );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( skyColour( dir, tint ), 1.0 );
        return;
    }

    vec3 n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 s = normalize( SunDir );

    vec3 base = vec3( 0.42, 0.38, 0.34 );
    if ( texMeshMaterialLayers > 0 )
        base = texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb * materialExposure( texMeshMaterial );

    // Raking light. The wrap term keeps the shadowed faces from going to pure
    // black -- on real terrain they are filled by the sky, and without it the
    // dark side reads as a hole cut in the world.
    float lam = dot( n, s );
    float lit = max( lam, 0.0 );
    float sky_fill = 0.5 + 0.5 * n.y;
    vec3  col = base * ( 0.20 * sky_fill + 1.55 * lit ) * ( 0.85 + 0.4 * audioSwell );

    // Ridge lines: faces turning sharply away from the sun catch a rim, which
    // is what picks out a skyline from the air.
    float ridge = pow( clamp( 1.0 - abs( lam ), 0.0, 1.0 ), 6.0 ) * max( n.y, 0.0 );
    // (the kick at 0.45, from 1.1: every ridge of the land lit up with a hit -- the calm bench over Cinematic and
    // Downtempo, 03.12.2026)
    col += tint * ridge * ( 0.35 + 0.45 * audioKick );

    // Aerial perspective. Everything far away tends toward the sky it is seen
    // against; this single term is what makes the scale read as kilometres.
    float fog = 1.0 - exp( -max( vDist - 55.0, 0.0 ) * 0.0082 );
    fog = clamp( fog, 0.0, 1.0 ) * ( 0.9 + 0.1 * audioSwell );
    col = mix( col, skyColour( dir, tint ), fog );

    if ( hue > 0.001 )
        col = hueRot( col, 0.10 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
