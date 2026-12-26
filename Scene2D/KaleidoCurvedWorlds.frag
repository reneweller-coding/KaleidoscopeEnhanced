#version 330 core
/*****************************************************************************\
 *                              KaleidoCurvedWorlds.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO CURVED WORLDS: the same kaleidoscope in a round world, in a flat one and in one that curves away.
 *
 *  Three mirrors at a half, a third and a fourth or fifth of the half circle close to a ball; with a sixth they
 *  close to the plane; with a seventh or an eighth only the hyperbolic plane has room for them.  So with every
 *  petal more in the middle star the whole world bends: from a globe of stars that grow towards its rim, over the
 *  even field, to a disc whose stars crowd smaller and smaller against an edge they never reach.  The scene walks
 *  up and down this ladder; the next world opens in the middle of the old one like a flower with its own number of
 *  petals.  A mirror of a round world is a circle on the flat screen, and all of it keeps every angle and every
 *  shape, the photo sharp in every star.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance  -> chord changes push the walk from world to world (integrated)
 *    sceneAdvance      -> the world drifts under the tube (integrated, bounded)
 *    audioPhase        -> the object chamber turns behind the mirrors (integrated)
 *    audioSpectrumSlow -> the light of every ring of tiles round the middle star
 *    the drums, the bands -> the form of what lies in the chamber: it swells, twists and frets (mirrorPlay())
 *
 *  Knobs: familyP (three or four petals round the other corners), startP (the first world), cellP (the
 *  middle star's size), pieceP (how much of the photo the chamber shows), lossP (the light that a ring of
 *  tiles takes), bandP (how strongly the rings follow the spectrum), hueP.  Distinct from
 *  WallpaperGroupMorph, which stays in the plane.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float familyP; ///< Family knob: three or four petals round the other corners, 0..1.
uniform float startP;  ///< Start knob: the first world, 0..1.
uniform float cellP;   ///< Cell size knob, 0..1.
uniform float pieceP;  ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float lossP;   ///< Loss knob: the light that a ring of tiles takes, 0..1.
uniform float bandP;   ///< Band knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Carries a ray across one of the three plain worlds without bending it: the sphere (seen from its pole:
 * stereographic projection), the plane, the hyperbolic plane (the unit disc).
 *
 * @param r     The ray. (in)
 * @param curv  The world: 1 sphere, 0 plane, -1 hyperbolic plane. (in)
 * @param u     The direction, of length 1. (in)
 * @param a     How far, in the world's own length (on the sphere 2 pi is a whole turn). (in)
 *
 * @return
 *   The ray.
 *
 * A turn of the sphere, a shift of the plane, a glide along a straight line of the hyperbolic plane; each keeps every
 * distance of its world.
 **/
vec4 mirrorCarry( vec4 r, float curv, vec2 u, float a )
{
    if ( abs( curv ) < 0.5 )
        return vec4( r.xy + a * u, r.zw );
    float c = curv > 0.0 ? cos( 0.5 * a ) : cosh( 0.5 * a ), s = curv > 0.0 ? sin( 0.5 * a ) : sinh( 0.5 * a );
    vec2  z = r.xy, n = c * z + s * u;
    vec2  w = vec2( c - curv * s * dot( u, z ), -curv * s * ( u.x * z.y - u.y * z.x ) ); // c - curv * s * conj(u) * z
    float l = max( dot( w, w ), 1e-12 );
    return vec4( vec2( dot( n, w ), n.y * w.x - n.x * w.y ) / l, r.z / l, r.w );
}

/**  Three mirrors at pi / 2, pi / p and pi / q: the sphere, the plane or the hyperbolic plane laid out with stars of
 * p and of q petals, whichever the angles make it.
 *
 * @param r  The ray, in units of the middle tile's inner radius (mirrorWorldSize() of the world's own). (in)
 * @param p  The petals round the origin, a whole number from 3. (in)
 * @param q  The petals round the other corners, a whole number from 3. (in)
 *
 * @return
 *   The ray in the triangle at the origin, between the angles 0 and pi / p; its reflections count the tiles between
 *   the middle one and the place.
 *
 * The corner with the p petals is the origin.  A mirror of a round world is a circle on the flat screen, so the third
 * mirror is an inversion.
 **/
vec4 mirrorWorld( vec4 r, float p, float q )
{
    float a = 3.14159265 / p, sp = sin( a ), cq = cos( 3.14159265 / q ), k = cq * cq - sp * sp;
    float s = sqrt( max( abs( k ), 1e-9 ) ), x = k > 0.0 ? ( cq - sp ) / s : ( sp - cq ) / s; // the inner radius in the
                                                                                              // world's own
    float c = ( k > 0.0 ? cq : -cq ) / ( s * x ), R2 = sp * sp / ( s * s * x * x );           // the third mirror
    for ( int i = 0; i < 28; ++i )
    {
        float u = abs( mod( atan( r.y, r.x ) + a, 2.0 * a ) - a );
        r.xy = length( r.xy ) * vec2( cos( u ), sin( u ) );
        if ( abs( k ) < 1e-4 )
        { // the plane: the third mirror is straight
            if ( r.x <= 1.0 )
                break;
            r.x = 2.0 - r.x;
        }
        else
        {
            vec2  d = r.xy - vec2( c, 0.0 );
            float l = dot( d, d );
            if ( k > 0.0 ? l >= R2 : l <= R2 )
                break;
            float f = R2 / max( l, 1e-12 );
            r.xy = vec2( c, 0.0 ) + f * d;
            r.z *= f;
        }
        r.w += 1.0;
    }
    return r;
}

/**  The inner radius of the middle tile of mirrorWorld() in the world's own measure (the unit disc, the sphere's
 * stereographic picture, the plane).
 *
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   The radius; 1 for a plane, whose size is free.
 **/
float mirrorWorldSize( float p, float q )
{
    float sp = sin( 3.14159265 / p ), cq = cos( 3.14159265 / q ), k = cq * cq - sp * sp;
    return abs( k ) < 1e-4 ? 1.0 : abs( cq - sp ) / sqrt( abs( k ) );
}

/**  The tube's axis in the triangle of mirrorWorld(): the middle of its longest side, with the circle that holds it.
 *
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   xy the point, z the circle's radius, in units of the tile's inner radius.
 **/
vec3 mirrorWorldAxis( float p, float q )
{
    float a = 3.14159265 / p, h = 1.0 / ( tan( a ) * tan( 3.14159265 / q ) ), w = mirrorWorldSize( p, q );
    float v = abs( h - 1.0 ) < 1e-4 ? 1.0 / cos( a ) : sqrt( abs( h - 1.0 ) / ( h + 1.0 ) ) / w; // the far corner's
                                                                                                 // distance
    return 0.5 * v * vec3( cos( a ), sin( a ), 1.0 );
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

/**  The light left after a number of reflections, for mirrorShade(): a mirror gives back a little less than it gets,
 * so the images far from the middle lie deeper in the tube.
 *
 * @param n  The reflections. (in)
 * @param k  How dim the mirrors are, 0 (98 % at each) .. 1 (91 %). (in)
 *
 * @return
 *   The share of the light, 0..1.
 **/
float mirrorLoss( float n, float k )
{
    return pow( mix( 0.98, 0.91, clamp( k, 0.0, 1.0 ) ), n );
}

/**  The light of one order of reflections: every order glows with bands of the music's spectrum, the star in the
 * middle with the lowest, the farthest images with the highest.
 *
 * @param n  The reflections. (in)
 * @param k  How strongly, 0..1. (in)
 *
 * @return
 *   A factor round 1.
 **/
float mirrorOrder( float n, float k )
{
    int i = int( clamp( 2.0 * n, 0.0, 30.0 ) );
    return 1.0 + k * ( 0.5 * ( audioSpectrumSlow[i] + audioSpectrumSlow[i + 1] ) - 0.4 );
}

/**  How a new pattern takes the place of the old one: it opens in the middle like a flower, so that every place
 * always shows one pattern, sharp, and never two on top of each other.
 *
 * @param p      The place on the screen, turned with the pattern. (in)
 * @param n      The petals of the opening, a whole number. (in)
 * @param g      How far it has opened, 0..1. (in)
 * @param shade  Returns the shadow that the opening's rim throws on the old pattern, a factor. (out)
 *
 * @return
 *   0 where the old pattern still is .. 1 where the new one is.
 **/
float mirrorBloom( vec2 p, float n, float g, out float shade )
{
    float far = 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) );
    float d = 1.3 * far * g * ( 1.0 + 0.14 * cos( n * atan( p.y, p.x + 1e-6 ) ) ) - length( p );
    shade = 1.0 - 0.6 * smoothstep( 0.0, 0.1, g ) * smoothstep( -0.09, 0.0, d );
    return smoothstep( 0.0, 1.5 / resolution.y, d ) * smoothstep( 0.0, 0.01, g );
}

/**  The picture of one world.
 *
 * @param q     The place on the screen, turned with the pattern. (in)
 * @param w     The petals of the middle star and of the other corners' stars. (in)
 * @param mean  The photo's mean colour. (in)
 *
 * @return
 *   The light.
 **/
vec3 worldLight( vec2 q, vec2 w, vec3 mean )
{
    float bend = 4.0 - ( w.x - 2.0 ) * ( w.y - 2.0 ), size = mirrorWorldSize( w.x, w.y ); // > 0 a sphere, 0 the plane,
                                                                                          // < 0 hyperbolic
    float curv = abs( bend ) < 0.5 ? 0.0 : sign( bend );
    float corner = 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) );
    // the middle star's inner radius on the screen; the hyperbolic disc's edge stays outside the frame
    float cell = mix( 0.19, 0.29, cellP );
    if ( curv < 0.0 )
        cell = max( cell, 1.05 * corner * size );
    float way = 0.05 * sceneTime + 0.9 * sceneAdvance + 6.28 * startP;
    vec4  r = mirrorMove( mirrorRay( q ), size / cell, 0.0, vec2( 0.0 ) );
    r = mirrorCarry( r, curv, vec2( cos( 0.37 * way ), sin( 0.37 * way ) ), 1.5 * size * sin( 0.61 * way ) );
    r = mirrorWorld( mirrorMove( r, 1.0 / size, 0.0, vec2( 0.0 ) ), w.x, w.y );
    float n = r.w;
    vec3  axis = mirrorWorldAxis( w.x, w.y );
    vec2  wander = mirrorWay( 0.0 );
    float piece = mirrorWiden( mirrorPiece( cell * axis.z, pieceP ) );
    vec4  u = mirrorChamber( r, axis, piece, 0.04 * sceneTime + 0.50 * audioPhase, wander );
    mean = mirrorSeen( mean, piece, wander );
    vec3 col = mirrorShade( mirrorShine( mirrorForm( u, piece, mean ) * mirrorPhoto( u, mean ), mean ), mean,
                            mirrorLoss( n, lossP ) )
               * mirrorOrder( n, 0.5 * bandP );
    return col;
}

/**  The world on one step of the ladder: up from the ball to the hyperbolic plane and down again.
 *
 * @param k  The step, any whole number. (in)
 *
 * @return
 *   The petals of the middle star and of the other corners' stars.
 **/
vec2 ladder( float k )
{
    float n = familyP < 0.5 ? 4.0 : 3.0; // the highest rung: 4 5 6 7 8 with 3, or 3 4 5 6 with 4
    float i = n - abs( mod( k, 2.0 * n ) - n );
    return familyP < 0.5 ? vec2( 4.0 + i, 3.0 ) : vec2( 3.0 + i, 4.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP(), q = rot2( 0.012 * sceneTime ) * p;
    float walk = 8.0 * startP + 0.022 * sceneTime + 0.18 * audioHarmAdvance, st = floor( walk );
    vec2  now = ladder( st ), old = ladder( st - 1.0 );
    vec3  mean = mirrorMean(), col = vec3( 0.0 );
    float shade, w = mirrorBloom( q, now.x, smoothstep( 0.0, 0.30, walk - st ), shade );
    if ( w > 0.0 )
        col += w * worldLight( q, now, mean );
    if ( w < 1.0 )
        col += ( 1.0 - w ) * shade * worldLight( q, old, mean );
    finish( col );
}
