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
 *    voiceP        -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                     stereo, build-up and bar phase each light a part of the chamber; 0 = none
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

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.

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
    vec2  wander = vec2( 0.0181, 0.0149 ) * sceneTime + 6.28 * vec2( pieceP, sizeP );
    float turn = 0.02 * sceneTime + 0.15 * audioPhase, head = 16.0 * audioBarPhase;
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
                                 6.2831853 * h.x + turn, wander + 40.0 * h );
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
    finish( mirrorVoices( col, r, axis, axis.z ) );
}
