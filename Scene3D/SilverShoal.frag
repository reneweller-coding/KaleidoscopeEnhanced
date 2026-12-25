#version 330 core
/*****************************************************************************\
 *                              SilverShoal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SILVER SHOAL: some thousand fish round a whale, in the light that falls down through the sea.
 *
 *  The fish are a ball that turns and changes its shape, seen from outside or from its hollow middle, or a tunnel that
 * swims along with the camera behind the whale.  Every fish has a way of its own, bends its body as it swims and keeps
 * clear of the whale.  The shoal carries the photo: each fish has the colour of its place in it.
 *
 *    audioBarPhase -> on every other beat a wave of fish that lean over runs through the shoal, and their flanks flash;
 * in calm music a slow one sceneAdvance  -> how fast they swim, the whale's flukes audioSpectrum -> the small lights
 * along the fishes' sides, a band each (light only) audioSwell    -> the light from above (light only)
 *
 *  Per entry: formP 0 the ball, 1 the tunnel; viewP the camera's way (ball: round it, in its middle; tunnel: behind the
 *  whale, under her); hueP the small lights' colours; tintP a turn of the water's hue.
 *
 *  Models: Tools/workshop/shoal.py, sixty-four fish and forty-eight specks of plankton, 72 times; the humpback once.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial2;      ///< The whale's material (colour, roughness, normals).

uniform float formP; ///< 0 a ball that turns, 1 a tunnel of fish.
uniform float hueP;  ///< The small lights' colours, radians.
uniform float tintP; ///< A turn of the water's hue, radians.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position on the fish or the whale, in its own lengths; plankton: place on its disc.
flat in int  vKind;   ///< 0 the water, 1 a fish, 2 the whale, 3 plankton.
flat in vec4 vFish;   ///< Where the fish is in the picture (xy), a random number, how far the wave has it lean over.
flat in vec3 vEye;    ///< The camera's place.

const float TURN = 6.2831853;                        ///< A full turn.
const vec3  SUN = vec3( 0.17320, 0.96225, 0.20997 ); ///< Where the light comes from (unit).
const float REACH = 24.0;                            ///< How far one sees in the water, metres.

/**  The frame a normal map lies in, from the derivatives of position and texture coordinate.
 *
 * @param n   Surface normal (unit). (in)
 * @param p   Position. (in)
 * @param uv  Texture coordinate. (in)
 *
 * @return
 *   Tangent, bitangent and normal as columns.
 **/
mat3 cotangentFrame( vec3 n, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  a = cross( dp2, n ), b = cross( n, dp1 );
    vec3  t = a * du1.x + b * du2.x, q = a * du1.y + b * du2.y;
    float inv = inversesqrt( max( max( dot( t, t ), dot( q, q ) ), 1e-12 ) );
    return mat3( -t * inv, q * inv, n ); // the world is left-handed: z runs away from the camera
}

/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The number.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

/**  Smooth 2D noise with its slope, on a lattice of triangles: its blobs are round and run along no axis.
 *
 * @param p  The position. (in)
 *
 * @return
 *   The noise -1..1 (x) and its derivatives (yz).
 **/
vec3 roundNoise( vec2 p )
{
    ivec2 i = ivec2( floor( p + ( p.x + p.y ) * 0.36602540 ) ); // whole numbers: a corner is the same from every side
    vec2  a = p - vec2( i ) + float( i.x + i.y ) * 0.21132487;
    ivec2 second = a.x > a.y ? ivec2( 1, 0 ) : ivec2( 0, 1 );
    vec3  sum = vec3( 0.0 );
    for ( int k = 0; k < 3; ++k ) // the three corners of the triangle
    {
        ivec2 c = k == 1 ? second : ivec2( k / 2 );
        vec2  x = a - vec2( c ) + float( c.x + c.y ) * 0.21132487;
        float m = max( 0.5 - dot( x, x ), 0.0 );
        vec2  h = 1.0 - 2.0 * fract( hash13( vec3( i + c, 5 ) ) + vec2( 0.25, 0.0 ) );
        vec2  g = 4.0 * h * ( 1.0 - abs( h ) ); // a slope of any direction: two parabolas for cosine and sine
        float s = dot( g, x );
        sum += m * m * m * vec3( m * s, m * g - 8.0 * s * x );
    }
    return 97.0 * sum;
}

/**  Turns the hue of a colour about the grey axis.
 *
 * @param c  The colour. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 hueTurn( vec3 c, float a )
{
    const vec3 AXIS = vec3( 0.57735 );
    return max( c * cos( a ) + cross( AXIS, c ) * sin( a ) + AXIS * dot( AXIS, c ) * ( 1.0 - cos( a ) ), 0.0 );
}

/**  The photo at a coordinate, one picture a unit, to and fro beyond.
 *
 * @param uv  Coordinate. (in)
 * @param px  How much of it a pixel covers. (in)
 *
 * @return
 *   The colour, linear light.
 **/
vec3 photo( vec2 uv, float px )
{
    uv = 1.0 - abs( 1.0 - 2.0 * fract( 0.5 * uv ) );
    vec2  s0 = vec2( textureSize( tex0, 0 ) ), s1 = vec2( textureSize( tex1, 0 ) );
    float m0 = min( s0.x, s0.y ), m1 = min( s1.x, s1.y );
    vec3  a = textureLod( tex0, 0.5 + ( uv - 0.5 ) * 0.96 * m0 / s0, log2( max( px * m0, 1.0 ) ) ).rgb;
    vec3  b = textureLod( tex1, 0.5 + ( uv - 0.5 ) * 0.96 * m1 / s1, log2( max( px * m1, 1.0 ) ) ).rgb;
    return pow( mix( b, a, interpolation ), vec3( 2.2 ) );
}

/**  The water: dark below, bright above, the light's shafts, the surface far up.
 *
 * @param d  View direction (unit). (in)
 *
 * @return
 *   The light of endless water.
 **/
vec3 water( vec3 d )
{
    float c = dot( d, SUN ), up = 0.5 + 0.5 * c;
    vec3  deep = hueTurn( vec3( 0.0015, 0.0070, 0.0160 ), tintP ), blue = hueTurn( vec3( 0.012, 0.085, 0.150 ), tintP );
    vec3  bright = hueTurn( vec3( 0.36, 0.80, 0.92 ), 0.6 * tintP );
    vec3  col = mix( deep, blue, pow( up, 2.6 ) ) + bright * ( 0.16 * pow( up, 9.0 ) + 0.75 * pow( up, 60.0 ) );
    // shafts: along a line from the sun the noise is the same
    vec3  q = d - SUN * c;
    vec2  ray = q.xz / max( length( q.xz ), 1e-3 );
    float shaft = roundNoise( ray * 3.1 + 0.05 * sceneTime ).x
                  + 0.6 * roundNoise( ray * 7.3 - 0.07 * sceneTime + 4.0 ).x;
    col *= 1.0 + 0.30 * shaft * smoothstep( 0.02, 0.35, length( q.xz ) ) * smoothstep( -0.5, 0.6, c );
    // the surface, forty metres up
    if ( d.y > 0.05 )
    {
        vec2  p = ( vEye.xz + d.xz / d.y * 40.0 ) * 0.10;
        float wave = roundNoise( p + 0.06 * sceneTime ).x + roundNoise( p * 1.9 - 0.08 * sceneTime + 7.0 ).x;
        col += bright * 0.36 * pow( clamp( 1.0 - abs( wave ), 0.0, 1.0 ), 6.0 ) * smoothstep( 0.45, 0.95, d.y )
               * pow( up, 6.0 );
    }
    return col * ( 0.80 + 0.45 * audioSwell );
}

/**  The net of light the waves throw down.
 *
 * @param w  A place in the water, metres. (in)
 *
 * @return
 *   Its brightness, about 1 on average.
 **/
float net( vec3 w )
{
    vec2  p = ( w.xz - SUN.xz / SUN.y * w.y ) * 0.42;
    float a = roundNoise( p + 0.13 * sceneTime ).x, b = roundNoise( p * 1.7 - 0.16 * sceneTime + 3.0 ).x;
    return 0.45 + 2.2 * pow( clamp( 1.0 - 0.8 * abs( a + b ), 0.0, 1.0 ), 5.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos ), seen = exp( -dist / REACH );
    vec3  d = vPos / max( dist, 1e-4 ), back = water( d ), col = back;
    vec3  sun = hueTurn( vec3( 0.62, 0.95, 1.00 ), 0.5 * tintP ) * ( 0.85 + 0.45 * audioSwell );
    if ( vKind == 3 )
    {
        float r = dot( vLocal.xy, vLocal.xy );
        if ( r > 1.0 )
            discard;
        col = mix( back,
                   back
                       + sun * 0.55 * ( 1.0 - r ) * ( 1.0 - r ) * vFish.w * smoothstep( 17.0, 12.0, dist )
                             * smoothstep( 1.0, 3.0, dist ),
                   seen );
    }
    else if ( vKind == 1 )
    {
        vec3 n = normalize( vNormal + 1e-5 );
        n = dot( n, d ) > 0.0 ? -n : n;
        vec3 pic = photo( vFish.xy, 0.012 );
        pic = max( mix( vec3( dot( pic, vec3( 0.3, 0.6, 0.1 ) ) ), pic, 1.3 ), 0.0 );
        float high = clamp( vLocal.y / 0.11, -1.0, 1.0 ),
              fin = smoothstep( 0.12, 0.14, abs( vLocal.y ) ) + smoothstep( 0.36, 0.40, vLocal.z );
        // a dark back, flanks of silver that carry the picture, a pale belly
        vec3 flank = mix( vec3( 0.42, 0.50, 0.54 ), pic * 1.5 + 0.03, 0.72 );
        vec3 base = mix( flank, vec3( 0.020, 0.055, 0.075 ) + 0.18 * pic, smoothstep( 0.30, 0.75, high ) );
        base = mix( base, vec3( 0.62, 0.68, 0.70 ), 0.6 * smoothstep( -0.45, -0.9, high ) );
        base = mix( base, vec3( 0.10, 0.13, 0.15 ) + 0.3 * pic, clamp( fin, 0.0, 1.0 ) );
        vec2 eye = ( vLocal.zy - vec2( -0.415, 0.012 ) ) / 0.016;
        base = mix( vec3( 0.005 ), base, smoothstep( 0.8, 1.2, length( eye ) ) );
        float nl = max( dot( n, SUN ), 0.0 ), silver = 1.0 - smoothstep( 0.35, 0.8, high );
        float glint = pow( max( dot( n, normalize( SUN - d ) ), 0.0 ), 40.0 );
        col = base * sun * ( 0.16 + 0.85 * nl * net( vPos + vEye ) + 0.12 * n.y );
        col += ( 0.10 + 0.55 * silver )
               * ( water( reflect( d, n ) ) * ( 0.7 * base + 0.35 ) + sun * glint * ( 0.5 + 2.4 * vFish.w ) );
        // small lights along its side
        int   band = int( vFish.z * 31.99 );
        float l = clamp( 1.3 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
        vec2  spot = vec2( ( fract( vLocal.z * 14.0 ) - 0.5 ) / 14.0, vLocal.y + 0.022 );
        float px = 0.0016 * dist,
              dot_ = smoothstep( 0.014 + px, 0.006, length( spot ) ) * smoothstep( 0.30, 0.24, abs( vLocal.z + 0.04 ) );
        vec3  hue = 0.5 + 0.5 * cos( hueP + 1.4 * vFish.z + vec3( 0.0, 2.1, 4.2 ) );
        col += hue * hue * ( 0.15 + 2.6 * l ) * dot_;
        // the tunnel's piece ends fifty metres off: nothing may be seen to begin there
        col = mix( back, col, seen * ( formP < 0.5 ? 1.0 : smoothstep( 49.0, 34.0, dist ) ) );
    }
    else if ( vKind == 2 )
    {
        vec3 base = pow( texture( texMeshMaterial2, vec3( vUV, 0.0 ) ).rgb, vec3( 2.2 ) );
        vec3 m = texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        vec3 n0 = normalize( vNormal + 1e-5 );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) );
        vec3 n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        if ( !( dot( n, n ) > 0.5 && dot( n, n ) < 1.5 ) )
            n = n0; // a face seen from its edge has no frame for the map
        vec3  w = vPos + vEye;
        float nl = max( dot( n, SUN ), 0.0 ), rim = pow( 1.0 - max( dot( n, -d ), 0.0 ), 3.0 );
        vec3 shine = mix( vec3( 1.0 ), photo( w.xz * 0.06, 0.05 ) * 2.4, 0.45 ); // the shoal's colours fall on her back
        col = ( base * 1.6 + 0.012 ) * sun * ( 0.16 + 0.08 * n.y + 1.7 * nl * net( w ) * shine );
        col += water( reflect( d, n ) ) * ( 0.08 + 0.75 * rim ) + sun * 0.05 * rim * ( 0.5 + 0.5 * n.y );
        col = mix( back, col, exp( -dist / ( 1.6 * REACH ) ) );
    }
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the glints' surplus feeds the bloom
}
