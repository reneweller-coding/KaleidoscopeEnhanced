#version 330 core
/*****************************************************************************\
 *                              TwinDragonRepTile.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWIN DRAGON REP-TILE: the twin dragon -- all sums of digits 0 and 1 times powers of 1 / (i - 1) -- a fractal
 *  tile that tiles the plane with its translates by the Gaussian integers, and whose two halves are copies of
 *  itself, smaller by root 2 and turned by 135 degrees.
 *
 *  So every tile belongs to a supertile of two, every supertile to one of four: the hierarchy is drawn as nested
 *  fractal coastlines, fine to bold.  The view breathes in and out through the levels; each level-2 supertile shows
 *  its own cut of the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom breathes (integrated): finer levels come and go
 *    audioHarmAdvance -> each change of harmony lets the photos pass to the next supertile level (gliding)
 *    audioPhase      -> the plane turns (integrated)
 *    audioKick       -> the coastlines flash (light)
 *
 *  Knobs: scaleP (the base size of the tiles), linesP (how bold the coastlines are), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float scaleP; ///< Scale knob.
uniform float linesP; ///< Lines knob: how bold the coastlines are, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/**  Complex multiplication.
 *
 * @param a  One factor. (in)
 * @param b  The other. (in)
 *
 * @return
 *   a b.
 **/
vec2 cmulD( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  Whether a point lies in the twin dragon T = { sum d_k b^-k }, b = i - 1: z is in T if b z or b z - 1 is (a
 * bounded depth-first descent, 80 nodes at most).
 *
 * @param z  The point. (in)
 *
 * @return
 *   True inside the tile.
 **/
bool inDragon( vec2 z )
{
    const vec2  b = vec2( -1.0, 1.0 ), c0 = vec2( -0.2, -0.1 );
    const float rad = 1.22;
    vec2        sz[40];
    int         sl[40];
    int         sp = 1, nodes = 0;
    sz[0] = z;
    sl[0] = 0;
    while ( sp > 0 && nodes < 80 )
    {
        --sp;
        vec2 w = sz[sp];
        int  l = sl[sp];
        ++nodes;
        if ( l == 16 )
            return true;
        vec2  c1 = cmulD( w, b ), c2 = c1 - vec2( 1.0, 0.0 );
        float d1 = length( c1 - c0 ), d2 = length( c2 - c0 );
        if ( d1 <= rad && d2 <= rad && sp < 39 )
        {
            sz[sp] = d1 > d2 ? c1 : c2;
            sl[sp] = l + 1;
            ++sp;
            sz[sp] = d1 > d2 ? c2 : c1;
            sl[sp] = l + 1;
            ++sp;
        }
        else if ( d1 <= rad && sp < 40 )
        {
            sz[sp] = c1;
            sl[sp] = l + 1;
            ++sp;
        }
        else if ( d2 <= rad && sp < 40 )
        {
            sz[sp] = c2;
            sl[sp] = l + 1;
            ++sp;
        }
    }
    return false;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float breath = 0.5 + 0.5 * sin( 0.03 * sceneTime + 0.01 * audioAdvance );
    float sc = ( 3.0 + 6.0 * clamp( scaleP, 0.0, 1.0 ) ) * exp2( 1.5 * breath );
    vec2  z = rot2( 0.02 * audioPhase + 0.003 * sceneTime ) * p * sc + vec2( 0.11, 0.07 ) * sceneTime;
    // the Gaussian integer of this pixel's tile: the nearest few translates tried
    vec2 base = floor( z - vec2( -0.2, -0.1 ) + 0.5 );
    vec2 g = vec2( 0.0 );
    bool found = false;
    for ( int k = 0; k < 9; ++k )
    {
        vec2 o = base + vec2( float( k % 3 ) - 1.0, float( k / 3 ) - 1.0 );
        if ( inDragon( z - o ) )
        {
            g = o;
            found = true;
            break;
        }
    }
    // the supertiles: g = b g1 + d with d the parity of g's coordinates
    vec2 gl[4];
    gl[0] = g;
    for ( int l = 1; l < 4; ++l )
    {
        vec2  q = gl[l - 1];
        float d = mod( q.x + q.y, 2.0 );
        q -= vec2( d, 0.0 );
        // divide by b = -1 + i: (x + i y) / (-1 + i) = ((-x + y) + i (-x - y)) / 2
        gl[l] = vec2( -q.x + q.y, -q.x - q.y ) * 0.5;
    }
    float h = max( audioHarmAdvance, 0.0 );
    float lvl = 1.0 + mod( floor( h ), 3.0 );
    float gli = smoothstep( 0.2, 0.8, fract( h ) );
    vec2  id_a = lvl < 1.5 ? gl[1] : ( lvl < 2.5 ? gl[2] : gl[3] );
    vec2  id_b = lvl < 1.5 ? gl[2] : ( lvl < 2.5 ? gl[3] : gl[1] );
    float h_a = hash21( id_a + 0.31 ), h_b = hash21( id_b + 0.31 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  a = imgLod( uv + vec2( h_a, fract( h_a * 7.3 ) ) * 0.6, 0.5 ),
          bb = imgLod( uv + vec2( h_b, fract( h_b * 7.3 ) ) * 0.6, 0.5 );
    vec3  photo = mix( a, bb, gli );
    vec3  tone = imgPalette( mix( h_a, h_b, gli ) + 0.03 * audioPhase );
    float shade = 0.5 + 0.6 * mix( h_a, h_b, gli ); // every supertile its own brightness
    vec3  col = mix( tone * 1.4, photo * 1.2, 0.3 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * shade;
    if ( !found )
        col *= 0.3;
    // the coastlines of every level, bolder for the larger supertiles
    float line = 0.0;
    for ( int l = 0; l < 4; ++l )
    {
        float id = hash21( gl[l] * 1.37 + float( l ) );
        float e = abs( dFdx( id ) ) + abs( dFdy( id ) );
        line = max( line, step( 1e-4, e ) * ( 0.25 + 0.25 * float( l ) ) );
    }
    float w = 0.5 + 0.5 * clamp( linesP, 0.0, 1.0 );
    col = mix( col, mix( tone, vec3( 1.0 ), 0.6 ) * ( 0.8 + 0.7 * clamp( audioKick, 0.0, 1.0 ) ),
               min( line * w * 1.4, 1.0 ) );
    finish( col );
}
