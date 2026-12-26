#version 330 core
/*****************************************************************************\
 *                              KaleidoChordGlass.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO CHORD GLASS: the harmony as a leaded window.
 *
 *  Twelve panes stand between the mirrors, one for every pitch class, each cut from a place of the photo of its
 *  own, in the order of fifths: what sounds well together lies side by side.  A pane grows and lights up while its
 *  note sounds, and pushes its neighbours back; the others go dark.  So every chord is a star of its own, and when
 *  the chord changes the light walks through the lead from pane to pane into the next one.  Every pane is thick
 *  glass with a ground border, in which the photo stands a little shifted and a lamp that goes round is caught.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChromaSlow -> the size and the light of each pane and the glow round it (the harmony over about a second:
 *    the raw
 *                      one turns within a few frames, and the whole window jumped with it)
 *    audioPhase     -> the panes wander round behind the mirrors (integrated)
 *    sceneAdvance   -> the photo turns in every pane (integrated)
 *    audioKick      -> a gleam runs over the lead
 *    the drums, the bands -> the form of what lies in the chamber: it swells, twists and frets (mirrorPlay())
 *
 *  Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo is in a
 *  pane), leadP (thin or thick lead), cutP (how broad the ground border is), hueP.  Distinct from
 *  ChromaRoseWindow and ChromaKaleidoscope, whose twelve fields stand round a wheel and hold a colour instead of
 *  the photo.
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
uniform float audioChromaSlow[12];   ///< Pitch-class energies (C .. B) over about a second, 0..1: geometry may follow
                                     ///< them (rule V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float tubeP;  ///< Tube knob: which mirrors, 0..1.
uniform float cellP;  ///< Cell size knob, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float leadP;  ///< Lead knob: thin or thick lead, 0..1.
uniform float cutP;   ///< Cut knob: how broad the ground border is, 0..1.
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

/** How many panes there are: one for each pitch class. */
const int Notes = 12;
/** The panes: the middle, the square of the radius with which it pushes, and how much it sounds. */
vec4 gPane[Notes];

/**  Between the mirrors: where a place on the screen lies there.
 *
 * @param r     The ray. (in)
 * @param tube  Which mirrors: 0..2 the three triangles, 3..5 two mirrors. (in)
 * @param d     The triangle's size. (in)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 mirrorsAt( vec4 r, int tube, float d )
{
    return tube < 3 ? mirrorTriangle( r, tube, d ) : mirrorWedge( r, tube == 3 ? 5.0 : tube == 4 ? 6.0
                                                                                                 : 8.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = rot2( 0.007 * sceneTime ) * screenP();
    float corner = 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) ), d = mix( 0.46, 0.74, cellP ),
          px = 1.0 / resolution.y;
    int   tube = int( min( floor( 6.0 * tubeP ), 5.0 ) );
    vec3  axis = tube < 3 ? mirrorAxis( tube, d ) : corner * vec3( 0.5, 0.2, 0.56 ), mean = mirrorMean();
    vec4  r = mirrorsAt( mirrorRay( p ), tube, d );
    float top = 0.05, way = 0.021 * sceneTime + 0.20 * audioPhase;
    for ( int i = 0; i < Notes; ++i )
        top = max( top, audioChromaSlow[i] );
    for ( int i = 0; i < Notes; ++i )
    {
        float a = 0.5235988 * float( i ) + way,
              on = smoothstep( 0.12, 0.85, audioChromaSlow[( 7 * i ) % 12] / ( top + 0.03 ) );
        vec2  c = axis.xy + axis.z * ( 0.60 + 0.30 * cos( 3.0 * a - 1.7 * way + 0.6 ) ) * vec2( cos( a ), sin( a ) );
        gPane[i] = vec4( mirrorsAt( mirrorRay( c ), tube, d ).xy, 0.075 * axis.z * axis.z * on, on );
    }
    // the pane we are in, and how far its lead is: the borders of a power diagram, rounded in the corners
    int   at = 0;
    float best = 1e9;
    for ( int i = 0; i < Notes; ++i )
    {
        vec2  q = r.xy - gPane[i].xy;
        float e = dot( q, q ) - gPane[i].z;
        if ( e < best )
        {
            best = e;
            at = i;
        }
    }
    float soft = 0.032 * axis.z, sum = 0.0;
    vec2  lean = vec2( 0.0 );
    vec3  aura = vec3( 0.0 );
    float k = mirrorPiece( 0.5 * axis.z, mix( 0.15, 0.75, pieceP ) );
    for ( int i = 0; i < Notes; ++i )
    {
        vec2 q = r.xy - gPane[i].xy;
        if ( gPane[i].w > 0.04 )
        {
            vec2 h = vec2( hash21( vec2( float( i ), 3.7 ) ), hash21( vec2( float( i ), 8.1 ) ) );
            vec3 c = imgLod( 0.5 + mirrorWay( h.y ), 6.5 );
            aura += c * c / max( luma( c ), 0.08 ) * ( gPane[i].w - 0.04 )
                    * exp( -dot( q, q ) / ( 0.10 * axis.z * axis.z ) );
        }
        if ( i == at )
            continue;
        vec2  b = gPane[i].xy - gPane[at].xy;
        float l = max( length( b ), 1e-4 ), f = exp( -0.5 * ( dot( q, q ) - gPane[i].z - best ) / ( l * soft ) );
        sum += f;
        lean += f * b / l;
    }
    float e = -soft * log( max( sum, 1e-6 ) ), on = gPane[at].w, lead = mix( 0.0035, 0.0080, leadP ),
          cut = axis.z * mix( 0.03, 0.09, cutP ), px1 = 0.8 * px;
    lean /= max( sum, 1e-6 );
    float facet = smoothstep( px1, -px1, e - lead - cut ),
          lamp = dot( lean, vec2( cos( 0.13 * sceneTime ), sin( 0.13 * sceneTime ) ) );
    vec2  h = vec2( hash21( vec2( float( at ), 3.7 ) ), hash21( vec2( float( at ), 8.1 ) ) );
    vec4  u = mirrorChamber(
        vec4( r.xy - gPane[at].xy + 0.9 * cut * facet * lean, r.z, r.w ), vec3( 0.0, 0.0, 0.5 * axis.z ), k,
        6.2831853 * h.x + 0.03 * sceneTime * ( h.y > 0.5 ? 1.0 : -1.0 ) + 0.5 * sceneAdvance, mirrorWay( h.y ) );
    vec3 glass = mirrorShine( mirrorPhoto( u, mean ), mean );
    glass *= mix( vec3( 1.0 ), 1.6 * glass / max( max( glass.r, max( glass.g, glass.b ) ), 0.08 ), 0.35 );
    vec3 col = glass * mix( 0.22, 1.20, on ) * ( 1.0 + facet * ( 0.45 * lamp - 0.12 ) )
               + aura * facet * 0.30 * pow( max( lamp, 0.0 ), 3.0 );
    // the lead, a round bar in the light of the panes beside it
    float bar = smoothstep( px, -px, e - lead ), round_ = sqrt( max( 1.0 - pow( e / lead, 2.0 ), 0.0 ) );
    vec3  metal = ( vec3( 0.05 ) + 0.5 * aura * 0.7 ) * ( 0.35 + 0.65 * round_ );
    col = mix( col, metal, bar );
    col += 0.20 * aura;
    col /= 1.0 + 0.35 * max( luma( col ) - 0.55, 0.0 );
    finish( col );
}
