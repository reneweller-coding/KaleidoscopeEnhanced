#version 330 core
/*****************************************************************************\
 *                              MeshCandleChapel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESH CANDLE CHAPEL: three hundred real candles (one model, instances="300") on a tiered stand in a dark chapel.
 *
 *  Every flame flickers on its own, and all of them breathe together with the swell -- the chapel brightens and
 *  dims as the music does; the kick makes a few flames flare; high on the wall a window whose twelve panes are the
 *  twelve pitch classes. The mesh counterpart of CandleForestBreath.
 *
 *  Audio Reactivity:
 *    audioSwell      -> the breath of all the flames (slow)
 *    audioKick       -> a few flames flare (light)
 *    audioChroma[12] -> the window's panes (light)
 *    time            -> the flicker (continuous)
 *
 *  Per-instance: sizeP. Per-activation variety: hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in vec3  vLocal;  ///< Object-space position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vHash;   ///< Hash (from the vertex stage).

const float Ground = -13.0; ///< Height of the ground (world units).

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
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = R * p * 2.03 + 7.1;
        a *= 0.5;
    }
    return v;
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
    float breath = 0.45 + 0.55 * swell;
    float az = atan( dir.x, dir.z );
    vec3  col;
    if ( dir.y < -0.004 )
    {
        float t = Ground / dir.y;
        vec3  P = dir * t;
        float haze = exp( -t * 0.012 );
        float flag = smoothstep( 0.0, 0.03,
                                 min( abs( fract( P.x / 6.0 ) - 0.5 ), abs( fract( P.z / 6.0 ) - 0.5 ) ) - 0.46 );
        col = vec3( 0.16, 0.13, 0.10 ) * ( 0.6 + 0.4 * flag ) * ( 0.7 + 0.4 * valueNoise2( P.xz * 0.3 ) );
        col *= 0.3 + 0.9 * breath * exp( -length( P.xz - vec2( 0.0, 45.0 ) ) * 0.015 );
        col = mix( vec3( 0.01 ), col, haze );
    }
    else
    {
        float h = clamp( dir.y, 0.0, 1.0 );
        vec3  stone = vec3( 0.22, 0.18, 0.14 )
                      * ( 0.6
                          + 0.6
                                * mix( fbm2( vec2( az * 6.0, dir.y * 9.0 ) ),
                                       fbm2( vec2( ( az - 6.2831853 ) * 6.0, dir.y * 9.0 ) ), seamW( az ) ) );
        col = stone * ( 0.08 + 0.7 * breath * exp( -h * 4.0 ) );
        // The window: a tall arch, twelve panes, one per pitch class.
        float dx = az / 0.09;
        float dy = ( dir.y - 0.30 ) / 0.12;
        float arch = ( dy < 1.0 ) ? step( abs( dx ), 1.0 ) * step( -1.2, dy )
                                  : step( dx * dx + ( dy - 1.0 ) * ( dy - 1.0 ), 1.0 );
        int   pane = int( clamp( ( dy + 1.2 ) / 2.2 * 4.0, 0.0, 3.99 ) ) * 3
                     + int( clamp( ( dx + 1.0 ) * 1.5, 0.0, 2.99 ) );
        float speak = clamp( audioChroma[pane] * 1.3, 0.0, 1.0 );
        vec3  pane_col = hsv2rgb( vec3( float( pane ) / 12.0, 0.7, 1.0 ) );
        float lead = smoothstep( 0.02, 0.06, abs( fract( dx * 1.5 ) - 0.5 ) )
                     * smoothstep( 0.02, 0.06, abs( fract( ( dy + 1.2 ) / 2.2 * 4.0 ) - 0.5 ) );
        col = mix( col, pane_col * ( 0.10 + 0.9 * speak ) * lead, arch );
    }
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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float breath = 0.45 + 0.55 * swell;

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    vec3 n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, normalize( vNormal ), vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );
    vec3 alb = base.rgb * materialExposure( texMeshMaterial );

    // Lit by the flames all round: warm from every side, most from above.
    vec3 col = alb * vec3( 1.0, 0.72, 0.42 ) * ( 0.30 + 0.45 * breath ) * ( 0.6 + 0.4 * n.y );
    col += alb * vec3( 1.0, 0.8, 0.55 ) * max( n.y, 0.0 ) * 0.35 * breath;
    col += alb * vec3( 0.10, 0.08, 0.10 ) * 0.4;

    // The flame: the bright warm texels at the top of the candle.
    float luma = dot( base.rgb, vec3( 0.299, 0.587, 0.114 ) );
    // The flame is the very top of the model, whatever the texture says
    // there: at 1024 px on a 2k-face LOD the flame texels are gone.
    float flame = smoothstep( 0.78, 0.92, vLocal.y );
    float flick = 0.78 + 0.22 * sin( time * 7.3 + vHash * 40.0 ) * sin( time * 11.1 + vHash * 13.0 );
    float flare = ( vHash < 0.12 ) ? kick : 0.0;
    col += vec3( 1.0, 0.85, 0.5 ) * flame * ( 1.4 + 2.2 * breath + 2.0 * flare ) * flick;
    // A little glow round the flame on the wax.
    float near_flame = smoothstep( 0.45, 0.8, vLocal.y ) * ( 1.0 - flame );
    col += alb * vec3( 1.0, 0.7, 0.35 ) * near_flame * ( 0.4 + 0.5 * breath ) * flick;

    float fres = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += vec3( 1.0, 0.7, 0.4 ) * fres * 0.15 * breath;

    if ( hue > 0.001 )
        col = hueRot( col, 0.06 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
