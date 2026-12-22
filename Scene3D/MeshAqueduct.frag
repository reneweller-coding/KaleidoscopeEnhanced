#version 330 core
/*****************************************************************************\
 *                              MeshAqueduct.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESH AQUEDUCT: a real Roman aqueduct (model=) striding across a valley in the late afternoon.
 *
 *  Each arch is lit from beneath by one chroma class, water glitters in the channel along the top, swifts cross the
 *  openings as round silhouettes, the daylight follows the swell. The mesh counterpart of the procedural
 *  AqueductArchesValley.
 *
 *  Audio Reactivity:
 *    audioChroma[12] -> the light under each arch (light)
 *    audioHigh       -> water glitter in the channel (light)
 *    audioSwell      -> daylight (slow)
 *    time            -> the water and the swifts (continuous)
 *
 *  Per-instance: sizeP, yawP. Per-activation variety: hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioHigh;       ///< High band level, 0..1.
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in vec3  vLocal;  ///< Object-space position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vInst;   ///< Inst (from the vertex stage).

const float Dist = 92.0;    ///< Distance of the main object from the camera (world units).
const float Ground = -14.0; ///< Height of the ground (world units).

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
    vec3 p = abs( fract( c.xxx + vec3( 0.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 );
    return c.z * mix( vec3( 1.0 ), clamp( p - 1.0, 0.0, 1.0 ), c.y );
}
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
/**  Pseudo-random number 0..1 from a float.
 *
 * @param p  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float p )
{
    return fract( sin( p * 12.9898 ) * 43758.5453 );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 x )
{
    vec2 i = floor( x ), f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float a = hash21( i ), b = hash21( i + vec2( 1.0, 0.0 ) );
    float c = hash21( i + vec2( 0.0, 1.0 ) ), d = hash21( i + vec2( 1.0, 1.0 ) );
    return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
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
    float      v = 0.0, a = 0.5;
    const mat2 R = mat2( 0.80, 0.60, -0.60, 0.80 );
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = R * p * 2.03 + 7.1;
        a *= 0.5;
    }
    return v;
}
/**  Smooth 1D value noise.
 *
 * @param x  The input. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise1( float x )
{
    float i = floor( x ), f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( hash11( i ), hash11( i + 1.0 ), f );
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
    return clamp( 0.28 / max( l, 0.02 ), 0.60, 1.8 );
}
/**  Tangent frame from screen derivatives (normal mapping without tangents).
 *
 * @param N   The surface normal. (in)
 * @param p   The position (world). (in)
 * @param uv  The texture coordinate. (in)
 *
 * @return
 *   The tangent frame (tangent, bitangent, normal) as the columns of a matrix.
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
    if ( dot( m, m ) < 1e-4 )
        return n;
    m.xy *= strength;
    return normalize( cotangentFrame( n, wpos, uv ) * normalize( m ) );
}

const vec3 KeyDir = vec3( 0.5, 0.55, -0.65 ); ///< the sun, behind the camera's right shoulder

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float high = clamp( audioHigh, 0.0, 1.0 );
    float day = 0.75 + 0.35 * swell;
    vec3  col;
    if ( dir.y < -0.004 )
    {
        // The valley floor: meadow, and a river running behind the piers.
        float t = Ground / dir.y;
        vec3  P = dir * t;
        float haze = exp( -t * 0.004 );
        float g = fbm2( P.xz * 0.05 ), g2 = fbm2( P.xz * 0.4 );
        vec3  meadow = mix( vec3( 0.12, 0.20, 0.06 ), vec3( 0.30, 0.34, 0.10 ), g ) * ( 0.7 + 0.5 * g2 );
        float river = 1.0 - smoothstep( 5.0, 9.0, abs( P.z - ( Dist + 42.0 ) + 6.0 * sin( P.x * 0.03 ) ) );
        float glit = pow( valueNoise2( P.xz * 0.6 + vec2( time * 0.7, 0.0 ) ), 6.0 ) * ( 0.4 + 1.2 * high );
        vec3  water = vec3( 0.25, 0.40, 0.55 ) + vec3( 1.0, 0.95, 0.8 ) * glit;
        col = mix( meadow, water, river ) * day;
        col = mix( vec3( 0.55, 0.60, 0.70 ) * day, col, haze );
    }
    else
    {
        float h = clamp( dir.y, 0.0, 1.0 );
        col = mix( vec3( 0.85, 0.75, 0.62 ), vec3( 0.30, 0.48, 0.80 ), pow( h, 0.55 ) ) * day;
        // Clouds, drifting.
        vec2  cp = dir.xz / max( dir.y, 0.05 ) * 0.5 + vec2( time * 0.006, 0.0 );
        float cl = smoothstep( 0.50, 0.72, fbm2( cp ) );
        col = mix( col, vec3( 1.0, 0.97, 0.92 ) * day, cl * smoothstep( 0.02, 0.15, h ) );
        // The far side of the valley.
        float az = atan( dir.x, dir.z );
        float hill = 0.06
                     + 0.07 * mix( noise1( az * 2.5 + 1.0 ), noise1( ( az - 6.2831853 ) * 2.5 + 1.0 ), seamW( az ) )
                     + 0.03 * mix( noise1( az * 9.0 ), noise1( ( az - 6.2831853 ) * 9.0 ), seamW( az ) );
        float hill_mask = 1.0 - smoothstep( hill - 0.008, hill + 0.008, dir.y );
        col = mix( col, mix( vec3( 0.16, 0.24, 0.16 ), vec3( 0.45, 0.50, 0.55 ), 0.5 ) * day * 0.7, hill_mask );
    }
    // Swifts: round silhouettes crossing the openings on their own smooth arcs.
    float dark = 0.0;
    for ( int i = 0; i < 12; ++i )
    {
        float fi = float( i );
        float ax = 0.55 * sin( time * ( 0.23 + 0.05 * hash11( fi ) ) + fi * 1.7 );
        float ay = 0.14 + 0.12 * sin( time * ( 0.31 + 0.04 * hash11( fi + 3.0 ) ) + fi * 2.3 );
        vec3  sd = normalize( vec3( sin( ax ) * cos( ay ), sin( ay ), cos( ax ) * cos( ay ) ) );
        dark += 1.0 - smoothstep( 0.004, 0.007, distance( dir, sd ) );
    }
    col *= 1.0 - clamp( dark, 0.0, 1.0 ) * 0.85;
    return col;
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float high = clamp( audioHigh, 0.0, 1.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.8, metallic = 0.0;
    if ( texMeshMaterialLayers >= 2 )
    {
        vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
        roughness = mr.g;
        metallic = mr.b;
    }
    vec3 n = normalize( vNormal );
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );
    vec3 alb = base.rgb * materialExposure( texMeshMaterial );

    // Afternoon sun, sky fill, meadow bounce.
    vec3  key_dir = normalize( KeyDir );
    float day = 0.75 + 0.35 * swell;
    vec3  col = alb * vec3( 1.0, 0.9, 0.75 ) * max( dot( n, key_dir ), 0.0 ) * 1.3 * day;
    col += alb * vec3( 0.35, 0.45, 0.65 ) * ( 0.55 + 0.45 * n.y ) * 0.5 * day;
    col += alb * vec3( 0.25, 0.30, 0.12 ) * max( -n.y, 0.0 ) * 0.5 * day;
    col += alb * 0.05;

    // One chroma class per arch (two lower arches per segment, seven
    // segments), lighting the stone from beneath: the downward and inward
    // faces inside the openings.
    int   idx = ( int( vInst + 0.5 ) * 2 + ( ( vLocal.x > 0.0 ) ? 1 : 0 ) ) % 12;
    float speak = clamp( audioChroma[idx] * 1.3, 0.0, 1.0 );
    float under = smoothstep( 0.25, -0.5, n.y ) * smoothstep( -0.95, -0.6, vLocal.y );
    vec3  arch_col = hsv2rgb( vec3( float( idx ) / 12.0, 0.75, 1.0 ) );
    col += alb * arch_col * under * speak * 1.6;
    col += arch_col * under * speak * 0.15;

    // The water in the channel along the top.
    float top = smoothstep( 0.75, 0.95, n.y ) * smoothstep( 0.70, 0.90, vLocal.y );
    float flow = valueNoise2( vec2( vLocal.x * 40.0 - sceneTime * 1.5, vLocal.z * 12.0 ) );
    float glit = pow( valueNoise2( vec2( vLocal.x * 90.0 - sceneTime * 3.0, vLocal.z * 30.0 ) ), 5.0 );
    vec3  water = vec3( 0.20, 0.42, 0.55 ) * ( 0.6 + 0.5 * flow )
                  + vec3( 1.0, 0.97, 0.85 ) * glit * ( 0.5 + 1.5 * high );
    col = mix( col, water * day, top * 0.85 );

    // A little sheen on the stone from the sun.
    vec3  half_v = normalize( key_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 40.0, 6.0, roughness ) );
    col += mix( vec3( 1.0, 0.95, 0.85 ), base.rgb, metallic ) * spec * 0.15 * day;

    if ( hue > 0.001 )
        col = hueRot( col, 0.10 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
