#version 330 core
/*****************************************************************************\
 *                              ChordConstellation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHORD CONSTELLATION: every tone has a star of its own in an endless field of mirrors.
 *
 *  The field is a real kaleidoscope, three mirrors round a piece of the photo, and lies in the dusk; a note that
 *  sounds lights the star at its place, in the photo's own colours, and the star opens like a flower.  A chord is a
 *  constellation: the stars are laid out as the net of tones (Euler's Tonnetz), where a step up is a fifth, a step
 *  up to the right a major third and a step up to the left a minor third, so that what sounds well together lies
 *  side by side, a major chord is a triangle that points to the right, a minor chord one that points to the left,
 *  and threads of light run along the mirrors between neighbours that sound.  High notes lie high.  A note that
 *  ends does not go out: the brightest grains of the photo glow on for some seconds like an ember.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioNotes[24], audioNoteCount -> the stars: which one, how bright, how far open, and their embers.  The
 *                          notes come from the instrument itself (docs/score-notes.md); where none says
 *                          them, the analysis guesses a few quiet ones
 *    audioSoundLayerLevel[8], audioSoundLayerBright[8], audioSoundLayerTonal[8] -> the dusk between the stars:
 *    every
 *                          layer of the sound is a soft band of light at the height of its brightness
 *    audioHarmAdvance, audioPhase -> the photo wanders and turns behind the mirrors (integrated)
 *    audioSwell         -> how deep the dusk is
 *    the drums, the bands -> the form of what lies in the chamber: it swells, twists and frets (mirrorPlay())
 *
 *  Knobs: tubeP (the mirrors: stars of six or stars of twelve), placesP (how many stars), startP (which part
 *  of the field comes by first), pieceP (how much of the photo a mirror holds), glowP (how far a note throws
 *  its light), threadP (the threads), secondP (above 0.45 a star that sounds opens the view on the second
 *  photo, along the drawing of the first), hueP.
 *  Distinct from Tonnetz, which draws the net as dots and lines over a photo and knows twelve pitch
 *  classes, and from ChromaKaleidoscope, whose twelve wedges are the classes.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;                ///< Seconds since this scene was activated.
uniform float sceneAdvance; ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioLevel;               ///< Overall loudness, 0..1.
uniform float audioValence;             ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;               ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;               ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSoundLayerLevel[8];  ///< How loud each layer of the sound is in its own range (0: as quiet as it
                                        ///< gets, or no layer here).
uniform float audioSoundLayerBright[8]; ///< Where each layer lies: 0 at 55 Hz .. 1 seven octaves above.
uniform float audioSoundLayerTonal[8];  ///< What each layer is made of: 0 noise .. 1 held tones.
uniform float audioKick;                ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;               ///< Snare envelope, 0..1.
uniform float audioHat;                 ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioSpectrumSlow[32];    ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                        ///< V7d).
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.
uniform vec4 audioNotes[24]; ///< The notes that sound: x pitch (0 C1 .. 1 C8), y level, z age in seconds, w voice plus
                             ///< its fading.
uniform int audioNoteCount;             ///< So many places of audioNotes have to be looked at; the rest is dark.

uniform float tubeP;          ///< Tube knob: the mirrors: stars of six or stars of twelve, 0..1.
uniform float placesP;        ///< Places knob: how many stars, 0..1.
uniform float startP;         ///< Start knob: which part of the field comes by first, 0..1.
uniform float pieceP;         ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float glowP;          ///< Glow / afterglow knob, 0..1.
uniform float threadP;        ///< Thread knob: the threads, 0..1.
uniform float secondP; ///< Second knob: above 0.45 a star that sounds opens the view on the second photo, along the
                       ///< drawing of the first, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
uniform sampler2D texEndless0;  ///< The photo in tex0 with its surroundings
uniform sampler2D texEndless1;  ///< The photo in tex1 with its surroundings
uniform sampler2D texEndlessB0; ///< The second photo's slot 0 with its surroundings
uniform sampler2D texEndlessB1; ///< The second photo's slot 1 with its surroundings
uniform vec4      endlessAmt;   ///< How much of its tile each of the four shows, 0 (mirrored at the edge) .. 1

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


// ---- the second photo ----
/**  The second photo at a mip level: the photo shown before the current one, gliding over to the next when the photos
 * change (the app's two slots, mixed by photoBMix).
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param lod  The mip level: 0 full detail, ~4 a soft field. (in)
 *
 * @return
 *   The colour.
 **/
vec3 imgB( vec2 uv, float lod )
{
    float m = smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) );
    return mix( photoTap( texPhotoB0, texEndlessB0, endlessAmt.z, uv, lod ),
                photoTap( texPhotoB1, texEndlessB1, endlessAmt.w, uv, lod ), m )
        .rgb;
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

/**  The other photo of the show (imgB()) where a ray looks, lit as mirrorShine() lights the first one.
 *
 * @param r  The ray on the photo. (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorOther( vec4 r )
{
    vec3 c = imgB( r.xy, max( log2( r.z * 1024.0 / resolution.y ) - 0.4, 0.0 ) ), mean = imgB( vec2( 0.5 ), 10.0 );
    return mirrorShine( mirrorWhite( imgB( r.xy, mirrorField( r ) ), mean ) * c, mean );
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

// ---- the notes that sound ----
// audioNotes[i] is a note, as the instrument itself has said it (docs/score-notes.md): x its pitch over seven octaves
// (0 is C1, 1 is C8), y its level, z its age in seconds, w the kind of voice and, behind the point, how far it has
// faded since it ended.  Only the first audioNoteCount can show anything.  A note keeps its place in the row for life,
// and a place changes hands in the dark: so everything a scene draws of a note is multiplied by noteLight() or
// noteEmber(), and nothing jumps.  Where no instrument says its notes, the analysis guesses a few quiet ones.

/**  The pitch of a note.
 *
 * @param n  The note. (in)
 *
 * @return
 *   The pitch in semitones as MIDI counts them, with fractions: 60 is the middle C.
 **/
float notePitch( vec4 n )
{
    return 24.0 + 84.0 * n.x;
}

/**  The kind of voice that plays a note.
 *
 * @param n  The note. (in)
 *
 * @return
 *   0 any other, 1 a drone, 2 a pad, 3 a bass, 4 a lead, 5 a bell.
 **/
int noteVoice( vec4 n )
{
    return int( n.w );
}

/**  The light of a note that sounds.
 *
 * @param n  The note. (in)
 *
 * @return
 *   0..1.
 *
 * When the note ends its light goes over into its ember.
 **/
float noteLight( vec4 n )
{
    return n.y * ( 1.0 - fract( n.w ) );
}

/**  The ember of a note that has ended: it comes as the light goes, is brightest after a second, glows for four more.
 *
 * @param n  The note. (in)
 *
 * @return
 *   0..0.4.
 **/
float noteEmber( vec4 n )
{
    float f = fract( n.w );
    return n.y * f / sqrt( 1.0 - f ) * min( n.y / 0.015, 1.0 );
}

/** The tone in the middle of the picture (D4): two fifths above and below it, with their neighbours, fit into it. */
const float Middle = 62.0;
/** How far the kinds of voices throw their light, in steps of the net (noteVoice()): a drone far, a bell hardly. */
const float Reach[6] = float[6]( 0.75, 1.10, 0.85, 1.00, 0.55, 0.48 );
/** How much of a ring they send out when they begin: a bell most, a drone none. */
const float Stroke[6] = float[6]( 0.5, 0.0, 0.2, 0.4, 0.8, 1.0 );

// ---- the net of tones ----
// its corners are the corners of the mirrors; "mirror" in the names keeps the modulation of the numbers away from it

/**  A place on the net.
 *
 * @param s  The steps: x fifths up, y major thirds up to the right. (in)
 *
 * @return
 *   The place, in lengths of a step.
 **/
vec2 mirrorNet( vec2 s )
{
    return vec2( 0.8660254 * s.y, s.x + 0.5 * s.y );
}

/**  The steps that lead to a place: mirrorNet() turned round.
 *
 * @param x  The place. (in)
 *
 * @return
 *   Fifths and major thirds.
 **/
vec2 mirrorNetSteps( vec2 x )
{
    return vec2( x.y - 0.5773503 * x.x, 1.1547005 * x.x );
}

/**  The triangle of the net that holds a place.
 *
 * @param s     The steps of the place (mirrorNetSteps()). (in)
 * @param tone  Returns the tones at its corners, in semitones from the one at the origin. (out)
 *
 * @return
 *   How near each corner is: three shares that add up to 1.
 **/
vec3 mirrorNetCorners( vec2 s, out vec3 tone )
{
    vec2 c = floor( s ), f = s - c;
    bool upper = f.x + f.y > 1.0;
    tone = 7.0 * c.x + 4.0 * c.y + ( upper ? vec3( 11.0, 4.0, 7.0 ) : vec3( 0.0, 7.0, 4.0 ) );
    return upper ? vec3( f.x + f.y - 1.0, 1.0 - f.x, 1.0 - f.y ) : vec3( 1.0 - f.x - f.y, f.x, f.y );
}

/**  Where a tone lies, seen from a place: four fifths up and seven thirds down lead to the same tone again, a little
 * over six steps to the side.
 *
 * @param t  The tone, a whole number of semitones from the one at the origin. (in)
 * @param s  The steps of the place (mirrorNetSteps()). (in)
 *
 * @return
 *   The way from the nearest star of the tone to the place, in lengths of a step.
 **/
vec2 mirrorNetTone( float t, vec2 s )
{
    vec2  a = vec2( s.x + t, s.y - 2.0 * t );
    float k = floor( ( 0.5 * a.x - 5.0 * a.y ) / 37.0 + 0.5 );
    return mirrorNet( a - k * vec2( 4.0, -7.0 ) );
}

/**  The same for the tone in whatever octave: three thirds are an octave, four fifths less a third are two.
 *
 * @param t  The tone, a whole number of semitones from the one at the origin. (in)
 * @param s  The steps of the place (mirrorNetSteps()). (in)
 *
 * @return
 *   The way from the nearest star of its name to the place, in lengths of a step.
 **/
vec2 mirrorNetName( float t, vec2 s )
{
    vec2 a = vec2( s.x + t, s.y - 2.0 * t ), best = vec2( 9.0 );
    vec2 c = floor( vec2( ( a.y + 0.25 * a.x ) / 3.0, 0.25 * a.x ) );
    for ( int i = 0; i < 4; ++i )
    {
        vec2 k = c + vec2( float( i & 1 ), float( i >> 1 ) ), d = mirrorNet( a - vec2( 4.0 * k.y, 3.0 * k.x - k.y ) );
        if ( dot( d, d ) < dot( best, best ) )
            best = d;
    }
    return best;
}

/**  The mirrors whose corners are the net's.
 *
 * @param r     The ray. (in)
 * @param s     The length of a step on the screen. (in)
 * @param many  Stars of twelve instead of stars of six. (in)
 * @param axis  Returns the axis and the size of the chamber (mirrorAxis()). (out)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 mirrorNetField( vec4 r, float s, bool many, out vec3 axis )
{
    int   kind = many ? 2 : 0;
    float d = ( many ? 0.5 : 0.8660254 ) * s;
    axis = mirrorAxis( kind, d );
    return mirrorTriangle( many ? mirrorMove( r, 1.0, 0.5235988, vec2( 0.0 ) ) : r, kind, d );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    bool  many = tubeP >= 0.55;
    float s = mix( 0.32, 0.21, placesP ); // a step of the net on the screen
    // the field glides on for ever, along the line on which every tone returns at its own height
    vec2 again = mirrorNet( vec2( 4.0, -7.0 ) );
    vec2 glide = 0.014 * sceneTime * normalize( again )
                 + s * ( startP * again + 0.3 * vec2( 0.0, sin( 0.031 * sceneTime ) ) );
    vec4 r = mirrorMove( mirrorRay( p ), 1.0, 0.12 * sin( 0.023 * sceneTime + 6.28 * startP ), glide );
    vec2 st = mirrorNetSteps( r.xy / s );
    vec3 tones, b = mirrorNetCorners( st, tones );

    // ---- what the notes do to this place ----
    float light = 0.0, ember = 0.0, core = 0.0, ring = 0.0, open = -9.0, heard = 0.0;
    vec3  lit = vec3( 0.0 );
    vec2  bulge = vec2( 0.0 );
    for ( int i = 0; i < min( audioNoteCount, 24 ); ++i )
    {
        vec4 n = audioNotes[i];
        if ( n.y <= 0.0 )
            continue;
        int   voice = clamp( noteVoice( n ), 0, 5 );
        float shine = 1.6 * noteLight( n ) / ( 1.0 + 0.6 * noteLight( n ) ); // a quiet note has a good light too
        heard += shine;
        float t = notePitch( n ) - Middle, low = floor( t ), part = smoothstep( 0.2, 0.8, t - low );
        float wide = Reach[voice] * mix( 1.15, 0.8, n.x ) * mix( 0.75, 1.25, glowP );
        float away = smoothstep( 11.0, 17.0, abs( t ) ); // its own star lies outside the picture
        for ( int j = 0; j < 2; ++j )
        { // a pitch between two tones lights both
            float k = j == 0 ? 1.0 - part : part;
            if ( k <= 0.0 )
                continue;
            float on = k * shine, glow = k * noteEmber( n ), tone = low + float( j );
            vec2  v = mirrorNetTone( tone, st ), e = mirrorNetName( tone, st );
            float l = length( v ), m = length( e );
            lit += on * step( abs( tones - tone ), vec3( 0.5 ) );
            float pool = exp( -l * l / ( 2.0 * wide * wide ) ) * ( 1.0 - smoothstep( 2.2, 3.0, l ) );
            pool += mix( 0.30, 0.85, away ) * exp( -m * m / mix( 0.22, 0.5, away ) )
                    * ( 1.0 - smoothstep( 1.2, 1.5, m ) );
            light += on * pool;
            ember += glow * pool;
            float a = l - 0.35 * n.z; // the ring a struck note sends out
            ring += Stroke[voice] * k * n.y * exp( -a * a / 0.03 - n.z / 1.8 ) * ( 1.0 - smoothstep( 2.2, 3.0, l ) );
            if ( l > 0.86 )
                continue;
            // the star: a small core and six rays along the mirrors; the piece round it grows as a flower opens
            float turn = atan( v.y, v.x + 1e-6 ) - 1.5707963, ray = 0.5 + 0.5 * cos( 6.0 * turn );
            core += ( on + 0.4 * glow ) * ( exp( -l * l / 0.006 ) + 0.5 * pow( ray, 6.0 ) * exp( -l / 0.13 ) );
            float w = max( 1.0 - l * l / 0.72, 0.0 ), grown = 1.0 - exp( -n.z / 1.5 );
            bulge -= 0.30 * k * n.y * grown * w * w * v;
            float petals = many ? 0.92 - 0.12 * abs( sin( 6.0 * turn ) ) : 0.50 - 0.14 * abs( sin( 3.0 * turn ) );
            float far = petals * min( 1.25 * on + glow, 1.0 ) * ( 1.0 - exp( -n.z / 0.9 ) );
            open = max( open, mix( -0.4, far - l, smoothstep( 0.0, 0.1, far ) ) );
        }
    }
    // the threads along the mirrors between neighbours that sound, and the light in a chord's triangle
    vec3  pair = sqrt( lit.yzx * lit.zxy );
    float thread = dot( pair * smoothstep( 0.0, 0.3, 4.0 * b.yzx * b.zxy ), exp( -b * b / 0.0021 ) );
    float face = pow( lit.x * lit.y * lit.z, 0.3333333 ) * 27.0 * b.x * b.y * b.z;

    // ---- the photo behind the mirrors ----
    r.xy += s * bulge;
    vec3 axis;
    r = mirrorNetField( r, s, many, axis );
    vec2  wander = mirrorWay( 0.0 );
    float piece = mirrorWiden( mirrorPiece( axis.z, pieceP ) );
    vec4  u = mirrorChamber( r, axis, piece, 0.02 * sceneTime + 0.20 * audioPhase, wander );
    vec3  mean = mirrorSeen( mirrorMean(), piece, wander );
    vec3  c = mirrorShine( mirrorPhoto( u, mean ), mean ), near = mirrorShine( mirrorTap( u.xy, 6.0 ), mean );
    float grain = luma( c );
    if ( secondP > 0.45 && open > -0.6 )
    {
        // the opening follows the drawing of the photo that gives way: the other one comes through its dark parts first
        float way = open + 0.6 * min( 0.42 - luma( mirrorShine( mirrorTap( u.xy, 3.0 ), mean ) ), 0.1 );
        float door = smoothstep( 0.0, 0.05, way );
        c = mix( c * ( 1.0 - 0.45 * smoothstep( -0.12, 0.0, way ) ), mirrorOther( u ), door );
        c *= 1.0 + 0.5 * exp( -way * way / 0.0012 );
        near = mix( near, imgB( u.xy, 6.0 ), door );
    }

    // ---- the light ----
    float dusk = 0.20 + 0.10 * clamp( audioSwell, 0.0, 1.0 ) + 0.20 * exp( -0.7 * heard ); // brighter with hardly a
                                                                                           // note
    for ( int i = 0; i < 8; ++i )
    {
        float h = p.y - mix( -0.45, 0.45, audioSoundLayerBright[i] );
        dusk += 0.16 * audioSoundLayerLevel[i] * mix( 0.5, 1.0, audioSoundLayerTonal[i] ) * exp( -h * h / 0.02 );
    }
    float g = light + 0.5 * face;
    dusk += ( 1.0 - dusk ) * ( 1.0 - exp( -1.9 * g * sqrt( g ) ) );
    vec3 col = mirrorShade( c, mean, dusk );
    col *= 1.0 + ( 0.5 * max( g - 1.0, 0.0 ) + 0.5 * ring ) / ( 1.0 + luma( col ) );
    vec3 star = ( near + 0.02 ) / ( max( near.r, max( near.g, near.b ) ) + 0.02 );
    col += ( 0.9 * core + 0.55 * threadP * thread ) * mix( star, vec3( 1.0, 0.96, 0.9 ), 0.2 );
    // the embers: the brightest grains, each with a slow breath of its own, in the photo's hue made deeper
    vec3  own = mean / max( max( mean.r, max( mean.g, mean.b ) ), 0.03 );
    float breath = 0.55 + 0.45 * sin( 1.3 * sceneTime + 6.2831853 * valueNoise2( 240.0 * u.xy ) );
    col += 1.8 * min( ember, 1.2 ) * smoothstep( 0.42, 0.85, grain ) * breath
           * mix( own, own * own * vec3( 1.0, 0.75, 0.6 ), 0.6 );
    finish( col );
}
