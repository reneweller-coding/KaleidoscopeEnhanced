#version 330 core
/*****************************************************************************\
 *                              MeshPipeOrgan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESH PIPE ORGAN: a real baroque organ case (model=) in a dark church, lit by candlelight from below, and the
 *  music is in its pipes: the silver pipe metal is picked out of the material (metallic, unsaturated), each pipe's
 *  place across the front gives it a pitch class, and the pipe SPEAKS -- glows, with a shimmer running up its
 *  speaking length -- when that class sounds (audioChroma).
 *
 *  The kick brings the tallest pipes up like the pedal rank, the swell is the swell box, literally: the whole case
 *  brightens. High behind the case a rose window with twelve petals, one per pitch class, lit the same way. The
 *  gilding catches the candles. Nothing moves but light; the camera's rig sweep carries the shot. The counterpart
 *  of the procedural PipeOrganChroma.
 *
 *  Audio Reactivity:
 *    audioChroma[12] -> which pipes speak, which petals light (light)
 *    audioKick       -> the pedal rank (light)
 *    audioSwell      -> swell-box light (slow)
 *    audioHigh       -> the shimmer on the speaking length (light)
 *
 *  Per-instance: sizeP, yawP. Per-activation variety: hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;       ///< High band level, 0..1.

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in vec3  vLocal;  ///< Object-space position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).

const float Dist = 64.0;    ///< Distance of the main object from the camera (world units).
const float Ground = -23.0; ///< Height of the ground (world units).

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
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = R * p * 2.03 + 7.1;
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

/**  Diffuse light from a point light with a soft range falloff.
 *
 * @param P      The lit point. (in)
 * @param n      Its normal. (in)
 * @param lp     Position of the light. (in)
 * @param lc     Colour of the light. (in)
 * @param range  Range of the falloff. (in)
 *
 * @return
 *   The light arriving (RGB).
 **/
vec3 lightAt( vec3 P, vec3 n, vec3 lp, vec3 lc, float range )
{
    vec3  d = lp - P;
    float dist = length( d );
    d /= max( dist, 1e-3 );
    float att = 1.0 / ( 1.0 + ( dist * dist ) / ( range * range ) );
    return lc * max( dot( n, d ), 0.0 ) * att;
}

// Candles: two warm point lights low in front of the case.
const vec3 CandleA = vec3( -16.0, Ground + 3.0, Dist - 22.0 ); ///< Position of the first candle light.
const vec3 CandleB = vec3( 14.0, Ground + 2.0, Dist - 26.0 );  ///< Position of the second candle light.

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
    float az = atan( dir.x, dir.z );
    vec3  col;
    if ( dir.y < -0.004 )
    {
        // A flagstone floor, warm near the candles, dark far off.
        float t = Ground / dir.y;
        vec3  P = dir * t;
        float haze = exp( -t * 0.008 );
        float chk = mod( floor( P.x / 7.0 ) + floor( P.z / 7.0 ), 2.0 );
        vec3  stone = mix( vec3( 0.16, 0.13, 0.10 ), vec3( 0.09, 0.08, 0.07 ), chk )
                      * ( 0.7 + 0.6 * fbm2( P.xz * 0.3 ) );
        float warm_a = exp( -length( P.xz - CandleA.xz ) * 0.035 );
        float warm_b = exp( -length( P.xz - CandleB.xz ) * 0.035 );
        col = stone * ( 0.25 + 1.6 * ( warm_a + warm_b ) * ( 0.6 + 0.5 * swell ) );
        col = mix( vec3( 0.02, 0.015, 0.01 ), col, haze );
    }
    else
    {
        // Sandstone walls with pilasters, candlelight from below dying
        // into a dark vault.
        float h = clamp( dir.y, 0.0, 1.0 );
        vec3  wall = vec3( 0.20, 0.16, 0.12 )
                     * ( 0.6
                         + 0.6
                               * mix( fbm2( vec2( az * 6.0, dir.y * 9.0 ) ),
                                      fbm2( vec2( ( az - 6.2831853 ) * 6.0, dir.y * 9.0 ) ), seamW( az ) ) );
        float pil = smoothstep( 0.42, 0.47, abs( fract( az * 2.2 ) - 0.5 ) );
        wall *= 0.75 + 0.35 * pil;
        float dark = exp( -h * 4.5 );
        col = wall * ( 0.05 + 0.9 * dark * ( 0.7 + 0.4 * swell ) );

        // The rose window: twelve petals, one per pitch class. It has to sit
        // in the strip between the top of the case (about 18 degrees up at
        // this size) and the top of the frame (27.5 degrees), so it is small
        // and high: 3.8 degrees across, centred at 22.5 degrees.
        vec3  wd = normalize( vec3( 0.0, 0.414, 1.0 ) );
        float wdist = distance( dir, wd );
        float ang = atan( dir.y - wd.y, dir.x - wd.x );
        float petal = ( ang / 6.2831853 + 0.5 ) * 12.0;
        int   k = int( mod( floor( petal ), 12.0 ) );
        float speak = clamp( audioChroma[k] * 1.3, 0.0, 1.0 );
        vec3  petal_col = hsv2rgb( vec3( float( k ) / 12.0, 0.65, 1.0 ) );
        float ring = ( 1.0 - smoothstep( 0.060, 0.067, wdist ) ) * smoothstep( 0.009, 0.015, wdist );
        float mull = smoothstep( 0.04, 0.09, abs( fract( petal ) - 0.5 ) );
        float spokes = smoothstep( 0.0025, 0.005, abs( wdist - 0.038 ) );
        col += petal_col * ring * mull * spokes * ( 0.15 + 1.0 * speak );
        col += vec3( 0.5, 0.4, 0.6 ) * exp( -wdist * 14.0 ) * 0.14;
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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float high = clamp( audioHigh, 0.0, 1.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.55, metallic = 0.1;
    bool  has_mr = texMeshMaterialLayers >= 2;
    if ( has_mr )
    {
        vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
        roughness = mr.g;
        metallic = mr.b;
    }

    vec3 n = normalize( vNormal );
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3  view_dir = normalize( -vPos );
    float expose = materialExposure( texMeshMaterial );
    vec3  alb = base.rgb * expose;

    // Candlelight from below, moonlight from a high window (cool, so the
    // pipe metal reads as silver and not as more candle-orange wood), a
    // faint fill from the vault.
    vec3 candle_col = vec3( 1.0, 0.72, 0.42 ) * ( 1.4 + 1.2 * swell );
    vec3 cand = lightAt( vPos, n, CandleA, candle_col, 40.0 ) + lightAt( vPos, n, CandleB, candle_col, 40.0 );
    vec3 moon_dir = normalize( vec3( -0.35, 0.75, -0.55 ) );
    vec3 moon = vec3( 0.40, 0.48, 0.70 ) * max( dot( n, moon_dir ), 0.0 ) * 0.9;
    vec3 col = alb * ( cand + moon + vec3( 0.10, 0.10, 0.14 ) * ( 0.5 + 0.5 * n.y ) + 0.05 );

    // The gilding and the pipe metal catch the candles and the moon.
    vec3  h_a = normalize( normalize( CandleA - vPos ) + view_dir );
    vec3  h_b = normalize( normalize( CandleB - vPos ) + view_dir );
    vec3  h_m = normalize( moon_dir + view_dir );
    float shin = mix( 70.0, 6.0, roughness );
    float spec = pow( max( dot( n, h_a ), 0.0 ), shin ) + pow( max( dot( n, h_b ), 0.0 ), shin );
    float spec_m = pow( max( dot( n, h_m ), 0.0 ), shin );
    vec3  spec_color = mix( vec3( 1.0, 0.9, 0.75 ), base.rgb, metallic );
    col += spec_color * spec * ( 0.3 + 0.7 * metallic ) * ( 0.5 + 0.5 * swell );
    col += mix( vec3( 0.7, 0.8, 1.0 ), base.rgb, metallic ) * spec_m * ( 0.3 + 0.7 * metallic ) * 0.8;

    // Which texels are pipe metal: metallic and unsaturated (silver), or --
    // without a metallic map -- simply bright and unsaturated.
    float mx = max( base.r, max( base.g, base.b ) );
    float mn = min( base.r, min( base.g, base.b ) );
    float sat = ( mx - mn ) / max( mx, 1e-3 );
    float luma = dot( base.rgb, vec3( 0.299, 0.587, 0.114 ) );
    float pipe = has_mr ? smoothstep( 0.30, 0.65, metallic ) * ( 1.0 - smoothstep( 0.20, 0.45, sat ) )
                        : smoothstep( 0.30, 0.55, luma ) * ( 1.0 - smoothstep( 0.15, 0.35, sat ) );

    // The pipe's pitch class from its place across the front.
    int   idx = int( clamp( ( vLocal.x * 0.5 + 0.5 ) * 12.0, 0.0, 11.99 ) );
    float speak = clamp( audioChroma[idx] * 1.3, 0.0, 1.0 );
    float shim = 0.5 + 0.5 * sin( vLocal.y * 14.0 - time * 3.0 );
    vec3  speak_col = hsv2rgb( vec3( float( idx ) / 12.0, 0.35, 1.0 ) );
    col += speak_col * pipe * speak * ( 0.6 + 0.6 * shim * ( 0.5 + 0.5 * high ) );
    // The pedal rank: the tallest pipes come up on the kick.
    col += vec3( 1.0, 0.85, 0.6 ) * pipe * smoothstep( 0.1, 0.8, vLocal.y ) * kick * 0.7;

    float fres = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.0 );
    col += vec3( 1.0, 0.7, 0.45 ) * fres * 0.10 * ( 0.5 + 0.5 * swell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
