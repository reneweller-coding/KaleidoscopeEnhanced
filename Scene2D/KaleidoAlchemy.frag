#version 330 core
/*****************************************************************************\
 *                              KaleidoAlchemy.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO ALCHEMY: mirrors that do not only turn the picture round but change what it is made of.
 *
 *  In the star in the middle stands the photo; in its reflection the photo has become stained glass, in the
 *  reflection's reflection a copperplate engraving, then threads of gold on dark cloth, and at the far end of the
 *  tube star dust.  Every change of matter lies exactly on a mirror.  The order wanders slowly outwards and back,
 *  so each star passes through several matters.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance     -> the wave of change runs on (integrated)
 *    audioPhase       -> the photo turns behind the mirrors (integrated)
 *    audioHarmAdvance -> chord changes carry the chamber on to another part of the photo (integrated)
 *    audioSwell       -> the light behind the glass and on the gold
 *    audioHat         -> glints in the star dust
 *
 *  Knobs: tubeP (the triangle: stars of six, of eight or of twelve), sizeP (how large the stars are), orderP (how
 *  soon the
 *  matter changes on the way out), pieceP (how much of the photo a star shows), hueP.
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
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float tubeP;  ///< Tube knob: the triangle: stars of six, of eight or of twelve, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float orderP; ///< Order of the chain's four stages (one of 24), 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
uniform sampler2D texEndless0; ///< The photo in tex0 with its surroundings
uniform sampler2D texEndless1; ///< The photo in tex1 with its surroundings
uniform vec4      endlessAmt;  ///< How much of its tile each of the four shows, 0 (mirrored at the edge) .. 1

/**  The photo t at uv, e its tile and on how much of that it shows.
 *
 * @param t    The photo. (in)
 * @param e    Its tile of 2 x 2 photos. (in)
 * @param on   How much of that it shows, 0..1. (in)
 * @param uv   The point. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The colour, and the depth map (w).
 **/
vec4 photoTap( sampler2D t, sampler2D e, float on, vec2 uv, float lod )
{
    float w = on;
    vec4  c = vec4( 0.0 );
    if ( w < 1.0 )
        c = textureLod( t, mirrorUV( uv ), lod ) * ( 1.0 - w );
    if ( w > 0.0 )
        c += textureLod( e, 0.5 * uv, lod ) * w;
    return c;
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
    return ( interpolation * photoTap( tex0, texEndless0, endlessAmt.x, uv, lod )
             + ( 1.0 - interpolation ) * photoTap( tex1, texEndless1, endlessAmt.y, uv, lod ) )
        .rgb;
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


/**  The photo at a mip level, as imgLod() gives it, read only from the one photo that shows while the two do not
 * cross-fade.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorTap( vec2 p, float l )
{
    if ( interpolation >= 1.0 )
        return photoTap( tex0, texEndless0, endlessAmt.x, p, l ).rgb;
    if ( interpolation <= 0.0 )
        return photoTap( tex1, texEndless1, endlessAmt.y, p, l ).rgb;
    return imgLod( p, l );
}

// ---- exact mirrors: the kaleidoscopes ----
// A ray is a vec4: xy the place it has come to, z how much a small step on the screen has grown on the way, w the
// reflections it took.  Every map here is a reflection, a turn, a shift, a zoom or an inversion in a circle; all of
// them keep angles and shapes, so the one number z gives the photo's mip level exactly (mirrorPhoto()) and no
// derivative has to be taken, which would break at every mirror.  "mirror" stands in every name because the modulation
// of a shader's numbers leaves such functions alone (Source/ShaderModScan.h, helperFunc()): mirrors at moved angles
// close to no pattern. What the library asks the photo as a whole goes through mirrorTap(), which stands in front of
// it: gen.py gives the scenes theirs, kaleido_lib.glsl the pass of the 2D chain lab.

/**  The ray of a place on the screen.
 *
 * @param p  The place (screenP()). (in)
 *
 * @return
 *   The ray: at the place, not grown, no reflection yet.
 **/
vec4 mirrorRay( vec2 p )
{
    return vec4( p, 1.0, 0.0 );
}

/**  Zooms, turns and shifts a ray.
 *
 * @param r  The ray. (in)
 * @param k  The zoom: above 1 the picture becomes smaller. (in)
 * @param a  The turn in radians. (in)
 * @param c  The shift, after the zoom. (in)
 *
 * @return
 *   The ray.
 **/
vec4 mirrorMove( vec4 r, float k, float a, vec2 c )
{
    return vec4( k * ( rot2( a ) * r.xy ) + c, r.z * k, r.w );
}

/**  Reflects a place in a line through the origin if it lies behind it.
 *
 * @param p  The place. (in)
 * @param n  The line's normal, of length 1, towards the side that stays. (in)
 *
 * @return
 *   The place in front of the line.
 **/
vec2 mirrorAcross( vec2 p, vec2 n )
{
    return p - 2.0 * min( dot( p, n ), 0.0 ) * n;
}

/**  Three mirrors: the tube whose field has no end.
 *
 * @param r     The ray. (in)
 * @param kind  The triangle, 0..2. (in)
 * @param d     The triangle's height (0) or its short side from the origin (1, 2): the mirrors' distance. (in)
 *
 * @return
 *   The ray in the triangle with a corner in the origin; its reflections are the mirrors between the origin's star
 *   and the place, so they are the same all round the star.
 *
 * The three triangles that close to a pattern of the plane: 0  60-60-60 degrees: three kinds of stars of six 1
 * 45-45-90 degrees: stars of eight and of four 2  30-60-90 degrees: stars of twelve, of six and of four
 **/
vec4 mirrorTriangle( vec4 r, int kind, float d )
{
    vec2 p = r.xy / d;
    if ( kind == 1 )
    {
        float n = floor( abs( p.x ) ) + floor( abs( p.y ) ) + floor( 0.5 * abs( p.x + p.y ) )
                  + floor( 0.5 * abs( p.x - p.y ) );
        p = abs( mod( p + 1.0, 2.0 ) - 1.0 );
        return vec4( d * ( p.y > p.x ? p.yx : p ), r.z, r.w + n );
    }
    vec3  u = abs( vec3( p.x, dot( p, vec2( 0.5, 0.8660254 ) ), dot( p, vec2( -0.5, 0.8660254 ) ) ) );
    float n = floor( u.x ) + floor( u.y ) + floor( u.z );
    // the honeycomb of the shifts: the nearest centre
    const vec2 C = vec2( 2.0, 3.4641016 );
    vec2       a = mod( p + 0.5 * C, C ) - 0.5 * C, b = mod( p, C ) - 0.5 * C;
    p = dot( a, a ) < dot( b, b ) ? a : b;
    p.x = abs( p.x );
    if ( kind == 0 )
    {
        p = mirrorAcross( p, vec2( 0.5, -0.8660254 ) );
        p = mirrorAcross( p, vec2( 0.5, 0.8660254 ) );
        return vec4( d * p, r.z, r.w + n );
    }
    vec3 v = abs( vec3( r.y, dot( r.xy, vec2( 0.8660254, 0.5 ) ), dot( r.xy, vec2( 0.8660254, -0.5 ) ) ) )
             / ( 1.7320508 * d );
    n += floor( v.x ) + floor( v.y ) + floor( v.z );
    p.y = abs( p.y );
    p = mirrorAcross( p, vec2( 0.8660254, -0.5 ) );
    p = mirrorAcross( p, vec2( 0.5, -0.8660254 ) );
    return vec4( d * p, r.z, r.w + n );
}

/**  The tube's axis in a triangle of mirrorTriangle(): the point with the smallest circle round it that holds the
 * triangle.
 *
 * @param kind  The triangle, 0..2. (in)
 * @param d     Its size, as given to mirrorTriangle(). (in)
 *
 * @return
 *   xy the point, z the circle's radius.
 **/
vec3 mirrorAxis( int kind, float d )
{
    return d * ( kind == 0 ? vec3( 0.6666667, 0.0, 0.6666667 ) : kind == 1 ? vec3( 0.5, 0.5, 0.7071068 )
                                                                           : vec3( 0.5, 0.2886751, 0.5773503 ) );
}

/**  The photo's mean colour (both photos while they cross-fade); a scene asks once and hands it on.
 *
 * @return
 *   The colour.
 **/
vec3 mirrorMean()
{
    return mirrorTap( vec2( 0.5 ), 10.0 );
}

/**  The photo's light at a place, blurred to a mip level.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The light.
 **/
float mirrorLight( vec2 p, float l )
{
    return dot( mirrorTap( p, l ), vec3( 0.299, 0.587, 0.114 ) );
}

uniform float photoLives;        ///< 1: the photo is a running picture (a scene in the chamber, a video), else 0.
float gMirrorFine = 0.0; ///< How much fine drawing the photo has as a whole, 0..1: mirrorGrain() finds it on its way.
float gMirrorEven = 0.0; ///< How even the photo is, 0 (it has masses of light and shade or a strong drawing) .. 9:
                         ///< mirrorGrain() for mirrorForm().

/**  How coarse the photo's pattern is, as a factor for the size of a piece cut out of it.
 *
 * @return
 *   Below 1 for a photo of many small things, 1 for one in the middle, above 1 for one of few broad masses.
 *
 * A watercolour has one cloud where a heap of splinters has forty: the same chamber would show nothing of the one and
 * noise of the other.  Six places tell: how much of the photo's contrast is left when it is blurred to eight by eight
 * fields.  Sets gMirrorFine for mirrorWiden() and gMirrorEven for mirrorForm().  A running picture is taken for one in
 * the middle: its lights pass over the six places, and the pieces would jump in size (26.12.2026).
 **/
float mirrorGrain()
{
    if ( photoLives > 0.5 )
    {
        gMirrorFine = 0.5;
        gMirrorEven = 0.0;
        return 1.0;
    }
    float all = mirrorLight( vec2( 0.5 ), 10.0 ), broad = 0.0, fine = 0.002;
    for ( int i = 1; i < 7; ++i )
    {
        vec2  p = fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) );
        float l = mirrorLight( p, 7.0 );
        broad += abs( l - all );
        fine += abs( mirrorLight( p, 2.0 ) - l );
    }
    gMirrorFine = smoothstep( 0.10, 0.30, fine / ( 6.0 * all + 0.3 ) );
    vec2 c = vec2( broad, fine ) / ( 6.0 * all + 0.12 );
    gMirrorEven = clamp( 0.30 / ( c.x + 0.004 ) - 1.0, 0.0, 9.0 ) * ( 1.0 - smoothstep( 0.30, 0.45, c.y ) );
    return exp2( 2.6 * ( broad / ( broad + fine ) - 0.39 ) );
}

/**  How much of the photo a chamber shows so that the things in it stay recognisable: about as much as it is large on
 * the screen, less of a photo of small things, more of one of broad masses (mirrorGrain()).
 *
 * @param s  The chamber's radius on the screen (of the picture's height). (in)
 * @param k  A knob, 0 few things and large .. 1 many and small. (in)
 *
 * @return
 *   The chamber's radius on the photo for mirrorChamber().
 *
 * A small chamber with half a photo of splinters in it is noise, whatever the mirrors do.
 **/
float mirrorPiece( float s, float k )
{
    return clamp( s * max( mix( 0.62, 1.20, k ) * mirrorGrain(), mix( 0.55, 0.80, k ) ), 0.09, 0.485 );
}

/**  One mip level of the photo's light as a smooth hill country: a cubic B-spline through the texels, so that a line
 * drawn along a height runs round and not from texel to texel.
 *
 * @param p  The place on the photo. (in)
 * @param l  The mip level, a whole number. (in)
 *
 * @return
 *   x the height, yz its slope per unit of the photo.
 *
 * Twelve bilinear reads give the height and its slope.
 **/
vec3 mirrorSpline( vec2 p, float l )
{
    float n = exp2( 10.0 - l ); // the texels along a side: every photo is 1024 wide and high
    vec2  x = p * n - 0.5, i = floor( x ), f = x - i, e = 1.0 - f;
    vec2  g0 = ( e * e * e + 4.0 - 6.0 * f * f + 3.0 * f * f * f ) / 6.0, g1 = 1.0 - g0; // two texels in one read
    vec2  a0 = ( i - 0.5 + ( 4.0 - 6.0 * f * f + 3.0 * f * f * f ) / ( 6.0 * g0 ) ) / n,
          a1 = ( i + 1.5 + f * f * f / ( 6.0 * g1 ) ) / n;
    vec2  s1 = 0.5 + f - f * f; // the slope's weights: -s1 before the place, s1 behind it
    vec2  b0 = ( i - 0.5 + ( 4.0 * f - 3.0 * f * f ) / ( 2.0 * s1 ) ) / n, b1 = ( i + 1.5 + f * f / ( 2.0 * s1 ) ) / n;
    float h = g0.y * ( g0.x * mirrorLight( vec2( a0.x, a0.y ), l ) + g1.x * mirrorLight( vec2( a1.x, a0.y ), l ) )
              + g1.y * ( g0.x * mirrorLight( vec2( a0.x, a1.y ), l ) + g1.x * mirrorLight( vec2( a1.x, a1.y ), l ) );
    float hx = g0.y * ( mirrorLight( vec2( b1.x, a0.y ), l ) - mirrorLight( vec2( b0.x, a0.y ), l ) )
               + g1.y * ( mirrorLight( vec2( b1.x, a1.y ), l ) - mirrorLight( vec2( b0.x, a1.y ), l ) );
    float hy = g0.x * ( mirrorLight( vec2( a0.x, b1.y ), l ) - mirrorLight( vec2( a0.x, b0.y ), l ) )
               + g1.x * ( mirrorLight( vec2( a1.x, b1.y ), l ) - mirrorLight( vec2( a1.x, b0.y ), l ) );
    return vec3( h, n * s1 * vec2( hx, hy ) );
}

/**  The photo's light as a smooth hill country at any level between two mip levels, set to the photo's own contrast:
 * 0 at its mean light, +-1 about as far from it as the photo usually goes.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level: how broad the hills are; below 0 counts as 0. (in)
 *
 * @return
 *   x the height, yz its slope per unit of the photo.
 **/
vec3 mirrorHill( vec2 p, float l )
{
    float i = floor( max( l, 0.0 ) ), f = max( l, 0.0 ) - i, m = 0.0, d = 0.0, g[9];
    vec3  h = mirrorSpline( p, i );
    if ( f > 0.0 )
        h = mix( h, mirrorSpline( p, i + 1.0 ), f );
    for ( int k = 0; k < 9; ++k )
    { // the photo's mean light and how far it goes from it, at nine places
        g[k] = mirrorLight( fract( 0.5 + float( k ) * vec2( 0.7548777, 0.5698403 ) ), 5.0 );
        m += g[k] / 9.0;
    }
    for ( int k = 0; k < 9; ++k )
        d += abs( g[k] - m ) / 9.0;
    return vec3( h.x - m, h.yz ) / ( 2.2 * d + 0.035 );
}

/**  A larger piece where the photo as a whole is plain or dark: a chamber in an even sky, in the white of a
 * watercolour or in its night shows no pattern, so it takes in more.
 *
 * @param k  The chamber's radius on the photo (mirrorPiece(), which has to come first). (in)
 *
 * @return
 *   The radius, up to one and a half times as large.
 *
 * Seven places spread over the photo tell, each seen only in broad fields.  What lies in a place counts by its light
 * and its drawing; the fine drawing counts for the photo as a whole (gMirrorFine), for a heap of splinters looks plain
 * in broad fields and is not.  The size belongs to the photo and not to the place the chamber has come to: it travels,
 * and one that grew over every empty spot would pump.  A running picture gets a middle size.
 **/
float mirrorWiden( float k )
{
    if ( photoLives > 0.5 )
        return min( 1.3 * k, 0.485 );
    float all = max( mirrorLight( vec2( 0.5 ), 10.0 ), 0.02 ), much = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        float a = 2.3999632 * float( i );
        vec2  c = fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) ),
              e = max( 0.6 * k, 0.11 ) * vec2( cos( a ), sin( a ) );
        float m = mirrorLight( c, 9.0 ),
              d = abs( mirrorLight( c + e, 7.5 ) - m ) + abs( mirrorLight( c - e, 7.5 ) - m );
        much += smoothstep( 0.2, 0.7, m / all ) * max( smoothstep( 0.0, 0.16, d / ( 2.0 * m + 0.14 ) ), gMirrorFine );
    }
    return min( k * mix( 1.5, 1.0, 0.1428571 * much ), 0.485 );
}

/**  The way of the chamber: it travels THROUGH the photo, on and on, so that new things keep coming in at one mirror
 * and go out at the other.
 *
 * @param id  Which chamber of the picture, 0..1: every one begins somewhere else and takes a way of its own. (in)
 *
 * @return
 *   Where the chamber's middle is, in photos.
 *
 * The first kaleidoscope of 2015 swept its wedge over the whole photo and had it filled anew within seconds; those of
 * December 2026 swayed by a twentieth of the photo within minutes and seemed to stand still (26.12.2026). The way has
 * no end: beyond its edge the photo goes on with pieces of itself (photoTap()).  It winds a little, so that it comes by
 * the same place at another height each time.  The music sets the pace -- a lively piece carries the chamber three
 * times as fast as a drone, a change of the harmony a step ahead -- and nothing ever carries it back.
 *
 * Where it begins and where it goes belongs to one start of the scene (startSeed) and not to the scene's knobs: the
 * music plays those, and a direction that turns a little is a leap of photos once the way is long.
 **/
vec2 mirrorWay( float id )
{
    float s = 0.018 * sceneTime + 0.30 * sceneAdvance + 0.05 * audioHarmAdvance, a = 6.2831853 * ( id + startSeed.x );
    vec2  d = vec2( cos( a ), sin( a ) );
    return vec2( 4.7 * startSeed.y + 3.1 * id, 5.3 * startSeed.z + 7.7 * id ) + s * d
           + 0.15 * sin( 2.3 * s + 6.0 * startSeed.y ) * vec2( -d.y, d.x );
}

/**  What the music does to the things in the chamber: it changes their form, and through the mirrors the form of
 * every star.
 *
 * @param q  The place in the chamber, a disc of radius 1. (in)
 *
 * @return
 *   The place whose things are seen there.
 *
 * The mirrors stand still, so does the rim: no beat moves the picture as a whole. - the kick brings what lies in the
 * middle nearer, so that the petals swell; - the snare turns the middle against the rim; - the hi-hat frets every edge;
 * - the glass lies in waves, one for each part of the spectrum: long ones by the bass, short ones by the treble; they
 * wander with the music and are gone in silence.
 **/
vec2 mirrorPlay( vec2 q )
{
    float heart = 1.0 - smoothstep( 0.0, 1.3, length( q ) ), t = 0.34 * clamp( audioSnare, 0.0, 1.0 ) * heart;
    q = ( 1.0 - 0.24 * clamp( audioKick, 0.0, 1.0 ) * heart ) * ( cos( t ) * q + sin( t ) * vec2( -q.y, q.x ) );
    for ( int i = 0; i < 4; ++i )
    {
        float k = float( i ), f = 2.4 * exp2( 0.8 * k ), a = 2.4 * k + 0.6;
        vec2  d = vec2( cos( a ), sin( a ) ); // across its way: a wave shears and never zooms
        q += 0.34 / f * clamp( audioSpectrumSlow[2 + 7 * i], 0.0, 1.0 )
             * sin( f * dot( d, q ) + 1.9 * k + 1.6 * sceneAdvance ) * vec2( -d.y, d.x );
    }
    return q + 0.012 * clamp( audioHat, 0.0, 1.0 ) * sin( 26.0 * q.yx + vec2( 0.0, 1.7 ) );
}

/**  The object chamber at the tube's end: where in the photo a place between the mirrors looks.
 *
 * @param r  The ray between the mirrors. (in)
 * @param c  The tube's axis and the circle that holds all places between the mirrors: xy, z the radius. (in)
 * @param k  The circle's radius on the photo, up to 0.5. (in)
 * @param a  The chamber's turn. (in)
 * @param w  Where it is: the place its middle looks at, in photos from the photo's middle. (in)
 *
 * @return
 *   The ray on the photo.
 *
 * The chamber turns round the tube's axis and travels through the photo (mirrorWay()), and the music moves what lies in
 * it (mirrorPlay()).
 **/
vec4 mirrorChamber( vec4 r, vec3 c, float k, float a, vec2 w )
{
    return vec4( 0.5 + w + k * ( rot2( a ) * mirrorPlay( ( r.xy - c.xy ) / c.z ) ), r.z * k / c.z, r.w );
}

/**  How much brighter mirrorShine() makes a photo: a dark one up to 2.6 times, a pale one 0.8 times.
 *
 * @param mean  The mean colour it is exposed for. (in)
 *
 * @return
 *   The factor.
 **/
float mirrorGain( vec3 mean )
{
    return clamp( 0.46 / max( luma( mean ), 0.03 ), 0.8, 2.6 );
}

/**  The size of a broad field on the photo, a twenty-fifth of the picture's height, as a mip level.
 *
 * @param r  The ray on the photo. (in)
 *
 * @return
 *   The level.
 **/
float mirrorField( vec4 r )
{
    return max( log2( 40.0 * r.z ), 0.0 );
}

/**  A broad white field, held back.
 *
 * @param b     The photo's colour over a broad field round the place (mirrorField()). (in)
 * @param mean  The mean colour the photo is exposed for, as given to mirrorShine(). (in)
 *
 * @return
 *   A factor for the light, 0.45 .. 1.
 *
 * The mirrors repeat what the chamber shows over the whole picture, so a white patch of the photo becomes a white
 * screen, its drawing burnt away and no room left above it for the music.  Such a field comes to rest a little below
 * white, however bright the photo is made; small highlights and bright colours keep their light.
 **/
float mirrorWhite( vec3 b, vec3 mean )
{
    float w = max( min( b.r, min( b.g, b.b ) ) * mirrorGain( mean ) - 0.5, 0.0 );
    return 1.0 / ( 1.0 + 0.6 * w * w / ( w + 0.15 ) );
}

/**  The photo where a ray looks, at the mip level that belongs to the ray's way, its broad white fields held back.
 *
 * @param r     The ray on the photo. (in)
 * @param mean  The mean colour the photo is exposed for, as given to mirrorShine(). (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorPhoto( vec4 r, vec3 mean )
{
    return mirrorWhite( mirrorTap( r.xy, mirrorField( r ) ), mean )
           * imgLod( r.xy, max( log2( r.z * 1024.0 / resolution.y ) - 0.4, 0.0 ) );
}

/**  The light the eye gets used to while it looks into a chamber: the mean of what the chamber shows, mixed with the
 * whole photo's.
 *
 * @param mean  The photo's mean colour (mirrorMean()). (in)
 * @param k     The chamber's radius on the photo, as given to mirrorChamber(). (in)
 * @param w     Where the chamber is, as given to mirrorChamber(). (in)
 *
 * @return
 *   The colour, for mirrorShine() and mirrorShade() in place of the photo's mean.
 *
 * All of the picture is made of the one chamber, so exposing for it (mirrorShine()) is even over the frame and as slow
 * as the way through the photo; without it a chamber in a dark corner of the photo is a dark screen for half a minute.
 **/
vec3 mirrorSeen( vec3 mean, float k, vec2 w )
{
    vec2  c = 0.5 + w;
    float l = log2( 1024.0 * k ) - 1.0;
    vec3  s = mirrorTap( c, l );
    for ( int i = 0; i < 4; ++i )
    {
        float a = 0.7854 + 1.5707963 * float( i );
        s += mirrorTap( c + 0.42 * k * vec2( cos( a ), sin( a ) ), l );
    }
    return mix( mean, 0.2 * s, 0.7 );
}

/**  The photo's own broad light and shade, made stronger.
 *
 * @param r     The ray on the photo. (in)
 * @param k     The chamber's radius on the photo (mirrorPiece(), which has to come first: it looks how even the
 *              photo is). (in)
 * @param mean  What the chamber shows on the mean (mirrorSeen()). (in)
 *
 * @return
 *   A factor for the light, 0.3 .. 1.3.
 *
 * A felt, a plaster, a meadow is one even texture: whatever the mirrors do with it is a texture again, and no star
 * stands out.  What little light and shade lies in such a photo is raised here until the chamber has a bright and a
 * dark side; a photo with masses or a strong drawing of its own stays as it is.
 **/
float mirrorForm( vec4 r, float k, vec3 mean )
{
    if ( gMirrorEven <= 0.01 )
        return 1.0;
    // fields of about a third of the chamber; four reads half a field apart, so that their borders do not show
    float m = max( log2( 1024.0 * k ) - 0.8, 0.0 ), e = exp2( m - 11.0 ), l = 0.0;
    for ( int i = 0; i < 4; ++i )
        l += 0.25 * mirrorLight( r.xy + e * vec2( i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0 ), m );
    float d = gMirrorEven * log2( max( l, 0.002 ) / max( luma( mean ), 0.002 ) ), x = d / ( 1.0 + abs( d ) );
    return exp2( 1.05 * x - 0.65 * x * x );
}

/**  The photo lit from behind, as in a tube held against a window: its own colours, a little fuller, and the photo's
 * mean light at one place, so that a dark photo glows and a pale one keeps its drawing.
 *
 * @param c     The colour. (in)
 * @param mean  The photo's mean colour (mirrorMean()). (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorShine( vec3 c, vec3 mean )
{
    c *= mirrorGain( mean );
    float l = luma( c ), g = 0.72 + 0.56 * smoothstep( 0.05, 0.75, l );
    // the brightest tones a little closer together: room above them for the lights a scene adds
    return max( mix( vec3( l ), c, 1.18 ), 0.0 ) * g / ( 1.0 + 0.5 * max( g * l - 0.8, 0.0 ) );
}

/**  The photo in the shade: dark, but not grey -- what light there is has the photo's own mean hue, made deeper.
 *
 * @param c     The light (mirrorShine()). (in)
 * @param mean  The photo's mean colour (mirrorMean()). (in)
 * @param k     How much of the light is left, 0..1. (in)
 *
 * @return
 *   The light in the shade.
 **/
vec3 mirrorShade( vec3 c, vec3 mean, float k )
{
    vec3 h = mean / max( max( mean.r, max( mean.g, mean.b ) ), 0.03 );
    return c * k * mix( h * h * h, vec3( 1.0 ), k );
}

/**  A star's place on the photo for a place between the mirrors, as mirrorChamber() gives it.
 *
 * @param q     The place in the chamber, 1 on the circle that holds it. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  The chamber's turn. (in)
 * @param c     Its middle on the photo. (in)
 *
 * @return
 *   The place on the photo.
 **/
vec2 mirrorSpot( vec2 q, float k, float turn, vec2 c )
{
    return c + k * ( rot2( turn ) * q );
}

/**  Stained glass: panes of one colour each, the photo's colour there, in lead.
 *
 * @param q     The place in the chamber. (in)
 * @param px    A pixel's size there. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  Its turn. (in)
 * @param c     Its middle on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorPanes( vec2 q, float px, float k, float turn, vec2 c, vec3 mean )
{
    const float Many = 5.5;
    vec2        g = q * Many, i = floor( g ), f = g - i, near = vec2( 0.0 ), at = vec2( 0.0 );
    float       best = 9.0, edge = 9.0;
    for ( int n = 0; n < 9; ++n )
    {
        vec2  o = vec2( n % 3, n / 3 ) - 1.0, d = o + 0.12 + 0.76 * hash22( i + o ) - f;
        float l = dot( d, d );
        if ( l < best )
        {
            best = l;
            near = d;
            at = o;
        }
    }
    for ( int n = 0; n < 25; ++n )
    {
        vec2 o = at + vec2( n % 5, n / 5 ) - 2.0, d = o + 0.12 + 0.76 * hash22( i + o ) - f, e = d - near;
        if ( dot( e, e ) > 1e-5 )
            edge = min( edge, dot( 0.5 * ( near + d ), normalize( e ) ) );
    }
    vec3 pane = mirrorShine(
        mirrorTap( mirrorSpot( ( g + near ) / Many, k, turn, c ), max( log2( 1024.0 * k * 0.55 / Many ), 0.0 ) ),
        mean );
    vec3  streak = mirrorShine( mirrorTap( mirrorSpot( q, k, turn, c ), max( log2( 1024.0 * k * 0.10 ), 0.0 ) ), mean );
    float w = 0.055, soft = 0.75 * Many * px;
    vec3  col = mix( pane, streak, 0.35 );
    float l = luma( col );
    col = max( mix( vec3( l ), col, 1.55 ), 0.0 ) * ( 0.95 + 0.35 * audioSwell )
          * mix( 0.78, 1.12, smoothstep( w, w + 0.22, edge ) );
    float lead = 1.0 - smoothstep( w - soft, w + soft, edge );
    return mix( col, vec3( 0.035, 0.032, 0.036 ) + 0.10 * smoothstep( 0.6 * w, 0.0, edge ), lead );
}

/**  A copperplate engraving: lines that swell where the photo is dark and bend over its forms, crossed in the deep
 * shades.
 *
 * @param q     The place in the chamber. (in)
 * @param px    A pixel's size there. (in)
 * @param at    The place on the photo. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorEngraved( vec2 q, float px, vec2 at, float k, vec3 mean )
{
    const float Lines = 26.0;
    float       m = max( log2( 1024.0 * k * 0.035 ), 0.0 ), l = luma( mirrorShine( mirrorTap( at, m ), mean ) ),
                form = luma( mirrorShine( mirrorTap( at, m + 2.0 ), mean ) );
    float       tone = clamp( 0.92 - 1.15 * l, 0.05, 0.85 ), soft = max( 1.2 * Lines * px, 0.02 );
    float a = dot( q, vec2( 0.86, 0.51 ) ) * Lines + 2.2 * form, b = dot( q, vec2( -0.39, 0.92 ) ) * Lines + 1.6 * form;
    float       x = abs( fract( a ) - 0.5 ), y = abs( fract( b ) - 0.5 );
    float       ink = smoothstep( 0.5 - 0.42 * tone - soft, 0.5 - 0.42 * tone + soft, x );
    float       cross = clamp( 1.6 * ( tone - 0.5 ), 0.0, 0.8 );
    ink = max( ink, step( 0.001, cross ) * smoothstep( 0.5 - 0.36 * cross - soft, 0.5 - 0.36 * cross + soft, y ) );
    // printed in the photo's own colours: a deep ink on a light paper, both with the hue of the place
    vec3 h = mirrorShine( mirrorTap( at, m + 1.5 ), mean );
    h = mix( mean, h, smoothstep( 0.02, 0.12, luma( h ) ) );
    h /= max( max( h.r, max( h.g, h.b ) ), 0.03 );
    vec3 paper = mix( vec3( 1.0, 0.94, 0.83 ), h, 0.45 );
    return mix( paper, h * h * ( 0.06 + 0.42 * h ), min( ink, 1.0 ) * 0.96 );
}

/**  Threads of gold laid along the photo's heights, on dark cloth.
 *
 * @param q      The place in the chamber. (in)
 * @param at     The place on the photo. (in)
 * @param step1  A pixel's size on the photo. (in)
 * @param k      The chamber's radius on the photo. (in)
 * @param mean   What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorThread( vec2 q, vec2 at, float step1, float k, vec3 mean )
{
    vec3        h = mirrorHill( at, log2( 1024.0 * k * 0.11 ) );
    const float Threads = 5.0;
    float       g = max( length( h.yz ), 1e-4 ), x = h.x * Threads,
                d = ( abs( fract( x ) - 0.5 ) ) / ( Threads * g ); // on the photo, from the thread's middle
    float       w = 0.0125 * k / 0.3 + 0.6 * step1, wide = min( w, 0.32 / ( Threads * g ) );
    float       on = 1.0 - smoothstep( wide - step1, wide + step1, d );
    vec2        n = h.yz / g * sign( fract( x ) - 0.5 ) * clamp( d / wide, 0.0, 1.0 );
    vec2        lamp = vec2( cos( 0.13 * sceneTime ), sin( 0.13 * sceneTime ) );
    float shine = 0.68 + 0.40 * dot( n, lamp )
                  + 0.9 * pow( clamp( 1.0 - length( n - 0.45 * lamp ), 0.0, 1.0 ), 3.0 ) * ( 0.7 + 0.8 * audioSwell );
    vec3        photo = mirrorShine( mirrorTap( at, max( log2( 1024.0 * k * 0.12 ), 0.0 ) ), mean );
    vec3  gold = mix( vec3( 1.0, 0.74, 0.34 ), photo / max( max( photo.r, max( photo.g, photo.b ) ), 0.05 ), 0.25 );
    float weave = 0.85
                  + 0.15 * sin( 140.0 * q.x ) * sin( 140.0 * q.y ) * ( 1.0 - smoothstep( 0.004, 0.012, step1 / k ) );
    vec3        cloth = mirrorShade( photo, mean, 0.42 ) * weave;
    float       under = 1.0 - 0.6 * ( 1.0 - smoothstep( wide, 2.6 * wide, d ) ); // the thread's shadow on the cloth
    return mix( cloth * under, gold * shine, on * ( 1.0 - smoothstep( 0.25, 0.45, wide * Threads * g ) ) );
}

/**  Star dust: round grains of many sizes in the photo's colours, over its faint afterglow.
 *
 * @param q     The place in the chamber. (in)
 * @param px    A pixel's size there. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  Its turn. (in)
 * @param c     Its middle on the photo. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorDust( vec2 q, float px, float k, float turn, vec2 c, vec3 mean )
{
    vec3 col = mirrorShade(
        mirrorShine( mirrorTap( mirrorSpot( q, k, turn, c ), max( log2( 1024.0 * k * 0.16 ), 0.0 ) ), mean ), mean,
        0.30 );
    float many = 11.0;
    for ( int s = 0; s < 3; ++s )
    {
        vec2 g = rot2( 0.7 + float( s ) ) * q * many, i = floor( g );
        for ( int n = 0; n < 9; ++n )
        {
            vec2  o = i + vec2( n % 3, n / 3 ) - 1.0, h = hash22( o + 31.0 * float( s ) ), at = o + h;
            float big = 0.05 + 0.15 * h.x * h.x * h.y, d = length( g - at ), soft = max( many * px, 0.012 );
            if ( d > 6.0 * big + soft )
                continue;
            vec3  light = mirrorShine( mirrorTap( mirrorSpot( rot2( -0.7 - float( s ) ) * at / many, k, turn, c ),
                                                  max( log2( 1024.0 * k * 0.05 ), 0.0 ) ),
                                       mean );
            float l = luma( light ),
                  glint = 1.0 + 1.6 * audioHat * step( 0.8, h.y ) + 0.25 * sin( 0.7 * sceneTime + 40.0 * h.x );
            float grain = ( 1.0 - smoothstep( big - soft, big + soft, d ) )
                          + 0.16 * exp( -d * d / ( 5.0 * big * big ) );
            col += light * ( 0.6 + 2.2 * l ) * glint * grain * min( big / soft, 1.0 );
        }
        many *= 1.9;
    }
    return col;
}

/**  One of the matters.
 *
 * @param kind  0 the photo, 1 glass, 2 engraving, 3 gold, 4 dust. (in)
 * @param r     The ray between the mirrors. (in)
 * @param axis  The tube's axis and circle. (in)
 * @param k     The chamber's radius on the photo. (in)
 * @param turn  Its turn. (in)
 * @param w     The wandering's phases. (in)
 * @param mean  What the chamber shows on the mean. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorMatter( int kind, vec4 r, vec3 axis, float k, float turn, vec2 w, vec3 mean )
{
    vec4  u = mirrorChamber( r, axis, k, turn, w );
    vec2  q = mirrorPlay( ( r.xy - axis.xy ) / axis.z ), c = 0.5 + w;
    float px = r.z / axis.z / resolution.y;
    if ( kind == 0 )
        return mirrorShine( mirrorForm( u, k, mean ) * mirrorPhoto( u, mean ), mean );
    if ( kind == 1 )
        return mirrorPanes( q, px, k, turn, c, mean );
    if ( kind == 2 )
        return mirrorEngraved( q, px, u.xy, k, mean );
    if ( kind == 3 )
        return mirrorThread( q, u.xy, u.z / resolution.y, k, mean );
    return mirrorDust( q, px, k, turn, c, mean );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   tube = int( min( floor( 3.0 * tubeP ), 2.0 ) );
    float d = mix( 0.20, 0.32, sizeP ) * ( tube == 0 ? 0.9 : 1.0 );
    vec4  r = mirrorTriangle( mirrorMove( mirrorRay( p ), 1.0, 0.010 * sceneTime, vec2( 0.0 ) ), tube, d );
    vec3  axis = mirrorAxis( tube, d );
    vec2  wander = mirrorWay( 0.0 );
    float piece = mirrorWiden( mirrorPiece( axis.z, pieceP ) ), turn = 0.022 * sceneTime + 0.30 * audioPhase;
    vec3  mean = mirrorSeen( mirrorMean(), piece, wander );
    // the matter by the reflections: a step at every mirror, a wave that runs out and back
    float far = r.w * mix( 0.55, 0.95, orderP ) * ( tube == 2 ? 0.7 : 1.0 ) + 1.1
                - 1.1 * cos( 0.045 * sceneTime + 0.6 * sceneAdvance );
    far = 4.0 - abs( mod( far, 8.0 ) - 4.0 );
    float i = min( floor( far ), 3.0 ), f = smoothstep( 0.3, 0.7, far - i );
    vec3  col = f < 1.0 ? mirrorMatter( int( i ), r, axis, piece, turn, wander, mean ) : vec3( 0.0 );
    if ( f > 0.0 )
        col = mix( col, mirrorMatter( int( i ) + 1, r, axis, piece, turn, wander, mean ), f );
    finish( col );
}
