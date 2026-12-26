#version 330 core
/*****************************************************************************\
 *                              KaleidoBrilliant.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO BRILLIANT: a cut stone through which the light is really traced.
 *
 *  The ray enters through the crown and is refracted, meets the facets of the pavilion and is thrown back by every
 *  one of them that it meets flatly enough, three to six times, until it finds a facet that lets it out; there it
 *  sees the photo, which stands over the stone as its world, sharp and undistorted.  So each of the hundred small
 *  facets the eye sees holds a piece of its own, and as the stone rocks by a few degrees the pieces change places
 *  and flash up one after the other.  Leaving, the light splits a little: fire at the borders of the pieces.  One
 *  stone stands over the whole frame, or a closed pavement of six- or four-cornered ones, each the mirror image of
 *  its neighbours.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance      -> the stone rocks, the lamps wander (integrated)
 *    audioPhase        -> the photo over the stone turns (integrated)
 *    audioSpectrumSlow -> the lamps' light: bass, middle and highs each have one, so other facets flash for each
 *    audioSnare        -> the light on the polished crown
 *    the drums, the bands -> the form of what lies in the chamber: it swells, twists and frets (mirrorPlay())
 *
 *  Knobs: tubeP (one stone, six- or four-cornered ones), sizeP (how large), cutP (brilliant, step or rose cut),
 *  glassP (from sapphire to diamond), pieceP (how much of the photo is the stone's world), hueP.  Distinct
 *  from DiamondFireMacro, TextureGemCut and DiamondCutFacetsField (painted facets, no traced light).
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
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float tubeP;  ///< Tube knob: one stone, six- or four-cornered ones, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float cutP;   ///< Cut knob: brilliant, step or rose cut, 0..1.
uniform float glassP; ///< Glass knob: from sapphire to diamond, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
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

/**  Two mirrors that meet in the origin at a whole fraction of a half turn: a rosette of n petals.
 *
 * @param r  The ray. (in)
 * @param n  The petals, a whole number: the mirrors stand at pi / n. (in)
 *
 * @return
 *   The ray between the mirrors: at an angle of 0 (the one mirror, along +x) .. pi / n (the other one).
 *
 * The angle is folded, never cut: atan() jumps by a whole turn left of the origin, a multiple of the pair of sectors,
 * and the fold gives the same place on both sides of the jump.
 **/
vec4 mirrorWedge( vec4 r, float n )
{
    float a = 3.14159265 / n, u = abs( mod( atan( r.y, r.x ) + a, 2.0 * a ) - a );
    return vec4( length( r.xy ) * vec2( cos( u ), sin( u ) ), r.z, r.w );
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

/** How many classes of facets a cut has besides the table. */
const int Classes = 7;
/** A class: x the azimuth in halves of a sector (0 over an edge, 1 over a corner), y the slope, below 0 under the
 * girdle, z where it meets the girdle's plane. */
vec3 gFacet[Classes];
/** Half a sector's angle. */
float gHalf = 0.5;
/** How many sectors the stone has. */
int gSides = 6;
/** The table's height. */
float gTable = 0.32;

/**  Where a ray leaves the stone.
 *
 * @param o  A place in the stone. (in)
 * @param d  The direction. (in)
 * @param n  Returns the normal of the facet it meets. (out)
 * @param e  Returns how far the place lies from the facet's nearest border. (out)
 *
 * @return
 *   The way to the facet.
 **/
float stoneExit( vec3 o, vec3 d, out vec3 n, out float e )
{
    float best = 1e6, next = 1e6, slope = 1.0;
    n = vec3( 0.0, 0.0, 1.0 );
    if ( d.z > 1e-4 )
        best = ( gTable - o.z ) / d.z;
    mat2 step_ = rot2( 2.0 * gHalf );
    for ( int c = 0; c < Classes; ++c )
    {
        vec3  f = gFacet[c];
        float s = sin( f.y ), z = cos( f.y ) * sign( f.y ), h = abs( s ) * f.z;
        s = abs( s );
        int m = f.x > 0.01 && f.x < 0.99 ? 2 : 1;
        for ( int j = 0; j < m; ++j )
        {
            float a = ( j == 0 ? f.x : -f.x ) * gHalf;
            vec2  u = vec2( cos( a ), sin( a ) );
            for ( int k = 0; k < gSides; ++k )
            {
                float dn = s * dot( u, d.xy ) + z * d.z;
                if ( dn > 1e-4 )
                {
                    float t = ( h - s * dot( u, o.xy ) - z * o.z ) / dn;
                    if ( t < best )
                    {
                        next = best;
                        best = t;
                        slope = dn;
                        n = vec3( s * u, z );
                    }
                    else if ( t < next )
                    {
                        next = t;
                        slope = dn;
                    }
                }
                u = step_ * u;
            }
        }
    }
    e = ( next - best ) * slope;
    return max( best, 0.0 );
}

/**  Where a ray that has left the stone meets the plane over it on which its world, the photo, lies.
 *
 * @param o  Where the light leaves the stone. (in)
 * @param d  Its direction; one that points down counts as if it pointed up. (in)
 *
 * @return
 *   The place on the plane.
 **/
vec2 worldAt( vec3 o, vec3 d )
{
    return o.xy + d.xy * ( 1.5 - o.z ) / max( abs( d.z ), 0.35 );
}

/**  The photo at a place of the stone's world.
 *
 * @param q     The place. (in)
 * @param room  The chamber: radius on the photo, turn, the wandering's phases. (in)
 * @param l     How many units of the photo one unit of the screen covers. (in)
 * @param mean  The mean colour of the chamber. (in)
 *
 * @return
 *   The colour.
 **/
vec3 worldSeen( vec2 q, vec4 room, float l, vec3 mean )
{
    q *= 1.6 / sqrt( 2.56 + dot( q, q ) ); // never beyond the chamber's border
    return mirrorShine(
        mirrorPhoto( vec4( 0.5 + room.zw + room.x * ( rot2( room.y ) * mirrorPlay( q / 1.6 ) ), l, 0.0 ), mean ),
        mean );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   tube = int( min( floor( 3.0 * tubeP ), 2.0 ) ), cut = int( min( floor( 3.0 * cutP ), 2.0 ) );
    float size = tube == 0 ? mix( 1.06, 1.30, sizeP ) : mix( 0.42, 0.66, sizeP ), px = 1.0 / resolution.y / size;
    gSides = tube == 0 ? 8 : tube == 1 ? 6
                                       : 4;
    gHalf = 3.14159265 / float( gSides );
    vec4 r = mirrorMove( mirrorRay( p ), 1.0, 0.007 * sceneTime,
                         tube == 0 ? vec2( 0.0 )
                                   : 0.30 * size * vec2( sin( 0.027 * sceneTime ), cos( 0.019 * sceneTime ) ) );
    r = tube == 0 ? mirrorWedge( r, 8.0 ) : mirrorTriangle( r, tube == 1 ? 2 : 1, size );
    float out_ = 1.0 / cos( gHalf ), bend = fract( 3.0 * cutP ) - 0.5;
    if ( cut == 0 )
    { // a brilliant: kites, stars and halves over a pavilion of mains and halves
        gTable = 0.33 + 0.05 * bend;
        gFacet[0] = vec3( 0.0, 0.628, 1.0 );
        gFacet[1] = vec3( 1.0, 0.50, out_ );
        gFacet[2] = vec3( 0.0, 0.34, 1.36 );
        gFacet[3] = vec3( 0.5, 0.60, 1.03 * mix( 1.0, out_, 0.5 ) );
        gFacet[4] = vec3( 0.0, -0.74, 1.0 );
        gFacet[5] = vec3( 1.0, -0.70 + 0.05 * bend, out_ );
        gFacet[6] = vec3( 0.45, -0.735, mix( 1.0, out_, 0.35 ) );
    }
    else if ( cut == 1 )
    { // a step cut: terraces
        gTable = 0.31;
        gFacet[0] = vec3( 0.0, 0.873, 1.0 );
        gFacet[1] = vec3( 0.0, 0.663, 1.053 );
        gFacet[2] = vec3( 0.0, 0.419, 1.285 );
        gFacet[3] = vec3( 1.0, 0.54, out_ );
        gFacet[4] = vec3( 0.0, -0.90, 1.0 );
        gFacet[5] = vec3( 0.0, -0.74 + 0.05 * bend, 1.073 );
        gFacet[6] = vec3( 1.0, -0.66, out_ );
    }
    else
    { // a rose cut: a dome without a table
        gTable = 0.60;
        gFacet[0] = vec3( 0.0, 0.80, 1.0 );
        gFacet[1] = vec3( 1.0, 0.60, out_ );
        gFacet[2] = vec3( 0.0, 0.36 + 0.06 * bend, 1.33 );
        gFacet[3] = vec3( 1.0, 0.17, 2.35 );
        gFacet[4] = vec3( 0.0, -0.78, 1.0 );
        gFacet[5] = vec3( 1.0, -0.72, out_ );
        gFacet[6] = vec3( 0.5, -0.66, 1.08 * mix( 1.0, out_, 0.5 ) );
    }
    float ior = mix( 1.76, 2.42, glassP ), beat = 0.21 * sceneTime + 1.1 * sceneAdvance;
    vec3  mean = mirrorMean();
    vec4  room = vec4( mirrorPiece( 0.8, mix( 0.5, 1.0, pieceP ) ), 0.020 * sceneTime + 0.28 * audioPhase,
                       mirrorWay( 0.0 ) );
    vec3  seen = mirrorSeen( mean, room.x, room.zw );
    // the eye's ray goes through this place of the girdle's plane, a little aslant as the stone rocks
    vec3  look = normalize( vec3( 0.15 * vec2( sin( 0.41 * beat ), cos( 0.33 * beat ) ), -1.0 ) ),
          o = vec3( r.xy / size, 0.0 ), n, m;
    float e, l = room.x / ( 1.6 * size ), line = 0.0, way = 0.0;
    o -= look * stoneExit( o, -look, n, e );
    // the polished crown: what it throws back before the light goes in
    vec3  up = reflect( look, n ), top = worldSeen( worldAt( o, up ), room, l, seen );
    float f0 = ( ior - 1.0 ) / ( ior + 1.0 );
    f0 *= f0;
    line = smoothstep( 1.7 * px, 0.0, e );
    float crown = line;
    vec3  d = refract( look, n, 1.0 / ior ), glass = vec3( 0.0 ), leave;
    bool  gone = false;
    for ( int i = 0; i < 6; ++i )
    {
        float t = stoneExit( o, d, m, e );
        o += d * t;
        way += t;
        line = max( line, smoothstep( 1.5 * px, 0.0, e ) );
        leave = refract( d, -m, ior );
        if ( dot( leave, leave ) > 0.5 )
        {
            gone = true;
            break;
        }
        d = reflect( d, m );
    }
    vec3 lamp_a = normalize( vec3( 0.75 * vec2( cos( 0.37 * beat ), sin( 0.29 * beat ) ), 1.0 ) ),
         lamp_b = normalize( vec3( 0.9 * vec2( cos( 2.1 - 0.31 * beat ), sin( 2.1 + 0.27 * beat ) ), 0.9 ) ),
         lamp_c = normalize( vec3( 1.1 * vec2( cos( 4.2 + 0.23 * beat ), sin( 4.2 - 0.35 * beat ) ), 0.8 ) );
    vec3 fire = vec3( 0.0 );
    if ( !gone )
        leave = d; // light that never finds out: as if the last facet had let it
    vec2 hit = worldAt( o, leave );
    for ( int c = 0; c < 3; ++c )
    { // red, green and blue leave in slightly different directions
        vec3 q = gone && c != 1 ? refract( d, -m, ior * ( 1.0 + 0.010 * float( c - 1 ) ) ) : leave;
        if ( dot( q, q ) < 0.5 )
            q = leave;
        vec2 off = worldAt( o, q ) - hit;
        glass[c] = worldSeen( hit + off * min( 1.0, 0.045 / max( length( off ), 1e-4 ) ), room, l, seen )[c];
        if ( q.z > 0.0 && gone )
            fire[c] = 0.55 * audioSpectrumSlow[3] * pow( max( dot( q, lamp_a ), 0.0 ), 160.0 )
                      + 0.55 * audioSpectrumSlow[11] * pow( max( dot( q, lamp_b ), 0.0 ), 240.0 )
                      + 0.55 * audioSpectrumSlow[21] * pow( max( dot( q, lamp_c ), 0.0 ), 320.0 );
    }
    glass *= gone ? mix( 0.42, 1.0, smoothstep( -0.15, 0.15, leave.z ) ) : 0.42;
    float lost = pow( 0.93, way );
    vec3  body = mean / max( luma( mean ), 0.05 ),
          col = glass * lost * mix( vec3( 1.0 ), body, 0.25 * ( 1.0 - glassP ) );
    col += fire * mix( vec3( 1.0 ), body, 0.4 ) * 1.4 * ( 1.0 - 0.85 * smoothstep( 0.1, 0.8, luma( col ) ) );
    float shine = f0 + ( 1.0 - f0 ) * pow( 1.0 - max( dot( -look, n ), 0.0 ), 5.0 );
    // where two facets meet the pieces on both sides run into one tone: a fine drawn line and no steps
    vec3 own = mix( body * body, vec3( 1.0 ), 0.25 );
    col = mix( col, 0.26 * own, 0.9 * line );
    float sheen = pow( max( dot( up, lamp_a ), 0.0 ), 5.0 );
    col = mix( col, top * 1.5, shine )
          + own
                * ( 0.06 * sheen + 0.6 * pow( sheen, 6.0 ) * ( 0.35 + 0.65 * clamp( audioSnare, 0.0, 1.0 ) )
                    + 0.22 * crown * sheen );
    // the setting: a groove between two stones and a bead of metal at every corner
    vec2  g = r.xy / size;
    float groove = smoothstep( 0.012 + px, 0.012 - px, 1.0 - g.x ), b = length( g - vec2( 1.0, tan( gHalf ) ) ) / 0.075;
    col = mix( col, 0.05 * own, 0.80 * groove );
    if ( b < 1.0 )
    {
        vec3 bn = vec3( ( g - vec2( 1.0, tan( gHalf ) ) ) / 0.075, sqrt( max( 1.0 - b * b, 0.0 ) ) );
        col = mix( col,
                   own
                       * ( 0.16 + 0.75 * max( dot( bn, lamp_b ), 0.0 )
                           + 1.1 * pow( max( dot( reflect( look, bn ), lamp_b ), 0.0 ), 14.0 ) ),
                   smoothstep( 1.0, 1.0 - 2.0 * px / 0.075, b ) );
    }
    col *= pow( 0.94, r.w );
    vec3 axis = tube == 0 ? 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) ) * vec3( 0.5, 0.2, 0.56 )
                          : mirrorAxis( tube == 1 ? 2 : 1, size );
    finish( col );
}
