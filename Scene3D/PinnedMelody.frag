#version 330 core
/*****************************************************************************\
 *                              PinnedMelody.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PINNED MELODY: the inside of a music box, large as a hall; the barrel turns, its pins lift the comb's steel teeth.
 *
 *  The pins are a tune: broken chords, a bass, a melody.  A tooth is bent up by the pin that comes along, slips off it
 *  and trembles; in that moment it lights up.  A lamp hangs over brass, blued screws and walnut, a tall
 *  window stands behind them; in the dark hang other lamps, out of focus.
 *
 *    audioSpectrum -> the comb: every tooth glows as loud as its band, the bass on the left; what it plucks shines
 *                     with it
 *    sceneAdvance  -> the barrel turns faster where the music has more in it
 *    audioBarPhase -> on every beat a gleam runs over the comb, from the bass to the treble (over a drone every 7 s)
 *    audioChroma   -> the lamps far off in the dark, which the brass mirrors: each belongs to a pitch class
 *    audioSwell    -> the lamp's and the window's light (light only)
 *    audioKick     -> the glow in the haze over the comb (light only)
 *
 *  Per entry: viewP 0 along the comb, 1 over the barrel, 2 close over the tips of the teeth, 3 the whole works; hueP
 *  the colours of the notes; coolP 0 lamplight at dusk .. 1 moonlight.  Models: Tools/workshop/tune.py.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          sceneAdvance;          ///< The music's advance since this activation (never jumps).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioChroma[12];       ///< Loudness of the twelve pitch classes, 0..1.
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The barrel's material (colour, roughness, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The works' material.

uniform float hueP;  ///< The colours of the notes, radians.
uniform float coolP; ///< 0 lamplight at dusk .. 1 moonlight.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
flat in int  vPart;   ///< 0 the case, 1 the barrel, 2 the works, 3 a tooth, 4 the pinion.
flat in vec3 vEye;    ///< The camera's place.

const float TURN = 6.2831853;                   ///< A full turn.
const float TEETH = 48.0;                       ///< The comb's teeth, one unit apart.
const float STEPS = 96.0;                       ///< Steps of the tune round the barrel.
const float OFF = 0.060;                        ///< So far over the horizontal a pin lets go of its tooth, radians.
const vec3  COMB = vec3( -10.30, -19.5, -6.0 ); ///< Where the teeth end, where the shortest begins, the longest more.
/// The tune (Tools/workshop/tune.py, score()): for every tooth the steps that have a pin, as bits, twenty-four a
/// number.
const int TUNE[192] = int[192]( 0, 0, 0, 0, 0, 0, 266240, 0,
                                0, 65, 0, 65, 0, 0, 0, 0,
                                0, 266240, 0, 266240, 0, 0, 0, 0,
                                266240, 0, 2097152, 0, 0, 512, 0, 512,
                                0, 0, 65536, 0, 65, 2097168, 65, 2097168,
                                0, 0, 1064960, 0, 2097152, 65796, 0, 65601,
                                0, 0, 0, 0, 65536, 266240, 4259840, 4259840,
                                512, 0, 512, 0, 4259840, 1040, 8519680, 260,
                                16, 2080, 32784, 520, 0, 1064968, 0, 266753,
                                266305, 2129985, 799760, 533520, 0, 2101248, 262144, 262144,
                                532480, 4259970, 0, 2080, 262144, 64, 0, 8,
                                1065220, 8519680, 9584705, 2129920, 2130440, 35628, 2130050, 3166338,
                                2101761, 262665, 2101312, 64, 1040, 565248, 260, 4792320,
                                0, 262144, 0, 0, 13314080, 1048576, 520, 1170,
                                32776, 0, 513, 8519680, 0, 5058568, 0, 9617408,
                                9584770, 33938, 4795570, 2925, 68, 1049092, 8, 0,
                                8, 11980800, 2396673, 0, 1, 65600, 4096, 0,
                                1174, 8389193, 2340, 0, 64, 4194305, 65541, 0,
                                8388608, 0, 0, 4096, 2925, 8388608, 4608, 8388608,
                                1048576, 0, 294976, 4456448, 12582912, 0, 4, 0,
                                576, 0, 8454144, 1052672, 2396160, 0, 8, 4,
                                1048576, 0, 4194304, 14979073, 4460544, 0, 8650752, 1310720,
                                512, 0, 585, 66120, 65536, 0, 0, 0,
                                4096, 0, 4194304, 4, 32768, 0, 1048576, 72 );

const vec3 WINDOW = vec3( -0.557, 0.706, 0.437 ); ///< Direction to the middle of the window (unit).
const vec3 DESK = vec3( -9.0, 21.0, -23.0 );      ///< Where the lamp hangs that lights the works.

/**  How far the barrel has turned, counted in steps of the tune (the same function in the .vert).
 *
 * @return
 *   The steps since a tooth's first pin let go of it.
 **/
float steps()
{
    return 24.0 + 1.5 * sceneTime + 14.0 * sceneAdvance;
}

/**  Is there a pin (the same function in the .vert)?
 *
 * @param j  The tooth, 0 the lowest. (in)
 * @param s  The step, any whole number. (in)
 *
 * @return
 *   1 a pin, 0 none.
 **/
float pin( int j, float s )
{
    int k = int( mod( s, STEPS ) + 0.5 );
    return float( ( TUNE[4 * j + k / 24] >> ( k % 24 ) ) & 1 );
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

/**  A note's colour.
 *
 * @param j  The tooth, 0 the lowest .. 47. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( float j )
{
    vec3 c = 0.5 + 0.5 * cos( hueP + 0.055 * j + vec3( 0.0, 2.0, 4.0 ) );
    return 0.04 + c * c;
}

/**  How brightly a tooth glows: its band, more so just after its pin has let go of it, and the gleam of the beat.
 *
 * @param j  The tooth, 0 the lowest .. 47. (in)
 *
 * @return
 *   0..2.
 *
 * The treble, weaker in most music, is raised.
 **/
float sound( float j )
{
    int   i = clamp( int( j + 0.5 ), 0, 47 );
    float loud = min( band( 1 + i * 28 / 47 ) * ( 0.85 + 0.018 * j ), 1.0 ), now = steps(), f = fract( now );
    float hit = pin( i, floor( now ) ) * exp( -2.6 * f ) + pin( i, floor( now ) + 1.0 ) * smoothstep( 0.93, 1.0, f );
    vec2  p = fract( vec2( 4.0 * audioBarPhase, sceneTime / 7.0 ) ), e = ( vec2( j ) - 60.0 * p + 4.0 ) / 3.0;
    vec2  on = exp( -e * e );
    return loud * loud * 0.75 + hit * ( 0.18 + 0.95 * loud )
           + 0.16 * mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) ) * ( 0.3 + 0.7 * loud );
}

/**  The window's light.
 *
 * @return
 *   The light: a blue dusk, or the moon.
 **/
vec3 moon()
{
    return mix( vec3( 0.20, 0.32, 0.62 ), vec3( 0.62, 0.82, 1.15 ), coolP ) * ( 0.72 + 0.40 * audioSwell );
}

/**  The light of the hall in a direction: a tall window with bars, and far lamps in the dark, out of focus.
 *
 * @param d     The direction (unit). (in)
 * @param soft  How blurred the picture is, 0..1. (in)
 *
 * @return
 *   The light.
 **/
vec3 room( vec3 d, float soft )
{
    vec3  lamp = moon();
    vec3  right = normalize( cross( vec3( 0.0, 1.0, 0.0 ), WINDOW ) ), top = cross( WINDOW, right );
    float f = max( dot( d, WINDOW ), 0.02 ), w = 0.015 + 0.55 * soft;
    vec2  q = vec2( dot( d, right ), dot( d, top ) ) / f,
          e = smoothstep( vec2( w ), vec2( -w ), abs( q ) - vec2( 0.34, 0.62 ) );
    vec2  bar = smoothstep( 0.012 + w, 0.030 + w,
                            abs( fract( q / vec2( 0.34, 0.31 ) + vec2( 0.5, 0.5 ) ) - 0.5 ) * vec2( 0.34, 0.31 ) );
    float win = e.x * e.y * mix( bar.x * bar.y, 0.85, smoothstep( 0.02, 0.10, soft ) ) * step( 0.021, f )
                / ( 1.0 + 4.0 * soft * soft );
    vec3  col = mix( vec3( 0.007, 0.005, 0.005 ), vec3( 0.004, 0.007, 0.015 ), smoothstep( -0.3, 0.8, d.y ) );
    col += lamp * ( 4.5 * win + 0.030 * pow( max( dot( d, WINDOW ), 0.0 ), 3.0 ) );
    int many = soft > 0.01 ? 40 : 120; // a blurred picture needs only the first ones
    for ( int i = 0; i < many; ++i )   // the lamps: round discs, each for a pitch class
    {
        float x = float( i ), k = fract( 0.7548777 * x ), y = -0.16 + 0.60 * k * k, a = 2.399963 * x + 0.35;
        vec3  at = vec3( sqrt( 1.0 - y * y ) * sin( a ), y, sqrt( 1.0 - y * y ) * cos( a ) );
        float size = 0.013 + 0.030 * fract( 0.5698403 * x ) * fract( 0.5698403 * x ),
              r = sqrt( max( 2.0 - 2.0 * dot( d, at ), 0.0 ) );
        float blur = 0.005 + 0.42 * soft, wide = size + 0.5 * blur, loud = smoothstep( 0.1, 0.9, audioChroma[i % 12] );
        float disc = smoothstep( wide + blur, max( wide - blur, 0.0 ), r ) * size * size / ( wide * wide );
        disc *= 0.70 + 0.30 * smoothstep( 0.6 * size, size, r ); // a lens draws a brighter rim
        vec3 dye = mix( vec3( 1.0, 0.56, 0.20 ), tone( float( i % 12 ) * 4.0 ), 0.10 + 0.60 * loud );
        col += dye * disc * ( 0.40 + 2.6 * loud ) * ( 0.35 + 1.1 * fract( 0.3 * x ) );
    }
    return col;
}

/**  How much of a light a place sees past the barrel and through the comb.
 *
 * @param p   The place. (in)
 * @param to  The direction to the light (unit). (in)
 *
 * @return
 *   0 in the shadow .. 1.
 **/
float open( vec3 p, vec3 to )
{
    vec2  l = normalize( to.yz + vec2( 1e-4, 0.0 ) ), q = p.yz;
    float s = -dot( q, l ), off = length( q + l * s ), w = 0.6 + 0.05 * max( s, 0.0 ), dark = 0.0;
    float x = p.x + to.x * s / max( length( to.yz ), 1e-3 );
    if ( s > 0.0 )
        dark = smoothstep( 10.2 + w, 10.2 - w, off ) * smoothstep( 25.0 + w, 25.0 - w, abs( x ) );
    s = -p.y / max( to.y, 0.05 );
    if ( s > 0.6 )
    {
        vec3 c = p + to * s;
        w = 0.05 + 0.06 * s;
        float comb = smoothstep( 24.0 + w, 24.0 - w, abs( c.x ) ) * smoothstep( -10.3 + w, -10.3 - w, c.z );
        dark = max( dark, 0.94 * comb * smoothstep( -30.0 - w, -30.0 + w, c.z ) );
    }
    return 1.0 - dark;
}

/**  The case's lid, which stands open behind the works: walnut with an inlay of brass.
 *
 * @param p     Where one looks from. (in)
 * @param d     The direction (unit). (in)
 * @param lamp  The light of the lamp over the works. (in)
 * @param soft  How blurred the picture is, 0..1. (in)
 * @param back  What is seen past it. (in)
 *
 * @return
 *   The light.
 **/
vec3 lid( vec3 p, vec3 d, vec3 lamp, float soft, vec3 back )
{
    float s = ( 32.0 - p.z ) / max( d.z, 1e-3 ), w = 0.04 + ( 0.0012 + soft ) * s;
    vec2  q = p.xy + d.xy * s, e = vec2( 47.0, 20.0 ) - abs( q - vec2( 0.0, 5.0 ) );
    if ( d.z < 0.01 || min( e.x, e.y ) < -w )
        return back;
    float grain = sin( 1.9 * q.y + 1.6 * sin( 0.13 * q.x + 0.31 * q.y ) + 0.5 * sin( 0.9 * q.x + 5.0 * q.y ) );
    vec3  wood = vec3( 0.150, 0.062, 0.026 ) * ( 0.80 + 0.20 * grain );
    // the inlay: a double border, a sun of sixteen rays in two rings
    vec2  c = q - vec2( 0.0, 5.0 );
    float r = length( c ), rim = min( e.x, e.y ), ray = abs( fract( atan( c.x, c.y ) / 6.2831853 * 16.0 ) - 0.5 );
    float line = min( min( abs( rim - 2.4 ), abs( rim - 3.3 ) ), min( abs( r - 14.0 ), abs( r - 12.6 ) ) );
    line = min( line, max( ( 0.5 - ray ) * 6.2831853 / 16.0 * r - 1.1 * max( 1.0 - r / 11.8, 0.0 ),
                           max( r - 11.8, 2.2 - r ) ) );
    float gold = ( 1.0 - smoothstep( 0.11, 0.11 + w, line ) ) * min( 1.0, 0.22 / w );
    vec3  at = vec3( q, 32.0 ), to = DESK - at;
    float d2 = dot( to, to ), shade = open( at - vec3( 0.0, 0.0, 0.1 ), to / sqrt( d2 ) );
    vec3  light = lamp * 2600.0 / ( d2 + 40.0 ) * -to.z / sqrt( d2 ) * ( 0.06 + 0.94 * shade );
    vec3  col = mix( wood, vec3( 0.75, 0.46, 0.15 ), gold ) * ( 0.75 * light + 0.030 * lamp );
    return mix( back, col, smoothstep( -w, w, min( e.x, e.y ) ) );
}

/**  The barrel as the polished steel of the comb mirrors it.
 *
 * @param p     The place on the steel. (in)
 * @param r     The mirrored direction (unit). (in)
 * @param lamp  The light of the lamp over the works. (in)
 * @param seen  What it would mirror if the barrel were not there. (in)
 *
 * @return
 *   The light.
 **/
vec3 barrel( vec3 p, vec3 r, vec3 lamp, vec3 seen )
{
    float a = max( dot( r.yz, r.yz ), 1e-4 ), b = dot( p.yz, r.yz ), c = dot( p.yz, p.yz ) - 100.0, e = b * b - a * c;
    if ( b > 0.0 || c < 0.5 || e < 0.0 )
        return seen;
    vec3  q = p + r * ( -b - sqrt( e ) ) / a, n = vec3( 0.0, q.yz / 10.0 ), to = DESK - q;
    float d2 = dot( to, to ), nl = max( dot( n, to ) / sqrt( d2 ), 0.0 ), j = clamp( q.x + 23.5, 0.0, 47.0 );
    float gleam = pow( max( dot( reflect( r, n ), to ) / sqrt( d2 ), 0.0 ), 40.0 ),
          low = length( q.yz - vec2( 0.2, -10.6 ) );
    vec3  gold = vec3( 0.80, 0.50, 0.17 ) * lamp * 900.0 / ( d2 + 40.0 ) * ( 0.13 * nl + 1.6 * gleam )
                 + vec3( 0.020, 0.012, 0.005 );
    gold += tone( j ) * sound( j ) * 0.55 / ( 0.5 + low * low );
    return mix( gold, seen, smoothstep( 25.2, 25.8, abs( q.x ) ) );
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
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), p = vEye + vPos, col;
    vec3  lamp = mix( vec3( 1.0, 0.68, 0.36 ), vec3( 0.70, 0.60, 0.52 ), coolP ) * ( 0.76 + 0.36 * audioSwell );
    if ( vPart == 0 )
    {
        col = lid( vEye, d, lamp, 0.0, room( d, 0.0 ) );
        dist = 90.0;
    }
    else
    {
        bool first = vPart == 1;
        vec3 base = first ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb
                          : texture( texMeshMaterial2, vec3( vUV, 0.0 ) ).rgb;
        vec3 mr = first ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                        : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
        vec3 m = first ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                       : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        base = pow( base, vec3( 2.2 ) );
        m = m * 2.0 - 1.0;
        vec3 n0 = normalize( vNormal );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) ); // at its outline a surface is seen edge-on
        vec3  n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
        vec3  nx = dFdx( n0 ), ny = dFdy( n0 );
        float turn = min( 0.5 * ( dot( nx, nx ) + dot( ny, ny ) ), 0.5 ); // the highlight on a thin rod widens
        float rough = clamp( mr.g, 0.05, 1.0 ), metal = mr.b, nv = max( dot( n, -d ), 0.0 ),
              sun = open( p + n * 0.05, WINDOW );
        vec3  f0 = mix( vec3( 0.04 ), base, metal ), diff = base * ( 1.0 - metal ), r = reflect( d, n );
        float soft = clamp( rough * rough * 2.2 + sqrt( turn ), 0.0, 1.0 );
        vec3  fres = f0 + ( 1.0 - f0 ) * 0.7 * pow( 1.0 - nv, 5.0 );
        // what the metal mirrors: the window where nothing stands before it, else the works in their own half-light
        float hides = smoothstep( 0.3, 0.8, dot( r, WINDOW ) );
        vec3  seen = room( r, soft ) * mix( 1.0, 0.10 + 0.90 * sun, hides );
        seen += vec3( 0.085, 0.056, 0.026 ) * lamp * smoothstep( 0.2, -0.6, r.y );
        // the lamp over the works: a pool of light, a gleam on everything that is round
        vec3  to = DESK - p;
        float d2 = dot( to, to ), gloss = 2.0 / ( pow( rough, 4.0 ) + 0.004 + turn );
        to /= sqrt( d2 );
        vec3 pool = lamp * 900.0 / ( d2 + 40.0 ) * open( p + n * 0.05, to ) * smoothstep( -0.05, 0.75, to.y );
        if ( p.y < -14.0 ) // the table under it all: a round pool of lamplight
            pool *= 1.0 + 3.5 * exp( -dot( p.xz - DESK.xz, p.xz - DESK.xz ) / 1100.0 );
        float nl = max( dot( n, to ), 0.0 ),
              gleam = pow( max( dot( n, normalize( to - d ) ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125;
        seen = lid( p, r, lamp, soft, seen );
        if ( vPart > 1 )
            seen = barrel( p, r, lamp, seen );
        col = fres * seen
              + pool * ( ( 0.9 * diff + 0.13 * f0 ) * nl + f0 * min( gleam, 6.0 ) * smoothstep( 0.0, 0.1, nl ) );
        col += moon() * ( 1.6 * diff + 0.30 * f0 ) * max( dot( n, WINDOW ), 0.0 ) * sun;
        col += ( diff + 0.35 * f0 ) * ( vec3( 0.010, 0.011, 0.017 ) + lamp * 0.020 * ( 0.7 + 0.5 * n.y ) );
        // the notes: the teeth glow towards their tips, and what lies next to them catches it
        float j = clamp( p.x + 23.5, 0.0, 47.0 ), tip = smoothstep( -22.0, COMB.x, p.z );
        if ( vPart == 3 )
        {
            float loud = sound( floor( j + 0.5 ) );
            col += tone( floor( j + 0.5 ) ) * loud * ( 0.05 + 1.35 * pow( tip, 5.0 ) )
                   * ( 0.25 + 0.75 * max( n0.y, 0.0 ) );
        }
        else if ( abs( p.x ) < 26.0 )
        {
            float i = floor( j ), mixed = mix( sound( i ), sound( min( i + 1.0, 47.0 ) ), j - i );
            vec3  q = vec3( 0.0, 0.2 - p.y, COMB.x - 0.3 - p.z );
            float q2 = dot( q, q );
            col += tone( j ) * mixed * ( diff + 0.8 * f0 )
                   * ( 0.25 + 0.75 * max( dot( n, q ) / sqrt( q2 + 1e-3 ), 0.0 ) ) * 3.0 / ( 0.7 + q2 );
        }
    }
    // the haze: the window's light in it, and the notes' over the tips of the teeth
    float len = min( dist, 90.0 );
    col = col * exp( -0.008 * len )
          + moon() * 0.030 * ( 1.0 - exp( -0.012 * len ) ) * ( 0.4 + 0.9 * pow( max( dot( d, WINDOW ), 0.0 ), 2.0 ) );
    vec2  e = vec2( 0.4, COMB.x ) - vEye.yz;
    float t = dot( e, d.yz ) / max( dot( d.yz, d.yz ), 1e-4 );
    if ( t > 0.0 )
    {
        float x = vEye.x + d.x * t, off = length( e - d.yz * t ), i = clamp( x + 23.5, 0.0, 47.0 ), k = floor( i );
        float loud = mix( sound( k ), sound( min( k + 1.0, 47.0 ) ), i - k );
        col += tone( i ) * loud * ( 1.0 + 0.4 * audioKick ) * 0.16 * exp( -off / 0.9 )
               * smoothstep( 25.0, 23.0, abs( x ) ) * smoothstep( -0.8, 0.8, dist - t );
    }
    fragColor = vec4( pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) ) + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 );
}
