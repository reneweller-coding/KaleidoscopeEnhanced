#version 330 core
/*****************************************************************************\
 *                              KaleidoGeodesicGlide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO GEODESIC GLIDE: a flight along a straight line of the hyperbolic plane, seen in mirrors.
 *
 *  Three mirrors at angles too small for the plane (a half, a seventh and a third of the half circle, or a half, a
 *  fifth and a quarter ...) close to a field of stars in the hyperbolic plane, where there is more room the farther
 *  one goes.  The plane is laid out as an endless ribbon that keeps every angle and every shape: along its middle
 *  runs a straight line, and towards both edges the same stars stand smaller and smaller, in ever more rows, down
 *  to a lace of light.  A flight along the line is a plain shift of the ribbon, so the picture glides past evenly
 *  and never ends; the line is a mirror itself, so above and below are each other's image all the time.  Each row
 *  of tiles away from the line has lost a little of the light and glows with bands of its own of the spectrum.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance      -> the glide along the line (integrated)
 *    audioPhase        -> the object chamber turns behind the mirrors (integrated)
 *    audioSpectrumSlow -> the light of every row of tiles: the bass along the line, the highs in the lace
 *    audioHarmAdvance  -> chord changes carry the chamber on to another part of the photo (integrated)
 *    audioSwell        -> how far the light reaches into the lace
 *    voiceP            -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                         them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a
 *                         part of the chamber; 0 = none
 *
 *  Knobs: worldP (which of six star patterns), widthP (how much of the ribbon the frame shows), slopeP (how
 *  the ribbon leans), pieceP (how much of the photo the chamber shows), lossP (the light that a row takes),
 *  bandP (how strongly the rows follow the spectrum), hueP.  Distinct from HyperbolicKaleidoscope, which
 *  drives through the round disc.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch;      ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                     ///< sounds.
uniform float audioMelodyConf;       ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                     ///< silence).
uniform float audioStereoBal; ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                              ///< second-long average.
uniform float audioBuildUp;          ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;         ///< Position within the current bar, 0..1.

uniform float worldP; ///< World knob: which of six star patterns, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float slopeP; ///< Slope knob: how the ribbon leans, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float lossP;  ///< Loss knob: the light that a row takes, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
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

/**  How long the straight line through the middles of the tiles of a hyperbolic mirrorWorld() is before it repeats
 * itself.
 *
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   The period in hyperbolic length.
 *
 * It runs from the origin through the middle of a side.  Where a mirror crosses it at a right angle it turns back into
 * itself, and two such places next to each other are half a period apart: the tile's middle and its side's for an even
 * p, the side's middle and the next corner's or side's for an odd one.
 **/
float mirrorWorldPeriod( float p, float q )
{
    float a = 3.14159265 / p, b = 3.14159265 / q;
    float inner = acosh( cos( b ) / sin( a ) );
    if ( mod( p, 2.0 ) < 0.5 )
        return 2.0 * inner;
    float outer = acosh( 1.0 / ( tan( a ) * tan( b ) ) );
    return 2.0 * ( inner + outer + ( mod( q, 2.0 ) < 0.5 ? 0.0 : acosh( cos( a ) / sin( b ) ) ) );
}

/**  A way along the ribbon's middle line, folded at the two nearest places where a mirror crosses the line at a right
 * angle.
 *
 * @param x  The way in hyperbolic length. (in)
 * @param p  The petals round the origin. (in)
 * @param q  The petals round the other corners. (in)
 *
 * @return
 *   The place on the half period that ends at the middle of the origin tile's side.
 *
 * The way may be as long as it likes, and the place stays near the origin, where the numbers are exact.  The fold is a
 * reflection of the world itself: it changes neither the pattern nor, on either side of the fold, how many mirrors
 * mirrorWorld() counts.  A mod() over the period kept the pattern, too, but for an odd p the two ends of a period lie a
 * different number of tiles from the origin, and the row's light stepped there: a line across the picture.
 **/
float mirrorGlide( float x, float p, float q )
{
    float full = mirrorWorldPeriod( p, q ), side = acosh( cos( 3.14159265 / q ) / sin( 3.14159265 / p ) );
    return side - 0.5 * full + abs( mod( x - side, full ) - 0.5 * full );
}

/**  The hyperbolic plane as an endless ribbon: from the ribbon to the unit disc.
 *
 * @param r  The ray on the ribbon: x the way along the line in hyperbolic length, y -pi/2 .. pi/2 its two far
 *           edges. (in)
 *
 * @return
 *   The ray in the unit disc.
 *
 * Along the ribbon's middle runs a straight line of the hyperbolic plane; a glide along it is a plain shift of the
 * ribbon.
 **/
vec4 mirrorRibbon( vec4 r )
{
    float d = cosh( r.x ) + cos( r.y );
    return vec4( vec2( sinh( r.x ), sin( r.y ) ) / d, r.z / d, r.w );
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

/** The star patterns: how many petals stand round the middle of a tile. */
const float Middle[6] = float[6]( 7.0, 5.0, 8.0, 6.0, 4.0, 5.0 );
/** And how many round its corners. */
const float Corner[6] = float[6]( 3.0, 4.0, 3.0, 4.0, 5.0, 5.0 );

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    int   i = int( min( floor( 6.0 * worldP ), 5.0 ) );
    vec2  p = screenP(), w = vec2( Middle[i], Corner[i] );
    float wide = mix( 2.25, 2.70, widthP ) + 0.10 * sin( 0.07 * sceneTime ); // hyperbolic length over the frame's
                                                                             // height
    float lean = 0.05 * ( 2.0 * slopeP - 1.0 ) + 0.015 * sin( 0.05 * sceneTime );
    float size = mirrorWorldSize( w.x, w.y );
    vec4  r = mirrorMove( mirrorRay( p ), wide, lean, vec2( 0.0 ) );
    r.x = mirrorGlide( r.x + 0.045 * sceneTime + 1.0 * sceneAdvance, w.x, w.y );
    r = mirrorWorld( mirrorMove( mirrorRibbon( r ), 1.0 / size, 0.0, vec2( 0.0 ) ), w.x, w.y );
    float n = r.w;
    vec3  axis = mirrorWorldAxis( w.x, w.y );
    vec2  wander = vec2( 0.021, 0.017 ) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2( widthP, slopeP );
    float big = 2.0 * size * axis.z / wide, piece = mirrorWiden( mirrorPiece( big, pieceP ), wander );
    vec4  u = mirrorChamber( r, axis, piece, 0.04 * sceneTime + 0.25 * audioPhase, wander );
    vec3  mean = mirrorSeen( mirrorMean(), piece, wander ),
          col = mirrorShine( mirrorForm( u, piece, mean ) * mirrorPhoto( u, mean ), mean );
    col = mirrorShade( col, mean, mirrorLoss( n, lossP * ( 0.85 - 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) ) )
          * mirrorOrder( n, 0.5 * bandP );
    finish( mirrorVoices( col, r, axis, big ) );
}
