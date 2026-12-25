#version 330 core
/*****************************************************************************\
 *                              BrassHeavens.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRASS HEAVENS: an orrery as large as a hall; eight geared wheels carry eight planets round a lamp that is the sun.
 *
 *  The lamp is the only strong light: the planets have their day and night from it, and the shadows of wheels and
 *  planets sweep over the table's blue enamel and over the painted vault.
 *
 *    sceneAdvance  -> the wheels turn faster where the music has more in it
 *    audioBarPhase -> on every beat a wave of light runs outwards from the sun (light only; over a drone every 7 s)
 *    audioSpectrum -> the sixty-four lamps on the table's rim, the bass in front, the treble behind
 *    audioChroma   -> the planets: each glows when its pitch class sounds (light only)
 *    audioSwell    -> the sun (light only)
 *    audioKick     -> the sun, a little (light only)
 *
 *  Per entry: viewP 0 round the machine, 1 from above, 2 between the planets, 3 down at the wheels; coolP how white the
 *  lamp burns, 0 golden .. 1; hueP the colours of the lamps on the rim.  Models: Tools/workshop/heavens.py; which part
 *  of the sun a place sees past its own wheel is painted into them.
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
uniform sampler2DArray texMeshMaterial;       ///< The wheels' material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The frame's material.

uniform float coolP; ///< How white the sun's lamp burns, 0 golden .. 1.
uniform float hueP;  ///< The colours of the lamps on the table's rim, radians.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
flat in int  vPart;   ///< 0 the vault, 1 a wheel with its planet, 2 the frame, 3 the hoops, 4 a pinion.
flat in int  vId;     ///< The wheel's number.
flat in vec3 vEye;    ///< The camera's place.

const float TURN = 6.2831853;                                                         ///< A full turn.
const float ORBIT[8] = float[8]( 2.3, 3.3, 4.5, 5.9, 7.9, 10.1, 12.2, 14.0 );         ///< The planets' distances.
const float PACE[8] = float[8]( 0.36, 0.27, 0.21, 0.16, 0.10, 0.075, 0.055, 0.043 );  ///< How fast each goes round.
const float START[8] = float[8]( 0.6, 2.9, 4.8, 1.7, 5.6, 3.5, 0.2, 2.2 );            ///< Where each sets out, radians.
const float TEETH[8] = float[8]( 132.0, 120.0, 108.0, 96.0, 84.0, 72.0, 60.0, 48.0 ); ///< The wheels' teeth.
const vec2  WHEEL = vec2( -6.75, 0.42 ); ///< Height of the lowest wheel, and of each over the one below it.
const float FLOOR = -8.0;                                                             ///< Height of the table.
const float BALL[8] = float[8]( 0.24, 0.36, 0.40, 0.31, 1.00, 0.80, 0.58, 0.54 );     ///< The planets' radii.
const float SUN = 0.50;                                                               ///< Radius of the sun's lamp.
const float VAULT = 62.0;                                                             ///< Radius of the vault.
const float GROUND = -12.6;                                                           ///< Height of the hall's floor.
const float EDGE = 15.6;                                                              ///< Radius of the table.

/**  How far a wheel has turned (the same function in the .vert).
 *
 * @param k  The wheel: that of planet k. (in)
 *
 * @return
 *   The angle, radians; the planet stands over it, seen from the axis.
 **/
float gone( int k )
{
    return START[k] + PACE[k] * ( 0.45 * sceneTime + 3.0 * sceneAdvance );
}

/**  Where a planet stands.
 *
 * @param k  Which one. (in)
 *
 * @return
 *   The place; the sun is the origin.
 **/
vec3 planet( int k )
{
    float a = gone( k );
    return ORBIT[k] * vec3( sin( a ), 0.0, cos( a ) );
}

/**  A planet's own colour, for its glow and its picture in the table.
 *
 * @param k  Which one. (in)
 *
 * @return
 *   The colour.
 **/
vec3 dye( int k )
{
    const vec3 DYE[8] = vec3[8]( vec3( 0.45, 0.38, 0.30 ), vec3( 0.85, 0.60, 0.25 ), vec3( 0.10, 0.35, 0.85 ),
                                 vec3( 0.85, 0.22, 0.08 ), vec3( 0.80, 0.48, 0.24 ), vec3( 0.85, 0.66, 0.34 ),
                                 vec3( 0.25, 0.75, 0.75 ), vec3( 0.12, 0.28, 0.90 ) );
    return DYE[k];
}

/**  How loud a planet's pitch classes are.
 *
 * @param k  Which planet. (in)
 *
 * @return
 *   0..1.
 **/
float note( int k )
{
    return smoothstep( 0.12, 0.80, max( audioChroma[k], audioChroma[( k + 8 ) % 12] * step( 3.5, float( 7 - k ) ) ) );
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

/**  One layer of stars: round points in a lattice of directions, never smaller than a pixel.
 *
 * @param d      View direction (unit). (in)
 * @param k      Cells per radian. (in)
 * @param share  Share of the cells that hold a star. (in)
 * @param px     Width of a pixel in radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 starLayer( vec3 d, float k, float share, float px )
{
    vec3  cell = floor( d * k );
    vec3  h = vec3( hash13( cell + 3.1 ), hash13( cell + 11.7 ), hash13( cell + 23.3 ) );
    vec3  c = normalize( cell + 0.5 + ( h - 0.5 ) * 0.5 ) * k;
    vec3  q = abs( c - cell - 0.5 );
    float r = clamp( 0.85 * px * k, 0.035, 0.20 );
    float whole = 1.0 - smoothstep( 0.5 - 1.6 * r, 0.5 - r, max( q.x, max( q.y, q.z ) ) ); // not across a cell's wall
    vec3  e = d * k - c;
    float s = exp( -3.0 * dot( e, e ) / ( r * r ) ) * whole * step( hash13( cell + 41.9 ), share );
    float m = hash13( cell + 57.3 );
    return s * ( 0.10 + 1.3 * m * m * m * m ) * mix( vec3( 1.0, 0.80, 0.62 ), vec3( 0.72, 0.84, 1.0 ), h.x );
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

/**  The wave of light that runs outwards from the sun on every beat.
 *
 * @param r  Distance from the sun. (in)
 *
 * @return
 *   0..1.
 *
 * Two clocks side by side: the beat, and over a drone, whose bar stands still, seven seconds.
 **/
float wave( float r )
{
    vec2 p = fract( vec2( 4.0 * audioBarPhase, sceneTime / 7.0 ) ), e = ( vec2( r ) - 24.0 * p ) / 2.2;
    vec2 on = exp( -e * e ) * smoothstep( 0.0, 0.08, p ) * ( 1.0 - smoothstep( 0.55, 1.0, p ) );
    return mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) );
}

/**  How much of the sun a place sees past the planets and through the wheels.
 *
 * @param p     The place. (in)
 * @param self  The wheel it belongs to, -1 none. (in)
 *
 * @return
 *   0 in the shadow .. 1.
 **/
float sunlit( vec3 p, int self )
{
    float open = 1.0, r2 = dot( p, p );
    for ( int k = 0; k < 8; ++k )
    {
        vec3  c = planet( k );
        float s = dot( c, p ) / r2; // where the ray to the sun passes the planet, 0 the sun .. 1 the place
        if ( k != self && s > 0.0 && s < 0.98 )
        {
            float off = length( c - p * s ), blur = SUN * ( 1.0 - s ), b = BALL[k];
            open *= 1.0
                    - smoothstep( b + blur, max( b - blur, 0.0 ), off ) * min( 1.0, b * b / ( blur * blur + 1e-4 ) );
        }
        float y = WHEEL.x + WHEEL.y * float( k );
        s = y / min( p.y, -1e-3 );
        if ( k != self && p.y < y - 0.14 && s < 1.0 ) // through the wheel: rim, spokes, hub
        {
            vec2  q = p.xz * s;
            float r = length( q ), R = 0.05 * TEETH[k], blur = max( 0.8 * SUN * ( 1.0 - s ), 0.02 );
            float n = 5.0 + float( k % 3 ), a = ( atan( q.x, q.y ) - gone( k ) ) * n / TURN + 0.25 * n;
            float spoke = abs( fract( a + 0.5 ) - 0.5 ) * TURN / n * r;
            float dark = max( 1.0 - smoothstep( 0.10 - blur, 0.10 + blur, spoke ),
                              1.0 - smoothstep( 0.8, 1.1 + blur, r ) );
            dark = max( dark, smoothstep( R - 0.34 - blur, R - 0.34 + blur, r ) );
            open *= 1.0 - dark * ( 1.0 - smoothstep( R - blur, R + blur, r ) );
        }
    }
    return open;
}

/**  The sun's light at a distance.
 *
 * @param r2  The distance's square. (in)
 *
 * @return
 *   The light.
 **/
vec3 shine( float r2 )
{
    vec3 lamp = mix( vec3( 1.0, 0.70, 0.36 ), vec3( 0.86, 0.94, 1.0 ), coolP );
    return lamp * 78.0 / ( r2 + 10.0 ) * ( 0.74 + 0.36 * audioSwell + 0.08 * audioKick )
           * ( 1.0 + 0.40 * wave( sqrt( r2 ) ) );
}

/**  The hall round the machine: a vault painted with stars between gilded ribs, a floor of dark stone.
 *
 * @param p     Where one looks from. (in)
 * @param d     The direction (unit). (in)
 * @param px    Width of a pixel in radians; a mirrored picture may be coarser. (in)
 * @param fine  Are its shadows worth working out? (in)
 *
 * @return
 *   Its light.
 **/
vec3 hall( vec3 p, vec3 d, float px, bool fine )
{
    float b = dot( p, d ), t = -b + sqrt( max( b * b - dot( p, p ) + VAULT * VAULT, 0.0 ) );
    float down = d.y < -1e-4 ? ( GROUND - p.y ) / d.y : 1.0e5;
    if ( down < t ) // the floor: rings of dark stone, the table's shadow on it
    {
        vec3  q = p + d * down;
        float r = length( q.xz ), w = clamp( px * down / max( -d.y, 0.05 ), 0.01, 2.0 );
        float a = atan( q.x, q.z ) / TURN * 24.0, ring = floor( r / 4.2 );
        float seam = min( abs( fract( r / 4.2 + 0.5 ) - 0.5 ) * 4.2,
                          abs( fract( a + 0.5 * mod( ring, 2.0 ) + 0.5 ) - 0.5 ) * TURN / 24.0 * r );
        float tile = hash13( vec3( ring, floor( a + 0.5 * mod( ring, 2.0 ) ), 7.0 ) );
        vec3  col = mix( vec3( 0.045, 0.040, 0.042 ), vec3( 0.085, 0.070, 0.058 ), tile );
        col = mix( col, vec3( 0.50, 0.33, 0.12 ),
                   0.8 * ( 1.0 - smoothstep( 0.05, 0.05 + w, seam ) ) * min( 1.0, 0.06 / w ) );
        float open = smoothstep( 24.4, 25.6, r );
        return col * ( shine( dot( q, q ) ) * -q.y / length( q ) * open * 1.3 + vec3( 0.010, 0.013, 0.022 ) );
    }
    vec3  q = p + d * t, u = q / VAULT;
    float lon = atan( u.x, u.z ) / TURN * 24.0, lat = asin( clamp( u.y, -1.0, 1.0 ) ) / TURN * 24.0;
    float w = max( px * t / VAULT * 4.0, 0.006 ), cl = sqrt( max( 1.0 - u.y * u.y, 0.0 ) );
    float rib = min( abs( fract( lon + 0.5 ) - 0.5 ) * cl, abs( fract( lat * 1.5 + 0.5 ) - 0.5 ) / 1.5 );
    float gold = 1.0 - smoothstep( 0.020, 0.020 + w, rib ), step_ = 1.0 - smoothstep( 0.045, 0.045 + w, rib );
    vec3  col = mix( vec3( 0.010, 0.020, 0.075 ), vec3( 0.006, 0.010, 0.030 ), clamp( u.y, 0.0, 1.0 ) )
                * ( 1.0 - 0.75 * step_ );
    vec3  light = shine( 2.6e3 ) * ( fine ? sunlit( q, -1 ) : 1.0 );
    vec3  star = starLayer( u, 26.0, 0.30, max( px, 0.0016 ) ) * 3.0 + starLayer( u, 60.0, 0.45, max( px, 0.0010 ) );
    col = col * light * 19.0 + star * vec3( 1.0, 0.78, 0.44 ) * light * 26.0 * ( 1.0 - step_ );
    return col + vec3( 0.75, 0.48, 0.17 ) * gold * light * 5.5 * ( 0.75 + 0.25 * u.y );
}

/**  What a polished surface mirrors: the sun's lamp, the planets, the table, the hall.
 *
 * @param p     The place. (in)
 * @param r     The mirrored direction (unit). (in)
 * @param soft  How blurred the picture is, 0..1. (in)
 * @param self  The planet it belongs to, -1 none. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirror( vec3 p, vec3 r, float soft, int self )
{
    vec3  col = hall( p, r, 0.004 + 0.10 * soft, false );
    float near = 1.0e4;
    if ( r.y < -0.01 && p.y > FLOOR + 0.05 )
    {
        float s = ( FLOOR - p.y ) / r.y;
        vec3  q = p + r * s;
        if ( length( q.xz ) < EDGE )
        {
            near = s;
            col = vec3( 0.045, 0.045, 0.075 ) * shine( dot( q, q ) ) * -q.y / length( q );
        }
    }
    for ( int k = 0; k < 8; ++k )
    {
        vec3  c = planet( k ) - p;
        float s = dot( c, r ), e = sqrt( max( dot( c, c ) - s * s, 0.0 ) ), b = BALL[k], w = 0.02 + 0.45 * soft * s;
        if ( k != self && s > b && s < near )
        {
            vec3 n = normalize( p + r * s - planet( k ) - r * sqrt( max( b * b - e * e, 0.0 ) ) );
            vec3 ball = dye( k ) * shine( ORBIT[k] * ORBIT[k] ) * max( dot( n, -normalize( planet( k ) ) ), 0.0 ) * 0.7;
            col = mix( col, ball, smoothstep( b + w, max( b - w, 0.0 ), e ) );
        }
    }
    return col;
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
    float px = clamp( length( fwidth( d ) ), 1e-4, 0.01 ), far = dist;
    if ( vPart == 0 )
    {
        col = hall( vEye, d, px, true );
        far = 120.0;
    }
    else
    {
        bool  first = vPart == 1;
        vec3  base = first ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb
                           : texture( texMeshMaterial2, vec3( vUV, 0.0 ) ).rgb;
        vec3  mr = first ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                         : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
        vec3  m = first ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                        : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        float sight = vPart == 4 ? 1.0 : m.z;
        base = pow( base, vec3( 2.2 ) );
        m.xy = m.xy * 2.0 - 1.0;
        m.z = sqrt( max( 1.0 - dot( m.xy, m.xy ), 0.0 ) );
        vec3 n0 = normalize( vNormal );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) ); // at its outline a surface is seen edge-on
        vec3  n = normalize( cotangentFrame( n0, vPos, vUV ) * m ), nx = dFdx( n0 ), ny = dFdy( n0 );
        float turn = min( 0.5 * ( dot( nx, nx ) + dot( ny, ny ) ), 0.5 ); // the highlight on a thin rod widens
        float rough = clamp( mr.g, 0.06, 1.0 ), metal = mr.b, nv = max( dot( n, -d ), 0.0 ), r2 = dot( p, p );
        vec3  l = -p / sqrt( r2 ), h = normalize( l - d );
        bool  ball = first && metal < 0.5 && abs( p.y ) < 1.4;
        float nl = dot( n, l ), gloss = 2.0 / ( pow( rough, 4.0 ) + 0.003 + turn );
        float sp = min( pow( max( dot( n, h ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 9.0 )
                   * smoothstep( 0.0, 0.1, nl );
        vec3  f0 = mix( vec3( 0.045 ), base, metal ), diff = base * ( 1.0 - metal );
        vec3  e = shine( r2 ) * sight * sunlit( p, first ? vId : -1 );
        col = e * ( diff * max( nl, 0.0 ) * 1.25 + f0 * sp + f0 * 0.10 * max( nl, 0.0 ) );
        vec3 fres = f0 + ( 1.0 - f0 ) * 0.75 * pow( 1.0 - nv, 5.0 );
        col += fres * mirror( p + n * 0.02, reflect( d, n ), rough, first ? vId : -1 )
               * ( 0.35 + 0.65 * sqrt( sight ) );
        // light that the hall throws back
        col += ( diff + 0.5 * f0 ) * ( vec3( 0.012, 0.016, 0.030 ) + shine( 900.0 ) * 0.130 * ( 0.65 - 0.35 * n.y ) );
        if ( ball ) // a planet glows when its note sounds
            col += dye( vId ) * note( vId ) * ( 0.10 + 1.1 * pow( 1.0 - nv, 2.5 ) );
        if ( vPart == 2 )
        {
            // the lamps on the table's rim: the bass in front, the treble behind, the same on both sides
            float r = length( p.xz ), i = abs( atan( p.x, p.z ) ) / TURN * 64.0;
            int   b = clamp( int( i ), 0, 31 );
            float loud = band( b );
            vec3  tone = 0.5 + 0.5 * cos( hueP + 0.11 * i + vec3( 0.0, 1.9, 3.6 ) );
            tone = 0.05 + tone * tone;
            float rim = r - EDGE + 0.86, at = abs( fract( i ) - 0.5 ) * TURN / 64.0 * r;
            if ( mr.r > 0.05 )
                col = tone * ( 0.10 + 5.0 * loud * loud );
            else if ( p.y < FLOOR + 0.4 )
                col += tone * loud * loud * ( diff + 0.4 * f0 ) * 1.6 / ( 0.10 + rim * rim + at * at );
        }
    }
    // the haze: the sun's glow along the ray, its lamp, the planets' halos
    float b = -dot( d, vEye ), D = max( length( vEye + d * b ), 0.05 );
    float seen = ( atan( ( far - b ) / D ) + atan( b / D ) ) / D;
    vec3  lamp = shine( 36.0 );
    col += lamp * ( 0.0075 * seen + 0.0011 * seen * seen * step( 0.0, b ) );
    if ( b > 0.0 && b < far )
    {
        float disc = smoothstep( SUN + 1.5 * px * b, SUN - 0.5 * px * b, D );
        col = mix( col, lamp * ( 3.2 + 2.5 * sqrt( max( 1.0 - D * D / ( SUN * SUN ), 0.0 ) ) ), disc );
    }
    for ( int k = 0; k < 8; ++k )
    {
        vec3  c = planet( k ) - vEye;
        float s = dot( c, d ), off = sqrt( max( dot( c, c ) - s * s, 0.0 ) ) - BALL[k];
        col += dye( k ) * note( k ) * 0.10 * exp( -max( off, 0.0 ) / 0.30 ) * step( 0.3, s )
               * smoothstep( -0.5, 0.5, far - s );
    }
    fragColor = vec4( pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) ) + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 );
}
