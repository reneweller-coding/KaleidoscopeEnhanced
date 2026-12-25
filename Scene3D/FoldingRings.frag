#version 330 core
/*****************************************************************************\
 *                             FoldingRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOLDING RINGS: kaleidocycles as large as houses, rings of tetrahedra that turn inside out without end.
 *
 *  Every link is a tetrahedron of brass frames and lit glass, hinged to the next at two opposite edges; the ring as a
 * whole turns through its own middle, and with every quarter of the turn other faces come to the front.  The photo is
 * in the glass, mirrored at every hinge, so a ring is a kaleidoscope whose mirrors move.  The rings stand one behind
 * the other as a tunnel, lie one inside the other (eight, twenty, thirty-two links that never touch), or are stacked as
 * columns.
 *
 *    audioPhrasePos -> the rings turn inside out once in a phrase; a slow turning of their own and sceneAdvance carry
 * them on where no beat is known audioBarPhase  -> a wave of light from the middle outwards on every beat, or down the
 * tunnel; in calm music a slow one audioSpectrum  -> the light in the glass, a band for every pair of mirrored links
 * (light only) audioSwell     -> the light behind the rings (light only)
 *
 *  Per entry: formP 0 the tunnel, 1 rings in rings, 2 columns; viewP the camera's way; hueP the lamps' colours; warmP
 * the light, 0 cool .. 1 warm.
 *
 *  Model: Tools/workshop/folds.py, one link; 240 of them.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial;       ///< The link's material (colour, roughness and own light, normals).

uniform float formP; ///< 0 a tunnel of rings, 1 rings in rings, 2 columns of rings.
uniform float hueP;  ///< The lamps' colours, radians.
uniform float warmP; ///< The light: 0 cool .. 1 warm.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
in vec3       vLocal;  ///< Position in the link's own frame, metres.
flat in int   vKind;   ///< 0 the backdrop, 1 a link.
flat in ivec4 vLink;   ///< Its ring, its place in it, how many the ring has, the ring's place inside others.
flat in vec3  vEye;    ///< The camera's place.
flat in vec3  vEnd;    ///< Where the light comes from (unit).

const float TURN = 6.2831853;          ///< A full turn.
const float LINK = 4.0;                ///< From one hinge of a link to the other, metres.
const float REACH = 3.6;               ///< Half a hinge's length, metres.
const vec2  CALM = vec2( 0.35, 0.75 ); ///< Where the slow clock takes over, from, to.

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

/**  The haze and the light in it.
 *
 * @param d  View direction (unit). (in)
 *
 * @return
 *   The light of endless haze.
 **/
vec3 haze( vec3 d )
{
    vec3 tone = mix( vec3( 0.20, 0.36, 0.66 ), vec3( 0.84, 0.44, 0.20 ), warmP );
    tone = mix( tone, photo( vec2( 0.5 ), 0.5 ) * 1.3, 0.25 );
    float c = max( dot( d, vEnd ), 0.0 );
    vec3  rim = hue( 0.55 ) * 0.022
                * pow( 0.5 - 0.5 * dot( d, normalize( vEnd * vec3( 1.0, -1.0, 0.2 ) + vec3( 0.7, 0.0, 0.0 ) ) ), 2.0 );
    return rim
           + tone * ( 0.016 + 0.09 * pow( c, 6.0 ) + 0.30 * pow( c, 40.0 ) + 0.5 * pow( c, 400.0 ) )
                 * ( 0.75 + 0.55 * audioSwell );
}

/**  What the brass mirrors: the photo all round, dark below, bright above, and the light.
 *
 * @param d     Direction (unit). (in)
 * @param blur  How blurred, as a share of the picture. (in)
 *
 * @return
 *   The light from there.
 **/
vec3 world( vec3 d, float blur )
{
    float sky = 0.09 + 0.80 * smoothstep( -0.20, 0.90, d.y )
                + 0.40 * exp( -d.y * d.y * ( 40.0 - 30.0 * min( blur * 2.0, 1.0 ) ) );
    vec3  key = mix( vec3( 0.70, 0.86, 1.10 ), vec3( 1.20, 0.84, 0.56 ), warmP );
    vec2  uv = vec2( 3.0 * atan( d.x, d.z ) / TURN, 0.5 + 0.5 * d.y );
    return photo( uv, blur ) * sky + key * ( 0.6 * pow( max( dot( d, vEnd ), 0.0 ), 10.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos ), reach = formP < 0.5 ? 52.0 : formP < 1.5 ? 95.0
                                                                          : 46.0;
    vec3  d = vPos / max( dist, 1e-4 ), col = vec3( 0.0 );
    if ( vKind == 0 )
        dist = 1e4;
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
        float rough = clamp( mr.g, 0.10, 1.0 ), metal = mr.b, code = mr.r;
        vec3  own = vec3( 0.0 );

        // the four faces: two stand on the one hinge, two on the other; u along the hinge, v from it to the tip
        float slope = sqrt( 1.0 + REACH * REACH / ( LINK * LINK ) ), x = vLocal.x / LINK;
        bool  first = abs( abs( vLocal.z ) - REACH * x ) < abs( abs( vLocal.y ) - REACH * ( 1.0 - x ) );
        vec2  q = first ? vec2( vLocal.y, vLocal.x * slope ) : vec2( vLocal.z, ( LINK - vLocal.x ) * slope );
        int   which = ( first ? 0 : 2 ) + ( ( first ? vLocal.z : vLocal.y ) > 0.0 ? 1 : 0 );

        // a band for every pair of links that mirror each other, so the light keeps the ring's symmetry
        int   half_ = vLink.z / 4, fold = abs( vLink.y % ( 2 * half_ ) - half_ );
        int   band = clamp( ( fold * 24 ) / max( half_, 1 ) + 2 * which, 0, 31 );
        float l = clamp( 1.3 * ( 0.75 * audioSpectrumSlow[band] + 0.25 * audioSpectrum[band] ), 0.0, 1.0 );
        float calm = smoothstep( CALM.x, CALM.y, audioAmbient );
        float way = formP < 0.5   ? 0.25 * float( vLink.x )
                    : formP < 1.5 ? 0.33 * float( vLink.w ) + 0.2 * float( vLink.x )
                                  : 0.25 * float( vLink.x );
        float wave = mix( crest( way - 4.0 * audioBarPhase, 4.0 ), crest( way - 0.21 * sceneTime, 4.0 ), calm );
        float tone = 0.13 * float( which ) + 0.10 * float( vLink.w ) + 0.03 * float( vLink.x % 32 );

        if ( code > 0.75 ) // the glass: the photo lit from within, drifting through the mirrors
        {
            vec2  drift = vec2( 0.021, 0.013 ) * sceneTime + vec2( 0.37, 0.21 ) * float( which )
                          + 0.31 * float( vLink.w ) + vec2( 0.11, 0.05 ) * float( fold );
            float px = 0.0016 * dist / 5.0 / max( -dot( n0, d ), 0.12 );
            vec3  pic = photo( vec2( abs( q.x ), q.y ) / 5.0 + drift, px );
            pic = max( mix( vec3( dot( pic, vec3( 0.3, 0.6, 0.1 ) ) ), pic, 1.25 ), 0.0 );
            pic *= mix( vec3( 1.0 ), hue( tone + 0.03 * float( fold ) ) * 1.9, 0.38 ); // stained glass, so a grey photo
                                                                                       // has colour too
            float edge = min( q.y, ( REACH - abs( q.x ) ) * 0.83 - ( q.y * 0.56 ) );   // to the frame: the light comes
                                                                                       // from the middle
            own = pic * ( 0.16 + 1.15 * l + 0.50 * wave ) * ( 0.45 + 0.75 * smoothstep( 0.2, 1.7, edge ) );
            base = pic * 0.25;
            metal = 0.0;
            rough = 0.16;
        }
        else if ( code > 0.38 )
        {
            own = hue( tone ) * ( 0.25 + 1.2 * l + 1.6 * wave );
            own += 0.3 * dot( own, vec3( 0.33 ) );
            base = vec3( 0.05 );
            metal = 0.0;
        }
        float nv = max( dot( n, -d ), 0.0 ), nl = dot( n, vEnd ),
              lamp = max( dot( n, normalize( -d + vec3( 0.0, 0.7, 0.0 ) ) ), 0.0 );
        vec3  key = mix( vec3( 0.72, 0.88, 1.12 ), vec3( 1.22, 0.86, 0.58 ), warmP ) * ( 0.7 + 0.45 * audioSwell );
        vec3  f0 = mix( vec3( 0.05 ), base, metal ), diff = base * ( 1.0 - 0.9 * metal );
        float gloss = 2.0 / ( rough * rough * rough * rough + 0.004 );
        float spec = min( pow( max( dot( n, normalize( vEnd - d ) ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 6.0 )
                     * smoothstep( 0.0, 0.1, nl );
        vec3  fres = f0 + ( 1.0 - f0 ) * pow( 1.0 - nv, 5.0 ) * ( 1.0 - rough );
        col = diff * key * ( 0.10 + 1.1 * max( nl, 0.0 ) + 0.22 * lamp ) + f0 * spec * key * 1.3;
        col += fres * world( reflect( d, n ), 0.03 + 0.5 * rough ) * 1.4;
        if ( code < 0.38 ) // what the glass throws on its frame
            col += photo( vec2( 0.5 ), 0.4 ) * ( diff + 0.6 * f0 ) * ( 0.15 + 0.9 * l + 0.4 * wave ) * 0.8;
        col += own;
    }
    col = min( col, vec3( 12.0 ) );
    float seen = vKind == 0 ? 0.0 : exp( -max( dist - ( formP > 0.5 && formP < 1.5 ? 25.0 : 0.0 ), 0.0 ) / reach );
    if ( formP < 0.5 )
        seen *= smoothstep( 112.0, 80.0, dist );
    if ( formP > 1.5 )
        seen *= smoothstep( 46.0, 30.0, abs( vPos.y ) );
    col = mix( haze( d ), col, seen );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
