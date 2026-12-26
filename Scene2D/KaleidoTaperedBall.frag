#version 330 core
/*****************************************************************************\
 *                              KaleidoTaperedBall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO TAPERED BALL: a tube whose three mirrors run together towards its far end.
 *
 *  The images of such a tube do not lie in a plane: they close to a ball of facets that floats in the dark, one
 *  facet for every way the light can take between the mirrors, 120 with the symmetry of the icosahedron.  How the
 *  end of the tube is cut decides the ball's shape, and the cut wanders: the facets join to the kites, pentagons
 *  and triangles of the dodecahedron and the icosahedron and part again.  Every facet shows the same chamber with
 *  the photo turning in it, its neighbours mirror it, and so the facets carry stars of ten, six and four points
 *  across their edges.  The ball turns slowly, and one facet after another catches the light. Behind it, far away
 *  and dim, the same mirrors as they are seen from inside: a dome of large stars.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance     -> the ball turns (integrated)
 *    audioHarmAdvance -> chord changes move the cut: the ball's facets join and part (integrated)
 *    audioPhase       -> the photo turns in the chamber (integrated)
 *    audioSwell       -> the glow round the ball, and how brightly a facet flashes
 *    voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                        them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                        of the chamber; 0 = none
 *
 *  Knobs: cutP (where the cut begins to wander), sizeP (the ball's size), pieceP (how much of the photo a
 *  facet shows), domeP (how large the stars of the dome are), lampP (where the lamp stands), hueP.  Distinct
 *  from TaperedMirrorSphere and KaleidoSphereInterior, which see such a sphere from inside.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float cutP;   ///< Cut knob: where the cut begins to wander, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float domeP;  ///< Dome knob: how large the stars of the dome are, 0..1.
uniform float lampP;  ///< Lamp knob: where the lamp stands, 0..1.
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

uniform float voiceP; ///< Strength of the voices' roles, 0..1 (0: the scene as it was; set by an expr element in the
                      ///< preset).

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
        return textureLod( tex0, p, l ).rgb;
    if ( interpolation <= 0.0 )
        return textureLod( tex1, p, l ).rgb;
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

/**  Three mirrors that meet in a point, as in a tube that narrows: a direction seen in them.
 *
 * @param d  The direction. (in)
 * @param p  The group, 3, 4 or 5. (in)
 * @param n  Returns the reflections. (out)
 *
 * @return
 *   The direction between the mirrors: x >= 0, y >= 0 and in front of the third one; its corners are
 *   mirrorCorner().
 *
 * The groups of the solids: 3 tetrahedron, 4 cube and octahedron, 5 dodecahedron and icosahedron.
 **/
vec3 mirrorSolid( vec3 d, float p, out float n )
{
    float c = cos( 3.14159265 / p );
    vec3  m = vec3( -0.5, -c, sqrt( 0.75 - c * c ) );
    n = 0.0;
    for ( int i = 0; i < 5; ++i )
    {
        n += ( d.x < 0.0 ? 1.0 : 0.0 ) + ( d.y < 0.0 ? 1.0 : 0.0 );
        d.xy = abs( d.xy );
        float b = dot( d, m );
        if ( b < 0.0 )
        {
            d -= 2.0 * b * m;
            n += 1.0;
        }
    }
    return d;
}

/**  A ball of flat facets, one for every way the three mirrors of mirrorSolid() can be passed through: what a tube
 * that narrows shows of the picture at its end.
 *
 * @param o  The eye, outside the ball; returns the place on the facet, between the mirrors. (in/out) (in,out)
 * @param d  The direction of the look, of length 1; returns it as it arrives between the mirrors. (in/out) (in,out)
 * @param l  Another direction (the light's); returns it as seen from between the mirrors. (in/out) (in,out)
 * @param p  The group, 3, 4 or 5. (in)
 * @param m  The facet's normal, of length 1, between the mirrors: it decides the ball's shape. (in)
 *
 * @return
 *   The way to the ball, or -1 beside it.
 *
 * All facets stand at distance 1 from the middle.
 *
 * The distance to the ball grows and shrinks along a line only once and in straight pieces, so Newton's steps from
 * outside reach the facet exactly, usually in four or five.
 **/
float mirrorBall( inout vec3 o, inout vec3 d, inout vec3 l, float p, vec3 m )
{
    float c = cos( 3.14159265 / p ), way = 0.0;
    vec3  n = vec3( -0.5, -c, sqrt( 0.75 - c * c ) ), x = o, e = d, f = l;
    for ( int i = 0; i < 12; ++i )
    {
        x = o + way * d;
        e = d;
        f = l;
        for ( int k = 0; k < 5; ++k )
        {
            if ( x.x < 0.0 )
            {
                x.x = -x.x;
                e.x = -e.x;
                f.x = -f.x;
            }
            if ( x.y < 0.0 )
            {
                x.y = -x.y;
                e.y = -e.y;
                f.y = -f.y;
            }
            float b = dot( x, n );
            if ( b < 0.0 )
            {
                x -= 2.0 * b * n;
                e -= 2.0 * dot( e, n ) * n;
                f -= 2.0 * dot( f, n ) * n;
            }
        }
        float h = dot( x, m ) - 1.0, g = dot( e, m );
        if ( h < 1e-4 )
        {
            o = x;
            d = e;
            l = f;
            return way;
        }
        if ( g > -1e-3 )
            break;
        way -= h / g;
    }
    return -1.0;
}

/**  The three corners between the mirrors of mirrorSolid().
 *
 * @param p  The group, 3, 4 or 5. (in)
 * @param i  The corner: 0 where 2 petals meet, 1 where 3 meet, 2 where p meet. (in)
 *
 * @return
 *   The corner's direction, of length 1.
 **/
vec3 mirrorCorner( float p, int i )
{
    float c = cos( 3.14159265 / p ), s = sqrt( 0.75 - c * c );
    return i == 0 ? vec3( 0.0, 0.0, 1.0 ) : normalize( i == 1 ? vec3( 0.0, s, c ) : vec3( s, 0.0, 0.5 ) );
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

/**  A larger piece where the photo is plain or dark: a chamber in an even sky, in the white of a watercolour or in
 * its night shows no pattern, so it takes in more until something lies in it.
 *
 * @param k  The chamber's radius on the photo (mirrorPiece(), which has to come first). (in)
 * @param w  The wandering's two phases, as for mirrorChamber(). (in)
 *
 * @return
 *   The radius, up to twice as large; it follows the wandering slowly.
 *
 * The size must not twitch when the chamber passes over a star or a line, so it follows the mean over a stretch of the
 * way: seven places from one radian of the wandering behind the chamber to one ahead of it, each seen only in broad
 * fields.  What lies in a place counts by its light and its drawing; the fine drawing counts for the photo as a whole
 * (gMirrorFine, which does not change on the way), for a heap of splinters looks plain in broad fields and is not.  A
 * running picture gets a middle size: a lamp that passes in it must not pump the chamber.
 **/
float mirrorWiden( float k, vec2 w )
{
    if ( photoLives > 0.5 )
        return min( 1.3 * k, 0.485 );
    float all = max( mirrorLight( vec2( 0.5 ), 10.0 ), 0.02 ), much = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        float s = 0.3333333 * float( i ) - 1.0, a = 2.3999632 * float( i );
        vec2  c = 0.5 + ( 0.495 - k ) * sin( w + s * vec2( 1.0, 0.9 ) ),
              e = max( 0.6 * k, 0.11 ) * vec2( cos( a ), sin( a ) );
        float m = mirrorLight( c, 9.0 ),
              d = abs( mirrorLight( c + e, 7.5 ) - m ) + abs( mirrorLight( c - e, 7.5 ) - m );
        much += smoothstep( 0.2, 0.7, m / all ) * max( smoothstep( 0.0, 0.16, d / ( 2.0 * m + 0.14 ) ), gMirrorFine );
    }
    return min( k * mix( 2.0, 1.0, 0.1428571 * much ), 0.485 );
}

/**  The object chamber at the tube's end: where in the photo a place between the mirrors looks.
 *
 * @param r  The ray between the mirrors. (in)
 * @param c  The tube's axis and the circle that holds all places between the mirrors: xy, z the radius. (in)
 * @param k  The circle's radius on the photo, up to 0.5. (in)
 * @param a  The chamber's turn. (in)
 * @param w  The wandering's two phases: only their sines count. (in)
 *
 * @return
 *   The ray on the photo.
 *
 * The chamber turns round the tube's axis and wanders over the photo, and never reaches the photo's border.
 **/
vec4 mirrorChamber( vec4 r, vec3 c, float k, float a, vec2 w )
{
    float s = k / c.z;
    return vec4( 0.5 + ( 0.495 - k ) * sin( w ) + s * ( rot2( a ) * ( r.xy - c.xy ) ), r.z * s, r.w );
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
 * @param w     The wandering's two phases, as given to mirrorChamber(). (in)
 *
 * @return
 *   The colour, for mirrorShine() and mirrorShade() in place of the photo's mean.
 *
 * All of the picture is made of the one chamber, so exposing for it (mirrorShine()) is even over the frame and as slow
 * as the wandering; without it a chamber in a dark corner of the photo is a dark screen for half a minute.
 **/
vec3 mirrorSeen( vec3 mean, float k, vec2 w )
{
    vec2  c = 0.5 + ( 0.495 - k ) * sin( w );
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

/**  The voices of the music (the roles of voiceRoles()) behind the mirrors: their light lies in the chamber, so every
 * star of the picture shows it and the picture stays its own mirror image while the music plays.
 *
 * @param col   The light at this place. (in)
 * @param r     The ray between the mirrors, before mirrorChamber(). (in)
 * @param axis  The tube's axis and the circle that holds all places between the mirrors: xy, z the radius. (in)
 * @param s     The chamber's radius on the screen (of the picture's height), as for mirrorPiece(). (in)
 *
 * @return
 *   The light with the voices; col itself while voiceP is 0.
 *
 * The kick pulses the bright form, the snare lights a ring round the chamber's middle, the hi-hat fine glints, the
 * melody's height a soft band, the stereo balance the one or the other side, the build-up tightens the light round the
 * middle, and once per bar a beam wanders round it: in the picture the petals open and close in light.
 **/
vec3 mirrorVoices( vec3 col, vec4 r, vec3 axis, float s )
{
    if ( voiceP <= 0.0 )
        return col;
    float k = clamp( voiceP, 0.0, 1.0 );
    vec2  q = ( r.xy - axis.xy ) / axis.z;
    float l = length( q );
    col *= 1.0 + 0.14 * k * clamp( audioKick, 0.0, 1.0 ) * smoothstep( 0.15, 0.7, luma( max( col, 0.0 ) ) );
    float e = l - 0.55 - 0.12 * sin( 0.21 * sceneAdvance + 0.4 );
    col *= 1.0 + 0.32 * k * clamp( audioSnare, 0.0, 1.0 ) * exp( -e * e / 0.045 );
    // glints at round, jittered points, 1/90 of the height apart in the middle of the picture; gone where they get too
    // small
    vec2  g = 90.0 * s * q, c = floor( g ), f = fract( g ) - 0.5 - 0.5 * ( hash22( c ) - 0.5 );
    float glint = step( 0.84, hash21( c + 17.0 ) ) * smoothstep( 0.24, 0.06, length( f ) )
                  * ( 1.0 - smoothstep( 1.2, 2.2, r.z * s / axis.z ) );
    col *= 1.0
           + 0.9 * k * clamp( audioHat, 0.0, 1.0 ) * glint
                 * ( 0.5 + 0.5 * sin( 6.2831853 * hash21( c + 5.0 ) + 0.9 * sceneAdvance ) );
    float h = q.y - mix( -0.7, 0.7, clamp( audioMelodyPitch, 0.0, 1.0 ) );
    col *= 1.0 + 0.20 * k * clamp( audioMelodyConf, 0.0, 1.0 ) * exp( -h * h / 0.05 );
    col *= 1.0 + 0.16 * k * clamp( audioStereoBal, -1.0, 1.0 ) * clamp( q.x, -1.0, 1.0 );
    float b = k * clamp( audioBuildUp, 0.0, 1.0 );
    col = max( mix( vec3( 0.3 ), col, 1.0 + 0.35 * b ), 0.0 ) * ( 1.0 - 0.35 * b * smoothstep( 0.4, 1.1, l ) );
    float beam = pow( 0.5 + 0.5 * cos( atan( q.y, q.x + 1e-6 ) - 6.2831853 * audioBarPhase ), 4.0 )
                 * smoothstep( 0.1, 0.5, l );
    return col * ( 1.0 + 0.24 * k * beam * smoothstep( 0.03, 0.2, audioLevel ) );
}

/**  Turns a direction or a place with the ball.
 *
 * @param v  The vector. (in)
 * @param a  The turn. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 turnBall( vec3 v, float a )
{
    v.xz = rot2( a ) * v.xz;
    v.yz = rot2( 0.37 * a + 0.5 ) * v.yz;
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    const float Eye = 3.4; // the eye's distance; the facets stand at distance 1
    vec2        p = screenP();
    const float g = 5.0; // five mirrors meet in the sharpest corner: the icosahedron
    float       f = mix( 1.12, 1.40, sizeP );
    float       turn = 0.040 * sceneTime + 0.6 * sceneAdvance + 6.28 * domeP, swell = clamp( audioSwell, 0.0, 1.0 );
    vec3        c2 = mirrorCorner( g, 0 ), c3 = mirrorCorner( g, 1 ), cp = mirrorCorner( g, 2 );
    // the facet's normal wanders between the mirrors; the facet's plane has the axes u and v
    vec3  b = 0.5 + 0.34 * sin( 0.040 * sceneTime + 0.5 * audioHarmAdvance + 6.28 * cutP + vec3( 0.0, 2.1, 4.2 ) );
    vec3  m = normalize( b.x * c2 + b.y * c3 + b.z * cp ), u = normalize( cross( m, vec3( 0.1, 0.2, 1.0 ) ) ),
          v = cross( m, u );
    vec3  e2 = c2 / dot( c2, m ) - m, e3 = c3 / dot( c3, m ) - m, ep = cp / dot( cp, m ) - m;
    vec3  axis = vec3( 0.0, 0.0, sqrt( max( dot( e2, e2 ), max( dot( e3, e3 ), dot( ep, ep ) ) ) ) );
    vec3  o = turnBall( vec3( 0.0, 0.0, Eye ), turn ), d = normalize( turnBall( vec3( p, -f ), turn ) );
    vec3  l = turnBall( vec3( 0.75 * cos( 6.28 * lampP ), 0.75 * sin( 6.28 * lampP ), 0.66 ), turn ),
          mean = mirrorMean(), col;
    float way = mirrorBall( o, d, l, g, m ), spin = 0.035 * sceneTime + 0.22 * audioPhase;
    vec2  wander = vec2( 0.021, 0.017 ) * sceneTime + 6.28 * vec2( cutP, sizeP );
    float big = f * axis.z / ( Eye - 1.0 ), piece = mirrorWiden( mirrorPiece( big, 0.15 + 0.85 * pieceP ), wander );
    if ( way > 0.0 )
    {
        float to = max( -dot( d, m ), 0.0 ); // 1: the facet looks at the eye
        vec4  r = vec4( dot( o, u ), dot( o, v ), way / ( f * sqrt( max( to, 0.1 ) ) ), 0.0 );
        float flash = pow( max( dot( reflect( d, m ), l ), 0.0 ), 24.0 );
        mean = mirrorSeen( mean, piece, wander );
        col = mirrorShine( mirrorPhoto( mirrorChamber( r, axis, piece, spin, wander ), mean ), mean );
        col = mirrorVoices( col, r, axis, big );
        col = mirrorShade( col, mean, 0.15 + 0.85 * pow( to, 1.3 ) ) * ( 1.05 + ( 0.5 + 0.5 * swell ) * flash );
    }
    else
    {
        // the dome: the same mirrors round the eye, their stars about a third of the frame wide
        float n;
        vec3  w = mirrorSolid( normalize( turnBall( vec3( p, -mix( 0.62, 0.85, domeP ) ), 0.4 * turn ) ), g, n );
        vec4  r = vec4( vec2( dot( w, u ), dot( w, v ) ) / dot( w, m ), 1.3, 0.0 );
        col = mirrorShine( mirrorPhoto( mirrorChamber( r, axis, max( piece, 0.3 ), -spin, wander + 2.0 ), mean ),
                           mean );
        col = mirrorShade( mirrorVoices( col, r, axis, axis.z / 1.3 ), mean, 0.36 );
        col *= 0.8 + ( 0.6 + 0.8 * swell ) * exp( -max( length( p ) - 0.36 * f, 0.0 ) / 0.09 );
    }
    finish( col );
}
