#version 330 core
/*****************************************************************************\
 *                              KaleidoShardChamber.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO SHARD CHAMBER: the object chamber of a real kaleidoscope, filled with oil and with shards cut from the
 *  photo.
 *
 *  The chamber turns; its wall carries the shards up on one side, there they let go, tilt and sink through the oil
 *  down to the other side, each at its own pace, over and under each other, with a soft shadow on what lies below.
 *  The mirrors in front make a pattern of them that opens and closes: a shard that drifts across a mirror meets its
 *  own image, the two melt into one figure with a new outline and vanish into each other.  The photo is sharp in
 *  every shard, cut but never bent, in its own colours, and behind the shards it lies once more, whole and in the
 *  shade.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance          -> the chamber turns: the shards rise and sink (integrated)
 *    audioPhase            -> the photo behind the shards turns (integrated)
 *    audioKick, audioSnare -> a third of the shards flashes on the kick, another third on the snare
 *    audioMidSlow          -> how flat the shards lie: they tilt with the middle voices
 *    audioHarmAdvance      -> chord changes carry the photo behind the shards on (integrated)
 *    voiceP                -> the voices' roles behind the mirrors (mirrorVoices()), so that every star
 *                             shows them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each
 *                             light a part of the chamber; 0 = none
 *
 *  Knobs: tubeP (two mirrors with five, six or eight petals, or three mirrors with one of the three
 *  triangles), sizeP (the shards' size), pieceP (how much of the photo a shard holds), cutP (their shapes),
 *  groundP (the light behind them), hueP.  Distinct from ObjectCellKaleidoscope and OilCellKaleidoscope,
 *  whose cells hold coloured shapes instead of the photo.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioMidSlow;     ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float tubeP; ///< Tube knob: two mirrors with five, six or eight petals, or three mirrors with one of the three
                     ///< triangles, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float pieceP;  ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float cutP;    ///< Cut knob: their shapes, 0..1.
uniform float groundP; ///< Ground knob: the light behind them, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** How many shards the chamber holds. */
const int Shards = 15;

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float corner = 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) );
    int   tube = int( min( floor( 6.0 * tubeP ), 5.0 ) );
    vec4  r = mirrorMove( mirrorRay( p ), 1.0, 0.010 * sceneTime, vec2( 0.0 ) );
    vec3  axis;
    if ( tube < 3 )
    {
        r = mirrorWedge( r, tube == 0 ? 5.0 : tube == 1 ? 6.0
                                                        : 8.0 );
        axis = corner * vec3( 0.5, 0.2, 0.56 );
    }
    else
    {
        r = mirrorTriangle( r, tube - 3, 0.5 );
        axis = mirrorAxis( tube - 3, 0.5 );
    }
    vec3  mean = mirrorMean();
    float th = 0.11 * sceneTime + 1.1 * sceneAdvance, g = r.z / axis.z, px = 0.75 * g / resolution.y;
    vec4  u = mirrorChamber( r, axis, mirrorPiece( axis.z, 0.3 ), -0.02 * sceneTime - 0.12 * audioPhase,
                             vec2( 0.021, 0.017 ) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2( cutP, sizeP ) );
    vec3  col = mirrorShade( mirrorShine( mirrorPhoto( u, mean ), mean ), mean, mix( 0.30, 0.62, groundP ) );
    // the chamber as a disc of radius 1, the shards from the lowest to the highest
    vec2  q = ( r.xy - axis.xy ) / axis.z;
    float size = mix( 0.30, 0.44, sizeP ), piece = mirrorPiece( 0.55 * axis.z, pieceP ),
          tilt = clamp( audioMidSlow, 0.0, 1.0 );
    for ( int i = 0; i < Shards; ++i )
    {
        float f = float( i ), s1 = f + 50.0 * floor( 20.0 * cutP );
        vec4  h = vec4( hash21( vec2( s1, 1.3 ) ), hash21( vec2( s1, 5.1 ) ), hash21( vec2( s1, 9.7 ) ),
                        hash21( vec2( s1, 13.3 ) ) );
        // the way through the turning chamber: slowly up along the wall, faster down through the middle
        float ps = mix( 0.55, 1.25, h.x ) * th + 2.3999632 * f;
        ps += 0.65 * sin( ps );
        float lane = 0.10 + 0.85 * sqrt( ( f + 0.5 ) / float( Shards ) );
        vec2  c = lane * vec2( cos( ps ), 0.9 * sin( ps ) ) + vec2( 0.10, -0.08 );
        vec2  z = rot2( 6.2831853 * h.y + ( h.z - 0.5 ) * 2.4 * ps + 0.5 * sin( 1.7 * ps ) ) * ( q - c );
        float lie = sin( 1.3 * ps + 6.2831853 * h.w ), lean = 0.80 + 0.20 * lie - 0.14 * tilt * ( 1.0 - lie * lie );
        z.y /= lean;
        // a shard: five cuts at uneven angles and distances
        float s = size * mix( 0.65, 1.1, h.w ), e = -9.0;
        for ( int j = 0; j < 5; ++j )
        {
            float k = 1.2566371 * ( float( j ) + 0.55 * hash21( vec2( s1, float( j ) + 20.0 ) ) );
            e = max( e, dot( z, vec2( cos( k ), sin( k ) ) )
                            - s * mix( 0.45, 0.85, hash21( vec2( s1, float( j ) + 40.0 ) ) ) );
        }
        e *= lean;
        col *= 1.0 - 0.55 * smoothstep( 0.10, -0.03, e ); // its shadow on what lies below
        float on = 1.0 - smoothstep( -px, px, e );
        if ( on <= 0.0 )
            continue;
        vec3 c1 = mirrorShine(
            mirrorPhoto( mirrorChamber( vec4( z, g, 0.0 ), vec3( 0.0, 0.0, 0.5 ), piece, 6.2831853 * h.z, 40.0 * h.xy ),
                         mean ),
            mean );
        float flash = h.x < 0.33 ? clamp( audioKick, 0.0, 1.0 ) : h.x < 0.66 ? clamp( audioSnare, 0.0, 1.0 )
                                                                             : 0.0;
        c1 *= 0.86 + 0.28 * lie + 0.30 * flash;
        c1 *= 1.0 + 0.50 * exp( e / 0.030 ) - 0.55 * smoothstep( -0.012, 0.0, e ); // the cut edge: a bright bevel, a
                                                                                   // dark rim
        col = mix( col, c1 * ( 0.82 + 0.45 * luma( col ) ), 0.94 * on );
    }
    finish( mirrorVoices( col, r, axis, axis.z ) );
}
