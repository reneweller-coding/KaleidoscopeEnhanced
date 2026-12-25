#version 330 core
/*****************************************************************************\
 *                             FireflyGrove.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIREFLY GROVE: a stream through a grove of giant bamboo at night, and fireflies that find a common beat.
 *
 *  A light stands in the haze at the stream's end; the culms are dark before it and wear the photo, which is thrown on
 * them from behind the camera like a picture on a stage.  The water mirrors all of it.  The fireflies glow each for
 * itself at first; within half a minute they agree, and their light runs up the stream as one wave; then they lose each
 * other again.
 *
 *    audioBarPhase -> the fireflies' common beat, a wave on every other beat; in calm music a slow one of their own
 *    audioSpectrum -> the photo on the culms, a band to each height (light only)
 *    audioSwell    -> the light at the stream's end (light only)
 *
 *  Per entry: viewP the camera (0 low over the water, 1 in the crowns, 2 looking up); hueP the fireflies' colour; tintP
 * a turn of the night's hue; showP how strong the photo is on the culms.
 *
 *  Models: Tools/workshop/grove.py, three culms and a piece of floor with forty fireflies; the grove and its
 * reflection.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial;       ///< The culms' material (colour, roughness and code, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The floor's.

uniform float viewP; ///< The camera: 0 low over the water, 1 in the crowns, 2 looking up.
uniform float hueP;  ///< The fireflies' colour, radians.
uniform float tintP; ///< A turn of the night's hue, radians.
uniform float showP; ///< How strong the photo is on the culms, 0..1.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
in vec3       vLocal;  ///< A culm: its height in metres (y); a firefly: place on its disc (xy).
flat in ivec2 vKind;   ///< 0 the haze, 1 a culm, 2 the floor, 3 a firefly; and 1 for what the water mirrors.
flat in vec4  vFly;    ///< A firefly: its colour's place (xy), its light, how much of a pixel it fills.
flat in vec3  vEye;    ///< The camera's place.

const float TURN = 6.2831853;                         ///< A full turn.
const vec2  CALM = vec2( 0.35, 0.75 );                ///< Where the slow clock takes over, from, to.
const vec3  MOON = vec3( 0.09535, 0.28604, 0.95346 ); ///< Where the light stands (unit).
const float REACH = 19.0;                             ///< How far one sees in the haze, metres.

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

/**  A soft crest that comes back with every whole number.
 *
 * @param x  Where, one crest a unit. (in)
 * @param k  How narrow it is. (in)
 *
 * @return
 *   0..1.
 **/
float crest( float x, float k )
{
    return exp( k * ( cos( TURN * x ) - 1.0 ) );
}

/**  How far the fireflies have found their common beat: they start each for itself, agree, and lose each other again.
 *
 * @return
 *   0 none .. 1 all together.
 **/
float accord()
{
    return smoothstep( 0.0, 0.85, 0.5 - 0.5 * cos( 0.115 * sceneTime ) );
}

/**  The light of the fireflies at a place: a wave that runs up the stream with every other beat.
 *
 * @param z    Way along the stream, metres. (in)
 * @param off  How far a firefly is out of time, in waves; 0 for their common light. (in)
 *
 * @return
 *   0..1.
 **/
float pulse( float z, float off )
{
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient ), at = 0.022 * z + off;
    return mix( crest( at - 2.0 * audioBarPhase, 2.4 ), crest( at - 0.30 * sceneTime, 2.4 ), calm );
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

/**  The fireflies' colour.
 *
 * @param at  Where the firefly is in the picture the swarm carries. (in)
 *
 * @return
 *   The colour, linear light.
 **/
vec3 spark( vec2 at )
{
    vec3  h = 0.5 + 0.5 * cos( hueP + 0.6 * at.y + vec3( 0.0, 1.5, 3.6 ) ), pic = photo( at, 0.02 );
    float most = max( max( pic.r, pic.g ), max( pic.b, 0.02 ) );
    return mix( h * h * 1.2 + 0.03, pic / most, 0.40 );
}

/**  The haze and the light in it.
 *
 * @param d  View direction (unit). (in)
 *
 * @return
 *   The light of endless haze.
 **/
vec3 haze( vec3 d )
{
    float c = max( dot( d, MOON ), 0.0 );
    vec3  tone = hueTurn( vec3( 0.30, 0.62, 0.70 ), tintP ), low = hueTurn( vec3( 0.008, 0.022, 0.030 ), tintP );
    tone = mix( tone, photo( vec2( 0.5 ), 0.5 ) * 1.5, 0.22 );
    float drift = 1.0 + 0.22 * roundNoise( d.xy * 3.0 + vec2( 0.03, 0.01 ) * sceneTime ).x;
    // shafts between the culms: along a line from the light the noise is the same
    vec2  q = d.xy - MOON.xy * c;
    float off = length( q );
    vec2  ray = q / max( off, 1e-3 );
    float shaft = roundNoise( ray * 1.7 + 0.03 * sceneTime ).x
                  + 0.5 * roundNoise( ray * 4.1 - 0.04 * sceneTime + 5.0 ).x;
    drift *= 1.0 + 0.26 * shaft * smoothstep( 0.08, 0.50, off );
    vec3 col = tone * drift * ( 0.09 * pow( c, 5.0 ) + 0.30 * pow( c, 22.0 ) + 0.80 * pow( c, 420.0 ) )
               * ( 0.75 + 0.55 * audioSwell );
    vec3 glow = spark( vec2( 0.5 + 0.8 * d.x, 0.3 ) )
                * ( 0.012 + ( viewP < 0.5 ? 0.150 : 0.090 ) * accord() * pulse( vEye.z + 14.0, 0.0 ) );
    return low * ( 1.2 - 0.8 * d.y ) + col * smoothstep( -0.45, 0.05, d.y ) + glow * exp( -34.0 * d.y * d.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), col = vec3( 0.0 ), w = vPos + vEye;
    bool  mirror = vKind.y == 1;
    float seen = exp( -dist / REACH ) * smoothstep( 46.0, 34.0, vPos.z );
    if ( vKind.x != 0 && ( mirror ? w.y > 0.0 : w.y < 0.0 ) )
        discard; // the floor under the water, and what of its image would stand above it
    if ( vKind.x == 0 )
        seen = 0.0;
    else if ( vKind.x == 3 )
    {
        float r = dot( vLocal.xy, vLocal.xy );
        if ( r > 1.0 )
            discard;
        col = spark( vFly.xy ) * ( 9.0 * vFly.z * vFly.w ) * ( 1.0 - r ) + haze( d ) * r;
        seen = exp( -0.6 * dist / REACH ) * smoothstep( 46.0, 34.0, vPos.z );
    }
    else
    {
        bool stalk = vKind.x == 1;
        vec3 base = pow( stalk ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb
                               : texture( texMeshMaterial2, vec3( vUV, 0.0 ) ).rgb,
                         vec3( 2.2 ) );
        vec3 mr = stalk ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                        : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
        vec3 m = stalk ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                       : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        bool leaf = mr.r > 0.12 && mr.r < 0.40;
        vec3 n0 = normalize( vNormal + 1e-5 );
        n0 = dot( n0, d ) > 0.0 && leaf ? -n0 : normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) );
        vec3 n = leaf ? n0
                      : normalize( cotangentFrame( n0, vPos, vUV )
                                   * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        if ( !( dot( n, n ) > 0.5 && dot( n, n ) < 1.5 ) )
            n = n0; // a face seen from its edge has no frame for the map
        float rough = clamp( mr.g, 0.12, 1.0 ), high = abs( w.y );
        vec3  key = mix( hueTurn( vec3( 0.55, 0.92, 1.00 ), tintP ), vec3( 1.0 ), 0.2 ) * ( 0.75 + 0.50 * audioSwell );

        // the photo, thrown on the grove along the stream: from the camera the pieces join to one picture
        vec2 q = vec2( w.x - 0.4 * vEye.x, high ) / 21.0 + vec2( 0.010 * sceneTime, 0.05 );
        vec3 pic = photo( q, 0.0016 * dist / 21.0 + 0.002 );
        pic = max( mix( vec3( dot( pic, vec3( 0.3, 0.6, 0.1 ) ) ), pic, 1.35 ), 0.0 );
        int   band = clamp( int( high * 2.2 ), 0, 31 );
        float f = fract( high * 2.2 ),
              l = mix( audioSpectrumSlow[band], audioSpectrumSlow[min( band + 1, 31 )], clamp( f, 0.0, 1.0 ) );
        vec3  show = pic * showP * ( 0.30 + 1.10 * clamp( 1.3 * l, 0.0, 1.0 ) ) * max( -n.z * 0.85 + 0.15, 0.0 );

        // the swarm's own light on what is near: low over the ground, in step with it
        vec3 near = spark( vec2( ( w.x - 0.4 * vEye.x ) / 11.0 + 0.5, high / 6.0 ) )
                    * ( 0.060 + 0.60 * accord() * pulse( w.z, 0.0 ) ) * exp( -high / 3.2 );

        float back = max( dot( n, MOON ), 0.0 ), edge = pow( 1.0 - max( dot( n, -d ), 0.0 ), 3.0 );
        col = base * ( key * ( 0.060 + 0.045 * n.y + 0.75 * back ) + near * ( 0.7 + 0.3 * n.y ) );
        if ( leaf ) // the light comes through it
        {
            float through = max( dot( -n, MOON ), 0.0 ) + 0.35;
            col += base * vec3( 1.5, 1.6, 0.7 ) * key * through
                   * ( 0.22 + 1.6 * pow( max( dot( d, MOON ), 0.0 ), 5.0 ) );
            col += ( base * 1.6 + 0.02 ) * show;
        }
        else
        {
            col += ( stalk ? 0.10 + 0.9 * base : 0.6 * base ) * show * 1.5;
            col += haze( reflect( d, n ) ) * ( 0.10 + 0.75 * edge ) * ( 1.0 - 0.7 * rough );
        }
    }
    if ( !mirror || vKind.x == 0 )
        col = mix( haze( d ), col, seen );
    else
        col = mix( haze( mirror ? vec3( d.x, abs( d.y ), d.z ) : d ), col, seen );
    if ( d.y < 0.0 && mirror ) // seen in the water: darker, with ripples that carry the light
    {
        float way = vEye.y / max( -d.y, 1e-3 );
        vec2  c = vEye.xz + d.xz * way;
        float fine = exp( -way / 9.0 ),
              wave = roundNoise( vec2( c.x * 1.5, c.y * 0.9 ) + vec2( 0.0, 0.22 ) * sceneTime ).x
                     + 0.6 * roundNoise( c * 3.1 - vec2( 0.13, 0.2 ) * sceneTime ).x;
        float face = pow( 1.0 - clamp( -d.y, 0.0, 1.0 ), 4.0 );
        col *= ( 0.42 + 0.45 * face ) * ( 1.0 + 0.35 * wave * fine );
        col += haze( normalize( vec3( d.x + 0.10 * wave, -d.y + 0.05 * wave, d.z ) ) ) * 0.16 * fine
               * smoothstep( 0.1, 0.9, wave );
        col = mix( haze( d ), col, exp( -way / REACH ) ); // and the haze over the water
    }
    col = min( col, vec3( 12.0 ) );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the fireflies' surplus feeds the bloom
}
