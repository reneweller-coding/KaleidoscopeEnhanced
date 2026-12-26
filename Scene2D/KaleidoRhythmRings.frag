#version 330 core
/*****************************************************************************\
 *                              KaleidoRhythmRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO RHYTHM RINGS: the bar as a mandala.
 *
 *  From the middle to the rim run the sixteen steps of a bar, ring after ring, and in every petal stand four rows
 *  of glass: the kick on one mirror, the snare on the other, the hi-hat and everything else between them.  Each gem
 *  grows with what its drum plays on its step, bar for bar, so after a few bars the groove itself stands in the
 *  picture as a star, and when the drummer changes the figure the star changes with it.  A ring of light runs
 *  outwards once in a bar and lights the gems as their step comes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioKick, audioSnare, audioHat, audioOnset -> the size of the gems, remembered over the bars
 *    audioBarPhase -> the ring of light, which runs from the middle to the rim
 *    audioPhase    -> the photo behind the gems turns (integrated)
 *    the drums, the bands -> the form of what lies in the chamber: it swells, twists and frets (mirrorPlay())
 *
 *  Knobs: petalsP (three to six petals), pieceP (how much of the photo a gem holds), sizeP (the gems' size),
 *  groundP (the light behind them), wireP (the wires between them), hueP.  Distinct from EuclideanRhythmMandala
 *  (computed rhythms) and AccentProfileRing (one bar round a circle).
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
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioOnset;            ///< Onset envelope (any instrument), 0..1.
uniform float audioBarPhase;         ///< Position within the current bar, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float petalsP; ///< Petals knob: three to six petals, 0..1.
uniform float pieceP;  ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float groundP; ///< Ground knob: the light behind them, 0..1.
uniform float wireP;   ///< Wire knob: the wires between them, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 17 4 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/** How far apart two steps stand, in the logarithm of the radius. */
const float StepWay = 0.178;
/** Where the first step stands. */
const float First = 0.062;

/**  The state pass: how strongly each drum plays on each step of the bar, a running average over the bars.
 *
 * @return
 *   x the strength; in the seventeenth column the largest of the row, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    float old = stateFrame < 0.5 ? 0.0 : texelFetch( texState, c, 0 ).x;
    if ( c.x == 16 )
    {
        float top = 0.0;
        for ( int i = 0; i < 16; ++i )
            top = max( top, texelFetch( texState, ivec2( i, c.y ), 0 ).x );
        return vec4( stateFrame < 0.5 ? 0.0 : mix( old, top, 0.05 ), 0.0, 0.0, 1.0 );
    }
    float drums = max( audioKick, max( audioSnare, audioHat ) );
    float now = c.y == 0   ? pow( clamp( audioKick, 0.0, 1.0 ), 3.0 )
                : c.y == 1 ? pow( clamp( audioHat, 0.0, 1.0 ), 3.0 )
                : c.y == 2 ? clamp( audioOnset * ( 1.2 - drums ), 0.0, 1.0 )
                           : pow( clamp( audioSnare, 0.0, 1.0 ), 3.0 );
    float w = float( c.x ) == floor( audioBarPhase * 16.0 ) ? 0.11 : 0.0;
    return vec4( old + ( now - old ) * w, 0.0, 0.0, 1.0 );
}

/**  The outline of a gem.
 *
 * @param q     The place from its middle, in its radius. (in)
 * @param kind  0 a flower, 1 a lozenge, 2 a leaf, 3 a star of four rays. (in)
 *
 * @return
 *   The distance to its border in its radius, below 0 inside.
 **/
float gemShape( vec2 q, int kind )
{
    vec2 a = abs( q );
    if ( kind == 0 )
        return length( q ) - 0.90 - 0.10 * cos( 8.0 * atan( q.y, q.x ) );
    if ( kind == 1 )
        return ( a.x + 1.25 * a.y - 1.0 ) * 0.62;
    if ( kind == 2 )
        return length( vec2( a.x * 0.85, a.y + 0.75 ) ) - 1.18;
    return length( a ) - mix( 1.12, 0.60, pow( abs( sin( 2.0 * atan( q.y, q.x ) ) ), 0.7 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = rot2( 0.008 * sceneTime ) * screenP();
    float n = 3.0 + floor( min( petalsP, 0.999 ) * 4.0 ), wedge = 3.14159265 / n,
          corner = 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) );
    vec4  r = mirrorWedge( mirrorRay( p ), n );
    vec3  axis = corner * vec3( 0.5, 0.2, 0.56 ), mean = mirrorMean();
    float far = max( length( r.xy ), 1e-4 ), z = log( far / First ), ang = atan( r.y, r.x ), at = z / StepWay,
          px = 1.0 / ( resolution.y * far );
    vec2  wander = mirrorWay( 0.0 );
    float turn = 0.02 * sceneTime + 0.30 * audioPhase, head = 16.0 * audioBarPhase;
    float ends = smoothstep( 0.0, 1.0, head ) * smoothstep( 16.0, 14.8, head ),
          ring = ends * exp( -0.55 * ( at - head ) * ( at - head ) );
    vec4  u = mirrorChamber( r, axis, mirrorPiece( axis.z, 0.55 ), turn, wander );
    vec3  col = mirrorShine( mirrorPhoto( vec4( u.xy, max( u.z, 0.045 ), u.w ), mean ), mean )
                * mix( 0.14, 0.34, groundP ) * ( 0.75 + 1.1 * ring );
    // the wires: a thin circle for every beat, and one along each row
    float line = 1e3, row = clamp( floor( 3.0 * ang / wedge + 0.5 ), 0.0, 3.0 ), beat = 4.0 * floor( at / 4.0 + 0.5 );
    line = min( abs( at - beat ) * StepWay, abs( ang - row * wedge / 3.0 ) );
    float wire = smoothstep( 0.004 + px, 0.004, line ) * step( -0.5, at ) * mix( 0.15, 0.9, wireP );
    vec3  warm = mirrorShine( mirrorTap( vec2( 0.5 ), 7.0 ), mean ),
          metal = mix( vec3( 1.0 ), warm / max( max( warm.r, max( warm.g, warm.b ) ), 0.05 ), 0.6 );
    col = mix( col, metal * ( 0.30 + 0.9 * ring ), wire );
    // the gems of the four rows, one step to each side
    float best = 1e3, lit = 0.0, size = 0.0;
    vec2  q = vec2( 0.0 ), seed = vec2( 0.0 );
    for ( int k = 0; k < 4; ++k )
    {
        float top = max( texelFetch( texState, ivec2( 16, k ), 0 ).x, 0.03 );
        for ( int i = -1; i <= 1; ++i )
        {
            float j = floor( at + 0.5 ) + float( i );
            if ( j < 0.0 || j > 15.0 )
                continue;
            float s = clamp( texelFetch( texState, ivec2( int( j ), k ), 0 ).x / top, 0.0, 1.0 );
            float g = mix( 0.022, min( 0.40 * wedge, 1.0 ) * ( k == 0 ? 0.62 : k == 3 ? 0.68
                                                                                      : 0.46 ),
                           s * mix( 0.75, 1.0, sizeP ) );
            vec2  d = vec2( z - j * StepWay, ang - float( k ) * wedge / 3.0 ) / g;
            float e = gemShape( d, k ) * g;
            if ( e < best )
            {
                best = e;
                lit = s * ( 0.45 + 1.0 * ends * exp( -0.9 * ( j - head ) * ( j - head ) ) );
                size = g;
                q = d;
                seed = vec2( j, float( k ) );
            }
        }
    }
    col *= 1.0 - 0.60 * exp( -max( best, 0.0 ) / 0.020 );
    float on = smoothstep( px, -px, best );
    if ( on > 0.0 )
    {
        vec2  h = vec2( hash21( seed + 3.1 ), hash21( seed + 7.7 ) );
        float k = mirrorPiece( 0.12, mix( 0.2, 0.8, pieceP ) );
        vec4  v = mirrorChamber( vec4( q * size * far, r.z, r.w ), vec3( 0.0, 0.0, 0.17 * far ), k,
                                 6.2831853 * h.x + turn, mirrorWay( h.x ) );
        vec3  c = mirrorShine( mirrorPhoto( v, mean ), mean ), own = c / max( max( c.r, max( c.g, c.b ) ), 0.06 );
        c = c * ( 0.55 + 0.95 * lit ) + metal * ( 0.05 + 0.16 * lit );
        c *= 0.80 + 0.55 * smoothstep( -0.010, 0.0, best + 0.007 ) - 0.7 * smoothstep( -0.0035, 0.0, best ); // the
                                                                                                             // ground
                                                                                                             // edge and
                                                                                                             // its
                                                                                                             // setting
        float gleam = exp( -dot( q + vec2( 0.35, 0.30 ), q + vec2( 0.35, 0.30 ) ) / 0.05 );
        c += ( 0.10 + 0.35 * lit ) * gleam * mix( own, vec3( 1.0 ), 0.6 );
        col = mix( col, c, on );
        col += own * lit * 0.10;
    }
    // the boss in the middle, a dome of the same metal: the bar begins there
    float dome = far / ( 0.80 * First ), start = exp( -1.2 * head ) + exp( -1.2 * ( 16.0 - head ) );
    vec3  boss = metal * ( 0.16 + 0.55 * max( 1.0 - dome * dome, 0.0 ) + 0.5 * start )
                 * ( 0.8 + 0.2 * cos( 2.0 * n * ang + 9.0 * dome ) );
    col = mix( boss, col, smoothstep( 1.0 - px, 1.0 + px, dome ) );
    finish( col );
}
