#version 330 core
/*****************************************************************************\
 *                              KaleidoPlanetFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO PLANET FLIGHT: a slow flight past worlds whose surface is a laboratory's picture.
 *
 *  The eye goes straight on and looks aside, so a world comes up as a crescent far ahead, grows, passes close by
 *  with its night side and its thin air, and leaves while the next one is large already.  Eight kinds take turns:
 *  balls of mirrors (the icosahedron's, the octahedron's, the tetrahedron's, and a rosette round two poles: exact
 *  kaleidoscopes, no seam and no pole), a gas giant whose bands are the photo drawn out by winds of their own
 *  speed, a cracked moon of ice floes, a world of mosaic plates, a marbled one.  Some carry rings, others a moon
 *  whose shadow wanders over them.  The two photos of the show take turns from world to world.
 *
 *  Places on a world are directions, never degrees of latitude and longitude: mirrors fold the direction
 *  (mirrorSolid(), mirrorWedge()), plates and floes are the cells of points in space, the winds turn it round
 *  the axis.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpectrumSlow -> every ring, every plate and every order of mirrors has a band of the spectrum
 *    audioKick         -> a region of the near world lights up; the region wanders on by itself
 *    audioSnare        -> the lights of the night sides
 *    audioSwell        -> the air at the limb
 *    audioHarmAdvance  -> the chambers behind the mirrors go on over the photo (integrated)
 *    audioPhase        -> the chambers turn (integrated)
 *    voiceP            -> the voices' roles (voiceRoles()); 0 = none
 *  The flight, the turn of the worlds and the look hear nothing.
 *
 *  Knobs: seedP (which worlds), paceP (the pace of the flight), sunP (where the sun stands: from before the eye,
 *  thin
 *  crescents, to behind it), pieceP (how much of the photo a chamber shows), airP (the air), bandP (how strongly
 *  the bands follow the spectrum), hueP.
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
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch;      ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                     ///< sounds.
uniform float audioMelodyConf;       ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                     ///< silence).
uniform float audioStereoBal; ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                              ///< second-long average.
uniform float audioBuildUp;          ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;         ///< Position within the current bar, 0..1.

uniform float     seedP;      ///< Seed knob: which worlds, 0..1.
uniform float     paceP;      ///< Pace knob: the pace of the flight, 0..1.
uniform float     sunP; ///< Sun knob: where the sun stands: from before the eye, thin crescents, to behind it, 0..0.8.
uniform float     pieceP;     ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float     airP;       ///< Air knob: the air, 0..1.
uniform float     bandP;      ///< Band knob, 0..1.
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
    uv = mirrorUV( uv );
    float m = smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) );
    return mix( textureLod( texPhotoB0, uv, lod ), textureLod( texPhotoB1, uv, lod ), m ).rgb;
}


// ---- exact mirrors: the kaleidoscopes ----
// A ray is a vec4: xy the place it has come to, z how much a small step on the screen has grown on the way, w the
// reflections it took.  Every map here is a reflection, a turn, a shift, a zoom or an inversion in a circle; all of
// them keep angles and shapes, so the one number z gives the photo's mip level exactly (mirrorPhoto()) and no
// derivative has to be taken, which would break at every mirror.  "mirror" stands in every name because the modulation
// of a shader's numbers leaves such functions alone (Source/ShaderModScan.h, helperFunc()): mirrors at moved angles
// close to no pattern. What the library asks the photo as a whole goes through mirrorTap(), which stands in front of
// it: gen.py gives the scenes theirs, kaleido_lib.glsl the pass of the 2D chain lab.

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

uniform float photoLives;        ///< 1: the photo is a running picture (a scene in the chamber, a video), else 0.
float gMirrorFine = 0.0; ///< How much fine drawing the photo has as a whole, 0..1: mirrorGrain() finds it on its way.
float gMirrorEven = 0.0; ///< How even the photo is, 0 (it has masses of light and shade or a strong drawing) .. 9:
                         ///< mirrorGrain() for mirrorForm().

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


// ---- the voices of the music: one role each (plan 26.11.2026) ----
uniform float voiceP; ///< Strength of the voices' roles, 0..1 (0: the scene as it was; set by an expr element in the
                      ///< preset).

/**  The voices of the music as light on parts of the picture, one role each, the same in every scene: the kick pulses
 * the bright form, the snare lights a ring of the picture, the hi-hat a fine glitter on its light parts, the
 * melody's height a soft band across it, the stereo balance the weight of left against right, the build-up the
 * tension (contrast up, the light closing in), the bar phase a beam that wanders once round per bar.
 *
 * @param col  The scene's colour before the house finish. (in)
 * @param p    The centred screen position (screenP()). (in)
 *
 * @return
 *   The colour with the voices' light; col itself while voiceP is 0.
 *
 * Every role scales the picture's own colours -- no colour, line or edge of its own -- so the chain labs stay "only the
 * photo" (the user's decision of 17.10.2026, chain_classes.PHOTO_ONLY).
 **/
vec3 voiceRoles( vec3 col, vec2 p )
{
    if ( voiceP <= 0.0 )
        return col;
    float k = clamp( voiceP, 0.0, 1.0 );
    float l = luma( max( col, 0.0 ) );
    float r = length( p );
    // kick: the bright form pulses (the highlights more than the shadows)
    col *= 1.0 + 0.12 * k * clamp( audioKick, 0.0, 1.0 ) * smoothstep( 0.15, 0.7, l );
    // snare: a ring of the picture lights up in its own colours; the ring wanders slowly with the music's advance. Wide
    // and soft since 24.12.2026 (0.035 of the height at 55 % until then): in calm music, where audioSnare follows the
    // notes that begin and stands for seconds, the narrow one lay on the picture like a drawn circle.
    float rr = 0.27 + 0.05 * sin( 0.21 * sceneAdvance + 0.4 );
    float ring = exp( -( r - rr ) * ( r - rr ) / ( 0.11 * 0.11 ) );
    col *= 1.0 + 0.30 * k * clamp( audioSnare, 0.0, 1.0 ) * ring;
    // hi-hat: a fine glitter -- the picture glints at round, jittered points (cells of 1/90 of the height), so it
    // sparkles where it is light; every point with a weight of its own that changes slowly, the field drifting with
    // the music's advance
    vec2  g = p * 90.0 + vec2( 0.37, 0.11 ) * sceneAdvance;
    vec2  gc = floor( g );
    vec2  gf = fract( g ) - 0.5 - 0.5 * ( hash22( gc ) - 0.5 );
    float pt = step( 0.84, hash21( gc + 17.0 ) ) * smoothstep( 0.24, 0.06, length( gf ) );
    float tw = 0.5 + 0.5 * sin( 6.2831853 * hash21( gc + 5.0 ) + 0.9 * sceneAdvance );
    col *= 1.0 + 0.9 * k * clamp( audioHat, 0.0, 1.0 ) * pt * tw;
    // melody: a soft band of light whose height follows the melody (high notes high), while a melody sounds
    float by = mix( -0.32, 0.32, clamp( audioMelodyPitch, 0.0, 1.0 ) );
    float band = exp( -( p.y - by ) * ( p.y - by ) / ( 0.09 * 0.09 ) );
    col *= 1.0 + 0.16 * k * clamp( audioMelodyConf, 0.0, 1.0 ) * band;
    // stereo: the side the sound leans to is the heavier, brighter side (the balance is a second-long average)
    float sx = clamp( p.x / ( 0.5 * resolution.x / resolution.y ), -1.0, 1.0 );
    col *= 1.0 + 0.14 * k * clamp( audioStereoBal, -1.0, 1.0 ) * sx;
    // build-up: the tension rises towards the drop -- more contrast, and the light closes in on the middle
    float bu = k * clamp( audioBuildUp, 0.0, 1.0 );
    col = max( mix( vec3( 0.3 ), col, 1.0 + 0.35 * bu ), 0.0 ) * ( 1.0 - 0.3 * bu * smoothstep( 0.2, 0.75, r ) );
    // bar phase: a beam of light wanders once round the middle per bar (only while music plays)
    float beam = pow( 0.5 + 0.5 * cos( atan( p.y, p.x + 1e-6 ) - 6.2831853 * audioBarPhase ), 8.0 )
                 * smoothstep( 0.05, 0.35, r );
    col *= 1.0 + 0.12 * k * beam * smoothstep( 0.03, 0.2, audioLevel );
    return col;
}

// ---- the worlds along the way ----

const float Gap = 3.5;   ///< the way from one world to the next
const float Gone = 1.15; ///< how far behind the eye a world is given up, in gaps: out of sight with its rings and its
                         ///< moon
const int Seen = 6;      ///< how many of them are looked at

/// The kinds of surface.
/** @{ */
const int KIco = 0, KRosette = 1, KIce = 2, KOcta = 3, KMosaic = 4, KMarble = 5, KGas = 6, KTetra = 7;
/** @} */

/** A ball in space. */
struct World
{
    vec3  mid;  ///< its middle
    float size; ///< its radius
    mat3  turn; ///< its own axes as they stand now: the third one is what it turns round
    int   kind; ///< its surface
    float slot; ///< which photo it shows, 0 or 1
    float id;   ///< its own number, 0..1
    float air;  ///< how much air it has
};

vec3  gSun;      ///< the way to the sun
vec3  gMean[2];  ///< the photos' mean colours
float gGrain[2]; ///< how coarse their patterns are, about 1

/**  A random place in a cube.
 *
 * @param p  The cube's number. (in)
 *
 * @return
 *   The place, 0..1.
 **/
vec3 hash33( vec3 p )
{
    p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yxz + 33.33 );
    return fract( ( p.xxy + p.yxx ) * p.zyx );
}

/**  Smooth noise in space.
 *
 * @param p  The place. (in)
 *
 * @return
 *   0..1.
 **/
float valueNoise3( vec3 p )
{
    vec3 i = floor( p ), f = p - i;
    f = f * f * f * ( f * ( 6.0 * f - 15.0 ) + 10.0 );
    vec4 a, b;
    for ( int k = 0; k < 4; ++k )
    {
        vec2 c = vec2( float( k & 1 ), float( k >> 1 ) );
        a[k] = hash33( i + vec3( c, 0.0 ) ).x;
        b[k] = hash33( i + vec3( c, 1.0 ) ).x;
    }
    a = mix( a, b, f.z );
    vec2 g = mix( a.xz, a.yw, f.x );
    return mix( g.x, g.y, f.y );
}

/**  A photo of the show.
 *
 * @param uv    The place. (in)
 * @param lod   The mip level. (in)
 * @param slot  Which one, 0 or 1. (in)
 *
 * @return
 *   Its colour.
 **/
vec3 photoOf( vec2 uv, float lod, float slot )
{
    return slot < 0.5 ? imgLod( uv, lod ) : imgB( uv, lod );
}

/** Looks at both photos once: their mean colours and how coarse their patterns are. */
void readPhotos()
{
    for ( int s = 0; s < 2; ++s )
    {
        vec3  m = photoOf( vec2( 0.5 ), 10.0, float( s ) );
        float all = luma( m ), broad = 0.0, fine = 0.002;
        for ( int i = 1; i < 6; ++i )
        {
            vec2  p = fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) );
            float l = luma( photoOf( p, 7.0, float( s ) ) );
            broad += abs( l - all );
            fine += abs( luma( photoOf( p, 2.0, float( s ) ) ) - l );
        }
        gMean[s] = m;
        gGrain[s] = exp2( 2.2 * ( broad / ( broad + fine ) - 0.39 ) );
    }
}

/**  The axes of a world that turns.
 *
 * @param z  The axis it turns round, of length 1. (in)
 * @param a  How far it has turned. (in)
 *
 * @return
 *   Its three axes.
 **/
mat3 axes( vec3 z, float a )
{
    vec3 x = normalize( cross( vec3( 0.31, 0.12, 0.94 ), z ) ), y = cross( z, x );
    return mat3( cos( a ) * x + sin( a ) * y, cos( a ) * y - sin( a ) * x, z );
}

/**  A world of the way.
 *
 * @param k     Its number. (in)
 * @param born  How far it has come up, 0..1: a new one grows from a point far ahead. (in)
 * @param ring  Returns 1 if it carries rings. (out)
 * @param moon  Returns its moon; size 0 if it has none. (out)
 *
 * @return
 *   The world.
 **/
World worldAt( float k, float born, out float ring, out World moon )
{
    vec3  h = hash33( vec3( k, 17.0 * seedP, 3.0 ) ), g = hash33( vec3( k, 23.0 * seedP, 11.0 ) );
    int   kind = int( mod( k + floor( 8.0 * seedP ), 8.0 ) + 0.5 );
    float side = mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0, size = mix( 0.85, 1.2, h.x );
    // rings never on neighbours, and small enough to pass them by
    ring = kind == KGas || ( h.z < 0.6 && ( kind == KRosette || kind == KOcta ) ) ? 1.0 : 0.0;
    if ( ring > 0.5 )
        size = kind == KGas ? 1.08 : min( size, 1.0 );
    float far = size * mix( 1.36, 1.48, g.y ), small = ring > 0.5 || g.z > 0.85 ? 0.0 : size * mix( 0.13, 0.22, h.y );
    float aside = size + mix( 0.5, 0.85, h.y ) + 0.55 * ring;
    if ( small > 0.0 )
        aside = max( aside, far + small + 0.3 ); // the moon passes beside the eye, never through it
    vec3  z = normalize( vec3( 0.75 * ( g.x - 0.5 ) - 0.25, 0.8 * side, 0.9 * ( g.y - 0.5 ) - 0.2 ) );
    World w;
    w.size = size * born;
    w.mid = vec3( aside, side * mix( 0.25, 0.7, g.z ), Gap * ( k + 0.1 * ( h.z - 0.5 ) ) );
    w.turn = axes( z, ( 0.030 + 0.02 * h.x ) * sceneTime + 6.28 * h.y );
    w.kind = kind;
    w.slot = mod( k + floor( k / 8.0 ), 2.0 );
    w.id = h.x;
    w.air = kind == KIce ? 0.35 : kind == KMosaic ? 0.55
                                                  : 0.9;
    float a = 0.045 * sceneTime + 6.28 * g.x;
    vec3  o = axes( normalize( z + 0.5 * vec3( h.y - 0.5, 0.0, h.x - 0.5 ) ), 0.0 ) * vec3( cos( a ), sin( a ), 0.0 );
    moon.mid = w.mid + far * born * o;
    moon.size = born * small;
    moon.turn = axes( normalize( vec3( 0.3, 1.0, h.z - 0.5 ) ), 0.07 * sceneTime );
    moon.kind = g.x < 0.4 ? KIce : g.x < 0.7 ? KIco
                                             : KMosaic;
    moon.slot = 1.0 - w.slot;
    moon.id = g.y;
    moon.air = 0.0;
    return w;
}

// ---- the surfaces: a direction on the ball, and a colour ----

/**  A direction behind the mirrors of a solid or of a rosette, and the chamber that lies there: a piece of the photo
 * that turns and wanders.
 *
 * @param v     The direction on the ball. (in)
 * @param p     3, 4 or 5 the solid's group, 6 and more the petals of a rosette round two poles. (in)
 * @param slot  The photo. (in)
 * @param id    The world's own number. (in)
 * @param z     The size of a pixel on the ball, times the picture's height. (in)
 * @param n     Returns the reflections. (out)
 *
 * @return
 *   The place on the photo and how much a step has grown (mirrorChamber()).
 **/
vec4 mirrorFaces( vec3 v, float p, float slot, float id, float z, out float n )
{
    vec3  a, e;
    float wide;
    n = 0.0;
    if ( p > 5.5 )
    {
        float an = 1.5707963 / p;
        n = floor( abs( atan( v.y, v.x ) ) / ( 2.0 * an ) );
        v = vec3( mirrorWedge( vec4( v.xy, 1.0, 0.0 ), p ).xy, abs( v.z ) );
        a = normalize( vec3( cos( an ), sin( an ), 0.85 ) );
        e = vec3( 0.0, 0.0, 1.0 );
        wide = 1.15;
    }
    else
    {
        vec3 b = mirrorCorner( p, 1 ), c = mirrorCorner( p, 2 );
        v = mirrorSolid( v, p, n );
        a = normalize( b + c );
        e = c;
        wide = 1.08 * tan( 0.5 * acos( dot( b, c ) ) );
    }
    e = normalize( e - dot( e, a ) * a );
    float s = 1.0 / max( dot( v, a ), 0.2 ),
          k = clamp( mix( 0.55, 1.0, pieceP ) * wide * gGrain[int( slot )], 0.13, 0.42 );
    vec2  way = vec2( 0.021, 0.017 ) * sceneTime + 0.12 * audioHarmAdvance + 6.28 * vec2( id, fract( 7.3 * id ) );
    return mirrorChamber( vec4( s * vec2( dot( v, e ), dot( v, cross( a, e ) ) ), z * s * sqrt( s ), n ),
                          vec3( 0.0, 0.0, wide ), k, 0.045 * sceneTime + 0.2 * audioPhase + 9.0 * id, way );
}

/**  The cell of a point set in space a direction lies in: plates and floes without a pole.
 *
 * @param v    The direction times the number of cells along the radius. (in)
 * @param s    The set's own number. (in)
 * @param mid  Returns the middle of the cell. (out)
 *
 * @return
 *   x the way to the nearest border, yzw three numbers of the cell's own.
 **/
vec4 cellOf( vec3 v, float s, out vec3 mid )
{
    vec3  c = floor( v ), a = vec3( 0.0 ), b = vec3( 9.0 );
    float da = 1e3, db = 1e3;
    for ( int i = 0; i < 27; ++i )
    {
        vec3  g = c + vec3( float( i % 3 ), float( ( i / 3 ) % 3 ), float( i / 9 ) ) - 1.0,
              q = g + 0.12 + 0.76 * hash33( g + s ) - v;
        float d = dot( q, q );
        if ( d < da )
        {
            db = da;
            b = a;
            da = d;
            a = q;
            mid = g;
        }
        else if ( d < db )
        {
            db = d;
            b = q;
        }
    }
    vec3 own = hash33( mid + s + 41.0 );
    mid = a + v;
    return vec4( dot( 0.5 * ( a + b ), normalize( b - a ) ), own );
}

/**  The piece of the photo on a plate: flat, seen from above the plate's middle.
 *
 * @param v     The direction on the ball. (in)
 * @param mid   The plate's middle. (in)
 * @param own   Three numbers of the plate's own. (in)
 * @param k     How much of the photo a unit of the ball takes. (in)
 * @param z     The size of a pixel on the ball, times the picture's height. (in)
 * @param slot  The photo. (in)
 * @param more  Mip levels coarser. (in)
 *
 * @return
 *   The colour.
 **/
vec3 onPlate( vec3 v, vec3 mid, vec3 own, float k, float z, float slot, float more )
{
    vec3 c = normalize( mid ), x = normalize( cross( c, vec3( 0.36, 0.48, 0.8 ) ) ), y = cross( c, x );
    vec2 q = rot2( 6.28 * own.x ) * vec2( dot( v, x ), dot( v, y ) );
    return photoOf( 0.2 + 0.6 * own.yz + k * q, max( log2( k * z * 1024.0 / resolution.y ) - 0.3, 0.0 ) + more, slot );
}

/**  What a world shows at a place, lit from everywhere.
 *
 * @param w     The world. (in)
 * @param v     The direction on it, along its own axes. (in)
 * @param z     The size of a pixel on the ball of radius 1, times the picture's height. (in)
 * @param more  Mip levels coarser. (in)
 * @param tilt  Returns how the place lies: the normal's turn towards a direction, for flat plates. (out)
 *
 * @return
 *   The colour.
 **/
vec3 skin( World w, vec3 v, float z, float more, out vec3 tilt )
{
    float n = 0.0, fine = log2( z * 1024.0 / resolution.y );
    vec3  mean = gMean[int( w.slot )], c;
    tilt = vec3( 0.0 );
    if ( w.kind == KIco || w.kind == KOcta || w.kind == KTetra || w.kind == KRosette )
    {
        float p = w.kind == KIco ? 5.0 : w.kind == KOcta ? 4.0
                                     : w.kind == KTetra  ? 3.0
                                                         : 6.0 + floor( 5.0 * fract( 5.7 * w.id ) );
        vec4  r = mirrorFaces( v, p, w.slot, w.id, z, n );
        c = photoOf( r.xy, max( log2( r.z * 1024.0 / resolution.y ) - 0.4, 0.0 ) + more, w.slot );
        return mirrorShade( mirrorShine( c, mean ), mean, mirrorLoss( n, 0.25 ) ) * mirrorOrder( n, 0.45 * bandP );
    }
    if ( w.kind == KMosaic || w.kind == KIce )
    {
        bool  ice = w.kind == KIce;
        float F = ice ? 2.3 : 5.0;
        vec3  mid, u = v;
        if ( ice )
            u += 0.10
                 * ( vec3( valueNoise3( 3.0 * v ), valueNoise3( 3.0 * v + 7.0 ), valueNoise3( 3.0 * v + 13.0 ) )
                     - 0.5 );
        vec4 k = cellOf( F * u + 9.0 * w.id, 7.0 + 31.0 * w.id, mid );
        vec3 at = mid - 9.0 * w.id;
        c = mirrorShine( onPlate( v, at, k.yzw, ice ? 0.36 : 0.62, z, w.slot, more ), mean );
        float e = k.x / F, soft = 0.9 * z / resolution.y;
        tilt = ( ice ? 0.16 : 0.42 ) * ( k.yzw - 0.5 );
        if ( ice )
        {
            vec3  hue = mean / max( max( mean.r, max( mean.g, mean.b ) ), 0.05 );
            float pale = valueNoise3( 5.0 * v + 3.0 ), line = abs( valueNoise3( 4.2 * u + 21.0 ) - 0.5 ),
                  line2 = abs( valueNoise3( vec3( 7.0, 3.0, 5.0 ) * u + 5.0 ) - 0.5 );
            c = mix( c, mix( vec3( luma( c ) ), hue, 0.35 ) * ( 0.55 + 0.75 * luma( c ) ) + 0.12, 0.30 + 0.25 * pale );
            float dark = max( smoothstep( 0.016 + soft, 0.004, line ), 0.7 * smoothstep( 0.014 + soft, 0.003, line2 ) );
            c *= mix( vec3( 1.0 ), 0.45 * hue * hue + 0.12, 0.75 * dark );
            return mix( photoOf( 0.5 + 0.35 * v.xy, 3.0 + more, 1.0 - w.slot ) * 0.8, c,
                        smoothstep( 0.010, 0.016 + soft, e ) );
        }
        float band = 31.0 * k.y;
        int   i = int( min( band, 30.0 ) );
        c *= ( 1.0 + 0.4 * k.z )
             * ( 1.0
                 + 0.9 * bandP * ( mix( audioSpectrumSlow[i], audioSpectrumSlow[i + 1], band - float( i ) ) - 0.35 ) );
        return c * mix( 0.16, 1.0, smoothstep( 0.004, 0.008 + soft, e ) );
    }
    if ( w.kind == KMarble )
    {
        vec3 q = v;
        for ( int i = 1; i < 6; ++i )
            q += ( 0.46 / float( i ) )
                 * sin( float( i ) * 1.9 * q.yzx + vec3( 1.3, 4.1, 2.2 ) * float( i ) + 0.02 * sceneTime + 6.0 * w.id );
        float s = 13.0 * length( q - vec3( 0.3, 0.2, -0.4 ) ), b = abs( fract( s / 6.2831853 ) - 0.5 ) * 2.0,
              thin = 0.012 + 6.0 * z / resolution.y;
        vec2  uv = 0.5 + 0.40 * v.xy + 0.10 * q.zx;
        float two = smoothstep( 0.55 - thin, 0.55 + thin, b );
        vec3 o = mirrorShine( photoOf( uv.yx, max( fine - 0.8, 0.0 ) + more, 1.0 - w.slot ), gMean[1 - int( w.slot )] );
        return mix( mirrorShine( photoOf( uv, max( fine - 0.8, 0.0 ) + more, w.slot ), mean ), o, two );
    }
    // the gas giant: its bands are drawn out by winds of their own speed, in two turns that take over from each other
    vec3  eye = normalize( vec3( 0.75, 0.35, -0.36 ) ), d = v - eye;
    float near = exp( -dot( d, d ) / 0.035 ), sum = 0.0;
    c = vec3( 0.0 );
    for ( int i = 0; i < 2; ++i )
    {
        float f = fract( sceneTime / 46.0 + 0.5 * float( i ) ), wt = 1.0 - abs( 2.0 * f - 1.0 ),
              an = 5.0 * near * ( 0.4 + f );
        vec3  q = eye * dot( eye, v ) + cos( an ) * ( v - eye * dot( eye, v ) ) + sin( an ) * cross( eye, v );
        float wind = 0.35 * sin( 11.0 * q.z + 2.0 ) + 0.22 * sin( 23.0 * q.z + 5.0 * w.id );
        q.xy = rot2( wind * ( f - 0.5 ) ) * q.xy;
        vec3  s = vec3( 2.2, 2.2, 13.0 );
        float a = valueNoise3( s * q + 5.0 ), b = valueNoise3( s * 2.3 * q + vec3( 1.7 * a, 0.0, 3.0 * a ) );
        float u = q.z + 0.050 * ( a - 0.5 ) + 0.036 * ( b - 0.5 ) * ( 1.0 + 2.0 * near );
        vec2 uv = vec2( 0.5 + 0.44 * sin( 2.6 * u + 6.28 * w.id ), 0.5 + 0.10 * q.x + 0.05 * q.y + 0.10 * ( b - 0.5 ) );
        c += wt * photoOf( uv, max( fine - 1.0, 1.6 ) + more, w.slot )
             * ( 0.72 + 0.34 * sin( 19.0 * u + 1.0 ) * sin( 7.0 * u ) + 0.35 * b );
        sum += wt;
    }
    return mirrorShine( c / sum, mean );
}

/**  How much of the sun a ball lets through to a place.
 *
 * @param x  The place. (in)
 * @param m  The ball's middle. (in)
 * @param r  Its radius. (in)
 *
 * @return
 *   0 in its shadow, 1 outside.
 **/
float pastBall( vec3 x, vec3 m, float r )
{
    vec3  d = m - x;
    float a = dot( d, gSun );
    if ( a <= 0.0 || r <= 0.0 )
        return 1.0;
    float soft = 0.012 + 0.035 * a, b = sqrt( max( dot( d, d ) - a * a, 0.0 ) );
    return smoothstep( r - soft, r + soft, b );
}

/**  The rings at a place of their plane.
 *
 * @param w     The world that carries them. (in)
 * @param r     The way from its middle, in its radii. (in)
 * @param foot  The size of a pixel there, in its radii. (in)
 *
 * @return
 *   rgb the colour, a how dense they are.
 **/
vec4 ringAt( World w, float r, float foot )
{
    float x = ( r - 1.28 ) / 0.57; // 0 the inner edge, 1 the outer one
    if ( x <= 0.0 || x >= 1.0 )
        return vec4( 0.0 );
    float a = 0.0, sum = 0.0, wt = 1.0, f = 9.0;
    for ( int i = 0; i < 4; ++i )
    { // coarse and fine rings, as fine as a pixel sees them
        float g = wt * ( 1.0 - smoothstep( 0.25, 0.7, f * foot / 0.57 ) );
        a += g * valueNoise2( vec2( f * x, 9.0 * w.id + float( i ) ) );
        sum += g;
        f *= 2.7;
        wt *= 0.85;
    }
    a = smoothstep( 0.22, 0.72, a / max( sum, 1e-3 ) ) * smoothstep( 0.0, 0.05, x ) * smoothstep( 1.0, 0.95, x );
    a *= 1.0 - 0.92 * smoothstep( 0.035, 0.022, abs( x - 0.66 ) );
    float b = 31.0 * x;
    int   k = int( min( b, 30.0 ) );
    vec3  c = mirrorShine(
        photoOf( vec2( 0.08 + 0.84 * x, 0.3 + 0.4 * w.id ), max( log2( foot * 1200.0 ), 2.0 ), w.slot ),
        gMean[int( w.slot )] );
    return vec4(
        c
            * ( 0.75
                + 1.3 * bandP
                      * clamp( mix( audioSpectrumSlow[k], audioSpectrumSlow[k + 1], b - float( k ) ), 0.0, 1.0 ) ),
        0.92 * a );
}

// ---- the picture ----

/**  Lays something behind what has been laid already.
 *
 * @param to  rgb the light so far, a what still shines through. (in,out)
 * @param c   The colour. (in)
 * @param a   How dense it is, 0..1. (in)
 **/
void behind( inout vec4 to, vec3 c, float a )
{
    to.rgb += to.a * a * c;
    to.a *= 1.0 - a;
}

/**  A world with its air: the day with the sun low at its border, the night with the lights of the photo.
 *
 * @param to    The picture so far (behind()). (in,out)
 * @param w     The world. (in)
 * @param o     Another ball that may stand before the sun. (in)
 * @param ring  1 if rings throw their shadow on it. (in)
 * @param ro    The eye. (in)
 * @param rd    The look. (in)
 **/
void drawWorld( inout vec4 to, World w, World o, float ring, vec3 ro, vec3 rd )
{
    vec3  oc = ro - w.mid;
    float b = -dot( oc, rd ), px = b / resolution.y, near = length( oc + b * rd ), R = w.size;
    if ( R < 1e-3 || b <= 0.0 || near > 1.35 * R )
        return;
    vec3 hue = mix(
        vec3( 0.42, 0.66, 1.0 ),
        gMean[int( w.slot )]
            / max( max( gMean[int( w.slot )].r, max( gMean[int( w.slot )].g, gMean[int( w.slot )].b ) ), 0.05 ),
        0.35 );
    float swell = 0.65 + 0.8 * clamp( audioSwell, 0.0, 1.0 ), air = w.air * mix( 0.5, 1.4, airP ) * swell;
    float cover = smoothstep( -0.7 * px, 0.7 * px, R - near );
    if ( cover > 0.0 )
    {
        float t = b - sqrt( max( R * R - near * near, 0.0 ) );
        vec3  x = ro + t * rd, n = ( x - w.mid ) / R, v = n * w.turn, tilt, t2;
        float up = max( -dot( n, rd ), 0.0 ), z = b / ( R * sqrt( max( up, 0.12 ) ) );
        vec3  c = skin( w, v, z, 0.0, tilt ), s = gSun * w.turn, side = s - dot( s, v ) * v;
        // the relief: the photo's light as heights, a little further towards the sun
        float step0 = 0.012, rise = luma( skin( w, normalize( v + step0 * side ), z, 1.0, t2 ) ) - luma( c );
        float sun = dot( n, gSun ),
              low = sun + dot( tilt, side )
                    - ( w.kind == KGas ? 0.25 : 0.9 ) * clamp( rise, -0.3, 0.3 ) * smoothstep( -0.1, 0.2, sun );
        float lit = max( low, 0.0 ) * smoothstep( -0.05, 0.12, sun ) * pastBall( x, o.mid, o.size );
        if ( ring > 0.5 )
        {
            float g = dot( gSun, w.turn[2] ), h = -dot( x - w.mid, w.turn[2] ) / g;
            if ( h > 0.0 )
                lit *= 1.0
                       - 0.8 * smoothstep( 0.04, 0.22, abs( g ) )
                             * ringAt( w, length( x + h * gSun - w.mid ) / R, 0.006 / max( abs( g ), 0.04 ) ).a;
        }
        vec3 hit = normalize(
            vec3( sin( 0.21 * sceneTime + 9.0 * w.id ), cos( 0.17 * sceneTime ), sin( 0.13 * sceneTime + 2.0 ) ) );
        float there = exp( -7.0 * ( 1.0 - dot( n, normalize( hit - 1.2 * rd ) ) ) );
        vec3  day = c * ( 1.25 * lit * vec3( 1.0, 0.965, 0.91 ) + 0.035 )
                    * ( 1.0 + 0.55 * clamp( audioKick, 0.0, 1.0 ) * there );
        vec3  h0 = normalize( gSun - rd );
        float gloss = ( w.kind == KIce      ? 0.5
                        : w.kind == KMosaic ? 0.45
                                            : 0.12 )
                      * pow( max( dot( normalize( n + w.turn * ( tilt * 0.6 ) ), h0 ), 0.0 ),
                             w.kind == KIce ? 40.0 : 60.0 )
                      * smoothstep( 0.0, 0.2, lit );
        float bright = luma( c );
        vec3  night = c * smoothstep( 0.42, 0.85, bright ) * ( 0.55 + 0.45 * clamp( audioSnare, 0.0, 1.0 ) )
                      * smoothstep( 0.10, -0.16, sun );
        vec3  rim = hue * air * pow( 1.0 - up, 3.2 ) * smoothstep( -0.25, 0.45, sun );
        behind( to, day + gloss * vec3( 1.0, 0.97, 0.92 ) + night + 0.75 * rim, cover );
    }
    if ( air > 0.0 && cover < 1.0 )
    { // the air beyond the limb
        vec3  n = ( oc + b * rd ) / near;
        float h = max( near / R - 1.0, 0.0 ), day = smoothstep( -0.35, 0.5, dot( n, gSun ) );
        to.rgb += to.a * hue * air * day * ( 0.85 * exp( -h / 0.018 ) + 0.22 * exp( -h / 0.075 ) )
                  * ( 1.0 - smoothstep( 0.2, 0.34, h ) );
    }
}

/**  The rings where a look meets their plane.
 *
 * @param to  The picture so far (behind()). (in,out)
 * @param w   The world that carries them. (in)
 * @param t   The way to their plane. (in)
 * @param ro  The eye. (in)
 * @param rd  The look. (in)
 **/
void drawRing( inout vec4 to, World w, float t, vec3 ro, vec3 rd )
{
    if ( t <= 0.0 )
        return;
    vec3  x = ro + t * rd;
    float slant = abs( dot( rd, w.turn[2] ) ), foot = t / ( resolution.y * w.size * max( slant, 0.03 ) );
    vec4  c = ringAt( w, length( x - w.mid ) / w.size, foot );
    if ( c.a <= 0.0 )
        return;
    float sun = abs( dot( gSun, w.turn[2] ) ),
          through = dot( gSun, w.turn[2] ) * dot( rd, w.turn[2] ) > 0.0 ? 0.55 : 1.0; // seen from the dark side
    float lit = ( 0.45 + 0.75 * sun ) * through * pastBall( x, w.mid, w.size ) + 0.03;
    behind( to, c.rgb * lit, c.a * smoothstep( 0.05, 0.3, t ) );
}

/**  The sky: stars, and clouds of gas in the photos' broad colours.
 *
 * @param rd  The look. (in)
 *
 * @return
 *   The light.
 **/
vec3 sky( vec3 rd )
{
    vec3 col = vec3( 0.0 );
    for ( int i = 0; i < 3; ++i )
    { // round points anywhere in their cubes, one in some of them
        float F = i == 0 ? 9.0 : i == 1 ? 21.0
                                        : 43.0,
              px = F / resolution.y;
        vec3 g = floor( rd * F + 3.7 ), h = hash33( g + 71.0 * float( i ) ), e = hash33( g + 23.0 + 71.0 * float( i ) ),
             q = g - 3.7 + 0.14 + 0.72 * h;
        float l = length( q ), d = length( q / l - rd ) * F,
              r = max( 0.8 * px, F * 0.0009 ) * ( 0.75 + 0.9 * e.y * e.y );
        float on = step( abs( l - F ), 0.14 ) * step( e.x, i == 2 ? 0.40 : 0.62 ) * ( i == 2 ? 0.45 : 1.0 );
        vec3  tint = imgLod( h.xy, 6.0 );
        col += on * mix( vec3( 1.0 ), tint / max( luma( tint ), 0.08 ), 0.35 ) * ( 0.2 + 1.1 * e.z * e.z )
               * exp( -d * d / ( r * r ) );
    }
    vec3  w = 1.7 * rd + 4.0 * seedP;
    float a = valueNoise3( w ), b = valueNoise3( 2.1 * w + 1.6 * a ), c = valueNoise3( 4.3 * w + 1.3 * b ),
          e = valueNoise3( 9.0 * w + b );
    float gas = smoothstep( 0.36, 0.86,
                            0.42 * a + 0.30 * b + 0.18 * c + 0.10 * e
                                + 0.20 * exp( -12.0 * ( rd.y + 0.35 * rd.x ) * ( rd.y + 0.35 * rd.x ) ) );
    vec3  one = mirrorShine( imgLod( 0.5 + 0.35 * rd.xy, 8.0 ), gMean[0] ),
          two = mirrorShine( imgB( 0.5 + 0.35 * rd.zy, 8.0 ), gMean[1] );
    one = max( mix( vec3( luma( one ) ), one, 1.7 ), 0.0 );
    two = max( mix( vec3( luma( two ) ), two, 1.7 ), 0.0 );
    return col * ( 1.0 - 0.5 * gas ) + gas * ( 0.14 + 0.62 * c * c ) * mix( one, two, smoothstep( 0.35, 0.65, b ) );
}

/** The scene. */
void main()
{
    vec2 p = screenP();
    readPhotos();
    float way = 0.095 * mix( 0.75, 1.3, paceP ) * sceneTime + 60.0 * seedP, gone = way / Gap - Gone,
          first = floor( gone );
    float az = 0.75 + 0.10 * sin( 0.037 * sceneTime + 6.0 * seedP ), pitch = 0.05 * sin( 0.029 * sceneTime + 2.0 );
    vec3  ro = vec3( 0.0, 0.0, way ), ww = normalize( vec3( sin( az ), pitch, cos( az ) ) ),
          uu = normalize( cross( vec3( 0.0, 1.0, 0.0 ), ww ) ), vv = cross( ww, uu );
    vec2  q = rot2( 0.20 * sin( 0.023 * sceneTime + 9.0 * seedP ) ) * p;
    vec3  rd = normalize( q.x * uu + q.y * vv + ww );
    gSun = normalize( vec3( -0.72, 0.42, mix( 0.80, -0.30, sunP ) ) );
    vec4 to = vec4( 0.0, 0.0, 0.0, 1.0 );
    for ( int i = 0; i < Seen; ++i )
    { // from near to far
        float k = first + float( i ), ring;
        World moon, w = worldAt( k, smoothstep( 0.0, 1.0, gone - k + float( Seen ) - 1.0 ), ring, moon );
        float t = dot( w.mid - ro, w.turn[2] ) / dot( rd, w.turn[2] ), mid = dot( w.mid - ro, rd );
        bool  before = dot( moon.mid - w.mid, rd ) < 0.0;
        World none = moon;
        none.size = 0.0;
        if ( before )
            drawWorld( to, moon, w, 0.0, ro, rd );
        if ( ring > 0.5 && t < mid )
            drawRing( to, w, t, ro, rd );
        drawWorld( to, w, moon, ring, ro, rd );
        if ( ring > 0.5 && t >= mid )
            drawRing( to, w, t, ro, rd );
        if ( !before )
            drawWorld( to, moon, w, 0.0, ro, rd );
        if ( to.a < 0.004 )
            break;
    }
    vec3 col = to.rgb;
    if ( to.a > 0.004 )
        col += to.a * sky( rd );
    finish( voiceRoles( col, p ) );
}
