#version 330 core
/*****************************************************************************\
 *                              RollingCubes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROLLING CUBES: a floor of large cubes seen from above, in which cubes tip over their edges without a pause.
 *
 *  A cube can only tip where there is room, so every ring of cubes has a few empty places, and these are what
 *  travels: the cube beside one falls into it, shows another of its six faces and leaves its own place empty for
 *  the next.  The cubes sit in blocks of four by four, an outer ring of twelve places and an inner one of four,
 *  neighbouring rings going round opposite ways, so cubes tip to all four sides, all over the plane, each wave at
 *  its own moment.  Seen in true perspective: a ray for every point, box after box along its way.  How a cube lies
 *  is known without a memory: its steps are counted from its number in the ring (three rounds bring every cube back
 *  to where and how it was), and the turns are undone one by one.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the tipping (integrated)
 *    audioSpectrumSlow        -> how wide the inlays in the cubes' faces open: every ring has a part of the sound
 *    of its own
 *    audioSwell               -> how far the cubes stand apart
 *
 *  Knobs: roomP (how many places are empty), sizeP (how large the cubes are), leanP (how much the view is aslant),
 *  hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).

uniform float roomP; ///< Room knob: how many places are empty.
uniform float sizeP; ///< Size knob, 0..1.
uniform float leanP; ///< Lean knob: how much the view is aslant.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

const float HalfPi = 1.5707963; ///< A quarter of a turn.

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin( vec2 uv, float lod, vec3 tint, float k )
{
    vec3  c = richOf( uv, lod );
    float l = luma( c ), m = 1.4 * l / ( 0.45 + l );
    c = max( mix( vec3( m ), c * ( m / max( l, 0.004 ) ), 1.3 ), 0.0 );
    return mix( c, tint * ( 0.06 + 1.25 * m ), k );
}

/**  The direction of a step round a ring.
 *
 * @param c  The place in the ring. (in)
 * @param n  The ring's number of places: twelve or four. (in)
 *
 * @return
 *   0 to the right, 1 up, 2 to the left, 3 down.
 **/
float stepOf( float c, float n )
{
    return floor( 4.0 * c / n );
}

/**  What stands at a place of the floor.
 *
 * @param cell   The place. (in)
 * @param run    The clock of the tipping, in steps. (in)
 * @param rooms  How many places share an empty one in the outer rings. (in)
 * @param place  Its number in the ring, the ring's number of places, the places that share an empty one, the ring's
 *               clock. (out)
 * @param flip   -1 where the block is mirrored, else 1. (out)
 * @param ring   A number for the ring. (out)
 *
 * @return
 *   0 the place is empty, 1 a cube rests here, 2 a cube is just tipping away from here.
 **/
float standsAt( vec2 cell, float run, float rooms, out vec4 place, out float flip, out float ring )
{
    vec2 b = floor( cell / 4.0 ), l = cell - 4.0 * b;
    bool core = l.x > 0.5 && l.x < 2.5 && l.y > 0.5 && l.y < 2.5;
    flip = mod( b.x + b.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    if ( core )
        flip = -flip;
    if ( flip < 0.0 )
        l.x = 3.0 - l.x;
    float n = core ? 4.0 : 12.0, m = core ? 4.0 : rooms, c;
    if ( core )
        c = l.y < 1.5 ? l.x - 1.0 : 4.0 - l.x;
    else
        c = l.y < 0.5 && l.x < 2.5 ? l.x : l.x > 2.5 && l.y < 2.5 ? 3.0 + l.y
                                       : l.y > 2.5 && l.x > 0.5   ? 9.0 - l.x
                                                                  : 12.0 - l.y;
    ring = hash21( b + ( core ? 0.37 : 0.81 ) );
    float t = run * ( 0.8 + 0.4 * ring ) + 12.0 * fract( ring * 71.3 ), k = floor( t );
    place = vec4( c, n, m, t );
    float w = c + k - m * floor( ( c + k ) / m );
    return w < 0.5 ? 0.0 : w > m - 1.5 ? 2.0
                                       : 1.0;
}

/**  Follows a ray through the floor to the first cube.
 *
 * @param o       Where the ray starts. (in)
 * @param d       Its direction. (in)
 * @param reach   How far it is followed. (in)
 * @param run     The clock of the tipping. (in)
 * @param rooms   How many places share an empty one in the outer rings. (in)
 * @param big     Half the edge of a cube. (in)
 * @param on      The point on the cube in its own frame before the tipping, from its middle. (out)
 * @param face    The face's outward direction in that frame. (out)
 * @param normal  The face's outward direction in space. (out)
 * @param place   As in standsAt(). (out)
 * @param mark    The ring's number, its mirroring. (out)
 *
 * @return
 *   How far the cube is, or -1 if there is none.
 **/
float cubeOn( vec3 o, vec3 d, float reach, float run, float rooms, float big, out vec3 on, out vec3 face,
              out vec3 normal, out vec4 place, out vec2 mark )
{
    on = vec3( 0.0 );
    face = vec3( 0.0, 0.0, 1.0 );
    normal = face;
    place = vec4( 0.0 );
    mark = vec2( 0.0, 1.0 );
    vec2 cell = floor( o.xy ), dir = vec2( d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0 ),
         slope = max( abs( d.xy ), 1e-4 );
    vec2 next1 = ( dir * ( cell - o.xy ) + 0.5 * dir + 0.5 ) / slope;
    for ( int i = 0; i < 6; ++i )
    {
        float flip, ring;
        vec4  at;
        float what = standsAt( cell, run, rooms, at, flip, ring );
        vec2  home = cell;
        if ( what < 0.5 )
        {
            // an empty place: the cube before it in the ring is just coming
            float c1 = at.x < 0.5 ? at.y - 1.0 : at.x - 1.0, s1 = stepOf( c1, at.y );
            home -= vec2( s1 == 0.0 ? flip : s1 == 2.0 ? -flip
                                                       : 0.0,
                          s1 == 1.0 ? 1.0 : s1 == 3.0 ? -1.0
                                                      : 0.0 );
            at.x = c1;
        }
        float s = stepOf( at.x, at.y );
        vec2  way = vec2( s == 0.0 ? 1.0 : s == 2.0 ? -1.0
                                                    : 0.0,
                          s == 1.0 ? 1.0 : s == 3.0 ? -1.0
                                                    : 0.0 );
        // into the block's frame (mirrored or not), with the cube's middle as the origin
        vec3 p = o - vec3( home + 0.5, 0.5 ), e = d;
        p.x *= flip;
        e.x *= flip;
        float a = 0.0;
        if ( what != 1.0 )
        {
            float f = fract( at.w );
            a = HalfPi * f * f * ( 3.0 - 2.0 * f );
            // back over the edge it tips on
            float ca = cos( a ), sa = sin( a ), u = dot( p.xy, way ) - 0.5, h = p.z + 0.5;
            float du = dot( e.xy, way );
            vec2  q = vec2( ca * u - sa * h, sa * u + ca * h ), dq = vec2( ca * du - sa * e.z, sa * du + ca * e.z );
            p = vec3( p.xy + way * ( q.x - u ), q.y - 0.5 );
            e = vec3( e.xy + way * ( dq.x - du ), dq.y );
        }
        vec3  inv = 1.0
                    / ( e
                        + vec3( abs( e.x ) < 1e-5 ? 1e-5 : 0.0, abs( e.y ) < 1e-5 ? 1e-5 : 0.0,
                                abs( e.z ) < 1e-5 ? 1e-5 : 0.0 ) );
        vec3  t0 = -p * inv - big * abs( inv ), t1 = -p * inv + big * abs( inv );
        float tn = max( max( t0.x, t0.y ), t0.z ), tf = min( min( t1.x, t1.y ), t1.z );
        if ( tn < tf && tn > 1e-3 && tn < reach )
        {
            on = p + tn * e;
            face = t0.x == tn   ? vec3( e.x < 0.0 ? 1.0 : -1.0, 0.0, 0.0 )
                   : t0.y == tn ? vec3( 0.0, e.y < 0.0 ? 1.0 : -1.0, 0.0 )
                                : vec3( 0.0, 0.0, e.z < 0.0 ? 1.0 : -1.0 );
            float ca = cos( a ), sa = sin( a ), u = dot( face.xy, way );
            normal = vec3( face.xy + way * ( ca * u + sa * face.z - u ), ca * face.z - sa * u );
            normal.x *= flip;
            place = at;
            mark = vec2( ring, flip );
            return tn;
        }
        if ( next1.x < next1.y )
        {
            cell.x += dir.x;
            if ( next1.x > reach )
                break;
            next1.x += 1.0 / slope.x;
        }
        else
        {
            cell.y += dir.y;
            if ( next1.y > reach )
                break;
            next1.y += 1.0 / slope.y;
        }
    }
    return -1.0;
}

/**  Undoes one tipping of a cube.
 *
 * @param v  A vector in space. (in)
 * @param s  The direction of the tipping, as in stepOf(). (in)
 *
 * @return
 *   The vector as it was before.
 **/
vec3 untip( vec3 v, float s )
{
    if ( s == 0.0 )
        return vec3( -v.z, v.y, v.x );
    if ( s == 2.0 )
        return vec3( v.z, v.y, -v.x );
    if ( s == 1.0 )
        return vec3( v.x, -v.z, v.y );
    return vec3( v.x, v.z, -v.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float       many = 5.0 - 1.4 * clamp( sizeP, 0.0, 1.0 ); // cubes over the screen's height
    float       rooms = clamp( roomP, 0.0, 1.0 ) < 0.55 ? 4.0 : 6.0;
    float       lean = 0.5 + 0.012 * sceneTime, aslant = 0.2 + 0.3 * clamp( leanP, 0.0, 1.0 );
    float       run = 0.42 * sceneTime + 0.5 * audioAdvance + 0.2 * audioPhase;
    vec2        p = screenP();
    const float High = 9.0; // the eye above the cubes' upper faces
    vec3        d = vec3( p * many / High, -1.0 );
    d = vec3( d.x, cos( aslant ) * d.y - sin( aslant ) * d.z, sin( aslant ) * d.y + cos( aslant ) * d.z );
    vec3 lamp = normalize( vec3( rot2( lean ) * vec2( -0.62, 0.78 ), 1.15 ) );
    d.xy = rot2( lean ) * d.xy;
    vec2 eye = vec2( 0.23, 0.11 ) * sceneTime - rot2( lean ) * vec2( 0.0, High * tan( aslant ) );
    vec3 o = vec3( eye, High + 1.0 );
    d /= -d.z;                           // so far down as far along
    vec3  top = o + d * ( High - 0.42 ); // no cube stands higher, not even on its edge
    float big = 0.488 - 0.022 * clamp( audioSwell, 0.0, 1.0 );
    float fh = famHue();

    vec3  on, face, normal;
    vec4  place;
    vec2  mark;
    float t = cubeOn( top, d, 1.42, run, rooms, big, on, face, normal, place, mark );
    vec3  col, at;
    if ( t > 0.0 )
    {
        at = top + t * d;
        // how the cube lies: the steps since its first place, undone from the last to the first
        float n = place.y, m = place.z, k = floor( place.w ), id = place.x - floor( ( place.x + k ) / m ),
              cubes = n - n / m;
        float w = floor( id / cubes ), no = id - cubes * w, steps = place.x - n * w;
        steps -= 3.0 * n * floor( steps / ( 3.0 * n ) );
        vec3 q = on, f = face;
        for ( int i = 0; i < 36; ++i )
        {
            float c = steps - 1.0 - float( i );
            if ( c < -0.5 )
                break;
            float s = stepOf( mod( c, n ), n );
            q = untip( q, s );
            f = untip( f, s );
        }
        vec3  af = abs( f );
        vec2  uv = af.x > 0.5 ? q.yz : af.y > 0.5 ? q.zx
                                                  : q.xy;
        float side = af.x > 0.5 ? ( f.x > 0.0 ? 0.0 : 1.0 ) : af.y > 0.5 ? ( f.y > 0.0 ? 2.0 : 3.0 )
                                                                         : ( f.z > 0.0 ? 4.0 : 5.0 );
        float who = fract( mark.x * 13.7 + 0.137 * no + ( n > 5.0 ? 0.0 : 0.41 ) );
        vec2  own = vec2( hash11( who * 31.0 + side ), hash11( who * 47.0 + 3.0 * side + 0.7 ) );
        vec3  tint = side < 0.5   ? famCol( fract( fh + 0.02 ), 0.4 )
                     : side < 1.5 ? famLight( fract( fh + 0.46 ), 0.5, 0.55 )
                     : side < 2.5 ? famCol( fract( fh + 0.46 ), 0.4 ) * 0.9
                     : side < 3.5 ? famCol( fract( fh + 0.08 ), 0.6 ) * 0.5
                     : side < 4.5 ? famLight( fh, 0.5, 0.8 )
                                  : famCol( fract( fh + 0.56 ), 0.6 );
        // an inlay in every face, a frame round it
        float loud = clamp( 1.5 * audioSpectrumSlow[int( 1.0 + 24.0 * fract( mark.x * 5.1 ) )], 0.0, 1.0 );
        float edge = big - max( abs( uv.x ), abs( uv.y ) ), open = 0.13 + 0.17 * loud, px = many / resolution.y;
        float inl = mod( side, 2.0 ) < 0.5
                        ? big - open - length( max( abs( uv ) - ( big - open ) * 0.45, 0.0 ) ) - 0.45 * ( big - open )
                        : big - open - 0.5 * ( abs( uv.x + uv.y ) + abs( uv.x - uv.y ) ) - 0.08;
        float lod = 1.9;
        col = skin( own + 0.3 * uv, lod, tint, 0.68 );
        vec3 core = skin( own.yx + 0.5 * uv, lod,
                          side < 1.5 || side > 3.5 ? famCol( fract( fh + 0.48 ), 0.5 ) * 0.8 : famLight( fh, 0.5, 0.6 ),
                          0.72 );
        col = mix( col, core, smoothstep( -px, px, inl ) );
        col *= 1.0 - 0.6 * exp( -abs( inl ) / 0.013 );
        col *= 0.18 + 0.82 * smoothstep( 0.0, 0.03, edge );
        col *= 1.0 + 0.25 * exp( -pow( ( edge - 0.045 ) / 0.02, 2.0 ) );
        // the lamp, its shadows, and the dark between the cubes
        float facing = max( dot( normal, lamp ), 0.0 ), lit = 1.0;
        if ( facing > 0.0 )
        {
            vec3  a1, a2, a3;
            vec4  a4;
            vec2  a5;
            vec3  from = at + 0.012 * normal;
            float far1 = max( 1.42 - from.z, 0.0 ) / lamp.z;
            if ( far1 > 0.0 )
                lit = cubeOn( from, lamp, far1, run, rooms, big, a1, a2, a3, a4, a5 ) > 0.0 ? 0.0 : 1.0;
        }
        float air = mix( 0.45, 1.0, smoothstep( -0.1, 1.0, at.z ) );
        col *= ( 0.42 + 0.06 * max( normal.z, 0.0 ) ) * air + 0.95 * facing * lit;
    }
    else
    {
        // the bottom of an empty place
        at = top + d * 1.42;
        vec3  a1, a2, a3;
        vec4  a4;
        vec2  a5;
        float lit = cubeOn( vec3( at.xy, 0.004 ), lamp, 1.42 / lamp.z, run, rooms, big, a1, a2, a3, a4, a5 ) > 0.0
                        ? 0.0
                        : 1.0;
        col = skin( 0.2 * at.xy, 2.6, famCol( fract( fh + 0.26 ), 0.3 ), 0.75 ) * ( 0.5 + 0.35 * lit );
    }
    finish( col );
}
