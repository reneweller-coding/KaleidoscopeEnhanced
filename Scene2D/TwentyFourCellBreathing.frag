#version 330 core
/*****************************************************************************\
 *                              TwentyFourCellBreathing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWENTY-FOUR-CELL BREATHING: the 24-cell -- the four-dimensional polytope of 24 octahedra that has no counterpart
 *  in three dimensions -- and its dual, another 24-cell standing in the first one's cells, turning in four
 *  dimensions and seen by stereographic projection.
 *
 *  On every new section the one passes into the other: its corners slide along the symmetry chamber, through the
 *  runcinated form with its squares and triangles, until the dual stands complete.  The edges are tubes carrying
 *  the photo; the corners are balls.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each section passes between the 24-cell and its dual (gliding over four seconds)
 *    audioPhase      -> the rotation in four dimensions (integrated)
 *    audioKick       -> the corners flash (light)
 *
 *  Knobs: spinP (the rotation's speed), thickP (the edges' thickness), photoP (photo share), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float spinP;  ///< Spin knob, 0..1.
uniform float thickP; ///< Thick knob: the edges' thickness, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

vec4  gZ = vec4( 0.0 ); ///< the hit point on the three-sphere, before folding (for its colour)
float gVert = 0.0;      ///< 1 where the corner balls are nearer than the edges

/**  Folds a point of the three-sphere into the fundamental chamber of the symmetry group F4 (1152 elements).
 *
 * @param z  The point (unit length). (in)
 *
 * @return
 *   The folded point.
 **/
vec4 foldF4( vec4 z )
{
    const vec4 n0 = vec4( 0.0, 0.7071068, -0.7071068, 0.0 );
    const vec4 n1 = vec4( 0.0, 0.0, 0.7071068, -0.7071068 );
    const vec4 n3 = vec4( 0.5, -0.5, -0.5, -0.5 );
    // The bound is 6, but not a constant the compiler can unroll: Mesa 25.2 (Ubuntu 24.04) unrolled this loop inside
    // each of the eight inlined map24() calls and never finished compiling the shader (45 min; 9 s with this bound).
    for ( int i = 0; i < 6 + int( min( audioLevel, 0.0 ) ); ++i )
    {
        z -= 2.0 * min( dot( z, n0 ), 0.0 ) * n0;
        z -= 2.0 * min( dot( z, n1 ), 0.0 ) * n1;
        z.w = abs( z.w );
        z -= 2.0 * min( dot( z, n3 ), 0.0 ) * n3;
    }
    return z;
}

/**  The angle on the three-sphere from a folded point to the half-edge that leaves a corner toward one mirror.
 *
 * @param z  The folded point (unit length). (in)
 * @param v  The corner (unit length, in the chamber). (in)
 * @param n  The mirror's unit normal. (in)
 *
 * @return
 *   The angle in radians (the angle to the corner when the corner lies on the mirror).
 **/
float segAng( vec4 z, vec4 v, vec4 n )
{
    float zn = dot( z, n ), zv = dot( z, v ), nv = dot( n, v );
    vec4  m = normalize( ( zv - zn * nv ) * v + min( 0.0, zn - zv * nv ) * n );
    return acos( clamp( dot( z, m ), -1.0, 1.0 ) );
}

/**  The distance estimate to the projected polytope's edges and corners.
 *
 * @param x    The point in space. (in)
 * @param rot  The four-dimensional rotation (two angles). (in)
 * @param v    The corner in the chamber (unit length). (in)
 * @param rad  The edges' angular radius. (in)
 *
 * @return
 *   The distance estimate (sets gZ, gVert).
 **/
float map24( vec3 x, vec2 rot, vec4 v, float rad )
{
    x *= 0.7;
    float r2 = dot( x, x );
    vec4  z = vec4( 2.0 * x, 1.0 - r2 ) / ( 1.0 + r2 ); // inverse stereographic projection onto S^3
    z.xw = rot2( rot.x ) * z.xw;
    z.yz = rot2( rot.y ) * z.yz;
    gZ = z;
    vec4  f = foldF4( z );
    float a_e = min( min( segAng( f, v, vec4( 0.0, 0.7071068, -0.7071068, 0.0 ) ),
                          segAng( f, v, vec4( 0.0, 0.0, 0.7071068, -0.7071068 ) ) ),
                     min( segAng( f, v, vec4( 0.0, 0.0, 0.0, 1.0 ) ), segAng( f, v, vec4( 0.5, -0.5, -0.5, -0.5 ) ) ) )
                - rad;
    float a_v = acos( clamp( dot( f, v ), -1.0, 1.0 ) ) - 1.8 * rad;
    gVert = a_v < a_e ? 1.0 : 0.0;
    return min( a_e, a_v ) * 0.5 * ( 1.0 + r2 ) / 0.7;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float spin = 0.03 + 0.06 * clamp( spinP, 0.0, 1.0 );
    vec2  rot = vec2( spin * sceneTime + 0.02 * audioPhase, 0.618 * spin * sceneTime + 0.013 * audioPhase );
    float rad = 0.03 + 0.03 * clamp( thickP, 0.0, 1.0 );
    // the corner: the 24-cell's (on all mirrors but the first) or its dual's (all but the last), gliding by section
    float k = max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float now = mod( k, 2.0 ), before = mod( max( audioSectionPrev, 0.0 ), 2.0 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    float tm = mix( before, now, m );
    vec4  v = normalize( mix( vec4( 0.7071068, 0.7071068, 0.0, 0.0 ), vec4( 1.0, 0.0, 0.0, 0.0 ), tm ) );
    // the eye circles the projection slowly
    float ya = 0.025 * sceneTime, pa = 0.35 * sin( 0.019 * sceneTime );
    vec3  ro = 3.6 * vec3( cos( pa ) * sin( ya ), sin( pa ), cos( pa ) * cos( ya ) );
    vec3  fw = normalize( -ro ), rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.5 + rt * p.x + up * p.y );
    float t = 0.0, glow = 0.0, hit = 0.0, hv = 0.0;
    vec4  hz = vec4( 0.0 );
    float side = map24( ro, rot, v, rad ) < 0.0 ? -1.0 : 1.0; // inside a tube or a ball: march to its inner wall
    for ( int i = 0; i < 90; ++i )
    {
        float d = side * map24( ro + rd * t, rot, v, rad );
        glow += 0.01 * exp( -10.0 * max( d, 0.0 ) );
        if ( d < 0.0008 * ( 1.0 + t ) )
        {
            hit = 1.0;
            hz = gZ;
            hv = gVert;
            break;
        }
        t += d * 0.8;
        if ( t > 40.0 )
            break;
    }
    vec3 tone = imgPalette( 0.3 + 0.2 * tm + 0.03 * audioPhase );
    vec3 bg = imgLod( p * 0.4 + 0.5, 3.0 ) * 0.18 + tone * 0.04;
    vec3 col = bg;
    if ( hit > 0.5 )
    {
        vec3  x = ro + rd * t;
        vec2  e = vec2( 0.0015 * ( 1.0 + t ), 0.0 );
        vec3  n = normalize( vec3( map24( x + e.xyy, rot, v, rad ) - map24( x - e.xyy, rot, v, rad ),
                                   map24( x + e.yxy, rot, v, rad ) - map24( x - e.yxy, rot, v, rad ),
                                   map24( x + e.yyx, rot, v, rad ) - map24( x - e.yyx, rot, v, rad ) ) );
        vec3  l = normalize( vec3( 0.5, 0.8, 0.3 ) );
        float diff = 0.3 + 0.7 * max( side * dot( n, l ), 0.0 );
        float spec = pow( max( dot( reflect( rd, n ), l ), 0.0 ), 24.0 );
        vec3  photo = imgLod( hz.xy * 0.45 + 0.5, 0.5 );
        vec3  c = mix( tone * 1.2, photo * 1.4, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * diff + spec * 0.4;
        c += hv * mix( tone, vec3( 1.0 ), 0.6 ) * ( 0.2 + 0.8 * clamp( audioKick, 0.0, 1.0 ) ) * 0.5;
        col = mix( bg, c, exp( -0.05 * max( t - 2.0, 0.0 ) ) );
    }
    col += tone * glow;
    finish( col );
}
