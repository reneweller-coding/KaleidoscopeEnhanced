#version 330 core
/*****************************************************************************\
 *                              KelpSanctum.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KELP SANCTUM: under water in a forest of giant kelp; three shoals of silver fish wind through its columns.
 *
 *  The light comes down from the surface in shafts that wander with the waves; the blades are lit through, the fish are
 *  mirrors for the water around them.  Along every fish runs a row of small lights.
 *
 *    audioSpectrum -> the shoal is a spectrum: the lights glow as loud as their band, the bass at the head
 *    audioBarPhase -> on every beat a turn runs through the shoal, and flank after flank flashes silver (over a drone
 *                     every 7 s)
 *    audioChroma   -> the kelp's floats: every plant belongs to a pitch class
 *    audioSwell    -> the light from above (light only)
 *    audioKick     -> the shafts, a little (light only)
 *    sceneAdvance  -> how fast the fish beat their tails and the shoal turns about its line
 *
 *  Per entry: viewP 0 beside a shoal, 1 from the bottom up, 2 before a shoal that follows, 3 the whole loop; skyP 0 by
 *  day, 1 in the evening, 2 at night under the moon; hueP the colours of the lights.  Models: Tools/workshop/kelp.py.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioChroma[12];       ///< Loudness of the twelve pitch classes, 0..1.
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The fishes' material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The plant's material.

uniform float skyP; ///< 0 by day, 1 in the evening, 2 at night under the moon.
uniform float hueP; ///< The colours of the lights, radians.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
flat in int   vPart;   ///< 0 the water, 1 a fish, 2 a plant.
flat in float vId;     ///< A fish: how far back in its shoal, 0..1; a plant: its number.
flat in vec3  vEye;    ///< The camera's place.

const float TOP = 38.0;                          ///< Height of the surface over the bottom, metres.
const vec3  CLEAR = vec3( 0.070, 0.031, 0.026 ); ///< What a metre of water takes from red, green and blue.

/// The light of the hour.
struct Hour
{
    vec3 l;    ///< Direction to the sun or the moon, under water (unit).
    vec3 sun;  ///< Its light.
    vec3 near; ///< The colour of the water below the surface.
    vec3 deep; ///< The colour of the water at the bottom.
};

/**  Works out the light of the hour.
 *
 * @return
 *   The light.
 **/
Hour hour()
{
    Hour h;
    h.l = normalize( vec3( 0.34, 0.90, 0.27 ) );
    h.sun = vec3( 0.62, 1.00, 0.90 );
    h.near = vec3( 0.010, 0.100, 0.128 );
    h.deep = vec3( 0.001, 0.011, 0.021 );
    if ( skyP > 0.5 && skyP < 1.5 )
    {
        h.l = normalize( vec3( -0.55, 0.78, 0.30 ) );
        h.sun = vec3( 1.70, 0.60, 0.42 );
        h.near = vec3( 0.082, 0.032, 0.088 );
        h.deep = vec3( 0.005, 0.004, 0.020 );
    }
    else if ( skyP >= 1.5 )
    {
        h.l = normalize( vec3( 0.20, 0.93, -0.30 ) );
        h.sun = vec3( 0.26, 0.42, 0.66 );
        h.near = vec3( 0.005, 0.024, 0.056 );
        h.deep = vec3( 0.001, 0.003, 0.010 );
    }
    float loud = 0.76 + 0.40 * audioSwell;
    h.sun *= loud;
    h.near *= loud;
    return h;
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

/**  How loud a band is, for a lamp that must not flicker.
 *
 * @param b  The band. (in)
 *
 * @return
 *   0..1.
 **/
float band( int b )
{
    return clamp( ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ) * 1.5, 0.0, 1.0 );
}

/**  A light's colour.
 *
 * @param x  Which one, 0 the bass .. 1 the treble. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( float x )
{
    vec3 c = 0.5 + 0.5 * cos( hueP + 2.6 * x + vec3( 0.0, 2.0, 4.0 ) );
    return 0.05 + c * c;
}

/**  The net of light that the waves draw.
 *
 * @param q  The place at the surface, metres. (in)
 *
 * @return
 *   0..1, bright lines in soft fields.
 **/
float net( vec2 q )
{
    float t = 0.45 * sceneTime;
    vec2  a = 0.52 * q;
    a += 0.70 * vec2( sin( 1.3 * a.y + t ), cos( 1.1 * a.x - 0.8 * t ) );
    a += 0.40 * vec2( sin( 2.1 * a.y - 1.3 * t ), cos( 2.3 * a.x + t ) );
    a += 0.22 * vec2( sin( 4.1 * a.y + 1.7 * t ), cos( 3.7 * a.x - 1.5 * t ) );
    float s = 1.0 - abs( sin( 1.7 * a.x + 0.4 * a.y ) * cos( 1.5 * a.y - 0.3 * a.x ) );
    return s * s * s;
}

/**  The water in a direction: the bright window of the surface above, the dark bottom below, the blue between them.
 *
 * @param p  Where one looks from. (in)
 * @param d  The direction (unit). (in)
 * @param h  The light of the hour. (in)
 *
 * @return
 *   The light.
 **/
vec3 water( vec3 p, vec3 d, Hour h )
{
    vec3 col = mix( h.deep, h.near, smoothstep( -0.75, 0.95, d.y ) * ( 0.30 + 0.70 * clamp( p.y / TOP, 0.0, 1.0 ) ) );
    col += h.sun * 0.17 * pow( max( dot( d, h.l ), 0.0 ), 7.0 );
    if ( d.y > 0.03 )
    {
        float s = max( TOP - p.y, 0.0 ) / d.y;
        vec2  q = p.xz + d.xz * s;
        // the waves tilt the surface: the edge of the window and the sun break up in them
        vec2 tilt = vec2( 0.0 );
        for ( int i = 0; i < 6; ++i )
        {
            float k = 0.42 * pow( 1.52, float( i ) ), a = 0.4 + 2.1 * float( i );
            vec2  e = vec2( cos( a ), sin( a ) );
            tilt += e
                    * cos( k * dot( q, e ) + 1.2 * sqrt( k ) * sceneTime + 1.7 * float( i )
                           + 0.8 * sin( 0.4 * k * dot( q, e.yx ) ) );
        }
        vec3  b = normalize( vec3( d.xz + 0.075 * tilt, d.y ).xzy );
        float open = smoothstep( 0.60, 0.76, b.y ), c = max( dot( b, h.l ), 0.0 );
        vec3  up = h.sun * ( 0.05 + open * ( 0.26 + 0.05 * tilt.x + 0.9 * pow( c, 12.0 ) + 3.4 * pow( c, 120.0 ) ) );
        col = mix( col, up, exp( -0.55 * CLEAR * s ) );
    }
    else if ( d.y < -0.02 )
    {
        float s = p.y / -d.y;
        vec2  q = p.xz + d.xz * s;
        vec3  sand = vec3( 0.20, 0.19, 0.15 ) * h.sun * ( 0.16 + 0.80 * net( 1.3 * q + 7.0 ) * net( 0.8 * q.yx ) );
        col = mix( col, sand, exp( -1.3 * CLEAR * s ) );
    }
    return col;
}

/**  The shafts of light along a ray.
 *
 * @param d    The ray's direction (unit). (in)
 * @param far  Where it ends, metres. (in)
 * @param h    The light of the hour. (in)
 *
 * @return
 *   Their light.
 **/
vec3 shafts( vec3 d, float far, Hour h )
{
    vec2  slope = h.l.xz / h.l.y;
    float sum = 0.0;
    for ( int i = 0; i < 11; ++i )
    {
        float s = 1.2 + 2.9 * float( i );
        if ( s > far )
            break;
        vec3  p = vEye + d * s;
        float on = smoothstep( 0.0, 1.5, far - s ) * step( p.y, TOP ) * step( 0.0, p.y );
        float x = net( 0.55 * ( p.xz + slope * ( TOP - p.y ) ) );
        sum += on * x * x * exp( -0.040 * s - 0.030 * ( TOP - p.y ) );
    }
    float c = max( dot( d, h.l ), 0.0 );
    return h.sun * sum * ( 0.018 + 0.150 * c * c * c ) * ( 1.0 + 0.25 * audioKick );
}

/**  Small things that drift in the water.
 *
 * @param d    The ray's direction (unit). (in)
 * @param far  Where it ends, metres. (in)
 * @param px   Width of a pixel in radians. (in)
 *
 * @return
 *   Their light, 0..1.
 *
 * Every cell of a grid through the water holds one speck in its inner part; the ray walks from cell to cell.
 **/
float specks( vec3 d, float far, float px )
{
    vec3  o = vEye / 0.9 + vec3( 0.05, 0.035, 0.02 ) * sceneTime, c = floor( o ), s = sign( d + 1e-6 );
    vec3  inv = 1.0 / max( abs( d ), 1e-5 ), side = ( s * ( c - o ) + 0.5 * s + 0.5 ) * inv;
    float sum = 0.0;
    for ( int i = 0; i < 11; ++i )
    {
        vec3  at = c + 0.22 + 0.56 * vec3( hash13( c ), hash13( c + 17.0 ), hash13( c + 43.0 ) ) - o;
        float t = dot( at, d ), r = length( at - d * t ), big = 0.004 + 0.009 * hash13( c + 71.0 );
        float w = max( big, 0.9 * px * t );
        sum += smoothstep( w, 0.3 * w, r ) * big * big / ( w * w ) * step( 0.5, t ) * step( 0.9 * t, far )
               * exp( -0.16 * t );
        vec3 m = step( side.xyz, side.yzx ) * step( side.xyz, side.zxy );
        side += m * inv;
        c += m * s;
    }
    return min( sum, 1.0 );
}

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    Hour  h = hour();
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), p = vEye + vPos, blue = water( vEye, d, h ), col = blue;
    float px = clamp( length( fwidth( d ) ), 1e-4, 0.01 );
    if ( vPart == 0 )
        dist = 60.0;
    else
    {
        bool fish = vPart == 1;
        vec3 base = fish ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb
                         : texture( texMeshMaterial2, vec3( vUV, 0.0 ) ).rgb;
        vec3 mr = fish ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                       : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
        vec3 m = fish ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                      : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        base = pow( base, vec3( 2.2 ) );
        vec3 n0 = normalize( vNormal );
        if ( !fish && mr.r < 0.3 ) // a blade has one side in the file and two in the water
            n0 *= sign( 1e-4 - dot( n0, d ) );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) ); // at its outline a surface is seen edge-on
        vec3  n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        float nl = dot( n, h.l ), nv = max( dot( n, -d ), 0.0 );
        // the light that comes down to it, in the pattern of the waves
        float x = net( 0.55 * ( p.xz + h.l.xz / h.l.y * ( TOP - p.y ) ) );
        vec3  sun = h.sun * exp( -0.45 * CLEAR * ( TOP - p.y ) ) * ( 0.45 + 1.5 * x );
        vec3  amb = mix( h.deep, h.near, clamp( 0.5 + 0.5 * n.y, 0.0, 1.0 ) ) * ( 0.5 + 0.9 * p.y / TOP );
        if ( fish )
        {
            float metal = mr.b, loud = band( clamp( int( 1.0 + 28.0 * vId ), 0, 31 ) );
            vec3  r = reflect( d, n ), f0 = mix( vec3( 0.04 ), base, metal );
            vec3  half_ = normalize( h.l - d );
            col = base * ( 1.0 - metal ) * ( 1.6 * sun * max( nl, 0.0 ) + 2.0 * amb );
            col += ( f0 + ( 1.0 - f0 ) * 0.5 * pow( 1.0 - nv, 5.0 ) )
                   * ( water( p, r, h ) * 1.6 + sun * 0.42 * ( 0.5 + 0.5 * r.y ) * ( 0.5 + 0.5 * r.y ) );
            col += f0 * sun * 1.8 * pow( max( dot( n, half_ ), 0.0 ), 26.0 );
            vec3 glow = tone( vId ) * loud * loud;
            col += glow * ( 6.0 * mr.r + 0.020 * base + 0.09 * pow( 1.0 - nv, 3.0 ) );
        }
        else
        {
            vec3 through = sun * base * vec3( 1.5, 1.3, 0.5 ) * max( -nl, 0.0 )
                           * ( 0.6 + 1.6 * pow( max( dot( d, h.l ), 0.0 ), 3.0 ) );
            col = base * ( 1.7 * sun * max( nl, 0.0 ) + 1.6 * amb ) + 3.2 * through * ( 1.0 - mr.r );
            col += sun * 0.06 * pow( max( dot( n, normalize( h.l - d ) ), 0.0 ), 18.0 );
            if ( mr.r > 0.3 ) // the floats: gas and light
            {
                int   k = int( vId ) % 12;
                float loud = smoothstep( 0.15, 0.80, audioChroma[k] );
                col += tone( float( k ) / 11.0 ) * loud * ( 0.4 + 0.9 * nv ) * 2.2 + sun * base * 0.35;
            }
        }
        vec3 clear = exp( -CLEAR * dist );
        col = col * clear + blue * ( 1.0 - clear );
    }
    col += shafts( d, dist, h );
    col += ( h.sun * 0.35 + 0.04 ) * specks( d, dist, px );
    fragColor = vec4( pow( 1.0 - exp( -1.65 * col ), vec3( 0.4545 ) ) + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 );
}
