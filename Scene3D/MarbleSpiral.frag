#version 330 core
/*****************************************************************************\
 *                             MarbleSpiral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MARBLE SPIRAL: a marble run without end, brass rails in the dark on which balls of glass run, each with a light in
 * it.
 *
 *  Three spirals wind down round a column clad in enamel, the photo on it, toothed rings turning round it; or seven
 * tracks twist round the way through open space, with corkscrews of their own and portals between.  The balls bend the
 * photo as glass does; the brass mirrors it.
 *
 *    audioBarPhase -> the balls run two pieces of track a bar and pass the gates on the beats: there the gate lights
 * up; a slow drift of their own carries them on where no beat is known, sceneAdvance too audioSpectrum -> every track a
 * part of the bands: the light in its balls; the lamps of the rings (light only) audioKick     -> the core of the
 * balls, a little (light only) audioSwell    -> the light from outside (light only)
 *
 *  Per entry: formP 0 the column, 1 the braid; viewP the camera's way (column: down past the spirals, along a spiral
 * between two tracks; braid: through its middle, circling); hueP the lights' colours; warmP the light, 0 cool .. 1
 * warm.
 *
 *  Models: Tools/workshop/marbles.py, a piece of track with its ball (192 of them), a segment of the column.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          sceneAdvance; ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial;       ///< The track's material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The column's.

uniform float formP; ///< 0 spirals round a column, 1 a braid of tracks in the open.
uniform float hueP;  ///< The lights' colours, radians.
uniform float warmP; ///< The light: 0 cool .. 1 warm.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position in the part's own frame, metres (a ball: its surface, unit).
in vec2      vRun;    ///< Along the track, in pieces, and off it (metres); a column: round it and up (metres).
flat in int  vKind;   ///< 0 the backdrop, 1 a track, 2 a ball, 3 the column, 4 a toothed ring.
flat in int  vTrack;  ///< The track.
flat in vec3 vEye;    ///< The camera's place.
flat in vec3 vEnd;    ///< Where the light comes from (unit).

const float TURN = 6.2831853; ///< A full turn.
const float PIECE = 8.0;      ///< A piece of track, metres: on each runs one ball.
const float DROP = 9.0;       ///< How far a spiral comes down with every turn, metres.
const float REACH = 46.0;     ///< How far one sees, metres.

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

/**  How far the balls have come on their pieces of track.
 *
 * @param k  The track. (in)
 *
 * @return
 *   In pieces: two a bar, so every ball passes a gate on a beat, and a slow drift of their own that carries them on
 *   where no beat is known.  The bar's jump from 1 to 0 is a whole number of pieces: the next ball has taken the
 *   place.
 **/
float phase( int k )
{
    return 2.0 * audioBarPhase + ( 0.11 + 0.02 * float( k ) ) * sceneTime + 0.35 * sceneAdvance;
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

/**  A colour of the lights.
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

/**  How loud a track's part of the spectrum is.
 *
 * @param k  The track. (in)
 *
 * @return
 *   0..1.
 **/
float loud( int k )
{
    int b = clamp( formP < 0.5 ? 2 + 10 * k : 1 + 4 * k, 0, 28 );
    return clamp( 0.45 * ( audioSpectrumSlow[b] + audioSpectrumSlow[b + 1] + audioSpectrumSlow[b + 3] )
                      + 0.15 * audioSpectrum[b],
                  0.0, 1.0 );
}

/**  The colour of the light in a track's balls.
 *
 * @param k  The track. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tint( int k )
{
    return hue( formP < 0.5 ? 0.17 * float( k ) : 0.10 * float( k ) );
}

/**  The world as the balls and the brass see it: the photo all round, dark, and the light.
 *
 * @param d     Direction (unit). (in)
 * @param blur  How blurred, as a share of the picture. (in)
 *
 * @return
 *   The light from there.
 **/
vec3 world( vec3 d, float blur )
{
    vec3  key = mix( vec3( 0.70, 0.86, 1.10 ), vec3( 1.20, 0.84, 0.56 ), warmP );
    vec2  uv = vec2( 2.0 * atan( d.x, d.z ) / TURN, 0.5 + 0.5 * d.y );
    float c = max( dot( d, vEnd ), 0.0 );
    // dark below, bright above, a band of light at the horizon: that is what makes metal look like metal
    float sky = 0.09 + 0.85 * smoothstep( -0.20, 0.90, d.y )
                + 0.40 * exp( -d.y * d.y * ( 40.0 - 30.0 * min( blur * 2.0, 1.0 ) ) );
    return photo( uv * vec2( 1.5, 1.0 ), blur ) * sky
           + key * ( 0.5 * pow( c, 12.0 ) + 2.6 * smoothstep( 0.965 - 0.2 * blur, 0.985, c ) );
}

/**  The haze and what lies behind it.
 *
 * @param d  View direction (unit). (in)
 *
 * @return
 *   The light of endless haze.
 **/
vec3 haze( vec3 d )
{
    vec3 tone = mix( vec3( 0.20, 0.34, 0.62 ), vec3( 0.76, 0.42, 0.20 ), warmP );
    tone = mix( tone, photo( vec2( 0.5 ), 0.5 ) * 1.3, 0.25 );
    float c = max( dot( d, vEnd ), 0.0 ), low = formP < 0.5 ? smoothstep( -0.15, -1.0, d.y ) : 0.0;
    vec3  col = tone * ( 0.010 + 0.10 * pow( c, 3.0 ) + 0.18 * pow( c, 16.0 ) ) + tint( 1 ) * 0.10 * low * low;
    return col * ( 0.75 + 0.5 * audioSwell );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), col = vec3( 0.0 );
    vec3  key = mix( vec3( 0.72, 0.88, 1.12 ), vec3( 1.22, 0.86, 0.58 ), warmP ) * ( 0.75 + 0.45 * audioSwell );
    if ( vKind == 0 )
        dist = 400.0;
    else if ( vKind == 2 ) // glass: what it mirrors, what it bends, and the light in it
    {
        vec3 n = normalize( vLocal ), in_ = refract( d, n, 1.0 / 1.46 );
        n = dot( n, d ) > 0.0 ? normalize( n - 1.001 * d * dot( n, d ) ) : n;
        in_ = refract( d, n, 1.0 / 1.46 );
        vec3 back = n - 2.0 * dot( n, in_ ) * in_, away = refract( in_, -back, 1.46 );
        away = dot( away, away ) > 0.5 ? away : reflect( in_, -back );
        float f = 0.04 + 0.96 * pow( 1.0 - clamp( -dot( n, d ), 0.0, 1.0 ), 5.0 ), l = loud( vTrack );
        vec3  c = tint( vTrack ), closest = n - in_ * dot( n, in_ );            // the ray's nearest point to the middle
        float q = dot( closest, closest ), roll = 1.5 * TURN * phase( vTrack ); // the bar's jump is whole turns
        // a ribbon of coloured glass, wound round the middle, turns as the ball rolls
        float swirl = sin( 3.0 * atan( closest.y, closest.x ) + 5.0 * closest.z + roll );
        vec3  glass = world( away, 0.02 ) * 1.25;
        glass = mix( glass, glass * ( 0.20 + 1.1 * c ) + photo( closest.xy * 0.9 + 0.5, 0.01 ) * c * 0.35,
                     smoothstep( -0.2, 0.7, swirl ) * smoothstep( 0.75, 0.25, q ) );
        glass += c * ( 0.04 + ( 0.35 + 1.7 * l + 0.35 * audioKick ) * ( exp( -15.0 * q ) + 0.07 * exp( -2.5 * q ) ) );
        float sun = pow( max( dot( reflect( d, n ), vEnd ), 0.0 ), 260.0 );
        col = mix( glass, world( reflect( d, n ), 0.01 ), f ) + key * sun * 3.0;
    }
    else
    {
        bool run = vKind == 1;
        vec3 base = pow(
            ( run ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ) : texture( texMeshMaterial2, vec3( vUV, 0.0 ) ) ).rgb,
            vec3( 2.2 ) );
        vec3 mr = ( run ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ) : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ) )
                      .rgb;
        vec3 m = ( run ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ) : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ) )
                     .rgb;
        vec3 n0 = normalize( vNormal + 1e-5 );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) );
        vec3 n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        if ( !( dot( n, n ) > 0.5 && dot( n, n ) < 1.5 ) )
            n = n0; // a face seen from its edge has no frame for the map
        float rough = clamp( mr.g, 0.10, 1.0 ), metal = mr.b, code = mr.r;
        vec3  own = vec3( 0.0 );
        if ( vKind == 3 && code > 0.12 && code < 0.38 ) // enamel: the photo, wound round the column
        {
            vec2  uv = vec2( 2.0 * vRun.x / TURN, vRun.y / 9.4 );
            float worn = clamp( dot( base, vec3( 1.0 ) ), 0.3, 1.1 );
            base = photo( uv * vec2( 1.0, 1.0 ), 0.0016 * dist / 9.4 / max( -dot( n0, d ), 0.15 ) ) * worn * 1.15
                   + 0.008;
            metal = 0.0;
            rough = 0.22;
        }
        else if ( code > 0.38 ) // lamps: a gate's flash up as the balls pass, a ring's are the spectrum
        {
            if ( run )
            {
                float p = fract( phase( vTrack ) ), hit = exp( -14.0 * min( p, 1.0 - p ) );
                own = tint( vTrack ) * ( 0.16 + 2.4 * hit * ( 0.4 + 0.8 * loud( vTrack ) ) );
            }
            else
            {
                int b = int( abs( mod( floor( atan( vLocal.x, vLocal.z ) / TURN * 24.0 ) + 5.0 * float( vTrack ), 60.0 )
                                  - 30.0 ) );
                own = hue( 0.05 * float( vTrack ) + 0.012 * float( b ) )
                      * ( 0.10 + 1.7 * clamp( audioSpectrumSlow[b], 0.0, 1.0 ) );
            }
            own += 0.3 * dot( own, vec3( 0.33 ) );
            base = vec3( 0.05 );
            metal = 0.0;
        }
        float nv = max( dot( n, -d ), 0.0 ), nl = dot( n, vEnd );
        vec3  f0 = mix( vec3( 0.05 ), base, metal ), diff = base * ( 1.0 - 0.9 * metal );
        float gloss = 2.0 / ( rough * rough * rough * rough + 0.004 );
        float spec = min( pow( max( dot( n, normalize( vEnd - d ) ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 6.0 )
                     * smoothstep( 0.0, 0.1, nl );
        vec3  fres = f0 + ( 1.0 - f0 ) * pow( 1.0 - nv, 5.0 ) * ( 1.0 - rough );
        col = diff * key * ( 0.10 + 0.10 * n.y + 0.95 * max( nl, 0.0 ) ) + f0 * spec * key;
        col += fres * world( reflect( d, n ), 0.03 + 0.5 * rough ) * 1.7;
        if ( run ) // the light of the ball that runs over it
        {
            float s = PIECE * ( fract( vRun.x - phase( vTrack ) + 0.5 ) - 0.5 );
            float lit = ( 0.35 + 1.5 * loud( vTrack ) ) / ( 0.30 + s * s * 1.4 ) * exp( -1.2 * vRun.y );
            col += tint( vTrack ) * ( diff + 0.8 * f0 ) * lit;
        }
        else if ( vKind == 3 ) // the inner spiral's balls shine on the enamel
        {
            float a = -vRun.y / DROP * TURN - vRun.x, r = 6.4, way = sqrt( r * r + DROP * DROP / ( TURN * TURN ) );
            float turns = floor( a / TURN + 0.5 ), side = a - TURN * turns; // the angle to the track's place at this
                                                                            // height
            float s = way * ( vRun.x + TURN * floor( -vRun.y / DROP - vRun.x / TURN + 0.5 ) ) / PIECE;
            float near = PIECE * ( fract( s - phase( 0 ) + 0.5 ) - 0.5 ), high = side * DROP / TURN;
            col += tint( 0 ) * ( diff + 0.3 * f0 ) * ( 0.3 + 1.6 * loud( 0 ) ) * 3.0
                   / ( 3.0 + near * near * 0.8 + high * high * 1.2 );
        }
        col += own;
    }
    col = min( col, vec3( 12.0 ) );
    col = mix( haze( d ), col, vKind == 0 ? 0.0 : exp( -dist / REACH ) * smoothstep( 92.0, 60.0, dist ) );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
