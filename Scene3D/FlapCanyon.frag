#version 330 core
/*****************************************************************************\
 *                              FlapCanyon.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLAP CANYON: walls of split-flap modules, thousands of them, on whose cards the photo is printed.
 *
 *  Every module is a machine: a housing of dark steel, a stack of cards on a drum, one card that falls.  Every two bars
 * a wave runs over the walls, along them, in rings, aslant or from many places at once, and one picture turns into the
 * next card by card: the photo over the whole wall, in fields, panel by panel, as lozenges.  On every beat a crest of
 * cards lifts for a moment, and coloured light falls out from behind them.  A new photo comes module by module.
 *
 *    audioPhrasePos -> the waves that turn the cards; over a drone the scene's own clock and sceneAdvance push them on
 *    audioBarPhase  -> the crest of lifted cards on every beat; in calm music a slow clock of the scene's own
 *    audioSwell     -> how far they lift, the light from the canyon's end (light only)
 *    audioSpectrum  -> the long lamps between the panels: a band each (light only)
 *    audioKick      -> the light behind the cards, a little (light only)
 *
 *  Per entry: formP 0 a canyon, 1 a tunnel, 2 an arena; viewP the camera's way (canyon: along the middle, along a wall;
 *  arena: across it, along the wall); waveP the crest's figure; hueP the lamps' and the slots' colours.
 *
 *  Model: Tools/workshop/flaps.py, a panel of four by three modules; 270 panels.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial;       ///< The panel's material (colour, roughness and own light, normals).

uniform float formP; ///< 0 a canyon, 1 a tunnel, 2 an arena.
uniform float hueP;  ///< The lamps' colours, radians.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position in the module's own frame, metres.
in vec2      vPrint;  ///< Where on the board the print lies, metres (x along, y up).
flat in int  vFace;   ///< 0 the backdrop, 1 a housing, 2 a print.
flat in int  vCard;   ///< The print's number.
flat in vec4 vState;  ///< The module: column, how far its card is lifted 0..1, how late its next photo comes, height.
flat in vec3 vEye;    ///< The camera's place.

const float TURN = 6.2831853;          ///< A full turn.
const vec2  CELL = vec2( 1.0, 1.3 );   ///< A module's width and height, metres.
const float HALF = 6.6;                ///< The canyon's walls stand this far to both sides.
const float KNEE = 6.5;                ///< Up to here they are upright, metres; above they lean over it.
const float VAULT = 17.0;              ///< The radius of that bend.
const float PIPE = 5.7295780;          ///< The tunnel's radius: thirty-six modules round.
const float ARENA = 28.6478898;        ///< The arena's: a hundred and eighty.
const vec2  CALM = vec2( 0.35, 0.75 ); ///< Where the slow clock takes over, from, to.
const float REACH = 46.0;              ///< How far one sees, metres.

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

/**  Where the canyon's (or the tunnel's) middle line runs.
 *
 * @param z  Way along it, metres. (in)
 *
 * @return
 *   Its place to the side (x) and its slope (y).
 **/
vec2 bend( float z )
{
    vec2 b = vec2( 4.6 * sin( 0.050 * z ) + 1.7 * sin( 0.117 * z + 1.0 ),
                   0.230 * cos( 0.050 * z ) + 0.199 * cos( 0.117 * z + 1.0 ) );
    return formP > 0.5 ? 0.5 * b : b; // the tunnel winds less: its rings would step apart
}

/**  The photo on a print: every picture keeps its own proportions, the larger side is cut.
 *
 * @param uv   Coordinate, one picture a unit, mirrored beyond. (in)
 * @param px   Its change from pixel to pixel. (in)
 * @param lag  How late the next photo comes here, 0..1 of a third of the cross-fade. (in)
 *
 * @return
 *   The colour, linear light.
 **/
vec3 photo( vec2 uv, float px, float lag )
{
    float next = smoothstep( 0.30, 0.70, clamp( ( 1.0 - interpolation ) * 1.35 - 0.35 * lag, 0.0, 1.0 ) );
    uv = 1.0 - abs( 1.0 - 2.0 * fract( 0.5 * uv ) ); // to and fro
    vec2 s0 = vec2( textureSize( tex0, 0 ) ), s1 = vec2( textureSize( tex1, 0 ) );
    vec2 u0 = 0.5 + ( uv - 0.5 ) * 0.96 * min( s0.x, s0.y ) / s0,
         u1 = 0.5 + ( uv - 0.5 ) * 0.96 * min( s1.x, s1.y ) / s1;
    vec3 a = textureLod( tex0, u0, log2( max( px * min( s0.x, s0.y ), 1.0 ) ) ).rgb;
    vec3 b = textureLod( tex1, u1, log2( max( px * min( s1.x, s1.y ), 1.0 ) ) ).rgb;
    return pow( mix( a, b, next ), vec3( 2.2 ) );
}

/**  What is printed on a card: one of four ways to lay the photo over the board.
 *
 * @param n     The card's number. (in)
 * @param p     Place on the board, metres. (in)
 * @param px    What a pixel covers there, metres. (in)
 * @param lag   How late the next photo comes here, 0..1. (in)
 *
 * @return
 *   The colour, linear light.
 *
 * Round a tunnel and an arena the pictures come out even: their widths divide the way round.
 **/
vec3 print( int n, vec2 p, float px, float lag )
{
    int  k = n % 4;
    vec4 wide = formP < 0.5 ? vec4( 15.6, 7.8, 4.0, 11.0 ) : formP < 1.5 ? vec4( 9.0, 4.5, 3.0, 6.3639610 )
                                                                         : vec4( 22.5, 11.25, 4.0, 12.7279221 );
    if ( formP > 0.5 && formP < 1.5 && k == 2 )
        return photo( p / vec2( 3.0, 3.9 ), px / 3.5, lag );
    if ( k == 3 ) // lozenges
        p = vec2( p.x + p.y, p.y - p.x ) * 0.70710678;
    if ( k == 2 )
        return photo( p / vec2( 4.0, 3.9 ), px / 4.0, lag );
    return photo( p / wide[k], px / wide[k], lag );
}

/**  The colour of the light in a column of the board.
 *
 * @param c  The column, metres. (in)
 *
 * @return
 *   The colour.
 **/
vec3 hue( float c )
{
    vec3 h = 0.5 + 0.5 * cos( hueP + 0.11 * c + vec3( 0.0, 2.1, 4.2 ) );
    return mix( h * h * 1.3, vec3( 1.0, 0.86, 0.70 ), 0.12 );
}

/**  How bright the long lamp beside a column burns: a band of the spectrum, up and down again along the board.
 *
 * @param c  The column, metres. (in)
 *
 * @return
 *   0..1.
 **/
float loud( float c )
{
    float i = floor( c / 4.0 + 0.5 );
    int   b = int( abs( mod( i, 30.0 ) - 15.0 ) * 1.7 );
    return clamp( 1.3 * ( 0.75 * audioSpectrumSlow[b] + 0.25 * audioSpectrum[b] ), 0.0, 1.0 );
}

/**  The light from the canyon's end, that all the haze carries.
 *
 * @param d  View direction (unit). (in)
 *
 * @return
 *   The light of endless haze.
 **/
vec3 haze( vec3 d )
{
    vec3  tone = mix( photo( vec2( 0.5 ), 0.5, 0.5 ), vec3( 0.30, 0.42, 0.60 ), 0.55 );
    float slope = formP > 1.5 ? 0.0 : bend( vEye.z + 40.0 ).y;
    vec3  end = normalize( vec3( slope, 0.10, 1.0 ) );
    float c = formP > 1.5 ? 0.25 + 0.4 * max( d.y, 0.0 ) : max( dot( d, end ), 0.0 );
    return tone * ( 0.030 + 0.16 * pow( c, 6.0 ) + 0.20 * pow( c, 40.0 ) ) * ( 0.8 + 0.5 * audioSwell );
}

/**  What a mirror on the floor shows of the board: its pictures and its lamps, blurred.
 *
 * @param o     Where the ray begins. (in)
 * @param d     Its direction (unit, upwards). (in)
 * @param soft  How much the floor blurs, metres a metre. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirror( vec3 o, vec3 d, float soft )
{
    float run, along, high;
    if ( formP < 0.5 )
    {
        // to the wall as if it ran on straight from here: one step, so that nothing jumps where the canyon winds
        vec2  b = bend( o.z );
        float rate = d.x - d.z * b.y, side = rate > 0.0 ? 1.0 : -1.0;
        run = clamp( ( HALF - side * ( o.x - b.x ) ) / max( abs( rate ), 0.02 ), 0.0, 90.0 );
        along = o.z + d.z * run;
    }
    else
    {
        float b = dot( o.xz, d.xz ), a = max( dot( d.xz, d.xz ), 1e-4 );
        run = ( sqrt( max( b * b - a * ( dot( o.xz, o.xz ) - ARENA * ARENA ), 0.0 ) ) - b ) / a;
        vec2 h = o.xz + d.xz * run;
        along = mod( 180.0 * atan( h.x, h.y ) / TURN, 180.0 );
    }
    high = o.y + d.y * run;
    vec2  at = vec2( along, high );
    vec3 c = mix( print( vCard, at, 0.25 + soft * run, 0.5 ), print( vCard + 1, at, 0.25 + soft * run, 0.5 ), vState.x )
             * 0.36;
    float slit = 4.0 * abs( fract( along / 4.0 + 0.5 ) - 0.5 ), wide = 0.10 + 0.7 * soft * run;
    c += hue( along ) * ( 0.10 + 1.3 * loud( along ) ) * exp( -slit * slit / ( wide * wide ) ) * 0.10 / wide;
    float top = formP < 0.5 ? 16.0 : 23.4;
    c *= smoothstep( top + 1.0, top - 1.0, high );
    // far down the canyon a mirrored ray slides along the wall and finds no place of its own: only haze is left there
    return mix( haze( d ), c, exp( -run / REACH ) * smoothstep( 46.0, 14.0, run ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), col = vec3( 0.0 );
    if ( vFace == 0 )
    {
        dist = 200.0;
        if ( ( formP < 0.5 || formP > 1.5 ) && d.y < -1e-3 ) // the floor: black stone, polished
        {
            dist = vEye.y / -d.y;
            vec3  w = vEye + d * dist;
            float fres = 0.05 + 0.75 * pow( 1.0 - clamp( -d.y, 0.0, 1.0 ), 4.0 );
            vec2  g = abs( fract( w.xz / 2.0 ) - 0.5 ) * 2.0; // its slabs
            float px = 0.002 * dist / max( -d.y, 0.05 ),
                  seam = smoothstep( 0.012 + px, 0.006, 1.0 - max( g.x, g.y ) ) * 0.5;
            col = mirror( w, vec3( d.x, -d.y, d.z ), 0.10 ) * fres * ( 1.0 - seam );
        }
    }
    else
    {
        vec3 base = pow( texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb, vec3( 2.2 ) );
        vec3 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb,
             m = texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb;
        vec3 n0 = normalize( vNormal + 1e-5 );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) );
        vec3 n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        if ( !( dot( n, n ) > 0.5 && dot( n, n ) < 1.5 ) )
            n = n0; // a face seen from its edge has no frame for the map
        float rough = clamp( mr.g, 0.12, 1.0 ), metal = mr.b, nv = max( dot( n, -d ), 0.0 ), shine = 1.0;
        bool  sheet = vFace == 2 && mr.r > 0.54;
        float ao = min( dot( base, vec3( 1.0 ) ), 1.0 );
        if ( sheet )
        {
            float px = max( length( dFdx( vPrint ) ), length( dFdy( vPrint ) ) );
            vec3  pic = print( vCard, vPrint, px, vState.z );
            pic = max( mix( vec3( dot( pic, vec3( 0.3, 0.6, 0.1 ) ) ), pic, 1.25 ), 0.0 );
            base = pic * ( 0.45 + 0.55 * ao ) * 1.25;
            metal = 0.0;
            rough = 0.40;
        }
        vec3 f0 = mix( vec3( 0.05 ), base, metal ), diff = base * ( 1.0 - 0.85 * metal );
        // the light from the end of the canyon, high above the haze
        float slope = formP > 1.5 ? 0.0 : bend( vEye.z + vPos.z + 20.0 ).y;
        vec3  l = formP > 1.5 ? normalize( vec3( 0.15, 1.0, 0.25 ) ) : normalize( vec3( slope, 0.42, 1.0 ) );
        vec3  key = mix( vec3( 1.0, 0.93, 0.84 ), photo( vec2( 0.5 ), 0.5, 0.5 ) * 1.6, 0.3 )
                    * ( 0.75 + 0.45 * audioSwell );
        float gloss = 2.0 / ( rough * rough * rough * rough + 0.006 ), nl = dot( n, l );
        float spec = min( pow( max( dot( n, normalize( l - d ) ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 4.0 )
                     * step( 0.0, nl );
        col = diff * ( 0.34 + 1.55 * max( nl, 0.0 ) ) * key + f0 * spec * key * 0.8;
        col += f0 * haze( reflect( d, n ) ) * ( 1.0 + 8.0 * pow( 1.0 - nv, 4.0 ) );

        // the long lamps beside every fourth column
        float c = vPrint.x, near = 4.0 * abs( fract( c / 4.0 + 0.5 ) - 0.5 );
        vec3  lamp = hue( c ) * ( 0.10 + 1.30 * loud( c ) );
        col += lamp * ( diff + 0.3 * f0 ) * 0.55 / ( 0.30 + near * near * 2.2 ) * smoothstep( 2.0, 1.0, near );
        if ( !sheet && mr.r > 0.3 )
            col = abs( vLocal.x ) > 0.45 ? lamp * 2.6 + 0.35 * lamp.g
                                         : hue( vState.x + 20.0 ) * ( 0.10 + 1.5 * vState.y );

        // the light behind a lifted card falls on the one under it and on its own back
        float slot = vState.y * vState.y * ( 0.85 + 0.35 * audioKick );
        vec3  glow = hue( vState.x + 9.0 * vState.w / 15.0 + 25.0 );
        if ( abs( vLocal.x ) < 0.49 && abs( vLocal.y ) < 0.625 )
        {
            float up_ = vLocal.y > 0.0 ? 1.0 : 0.35;
            col += glow * slot * up_ * ( diff * 1.6 + 0.10 * ao ) * exp( -1.6 * abs( vLocal.y ) );
        }
    }
    col = min( col, vec3( 12.0 ) );
    float len = min( dist, 200.0 );
    col = mix( haze( d ), col, exp( -len / REACH ) );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
