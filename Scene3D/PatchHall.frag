#version 330 core
/*****************************************************************************\
 *                               PatchHall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PATCH HALL: a modular synthesiser as large as a cathedral.
 *
 *  Racks of eight modules, 24 m wide, stand as the walls of a hall that lean together overhead, or lie as the floor of
 * a valley over which one flies, the knobs like towers.  Cables as thick as an arm hang from jack to jack, across the
 * hall too, and light runs through them.  The photo is on the faceplates, over all racks, and on the screens.
 *
 *    audioBarPhase -> the light that leaves with every beat through the cables, the step that runs over the sequencers'
 *                     sixteen buttons; in calm music slow clocks of the scene's own
 *    audioSpectrum -> every module is a band, from the bass in the lowest row to the highs in the uppermost (in the
 * valley a row is a band): its jacks, its lamps, the meters, the curve on the screens (light only) sceneAdvance  ->
 * turns the knobs, with a slow wandering of their own audioSwell    -> the light from the hall's end (light only)
 *
 *  Per entry: formP 0 the hall, 1 the valley; viewP the camera's way (hall: along the middle, before the left wall;
 * valley: low, higher and from side to side); hueP the lamps' colours; warmP the light from the end, 0 cool .. 1 warm.
 *
 *  Models: Tools/workshop/synth.py, a rack and eight cables; 60 of each.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          sceneAdvance; ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial;       ///< The rack's material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The cables'.

uniform float formP; ///< 0 a hall, 1 a valley.
uniform float hueP;  ///< The lamps' colours, radians.
uniform float warmP; ///< The light from the end: 0 cool .. 1 warm.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
in vec3       vLocal;  ///< Position on the rack, metres; on a cable: metres along it, its length, round it.
in vec2       vPrint;  ///< Where in the picture over all racks, metres.
flat in int   vKind;   ///< 0 the backdrop, 1 a rack, 2 a knob, 3 a cable.
flat in ivec2 vRack;   ///< The rack: its number, the band of its first module.
flat in vec3  vDice;   ///< Three random numbers of the cable.
flat in vec3  vEye;    ///< The camera's place.

const float TURN = 6.2831853;          ///< A full turn.
const float WIDE = 24.0;               ///< A rack's width, metres.
const float HIGH = 8.2;                ///< From one row of racks to the next.
const vec2  CALM = vec2( 0.35, 0.75 ); ///< Where the slow clock takes over, from, to.
const float REACH = 44.0;              ///< How far one sees, metres.
const float PICTURE = 20.5;            ///< The picture's size over the racks, metres.
/// The left borders of a rack's modules, metres.
const float EDGE[9] = float[]( -12.0, -9.6, -5.4, -2.4, 0.0, 3.6, 6.0, 9.6, 12.0 );
const int   KNOBS = 21; ///< How many knobs a rack has.
/// The knobs of a rack: middle and radius, metres.
const vec3 KNOB[KNOBS] = vec3[](
    vec3( -10.80, 1.85, 0.66 ), vec3( -11.40, 0.35, 0.30 ), vec3( -10.20, 0.35, 0.30 ), vec3( -10.80, -0.55, 0.30 ),
    vec3( -8.70, -1.05, 0.32 ), vec3( -7.50, -1.05, 0.32 ), vec3( -6.30, -1.05, 0.32 ), vec3( -4.60, -1.15, 0.33 ),
    vec3( -3.20, -1.15, 0.33 ), vec3( -1.20, 1.95, 0.56 ), vec3( -1.20, 0.10, 0.56 ), vec3( 0.54, -1.05, 0.27 ),
    vec3( 1.38, -1.05, 0.27 ), vec3( 2.22, -1.05, 0.27 ), vec3( 3.06, -1.05, 0.27 ), vec3( 4.80, 1.85, 0.66 ),
    vec3( 4.20, 0.35, 0.30 ), vec3( 5.40, 0.35, 0.30 ), vec3( 4.80, -0.55, 0.30 ), vec3( 10.80, 1.95, 0.56 ),
    vec3( 10.80, 0.10, 0.56 ) );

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

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/**  How far a knob is turned: every one wanders slowly between its stops, the music's advance pushes it on.
 *
 * @param k  The knob. (in)
 * @param s  The rack's number. (in)
 *
 * @return
 *   The angle, radians, clockwise from the top.
 **/
float turned( int k, float s )
{
    vec3 h = dice( s * 23.0 + float( k ) + 3.0 );
    return 2.3 * sin( TURN * h.x + ( 0.05 + 0.10 * h.y ) * sceneTime + ( 0.4 + 0.9 * h.z ) * sceneAdvance );
}

/**  The photo at a coordinate, one picture a unit, to and fro beyond.
 *
 * @param uv  Coordinate. (in)
 * @param px  Its change from pixel to pixel. (in)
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

/**  A colour of the lamps.
 *
 * @param a  Where in their range, one turn a unit. (in)
 *
 * @return
 *   The colour.
 **/
vec3 hue( float a )
{
    vec3 h = 0.5 + 0.5 * cos( hueP + TURN * a + vec3( 0.0, 2.1, 4.2 ) );
    return mix( h * h * 1.3, vec3( 1.0, 0.80, 0.58 ), 0.14 );
}

/**  How loud a band is.
 *
 * @param b  The band. (in)
 *
 * @return
 *   0..1.
 **/
float loud( int b )
{
    b = clamp( b, 0, 31 );
    return clamp( 1.35 * ( 0.70 * audioSpectrumSlow[b] + 0.30 * audioSpectrum[b] ), 0.0, 1.0 );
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

/**  The light that all the haze carries: from the hall's end and out of its depth.
 *
 * @param d  View direction (unit). (in)
 *
 * @return
 *   The light of endless haze.
 **/
vec3 haze( vec3 d )
{
    vec3 tone = mix( vec3( 0.26, 0.40, 0.66 ), vec3( 0.80, 0.46, 0.24 ), warmP );
    tone = mix( tone, photo( vec2( 0.5 ), 0.5 ) * 1.3, 0.22 );
    float c = max( dot( d, normalize( vec3( 0.0, formP < 0.5 ? 0.03 : 0.10, 1.0 ) ) ), 0.0 );
    float low = formP < 0.5 ? smoothstep( 0.1, -0.7, d.y ) * 0.05 : 0.0;
    return tone * ( 0.012 + 0.11 * pow( c, 5.0 ) + 0.26 * pow( c, 34.0 ) + low ) * ( 0.75 + 0.55 * audioSwell );
}

/**  What a lamp on the rack shines like.
 *
 * @param p  Its place on the rack, metres. (in)
 * @param m  The module it is on, 0..7. (in)
 * @param b  The module's band. (in)
 *
 * @return
 *   Its light.
 **/
vec3 lamp( vec2 p, int m, int b )
{
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient ), l = loud( b ), tone = float( b ) / 32.0;
    vec3  c = hue( tone );
    if ( abs( p.y ) > 3.6 ) // the long lamps in the rails: a crest runs along them with every bar
        return c
               * ( 0.22 + 0.5 * l
                   + 0.9
                         * mix( crest( vPrint.x / 24.0 - audioBarPhase, 6.0 ),
                                crest( vPrint.x / 24.0 - 0.09 * sceneTime, 6.0 ), calm ) );
    if ( m == 2 && p.y > -0.45 ) // the sequencer: sixteen buttons
    {
        float n = floor( ( p.x + 5.3 ) / 0.7 ) + 4.0 * floor( ( 2.98 - p.y ) / 0.85 ),
              on = dice( n + 7.0 * float( vRack.x ) ).x;
        float run = mix( crest( n / 16.0 - audioBarPhase, 26.0 ), crest( n / 16.0 - 0.11 * sceneTime, 26.0 ), calm );
        return mix( c, vec3( 1.0, 0.92, 0.82 ), 0.5 * run )
               * ( 0.05 + 0.35 * step( 0.5, on ) + ( 0.5 + 1.6 * step( 0.5, on ) ) * run );
    }
    if ( m == 4 && p.y > -0.35 ) // the mixer: four meters beside the faders
    {
        float i = clamp( floor( ( p.x - 0.12 ) / 0.84 ), 0.0, 3.0 ), up = ( p.y + 0.2 ) / 3.1;
        if ( fract( ( p.x - 0.12 ) / 0.84 ) > 0.80 || fract( ( p.x - 0.12 ) / 0.84 ) < 0.08 )
            up *= 1.0;
        float on = smoothstep( up - 0.05, up + 0.05, 0.08 + 0.95 * loud( b + int( i ) ) );
        return hue( tone + 0.35 * up ) * ( 0.05 + 1.5 * on );
    }
    for ( int i = 0; i < KNOBS; ++i ) // the ring of small lamps round a large knob: lit as far as it is turned
    {
        vec2  d = p - KNOB[i].xy;
        float r = length( d );
        if ( KNOB[i].z > 0.45 && r < 1.45 * KNOB[i].z )
        {
            float a = atan( d.x, d.y ), on = smoothstep( 0.12, -0.12, a - turned( i, float( vRack.x ) ) );
            return c * ( 0.06 + ( 0.55 + 0.9 * l ) * on );
        }
    }
    return c * ( 0.18 + 1.5 * l ); // a jack's ring
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), col = vec3( 0.0 );
    if ( vKind == 0 )
        dist = 400.0;
    else
    {
        bool lead = vKind == 3;
        vec3 base = pow(
            ( lead ? texture( texMeshMaterial2, vec3( vUV, 0.0 ) ) : texture( texMeshMaterial, vec3( vUV, 0.0 ) ) ).rgb,
            vec3( 2.2 ) );
        vec3 mr = ( lead ? texture( texMeshMaterial2, vec3( vUV, 1.0 ) )
                         : texture( texMeshMaterial, vec3( vUV, 1.0 ) ) )
                      .rgb;
        vec3 m = ( lead ? texture( texMeshMaterial2, vec3( vUV, 2.0 ) ) : texture( texMeshMaterial, vec3( vUV, 2.0 ) ) )
                     .rgb;
        vec3 n0 = normalize( vNormal + 1e-5 );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) );
        vec3 n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        if ( !( dot( n, n ) > 0.5 && dot( n, n ) < 1.5 ) )
            n = n0; // a face seen from its edge has no frame for the map
        float rough = clamp( mr.g, 0.12, 1.0 ), metal = mr.b, code = lead ? 0.0 : mr.r, shade = 1.0;
        int   k = 0;
        while ( k < 7 && vLocal.x > EDGE[k + 1] )
            ++k;
        int  band = formP < 0.5 ? vRack.y + k : vRack.y;
        vec3 own = vec3( 0.0 ), l = normalize( formP < 0.5 ? vec3( 0.10, 0.62, 0.78 ) : vec3( 0.25, 0.42, 0.87 ) );

        if ( vKind == 1 && code > 0.12 && code < 0.38 ) // a faceplate: the photo as a print on anodised metal
        {
            float px = max( length( dFdx( vPrint ) ), length( dFdy( vPrint ) ) ) / PICTURE;
            float worn = clamp( dot( base, vec3( 1.1 ) ), 0.25, 1.15 );
            base = photo( vPrint / PICTURE + vec2( 0.5, 0.0 ), px ) * worn * 0.95 + 0.010;
            metal = 0.45;
            rough = 0.34;
            for ( int i = 0; i < KNOBS; ++i ) // the knobs' shadows
                shade *= 1.0
                         - 0.75
                               * smoothstep( 1.75, 0.85,
                                             length( vLocal.xy - KNOB[i].xy + vec2( 0.0, 0.25 * KNOB[i].z ) )
                                                 / KNOB[i].z );
        }
        else if ( code > 0.75 ) // a screen: the photo, and the spectrum as a curve of light
        {
            vec2  q = ( vLocal.xy - vec2( -7.5, 1.35 ) ) / vec2( 3.30, 2.70 ) + 0.5;
            float px = max( length( dFdx( q ) ), length( dFdy( q ) ) ), at = clamp( q.x, 0.0, 0.999 ) * 30.0, h = 0.0;
            int   i = int( at );
            float f = smoothstep( 0.0, 1.0, fract( at ) );
            h = 0.16 + 0.62 * clamp( mix( audioSpectrumSlow[i], audioSpectrumSlow[i + 1], f ), 0.0, 1.0 );
            float line = exp( -pow( ( q.y - h ) / ( 0.012 + 1.2 * px ), 2.0 ) ) + 0.35 * exp( -abs( q.y - h ) * 16.0 );
            vec2  g = abs( fract( q * vec2( 8.0, 6.0 ) ) - 0.5 );
            float grid = smoothstep( 0.47 - 6.0 * px, 0.5, max( g.x, g.y ) ) * smoothstep( 0.05, 0.01, px );
            float vign = smoothstep( 0.0, 0.10, min( min( q.x, 1.0 - q.x ), min( q.y, 1.0 - q.y ) ) );
            own = ( photo( q * vec2( 1.22, 1.0 ), px ) * 0.95 + 0.03 * grid + hue( float( band ) / 32.0 ) * line * 1.5 )
                  * ( 0.35 + 0.65 * vign );
            base = vec3( 0.02 );
            metal = 0.0;
        }
        else if ( code > 0.38 ) // a lamp
        {
            own = vKind == 2 ? mix( hue( float( band ) / 32.0 ), vec3( 1.0 ), 0.35 ) * ( 0.7 + 0.8 * loud( band ) )
                             : lamp( vLocal.xy, k, band );
            own = 1.5 * own + 0.35 * dot( own, vec3( 0.33 ) );
            base = vec3( 0.10 );
        }
        if ( lead ) // a cable: coloured rubber round a thread of light, or a plug
        {
            vec3  c = hue( 0.45 * vDice.z );
            float s = vPrint.x, calm = smoothstep( CALM.x, CALM.y, audioAmbient ), way = s / 13.0 + vDice.y;
            if ( vLocal.x > 0.05 && vLocal.x < 9.95 && metal < 0.4 && dot( base, vec3( 1.0 ) ) > 0.3 )
            {
                float run = mix( crest( way - 4.0 * audioBarPhase, 9.0 ), crest( way - 0.20 * sceneTime, 7.0 ), calm );
                // from near by it is a thin thread in dark rubber, from afar the whole cable shines
                float away = smoothstep( 3.0, 22.0, dist ),
                      core = pow( clamp( -dot( n0, d ), 0.0, 1.0 ), mix( 40.0, 1.5, away ) );
                own = c * ( 0.020 + run * ( 0.8 + 2.2 * loud( int( 50.0 * vDice.x ) ) ) )
                      * ( mix( 0.02, 0.25, away ) + 1.5 * core );
                base = mix( vec3( 0.03 ), c, 0.10 );
                rough = 0.34;
            }
        }

        float nv = max( dot( n, -d ), 0.0 ), nl = dot( n, l ), up = 0.5 + 0.5 * n.y;
        vec3  f0 = mix( vec3( 0.045 ), base, metal ), diff = base * ( 1.0 - 0.80 * metal );
        vec3  key = mix( vec3( 0.72, 0.86, 1.10 ), vec3( 1.20, 0.86, 0.60 ), warmP ) * ( 0.42 + 0.26 * audioSwell );
        float gloss = 2.0 / ( rough * rough * rough * rough + 0.006 );
        float spec = min( pow( max( dot( n, normalize( l - d ) ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 5.0 )
                     * smoothstep( 0.0, 0.1, nl );
        col = diff * key * ( ( 0.16 + 0.18 * up ) + 1.25 * max( nl, 0.0 ) ) * shade
              + f0 * spec * key * ( 0.3 + 0.7 * shade );
        col += f0 * haze( reflect( d, n ) ) * ( 1.5 + 8.0 * pow( 1.0 - nv, 4.0 ) ) * shade;
        if ( !lead ) // what the long lamps and the screen throw on the plates beside them
        {
            float r = 3.83 - abs( vLocal.y );
            col += hue( float( band ) / 32.0 ) * ( 0.10 + 0.55 * loud( band ) ) * ( diff + 0.35 * f0 ) * 2.4
                   / ( 0.35 + r * r * 1.2 );
            vec2 q = max( abs( vLocal.xy - vec2( -7.5, 1.35 ) ) - vec2( 1.65, 1.35 ), 0.0 );
            col += photo( vec2( 0.5 ), 0.4 ) * ( diff + 0.4 * f0 ) * 1.6 * exp( -1.3 * length( q ) )
                   * step( 0.001, length( q ) );
        }
        col += own;
    }
    col = min( col, vec3( 12.0 ) );
    float len = formP < 0.5 ? dist : dist * 1.15;
    col = mix( haze( d ), col, exp( -len / REACH ) * ( vKind == 0 ? 0.0 : smoothstep( 130.0, 95.0, dist ) ) );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
