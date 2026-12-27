#version 330 core
/*****************************************************************************\
 *                              SunDiver.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUN DIVER: a ship goes low over a small red sun, through the arches of fire that stand on it.
 *
 *  The ground below her boils: bright cells with dark seams, thousands of kilometres of it.  From dark spots to either
 * side of her way rise the loops, bundles of glowing threads as high as a world is wide, and she flies through them one
 * after the other, small and cool inside her skins of force.
 *
 *    sceneTime     -> the ship's way, the boiling of the ground, the light that runs along the threads
 *    audioSpectrum -> the arches: each one a part of the spectrum, how bright and how full of threads it is
 *    audioSwell    -> the glow of the ground, the skins about the ship
 *    audioKick     -> the ship's lights (light only)
 *
 *  Per entry: viewP 0 behind her, 1 from ahead, 2 from below; tintP the hue of the sun.  Models:
 *  Tools/shipyard/glide.py, drop, needle and prism.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position in the model's own frame.
in float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in vec3 vEye;    ///< The camera's place; the sun's surface lies about y = 0.
flat in vec3 vShip;   ///< The ship's middle.

/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation, value. (in)
 *
 * @return
 *   The colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec4 k = vec4( 1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0 );
    vec3 p = abs( fract( c.xxx + k.xyz ) * 6.0 - k.www );
    return c.z * mix( k.xxx, clamp( p - k.xxx, 0.0, 1.0 ), c.y );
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

/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The position. (in)
 *
 * @return
 *   The noise.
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

/**  Fractal noise, 0..1, that leaves out the octaves finer than a pixel.
 *
 * @param p     The position. (in)
 * @param foot  Width of a pixel in the same units (0: all octaves). (in)
 *
 * @return
 *   The sum of up to six octaves of value noise.
 **/
float fbm( vec3 p, float foot )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 6; ++i )
    {
        float keep = 1.0 - smoothstep( 0.25, 0.7, foot );
        v += a * mix( 0.5, valueNoise3( p ), keep );
        p = mat3( 0.0, 1.6, 1.2, -1.6, 0.72, -0.96, -1.2, -0.96, 1.28 ) * p + 7.1;
        foot *= 2.0;
        a *= 0.5;
    }
    return v;
}

/**  One layer of round stars, one at a jittered place in some of the cells of a raster on the sphere.
 *
 * @param d      View direction (unit). (in)
 * @param k      Cells across a radian. (in)
 * @param share  Share of the cells that hold a star. (in)
 * @param px     Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the layer.
 **/
vec3 starLayer( vec3 d, float k, float share, float px )
{
    vec3  cell = floor( d * k );
    vec3  h = vec3( hash13( cell + 3.1 ), hash13( cell + 11.7 ), hash13( cell + 23.3 ) );
    vec3  c = normalize( cell + 0.5 + ( h - 0.5 ) * 0.5 ) * k;
    vec3  q = abs( c - cell - 0.5 );
    float r = clamp( 1.5 * px * k, 0.05, 0.22 );
    float whole = 1.0 - smoothstep( 0.5 - 1.6 * r, 0.5 - r, max( q.x, max( q.y, q.z ) ) ); // not across a cell's wall
    vec3  e = d * k - c;
    float s = exp( -3.0 * dot( e, e ) / ( r * r ) ) * whole * step( hash13( cell + 41.9 ), share );
    float m = hash13( cell + 57.3 );
    return s * ( 0.12 + 1.5 * m * m * m * m ) * mix( vec3( 1.0, 0.80, 0.62 ), vec3( 0.72, 0.84, 1.0 ), h.x );
}

/**  The starry sky: two layers of stars and the glow of the galaxy's band.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 stars( vec3 d, float px )
{
    float band = exp( -10.0 * pow( dot( d, normalize( vec3( 0.35, 0.82, -0.28 ) ) ) - 0.10, 2.0 ) );
    float dust = fbm( d * 4.0 + 3.0, px * 4.0 );
    vec3  col = starLayer( d, 46.0, 0.30, px ) + starLayer( d, 110.0, 0.16 + 0.34 * band, px ) * 0.6;
    return col + vec3( 0.050, 0.052, 0.068 ) * band * smoothstep( 0.25, 0.85, dust );
}

/// What a point of a hull is made of.
struct Skin
{
    vec3  base;  ///< Base colour, brought to a common brightness and darkened by the shade.
    vec3  lamps; ///< Its own light: windows, floodlights, drives.
    vec3  n;     ///< The normal with the relief.
    float rough; ///< Roughness, 0..1.
    float metal; ///< Metalness, 0..1.
    float shade; ///< Share of the sky it sees, 0..1.
};

/**  The tangent frame of a textured surface, from the derivatives of position and texture coordinate.
 *
 * @param n   The surface normal. (in)
 * @param p   The position (world). (in)
 * @param uv  The texture coordinate. (in)
 *
 * @return
 *   Tangent, bitangent and normal as the columns of a matrix.
 **/
mat3 cotangentFrame( vec3 n, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  dp2perp = cross( dp2, n );
    vec3  dp1perp = cross( n, dp1 );
    vec3  t = dp2perp * du1.x + dp1perp * du2.x;
    vec3  b = dp2perp * du1.y + dp1perp * du2.y;
    float inv = inversesqrt( max( max( dot( t, t ), dot( b, b ) ), 1e-12 ) );
    // The world is left-handed (z runs away from the camera), which turns both axes round; the loader has turned the
    // map's green already (MeshImport.cpp), so only t is left to turn back.
    return mat3( -t * inv, b * inv, n );
}

/**  Reads a model's material at this fragment.
 *
 * @param tex     The material's texture array. (in)
 * @param layers  Its number of layers. (in)
 *
 * @return
 *   The surface.
 **/
Skin skin( sampler2DArray tex, int layers )
{
    Skin k;
    k.base = texture( tex, vec3( vUV, 0.0 ) ).rgb;
    k.rough = 0.55;
    k.metal = 0.35;
    float lamp = 0.0;
    if ( layers >= 2 )
    {
        vec4 mr = texture( tex, vec3( vUV, 1.0 ) );
        k.rough = mr.g;
        k.metal = mr.b;
        lamp = mr.r;
    }
    // The base colour gives the lamp only its hue: as a factor it would dim it a second time.
    k.lamps = k.base * ( lamp / max( max( k.base.r, max( k.base.g, k.base.b ) ), 0.02 ) );
    k.shade = min( length( vNormal ), 1.0 );
    k.n = normalize( vNormal );
    if ( layers >= 3 )
    {
        vec3 m = texture( tex, vec3( vUV, 2.0 ) ).rgb * 2.0 - 1.0;
        k.n = normalize( cotangentFrame( k.n, vPos, vUV ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
    }
    // The coarsest mip is the sheet's average: dark and bright liveries come out alike.
    vec3 avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    k.base *= clamp( 0.20 / max( dot( avg, vec3( 0.299, 0.587, 0.114 ) ), 0.02 ), 0.30, 2.0 );
    return k;
}

/**  The light of a distant source on a surface.
 *
 * @param k  The surface. (in)
 * @param v  Direction to the viewer (unit). (in)
 * @param l  Direction to the source (unit). (in)
 * @param c  Its colour and strength. (in)
 *
 * @return
 *   The reflected light.
 **/
vec3 lit( Skin k, vec3 v, vec3 l, vec3 c )
{
    float open = smoothstep( 0.05, 0.55, k.shade ); // no cast shadows: what lies deep gets little of it
    float diff = max( dot( k.n, l ), 0.0 );
    float gloss = mix( 90.0, 8.0, k.rough );
    float spec = pow( max( dot( k.n, normalize( l + v ) ), 0.0 ), gloss ) * ( 0.15 + 0.85 * ( 1.0 - k.rough ) );
    return c * open * ( k.base * diff + mix( vec3( 0.30 ), k.base, k.metal ) * spec * step( 0.0, dot( k.n, l ) ) );
}

/**  How bright the lit decks stand here: every section of a hull listens to one band of the spectrum.
 *
 * @param q  Position in the model's own frame. (in)
 * @param n  Sections per unit of it. (in)
 *
 * @return
 *   The factor for the lamps: 0.55 in silence, up to 1.7 where the band is loud, and a third more on the kick.
 *
 * Four fifths of the slowed band: a whole field of windows on the fast one goes from dark to full in a frame.
 **/
float organ( vec3 q, float n )
{
    int   band = int( hash13( floor( q * n + 0.37 ) + 3.5 ) * 24.0 );
    float e = clamp( ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ) * 1.6, 0.0, 1.0 );
    return ( 0.55 + 1.15 * e ) * ( 1.0 + 0.35 * audioKick );
}

/**  Tells whether this fragment's picture comes from a given part of the shipyard's sheet (Tools/shipyard/atlas.py).
 *
 * @param r  The part: x, y, width, height in texels of the 3072 texel sheet. (in)
 *
 * @return
 *   1 inside it, 0 elsewhere.
 **/
float onSheet( vec4 r )
{
    vec2 q = ( vec2( vUV.x, 1.0 - vUV.y ) * 3072.0 - r.xy ) / r.zw; // the loader turns v round, the sheet counts from
                                                                    // the top
    return step( 0.0, q.x ) * step( q.x, 1.0 ) * step( 0.0, q.y ) * step( q.y, 1.0 );
}

/**  A skin of force: a thin shell of light round something, brightest where one looks along it.
 *
 * @param ro    The camera in the shell's own frame, its middle the origin. (in)
 * @param d     View direction in that frame (unit). (in)
 * @param far_  Distance of the first solid thing in this direction. (in)
 * @param r     The shell's half axes. (in)
 * @param px    Width of a pixel in radians. (in)
 * @param run   How far the pattern on it has run, radians. (in)
 * @param at    Where along the shell's z the ray comes in, -1..1. (out)
 *
 * @return
 *   How much of its light is in the ray, 0 .. about 1.
 **/
float film( vec3 ro, vec3 d, float far_, vec3 r, float px, float run, out float at )
{
    vec3  p = ro / r, q = d / r;
    float a = dot( q, q ), b = dot( p, q ), h = b * b - a * ( dot( p, p ) - 1.0 );
    at = 0.0;
    if ( h <= 0.0 )
        return 0.0;
    float s = sqrt( h ), sum = 0.0;
    float edge = 1.0 - exp( -h / ( 6.0 * px * a * length( p ) + 1e-7 ) ); // the outline is a line of light, no step
    for ( int i = 0; i < 2; ++i )
    {
        float t = ( -b + ( i == 0 ? -s : s ) ) / a;
        vec3  e = p + q * t;
        float seen = smoothstep( 0.0, 0.02 * r.x, t ) * smoothstep( 0.0, 0.01 * r.x, far_ - t );
        float slope = abs( dot( normalize( e / r ), d ) );
        float wave = 0.5 + 0.5 * sin( 9.0 * e.z - run + 2.0 * sin( 3.0 * atan( e.y, e.x ) + 4.0 * e.z ) );
        sum += seen * ( 0.030 + 0.55 * pow( 1.0 - slope, 3.0 ) ) * ( 0.45 + 0.55 * wave );
        if ( i == 0 || t * a < s )
            at = e.z;
    }
    return sum * edge;
}

/**  The sun's boiling surface.
 *
 * @param p     The place on it. (in)
 * @param foot  Width of a pixel there. (in)
 *
 * @return
 *   How bright it is there, 0..1.
 **/
float ground( vec2 p, float foot )
{
    vec2  q = p * 0.030;
    float w = fbm( vec3( q * 0.6, 0.030 * sceneTime ), foot * 0.02 ) - 0.5;
    float cells = fbm( vec3( q * 2.2 + 1.4 * w, 0.10 * sceneTime ), foot * 0.07 );
    float seams = abs( fbm( vec3( q * 1.1 - 1.1 * w, 0.05 * sceneTime + 9.0 ), foot * 0.035 ) - 0.5 ) * 2.0;
    return clamp( 0.25 + 1.1 * ( cells - 0.32 ) + 0.55 * seams, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  fire = hsv2rgb( vec3( tintP / 6.2831853, 0.82, 1.0 ) ),
          gold = hsv2rgb( vec3( tintP / 6.2831853 + 0.075, 0.55, 1.0 ) ), col;
    float glow = 0.55 + 0.35 * audioSwell;
    if ( vPart < 0.5 )
    {
        // The sun is a ball of radius 5200: its edge lies a little below the level.
        const float Big = 5200.0;
        float       h = vEye.y, b = ( Big + h ) * dir.y, c = h * ( 2.0 * Big + h ), disc = b * b - c;
        float       dip = sqrt( c ) / ( Big + h ), edge = -dir.y - dip;
        col = stars( dir, px ) * 0.7;
        col += fire * 0.55 * exp( -max( -edge, 0.0 ) * 7.0 ) * glow; // the corona over the edge
        col += gold * 0.40 * exp( -max( -edge, 0.0 ) * 60.0 ) * glow;
        if ( disc > 0.0 && b < 0.0 )
        {
            float s = c / ( -b + sqrt( disc ) );
            vec2  p = vEye.xz + dir.xz * s;
            float g = ground( p, px * s / max( -dir.y, 0.05 ) );
            vec3  hot = mix( fire * 0.22, mix( fire, gold, g ), g * g ) * ( 0.65 + 0.55 * audioSwell );
            float limb = 1.0 - exp( -s / 2600.0 );
            col = mix( col, mix( hot, fire * 0.62 * glow, 0.85 * limb ), smoothstep( -px, px, edge ) );
        }
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        col = k.base * 0.10 * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, vec3( 0.0, -1.0, 0.0 ), mix( fire, gold, 0.4 ) * 2.2 * glow );
        col += lit( k, v, normalize( vec3( 0.5, 0.7, -0.5 ) ), vec3( 0.55, 0.68, 0.95 ) * 1.0 );
        col += k.lamps * organ( vLocal.zxy, 7.0 ) * ( 0.9 + 0.35 * audioKick ) * ( 1.0 - 0.45 * band );
    }
    float end = vPart < 0.5 ? 1e6 : dist;
    // The arches stand across her way, one every 90 units; each is a bundle of half rings about a foot line along z.
    float first = floor( vEye.z / 90.0 );
    for ( int i = -2; i < 9; ++i )
    {
        float id = first + float( i );
        vec3  h = vec3( hash13( vec3( id, 1.0, 2.0 ) + 0.5 ), hash13( vec3( id, 5.0, 2.0 ) + 0.5 ),
                        hash13( vec3( id, 9.0, 4.0 ) + 0.5 ) );
        float zc = ( id + 0.5 ) * 90.0 + 26.0 * ( h.x - 0.5 ), lean = 0.5 * ( h.y - 0.5 );
        vec3  nor = normalize( vec3( lean, 0.12 * ( h.z - 0.5 ), 1.0 ) ), mid = vec3( 46.0 * ( h.z - 0.5 ), -14.0, zc );
        float down = dot( nor, dir ),
              s = dot( mid - vEye, nor ) / ( abs( down ) < 0.02 ? 0.02 * sign( down + 1e-6 ) : down );
        if ( s <= 0.0 || s > end )
            continue;
        vec3  p = vEye + dir * s - mid;
        float across = length( vec2( dot( p, normalize( cross( vec3( 0.0, 1.0, 0.0 ), nor ) ) ), p.y ) ),
              a = atan( p.y, p.x );
        float r = 82.0 + 34.0 * h.y, body = 15.0 + 9.0 * h.x, u = ( across - r ) / body;
        int   b = int( mod( id * 5.0, 24.0 ) );
        float e = clamp( 1.6 * audioSpectrumSlow[b], 0.0, 1.0 ), foot = px * s / body;
        if ( abs( u ) > 2.2 || p.y < -8.0 )
            continue;
        // Its threads: fine lines side by side that run round with the arch, brighter where the light is just passing.
        float weave = 7.0 + 4.0 * h.z,
              th = u * weave + 0.9 * sin( 2.0 * a + 6.28 * h.x ) + 0.4 * sin( 5.0 * a + 0.2 * sceneTime );
        float line = mix( 0.5, pow( 0.5 + 0.5 * cos( 6.2831853 * th ), 3.0 ), exp( -foot * weave * 3.0 ) );
        float run = 0.5 + 0.5 * sin( 6.0 * a - 0.9 * sceneTime + 2.4 * floor( th + 0.5 ) );
        float feet = 0.55 + 0.9 * exp( -max( p.y, 0.0 ) / 26.0 ), close_ = smoothstep( 4.0, 30.0, s );
        float light = exp( -u * u * 1.6 ) * ( 0.16 + 0.95 * line * ( 0.35 + 0.65 * run ) ) * feet * ( 0.22 + 1.15 * e );
        col += mix( fire, gold, 0.35 + 0.5 * line ) * light * close_ * exp( -s / 900.0 ) * smoothstep( -8.0, 6.0, p.y );
    }
    for ( int i = 0; i < 2; ++i )
    {
        float z, f = float( i ),
                 s = film( vEye - vShip, dir, end, vec3( 7.5, 6.5, 22.0 ) * ( 1.0 + 0.28 * f ), px,
                           0.9 * sceneTime * ( 1.0 - 2.0 * f ), z );
        col += mix( vec3( 0.45, 0.80, 1.0 ), gold, 0.45 * f ) * s * ( 0.5 + 0.8 * audioSwell );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
