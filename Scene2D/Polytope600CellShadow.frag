#version 330 core
/*****************************************************************************\
 *                              Polytope600CellShadow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLYTOPE 600-CELL SHADOW: the 600-cell -- the four-dimensional polytope of 600 tetrahedra, 120 corners and 720
 *  edges -- turning in four dimensions and seen through stereographic projection, from inside: its edges are arcs
 *  of circles that sweep through the whole space around the eye, the near ones thick, the far ones fine, rushing
 *  out to infinity and back as the double rotation carries them through the projection's pole.
 *
 *  The arcs glow; the photo colours them by where they lie on the three-sphere.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the double rotation in four dimensions (integrated)
 *    audioSwell      -> the edges' thickness
 *    audioKick       -> the corners flash (light)
 *
 *  Knobs: spinP (the rotation's speed), thickP (the base thickness), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float spinP;  ///< Spin knob, 0..1.
uniform float thickP; ///< Thick knob: the base thickness, 0..1.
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

/**  Folds a point of the three-sphere into the fundamental chamber of the symmetry group H4 (14400 elements): the
 * mirrors x = 0, y = 0 and two more, applied until the point lies on their positive sides.
 *
 * @param z  The point (unit length). (in)
 *
 * @return
 *   The folded point.
 **/
vec4 foldH4( vec4 z )
{
    const vec4 n_c = vec4( 0.0, -0.5, 0.8660254, 0.0 );
    const vec4 n_d = vec4( -0.809017, -0.5, -0.2886751, 0.1102641 );
    for ( int i = 0; i < 15; ++i )
    {
        z.xy = abs( z.xy );
        z -= 2.0 * min( dot( z, n_c ), 0.0 ) * n_c;
        z -= 2.0 * min( dot( z, n_d ), 0.0 ) * n_d;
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
 *   The angle in radians.
 **/
float segAng( vec4 z, vec4 v, vec4 n )
{
    float zn = dot( z, n ), zv = dot( z, v ), nv = dot( n, v );
    vec4  m = normalize( ( zv - zn * nv ) * v + min( 0.0, zn - zv * nv ) * n );
    return acos( clamp( dot( z, m ), -1.0, 1.0 ) );
}

/**  The distance estimate to the projected 600-cell's edges and corners.
 *
 * @param x    The point in space. (in)
 * @param rot  The four-dimensional rotation (two angles). (in)
 * @param rad  The edges' angular radius. (in)
 *
 * @return
 *   The distance estimate (sets gZ, gVert).
 **/
float map600( vec3 x, vec2 rot, float rad )
{
    float r2 = dot( x, x );
    vec4  z = vec4( 2.0 * x, 1.0 - r2 ) / ( 1.0 + r2 ); // inverse stereographic projection onto S^3
    z.xw = rot2( rot.x ) * z.xw;                        // the double rotation: two orthogonal planes
    z.yz = rot2( rot.y ) * z.yz;
    gZ = z;
    vec4       f = foldH4( z );
    const vec4 v = vec4( 0.0, 0.0, 0.3568221, 0.9341724 ); // the corner: on three mirrors, off the fourth
    const vec4 n_c = vec4( 0.0, -0.5, 0.8660254, 0.0 );
    float      a_e = segAng( f, v, n_c ) - rad;
    float      a_v = acos( clamp( dot( f, v ), -1.0, 1.0 ) ) - 1.7 * rad;
    gVert = a_v < a_e ? 1.0 : 0.0;
    return min( a_e, a_v ) * 0.5 * ( 1.0 + r2 ); // the projection's scale: arcs grow far out
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float spin = 0.03 + 0.06 * clamp( spinP, 0.0, 1.0 );
    vec2  rot = vec2( spin * sceneTime + 0.02 * audioPhase, 0.618 * spin * sceneTime + 0.013 * audioPhase );
    float rad = ( 0.012 + 0.012 * clamp( thickP, 0.0, 1.0 ) ) * ( 0.7 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    // the eye at the projection's centre, looking about slowly
    float ya = 0.021 * sceneTime, pa = 0.3 * sin( 0.017 * sceneTime );
    vec3  fw = vec3( cos( pa ) * sin( ya ), sin( pa ), cos( pa ) * cos( ya ) );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.3 + rt * p.x + up * p.y );
    vec3  ro = vec3( 0.0 );
    float t = 0.02, glow = 0.0, hit = 0.0;
    vec4  hz = vec4( 0.0 );
    float hv = 0.0;
    float side = map600( ro + rd * t, rot, rad ) < 0.0 ? -1.0 : 1.0; // inside a tube or a ball: march to its inner wall
    for ( int i = 0; i < 90; ++i )
    {
        float d = side * map600( ro + rd * t, rot, rad );
        glow += 0.012 * exp( -12.0 * max( d, 0.0 ) / ( 0.3 + 0.1 * t ) );
        if ( d < 0.0008 * ( 1.0 + t ) )
        {
            hit = 1.0;
            hz = gZ;
            hv = gVert;
            break;
        }
        t += d * 0.8;
        if ( t > 60.0 )
            break;
    }
    vec3 tone = imgPalette( 0.45 + 0.03 * audioPhase );
    vec3 bg = imgLod( p * 0.3 + 0.5, 4.0 ) * 0.08 + tone * 0.03;
    vec3 col = bg;
    if ( hit > 0.5 )
    {
        vec3  x = ro + rd * t;
        vec2  e = vec2( 0.0015 * ( 1.0 + t ), 0.0 );
        vec3  n = normalize( vec3( map600( x + e.xyy, rot, rad ) - map600( x - e.xyy, rot, rad ),
                                   map600( x + e.yxy, rot, rad ) - map600( x - e.yxy, rot, rad ),
                                   map600( x + e.yyx, rot, rad ) - map600( x - e.yyx, rot, rad ) ) );
        float diff = 0.35 + 0.65 * max( -side * dot( n, rd ), 0.0 );
        vec3  photo = imgLod( hz.xy * 0.45 + 0.5, 0.5 );
        vec3  c = mix( tone * 1.2, photo * 1.4, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * diff;
        c += hv * mix( tone, vec3( 1.0 ), 0.6 ) * ( 0.2 + 0.8 * clamp( audioKick, 0.0, 1.0 ) ) * 0.6;
        col = mix( bg, c, exp( -0.035 * t ) );
    }
    col += mix( tone, vec3( 1.0 ), 0.3 ) * glow;
    finish( col );
}
