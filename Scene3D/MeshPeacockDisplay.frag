#version 330 core
/*****************************************************************************\
 *                              MeshPeacockDisplay.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESH PEACOCK DISPLAY: a real peacock (model=) in full display on a lawn at dusk, turning slowly to present the
 *  train.
 *
 *  The structural colour of the feathers is done as it works in life: the hue of the green-and-blue texels shifts
 *  with the viewing angle, and the treble adds a shimmer to that shift; the eyespots glow with the treble; the
 *  shafts glint on the kick; the bass warms the body from below. Around it, a dusk sky with the sun just down, a
 *  treeline, and fireflies over the grass. The counterpart of the procedural PeacockTrainFan -- the same question
 *  as the rocket: does a generated mesh beat a stylised 2D object?
 *
 *  Audio Reactivity:
 *    audioSwell -> the train's quiver amplitude (vertex stage, slow), key light
 *    audioHigh  -> iridescence shimmer and the eyespots (light/colour)
 *    audioKick  -> glints on the shafts (light)
 *    audioBass  -> warm bounce on the body (light)
 *
 *  Per-instance: sizeP, yawP. Per-activation variety: hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;  ///< High band level, 0..1.
uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;  ///< Bass band level, 0..1.

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in vec3  vLocal;  ///< Object-space position (from the vertex stage).
in float vTrain;  ///< Train (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).

const float Dist = 54.0;    ///< Distance of the main object from the camera (world units).
const float Ground = -21.0; ///< Height of the ground (world units).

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

/**  A starfield on the sphere of directions: round, jittered points, a few of them bright.
 *
 * @param v  The view direction. (in)
 *
 * @return
 *   The star colour (RGB).
 **/
vec3 stars( vec3 v )
{
    vec2  sph = vec2( atan( v.z, v.x ) / 6.2831853 + 0.5, acos( clamp( v.y, -1.0, 1.0 ) ) / 3.14159 );
    vec2  g = sph * vec2( 180.0, 90.0 );
    vec2  id = floor( g );
    vec2  f = fract( g ) - 0.5;
    float h = hash21( id );
    vec2  jit = vec2( hash21( id + 1.3 ), hash21( id + 7.9 ) ) - 0.5;
    float d = length( f - jit * 0.8 );
    float bright = step( 0.93, h ) * pow( 1.0 - clamp( d * 3.2, 0.0, 1.0 ), 4.0 );
    return vec3( 0.8, 0.85, 1.0 ) * bright * 0.7;
}

/**  Gentler than the station families' 0.20 target: that one was tuned for near-black hulls and halves a naturally
 * mid-toned bird (measured mean luma 0.37 -> 0.53 exposure, which is a good part of why the first render was a
 * silhouette).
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

const vec3 SunDir = vec3( -0.5, 0.07, 0.85 ); ///< Direction to the sun (normalised where it is used).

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
    float high = clamp( audioHigh, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    vec3  sun_dir = normalize( SunDir );
    vec3  col;
    if ( dir.y < -0.004 )
    {
        // The lawn, warm on the sun's side, hazing into the dusk far off.
        float t = Ground / dir.y;
        vec3  P = dir * t;
        float haze = exp( -t * 0.006 );
        float g = fbm2( P.xz * 0.08 );
        float g2 = fbm2( P.xz * 0.5 );
        vec3  grass = mix( vec3( 0.05, 0.11, 0.035 ), vec3( 0.10, 0.17, 0.05 ), g ) * ( 0.75 + 0.5 * g2 );
        float sun_side = smoothstep( -0.2, 0.8, dot( normalize( dir.xz ), normalize( sun_dir.xz ) ) );
        grass = mix( grass, grass * vec3( 1.5, 1.15, 0.8 ), sun_side );
        col = mix( vec3( 0.16, 0.10, 0.12 ), grass, haze );
    }
    else
    {
        // Dusk sky, the sun just down, a treeline, faint stars up high.
        float h = clamp( dir.y, 0.0, 1.0 );
        col = mix( vec3( 0.95, 0.45, 0.20 ), vec3( 0.09, 0.07, 0.25 ), pow( h, 0.45 ) );
        float sd = distance( dir, sun_dir );
        col += vec3( 1.0, 0.75, 0.45 ) * exp( -sd * 9.0 ) * ( 0.7 + 0.4 * swell );
        col += vec3( 1.0, 0.9, 0.7 ) * ( 1.0 - smoothstep( 0.035, 0.045, sd ) ) * 1.5;
        float az = atan( dir.x, dir.z );
        float tree = 0.045 + 0.05 * mix( noise1( az * 3.0 ), noise1( ( az - 6.2831853 ) * 3.0 ), seamW( az ) )
                     + 0.02 * mix( noise1( az * 11.0 + 3.0 ), noise1( ( az - 6.2831853 ) * 11.0 + 3.0 ), seamW( az ) );
        float tree_mask = 1.0 - smoothstep( tree - 0.006, tree + 0.006, dir.y );
        col = mix( col, vec3( 0.02, 0.03, 0.02 ), tree_mask );
        col += stars( dir ) * smoothstep( 0.15, 0.6, h );
    }

    // Fireflies over the grass: round, jittered, each on its own slow blink,
    // brighter with the treble.
    if ( dir.y > -0.14 && dir.y < 0.22 )
    {
        vec2  sph = vec2( atan( dir.x, dir.z ) / 6.2831853 + 0.5, dir.y );
        vec2  g = sph * vec2( 110.0, 70.0 );
        vec2  id = floor( g );
        vec2  f = fract( g ) - 0.5;
        float h = hash21( id + 9.7 );
        vec2  jit = vec2( hash21( id + 2.3 ), hash21( id + 5.1 ) ) - 0.5;
        float d = length( f - jit * 0.7 );
        float on = step( 0.90, h );
        float blink = 0.5 + 0.5 * sin( time * 1.7 + h * 40.0 );
        float dot_ = pow( 1.0 - clamp( d * 4.0, 0.0, 1.0 ), 3.0 );
        col += vec3( 0.8, 1.0, 0.35 ) * on * blink * dot_ * ( 0.6 + 0.9 * high );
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
    float high = clamp( audioHigh, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );

    vec4 base = texture( texMeshMaterial, vec3( vUV, 0.0 ) );
    if ( base.a < 0.1 )
        discard;
    float roughness = 0.6, metallic = 0.05;
    if ( texMeshMaterialLayers >= 2 )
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

    // The sun in the sky sits BEHIND the bird (the camera looks toward it),
    // so it can only be the rim light. The key is the last warm light from
    // the west, behind the camera's left shoulder; the violet sky fills
    // from above; the bass brings up a warm bounce from the grass below.
    vec3  sun_dir = normalize( SunDir );
    vec3  key_dir = normalize( vec3( -0.55, 0.40, -0.72 ) );
    float diff = max( dot( n, key_dir ), 0.0 );
    vec3  col = alb * vec3( 1.0, 0.85, 0.65 ) * diff * ( 1.3 + 0.4 * swell );
    col += alb * vec3( 0.35, 0.32, 0.50 ) * ( 0.55 + 0.45 * n.y );
    col += alb * 0.12;
    col += alb * vec3( 1.0, 0.5, 0.25 ) * max( -n.y, 0.0 ) * ( 0.15 + 0.5 * bass );
    float nv_rim = clamp( dot( n, view_dir ), 0.0, 1.0 );
    col += alb * vec3( 1.0, 0.6, 0.35 ) * pow( 1.0 - nv_rim, 3.0 ) * max( dot( n, sun_dir ), 0.0 ) * 0.9;

    // Structural colour: green-and-blue texels shift hue with the viewing
    // angle, and the treble adds to that shift. Everything else (the brown
    // shafts, the rock, the beak) keeps its pigment.
    float mx = max( base.r, max( base.g, base.b ) );
    float mn = min( base.r, min( base.g, base.b ) );
    float sat = mx - mn;
    float gb = smoothstep( 0.04, 0.22, max( base.g, base.b ) - base.r ) * smoothstep( 0.08, 0.30, sat );
    float nv = clamp( dot( n, view_dir ), 0.0, 1.0 );
    float shift = ( 1.0 - nv ) * 1.5 + 0.7 * high;
    col = mix( col, hueRot( col, shift ), gb * 0.85 );

    // The eyespots: the blue-dominant patches in the train glow with the treble.
    float eye = smoothstep( 0.12, 0.35, base.b - base.g ) * gb * ( 0.3 + 0.7 * vTrain );
    col += vec3( 0.2, 0.5, 1.0 ) * eye * ( 0.2 + 0.9 * high );

    // Glints on the shafts: a sharp specular that the kick flares.
    vec3  half_v = normalize( key_dir + view_dir );
    float spec = pow( max( dot( n, half_v ), 0.0 ), mix( 70.0, 8.0, roughness ) );
    vec3  spec_color = mix( vec3( 1.0, 0.95, 0.85 ), base.rgb, metallic );
    col += spec_color * spec * ( 0.25 + 0.6 * ( 1.0 - roughness ) ) * ( 0.6 + 1.6 * kick * vTrain );

    // A soft rim from the sky behind, so the fan's edge reads against the dusk.
    float fres = pow( 1.0 - nv, 4.0 );
    col += vec3( 0.9, 0.6, 0.4 ) * fres * 0.25;

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
