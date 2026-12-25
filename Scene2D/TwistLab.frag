#version 330 core
/*****************************************************************************\
 *                              TwistLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWIST LAB: the photo as a twisty puzzle.
 *
 *  A chain here is no formula but a sequence of moves, one after the other in time: every move takes a part of the
 *  plane -- discs on a honeycomb or a square lattice, strips, rings, square tiles, hexagons, two overlapping
 *  wheels, one side of a fault line -- and turns or slides it by a fraction of a full turn, rigidly, and the next
 *  move cuts through what the last one left.  Nothing is ever stretched, squeezed or folded: every shard shows the
 *  photo at its own scale, only cut, turned and slid (a word in a group of piecewise isometries, where the other
 *  chain labs compose maps that bend the plane).  The newest move turns whole discs in plain sight; at the same
 *  time the oldest one still in force unwinds deep inside the mosaic, so the word is always the same number of
 *  moves long, never starts over and never jumps.  The second stage writes the word (two moves in turn, the
 *  commutator a b A B that leaves only small islands displaced, three moves, random moves, a word that goes and
 *  comes back, moves of one to three steps) and its length (two to nine moves), the third how a move is carried out
 *  (one at a time, in canon, as a wave from cell to cell, never quite at rest) and what the shards show (the photo,
 *  the photo lit by each shard's own tilt, or here and there the second photo), the fourth the room the puzzle
 *  stands in (labRoom(): open, near by, a ground, a shaft, balls, drums, cloth, panels, sheets, two kinds of
 *  mirrors).  A look is an act: it breaks out of the whole photo or comes in along an edge, and gives way to the
 *  next one the same way (labActs()).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the word goes on: the music's own advance makes the next move (integrated)
 *    audioSwell      -> how deep the shadow lies along the edge of a part that is turning
 *    audioSectionId/Age -> a new section re-rolls every stage (another puzzle, another word)
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *    phase
 *                       each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (the walk's seed), cellP (the size of the parts), turnP (how far a move turns), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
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

uniform float     seedP;      ///< Seed knob: the walk's seed, 0..1.
uniform float     cellP;      ///< Cell size knob, 0..1.
uniform float     turnP;      ///< Turn knob: how far a move turns, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.
// @depth
uniform vec2 photoDepthAmt; ///< 1 where the photo in tex0 (x) / tex1 (y) carries a depth map in its alpha channel, else
                            ///< 0.
uniform vec2 photoDepthWin; ///< Window depth of the photo's near end (x, depth 1) and far end (y, depth 0), from the
                            ///< host.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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


// ---- the photo's depth ----
/**  The photos' depth at a point and mip level: the alpha channel of tex0 and tex1 (the app's photo loader puts the
 * depth map there), each weighted with the cross-fade and with whether its photo has a map at all.
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param lod  The mip level: the colour's, so depth and colour share one footprint. (in)
 *
 * @return
 *   The depth, 0 far .. 1 near; 0 where neither photo has a map.
 **/
float photoDepthLod( vec2 uv, float lod )
{
    return interpolation * photoDepthAmt.x * photoTap( tex0, texEndless0, endlessAmt.x, uv, lod ).a
           + ( 1.0 - interpolation ) * photoDepthAmt.y * photoTap( tex1, texEndless1, endlessAmt.y, uv, lod ).a;
}

/**  Writes the pixel's depth for whatever reads the scene's depth (the depth effects, the 2.5D parallax, the stereo):
 * the photo's depth on the window depths the host hands over (photoDepthWin, x for 1 = near, y for 0 = far; linear
 * in window depth is linear in inverse distance, as the maps are).
 *
 * @param d  The photo's depth there, 0 far .. 1 near (photoDepthLod()). (in)
 *
 * The far plane where neither photo has a map, as a scene without depth leaves it.  Call it on every path: a shader
 * that writes gl_FragDepth anywhere owns it everywhere.
 **/
void photoDepthOut( float d )
{
    float w = interpolation * photoDepthAmt.x + ( 1.0 - interpolation ) * photoDepthAmt.y;
    gl_FragDepth = w > 0.0 ? mix( photoDepthWin.y, photoDepthWin.x, clamp( d, 0.0, 1.0 ) ) : 1.0;
}


// ---- the lab's vocabulary ----
/** Test pin of slot 0: 1 + the class to hold it on (0: the walk decides). */
uniform float labPinA;
/** Test pin of slot 1. */
uniform float labPinB;
/** Test pin of slot 2. */
uniform float labPinC;
/** Test pin of slot 3. */
uniform float labPinD;
/** Test pin of the variants: 1 + the variant 0..99 for every slot, or 1000 * (1 + the slot) + 1 + the variant for that
 * slot alone (the others at variant 0); 0: the walk decides. */
uniform float labPinV;
/** The classes of the four slots, for each of the (up to four) looks in the picture. */
ivec4 gLabK[4];
/** The weights of those looks. */
float gLabW[4];
/** The variants (0..99) of the four slots' classes, for each of those looks: a class is a family of
 * looks, the variant sets its constants (lv(), lk()); variant 0 is the lab's original look. */
ivec4 gLabV[4];

/**  A constant of a lab's look, set by a slot's variant inside a range.
 *
 * @param vi  The slot's variant, 0..99. (in)
 * @param j   The stream: another number for every constant of a look. (in)
 * @param lo  The lower end. (in)
 * @param hi  The upper end; variant 0 gives the middle. (in)
 *
 * @return
 *   The constant.
 **/
float lv( int vi, float j, float lo, float hi )
{
    return vi == 0 ? 0.5 * ( lo + hi )
                   : mix( lo, hi, fract( sin( float( vi ) * 12.9898 + j * 78.233 + 3.7 ) * 43758.5453 ) );
}

/**  A choice of a lab's look, set by a slot's variant.
 *
 * @param vi  The slot's variant, 0..99. (in)
 * @param j   The stream. (in)
 * @param n   The number of choices. (in)
 *
 * @return
 *   0 .. n-1; 0 (the original choice) for variant 0.
 **/
int lk( int vi, float j, int n )
{
    return vi == 0
               ? 0
               : min( int( fract( sin( float( vi ) * 37.719 + j * 51.37 + 1.9 ) * 43758.5453 ) * float( n ) ), n - 1 );
}

/**  A variant of a slot in an epoch: a hash of the slot, the epoch and the walk's seed.
 *
 * @param s     The slot, 0..3. (in)
 * @param e     The epoch (a whole number). (in)
 * @param seed  The walk's seed. (in)
 *
 * @return
 *   The variant, 0..99.
 **/
int labVar( int s, float e, float seed )
{
    return int( min( floor( hash21( vec2( e * 2.9 + seed * 1.3 + 11.0, float( s ) * 7.7 + 3.1 ) ) * 100.0 ), 99.0 ) );
}

/** The kinds of room a look can stand in (labRoom()): the fourth slot of a lab that plays in acts. */
const int LabRooms = 11;
/** How far each of the looks has left the whole photo: 0 the photo as it is .. 1 the look (labActs()). */
float gLabAm[4];
/** Each look's own travel through its room, counted from its act: about -2.3 .. 1.8 (labActs()).
 *  Bounded: a lab turns its plane about points near the middle, and a travel that only grows is a lever that only grows
 * -- the shaft's walls went three times as fast after 25 seconds (TwistLab, BranchLab, 23.12.2026). */
float gLabT[4];
/** The lab's clock as the app runs it (Source/LabActs.h): x the act, y how far into it 0..1, z 1 where there is an app
 * that runs it (the editor's preview has none: labActs() counts by itself), w 1 for a tiny picture out of sight that
 * shows the first look alone. */
uniform vec4 labClock;
/** Where the looks come from: x the section before, y the one now, z how far the looks of the one now have come over
 * the others, 0..1.  A look that shows nothing with a photo gives way like a section: x and y need not be the music's.
 */
uniform vec3 labSection;
/** The roll of each look: the act of the section before, its next act, the act of the one now, its next one.  0: the
 * look as its act and section roll it; else another one, since that one showed nothing with the photos on screen. */
uniform vec4 labRolls;
/** One photo on its way through several labs (Source/LabJourney.h): x how far this lab has gone back to the whole
 * photo, 0 its looks .. 1 the photo alone; y the turn and zw the way of the whole photo on the screen, the same in
 * every lab then. */
uniform vec4 labRest;
/** Each look's act (labActs()). */
int gLabAct[4];
/** The seed each look's classes, variants and room are rolled from (labActs()). */
float gLabSeed[4];
/** The travel of the look that is being drawn: main() sets it before it asks for a look (labRoom() reads it). */
float gLabGo = 0.0;
/** The way a room travels over its plane, one long (labRoom() sets it; 0: a room that stays near the middle by itself).
 */
vec2 gLabWay = vec2( 0.0 );
/** Where the piece of the plane begins that the wall, drum, panel, ball or sheet at this place shows (labRoom()). */
vec2 gLabPiece = vec2( 0.0 );
/** The turn that sets the photo upright again in the room, but for a lean (labRoom() sets it, labUpright() turns by
 * it). */
float gLabUp = 0.0;
/** The shadow that a coming look's edge throws on the look below it (1: none). */
float gLabShade = 1.0;
/** The room of each look, for a lab whose four slots are all its own: x the kind, y the variant (labActs() with rooms).
 */
ivec2 gLabRoom[4];
/** The mip levels that the room of the look being drawn adds to every lookup of the photo (labStand(), labImg()). */
float gLabLod = 0.0;
/** Sets of rooms, a bit for each kind of labRoom(): the nine without mirrors.  The labs that choose from a set were
 *  hardly ever kaleidoscopes before they had rooms (seventeen of twenty in 0 to 8 % of the stills, 23.12.2026), so no
 * room makes them one. */
const int LabRoomsPlain = 2047 - 256 - 512;
/** The rooms in which nothing gets much smaller, for a lab that draws fine lines or dots of its own: the planes, cloth,
 *  panels, sheets. */
const int LabRoomsNear = 1 + 2 + 64 + 128 + 1024;

/**  A number of a variant, evenly spread.
 *
 * @param vi  The variant, 0..99. (in)
 * @param j   The stream: another number for every constant. (in)
 *
 * @return
 *   0..1.
 **/
float labRnd( int vi, float j )
{
    return hash21( vec2( float( vi ) * 0.731 + 3.1, j * 1.37 + 0.7 ) );
}

/**  Where a place on the screen lies in the photo that one lab hands to the next: where the chain labs' whole photo
 * has it (Engine/ChainPass/Rest.frag), to the pixel.
 *
 * @param p  The centred place on the screen (screenP()). (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 labPhotoPlace( vec2 p )
{
    return 0.5 + 0.9 * ( rot2( labRest.y ) * p ) * vec2( resolution.y / resolution.x, 1.0 ) + labRest.zw;
}

/**  Where a place on the screen lies in the photo when the whole photo is shown.
 *
 * @param p  The centred place on the screen (screenP()). (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 labWhole( vec2 p )
{
    vec2 uv = 0.5 + 0.92 * p * vec2( resolution.y / resolution.x, 1.0 );
    return labRest.x > 0.0 ? mix( uv, labPhotoPlace( p ), labRest.x ) : uv;
}

/**  When a place comes under the coming look: 0 first .. 1 last, by one of eight masks, each continuous.
 *
 * @param q  The mask's number: it rolls the mask and its constants. (in)
 * @param p  The place on the screen. (in)
 *
 * @return
 *   0..1.
 **/
float labField( float q, vec2 p )
{
    vec4  h = vec4( hash21( vec2( q, 1.7 ) ), hash21( vec2( q, 5.3 ) ), hash21( vec2( q, 9.1 ) ),
                    hash21( vec2( q, 13.9 ) ) );
    int   k = int( min( floor( hash21( vec2( q, 21.1 ) ) * 8.0 ), 7.0 ) );
    float asp = resolution.x / resolution.y, an = 6.2831853 * h.x, T = 0.02 * sceneTime;
    vec2  dir = vec2( cos( an ), sin( an ) ), nor = vec2( -dir.y, dir.x ), at = ( h.yz - 0.5 ) * vec2( 0.8 * asp, 0.7 );
    float wide = 0.5 * ( abs( dir.x ) * asp + abs( dir.y ) ); // from the middle to the picture's edge along dir
    if ( k == 0 )
        return clamp( length( p - at ) / length( abs( at ) + 0.5 * vec2( asp, 1.0 ) ), 0.0, 1.0 ); // a growing disc
    if ( k == 1 )
        return clamp( 0.5 + 0.5 * ( dot( p, dir ) + 0.06 * sin( 9.0 * dot( p, nor ) + 5.0 * T ) ) / ( wide + 0.06 ),
                      0.0, 1.0 ); // a waving front
    if ( k == 2 )                 // slats, each opening from its middle
        return 0.72 * abs( fract( 0.5 * floor( mix( 4.0, 9.0, h.w ) ) * dot( p, dir ) / wide + h.y ) * 2.0 - 1.0 )
               + 0.28 * clamp( 0.5 + 0.5 * dot( p, nor ) / ( 0.5 * ( abs( nor.x ) * asp + abs( nor.y ) ) ), 0.0, 1.0 );
    if ( k == 3 )
    { // the arms of a spiral
        vec2  z = p - 0.6 * at;
        float r = length( z ), arms = floor( mix( 1.0, 3.99, h.w ) );
        float s = abs(
            fract( arms * atan( z.y, z.x ) / 6.2831853 + ( h.y < 0.5 ? 1.0 : -1.0 ) * ( 2.0 * log( r + 0.12 ) - T ) )
                * 2.0
            - 1.0 );
        return clamp( 0.8 * s + 0.2 * r / asp, 0.0, 1.0 );
    }
    if ( k == 4 )
        return clamp( abs( dot( p, dir ) + 0.3 * at.x ) / ( wide + 0.3 * abs( at.x ) ), 0.0, 1.0 ); // a band
    if ( k == 5 )
    { // drops growing from many places, one after another
        float n = mix( 1.8, 3.6, h.w ), best = 9.0;
        vec2  z = p * n + 40.0 * h.yz, c0 = floor( z );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 c = c0 + vec2( float( i ), float( j ) ), r = hash22( c * 1.31 + 60.0 * h.x );
                best = min( best, 0.6 * r.x + length( z - c - 0.5 - 0.5 * ( r - 0.5 ) ) );
            }
        return clamp( ( best - 0.05 ) / 0.95, 0.0, 1.0 );
    }
    float cloud = smoothstep( 0.12, 0.88,
                              0.7 * valueNoise2( p * mix( 1.6, 3.0, h.y ) + 40.0 * h.z + T )
                                  + 0.3 * valueNoise2( p * 6.0 + 40.0 * h.w - T ) );
    if ( k == 6 )
        return clamp( 0.7 * ( 1.0 - smoothstep( 0.08, 0.7, luma( imgLod( labWhole( p ), 5.0 ) ) ) ) + 0.3 * cloud, 0.0,
                      1.0 ); // the photo's light parts first
    return cloud;            // drifting clouds
}

/**  How much of the coming look a place shows; its edge also throws the shadow gLabShade.
 *
 * @param q  The mask's number (labField()). (in)
 * @param g  How far the look has come, 0..1. (in)
 * @param p  The place on the screen. (in)
 *
 * @return
 *   0..1.
 **/
float labEdge( float q, float g, vec2 p )
{
    if ( g <= 0.0 )
        return 0.0;
    if ( g >= 1.0 )
        return 1.0;
    bool  soft = hash21( vec2( q, 31.7 ) ) < 0.35;
    float ed = soft ? 0.2 : 0.02, d = g * ( 1.0 + ed ) - labField( q, p ), w = smoothstep( 0.0, ed, d );
    if ( !soft )
        gLabShade *= 1.0 - 0.5 * smoothstep( -0.07, 0.0, d ) * ( 1.0 - w ) * smoothstep( 0.0, 0.12, g );
    return w;
}

/**  The class a slot has in an act: the classes in a stride of the section's own, so none returns before all were
 * shown.
 *
 * @param s   The slot, 0..3. (in)
 * @param e   The act. (in)
 * @param sd  The seed of the section. (in)
 * @param n   The number of classes in the slot. (in)
 *
 * @return
 *   The class, 0..n-1.
 **/
int labTurn( int s, int e, float sd, int n )
{
    if ( n <= 1 )
        return 0;
    int h = int( floor( hash21( vec2( sd + 0.37, float( s ) * 7.13 + 1.9 ) ) * 997.0 ) );
    int st = 2 * int( floor( hash21( vec2( sd + 5.1, float( s ) * 3.77 + 8.3 ) ) * 0.5 * float( n ) ) ) + 1; // no
                                                                                                             // common
                                                                                                             // divisor
                                                                                                             // with n
    if ( st >= n || ( n - 3 * ( n / 3 ) == 0 && st - 3 * ( st / 3 ) == 0 )
         || ( n - 5 * ( n / 5 ) == 0 && st - 5 * ( st / 5 ) == 0 ) )
        st = 1;
    int i = h + e * st;
    return i - n * ( i / n );
}

/**  How an act gives way to the next one, a number that is the same whenever it is asked for.
 *
 * @param e   The act. (in)
 * @param sd  The seed of the section. (in)
 *
 * @return
 *   0..1: below LabThrough through the whole photo, below LabTwo with both looks side by side for a while, else at
 *   once.
 **/
float labHow( int e, float sd )
{
    return hash21( vec2( float( e ) * 3.17 + sd, 17.3 ) );
}
/** The share of the changes that go through the whole photo. */
const float LabThrough = 0.34;
/** The share up to which the two looks stand side by side for a while. */
const float LabTwo = 0.66;

/**  The lab in acts: which looks are in the picture at a place, into gLabK, gLabV (classes, variants), gLabW (their
 * weight at this place) and gLabAm (how far each has left the whole photo).
 *
 * @param seed  The walk's seed, rolled once per activation. (in)
 * @param n     The number of classes of each slot (1: the slot is not used). (in)
 * @param p     The place on the screen (screenP()). (in)
 *
 * An act is a look of its own -- all four slots are new -- and lasts about 26 seconds with music, 48 in silence.  The
 * next one never fades in all over the picture: it comes along an edge (labField()), in a third of the changes the edge
 * stops half way and the two looks share the picture for ten seconds, and in another third the look runs together into
 * the whole photo, and the next one breaks out of it.  A new section of the music brings another look along an edge of
 * its own within 4.5 seconds.  The labPin knobs hold a slot on a class (1 + class), for tests.
 *
 * The app looks at every act before it comes, tiny and out of sight, and rolls it again (labRolls) where it shows
 * nothing with the photos of the moment: a long exposure of a finely grained photo is one even grey (24.12.2026).
 **/
void labActs( float seed, ivec4 n, vec2 p )
{
    float run = 0.45 * sceneAdvance + sceneTime / 48.0 + 0.1 + 0.25 * hash11( seed + 0.7 );
    bool  app = labClock.z > 0.5;
    int   e = app ? int( floor( labClock.x + 0.5 ) ) : int( floor( run ) );
    float f = app ? labClock.y : fract( run );
    float clk = float( e ) + f;
    vec3  sec = app ? labSection
                    : vec3( audioSectionPrev, audioSectionId,
                            audioSectionPrev == audioSectionId ? 1.0 : smoothstep( 0.0, 4.5, audioSectionAge ) );
    float ws = labEdge( 100.0 + 1.7 * sec.y + seed, sec.z, p );
    for ( int j = 0; j < 2; ++j )
    {
        float sd = seed + 0.713 * ( j == 0 ? sec.x : sec.y ), wj = j == 0 ? 1.0 - ws : ws;
        float hb = labHow( e - 1, sd ), hn = labHow( e, sd ), w;
        float am = ( hb < LabThrough ? smoothstep( 0.0, 0.2, f ) : 1.0 )
                   * ( hn < LabThrough ? 1.0 - smoothstep( 0.7, 0.88, f ) : 1.0 );
        if ( hn < LabThrough )
            w = smoothstep( 0.9, 0.97, f ); // both are the same photo by now
        else
        {
            float shade = gLabShade;
            w = labEdge( 3.7 * float( e ) + sd,
                         hn < LabTwo ? 0.5 * ( smoothstep( 0.4, 0.52, f ) + smoothstep( 0.88, 1.0, f ) )
                                     : smoothstep( 0.8, 1.0, f ),
                         p );
            gLabShade = mix( shade, gLabShade, wj );
        }
        for ( int i = 2 * j; i < 2 * j + 2; ++i )
        {
            gLabAct[i] = e + i - 2 * j;
            gLabSeed[i] = sd + 17.31 * labRolls[i];
            for ( int s = 0; s < 4; ++s )
            {
                gLabK[i][s] = labTurn( s, gLabAct[i], gLabSeed[i], n[s] );
                gLabV[i][s] = labVar( s, float( gLabAct[i] ), gLabSeed[i] );
            }
        }
        gLabW[2 * j] = wj * ( 1.0 - w );
        gLabW[2 * j + 1] = wj * w;
        gLabT[2 * j] = 2.6 * ( f - 0.3 );
        gLabT[2 * j + 1] = 2.6 * ( f - 1.3 );
        gLabAm[2 * j] = am;
        gLabAm[2 * j + 1] = hn < LabThrough ? 0.0 : 1.0;
    }
    if ( labClock.w > 0.5 )
    { // the first look alone, for the app to look at
        for ( int i = 0; i < 4; ++i )
            gLabW[i] = i == 0 ? 1.0 : 0.0;
        gLabAm[0] = gLabShade = 1.0;
    }
    if ( labPinA + labPinB + labPinC + labPinD > 0.5 )
    {
        for ( int i = 0; i < 4; ++i )
        {
            if ( labPinA > 0.5 )
                gLabK[i].x = min( int( labPinA + 0.5 ) - 1, n.x - 1 );
            if ( labPinB > 0.5 )
                gLabK[i].y = min( int( labPinB + 0.5 ) - 1, n.y - 1 );
            if ( labPinC > 0.5 )
                gLabK[i].z = min( int( labPinC + 0.5 ) - 1, n.z - 1 );
            if ( labPinD > 0.5 )
                gLabK[i].w = min( int( labPinD + 0.5 ) - 1, n.w - 1 );
            gLabW[i] = i == 0 ? 1.0 : 0.0;
            gLabAm[i] = 1.0;
            gLabT[i] = 1.3 * sin( 2.0 * clk ); // a look held for tests outlives its act: to and fro, no jump
        }
        gLabShade = 1.0;
    }
    if ( labPinV > 0.5 )
    {
        int pv = int( labPinV + 0.5 );
        int ps = pv / 1000 - 1;
        int vp = clamp( pv - 1000 * ( pv / 1000 ) - 1, 0, 99 );
        for ( int i = 0; i < 4; ++i )
        {
            if ( ps < 0 )
                gLabV[i] = ivec4( vp );
            else
            {
                gLabV[i] = ivec4( 0 );
                gLabV[i][ps] = vp;
            }
        }
    }
    if ( labRest.x > 0.0 )
    { // back to the whole photo, every look at once
        for ( int i = 0; i < 4; ++i )
            gLabAm[i] *= 1.0 - labRest.x;
        gLabShade = mix( gLabShade, 1.0, labRest.x );
    }
}

/**  The lab in acts for a lab whose four slots are all its own: the room is a fifth choice, into gLabRoom.
 *
 * @param seed   The walk's seed, rolled once per activation. (in)
 * @param n      The number of classes of each slot (1: the slot is not used). (in)
 * @param rooms  The rooms this lab's looks can stand in, a bit for each kind (LabRoomsPlain, LabRoomsNear). (in)
 * @param p      The place on the screen (screenP()). (in)
 *
 * The room changes with the act like the slots do, in a stride of its own.  A look held by the labPin knobs keeps one
 * room, which its classes choose.
 **/
void labActs( float seed, ivec4 n, int rooms, vec2 p )
{
    labActs( seed, n, p );
    int many = 0;
    for ( int k = 0; k < LabRooms; ++k )
        many += ( rooms >> k ) & 1;
    bool held = labPinA + labPinB + labPinC + labPinD > 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        int at = labTurn( 4, gLabAct[i], gLabSeed[i], many );
        if ( held )
        {
            at = int( labPinA + 3.0 * labPinB + 5.0 * labPinC + 7.0 * labPinD + 0.5 );
            at -= many * ( at / many );
        }
        gLabRoom[i] = ivec2(
            0, held ? int( mod( 17.0 * labPinA + 29.0 * labPinB + 41.0 * labPinC + 53.0 * labPinD, 100.0 ) )
                    : labVar( 4, float( gLabAct[i] ), gLabSeed[i] ) );
        for ( int k = 0; k < LabRooms; ++k )
        { // the at-th of the rooms that are allowed
            if ( ( ( rooms >> k ) & 1 ) == 0 )
                continue;
            if ( at == 0 )
                gLabRoom[i].x = k;
            --at;
        }
    }
}

/**  The room a look stands in: where on the look's plane a place on the screen lies.
 *
 * @param kind  The room, 0..10: the open plane, the plane near by, a ground running into the distance, a shaft,
 *              balls, drums, cloth, panels sliding past each other, mirrored wedges, mirrored rectangles, sheets on
 *              a ground. (in)
 * @param vi    The room's variant 0..99: sizes, angles, numbers. (in)
 * @param p     The place on the screen. (in)
 * @param lt    x the light there, y how much of the plane a pixel covers (1: as on the open plane), z how solid it
 *              is (0: beside a ball). (out)
 *
 * @return
 *   The place on the plane, in screen heights.
 *
 * Two of the eleven are mirrors, so a kaleidoscope is one picture among others and not what every look ends in.
 **/
vec2 labRoom( int kind, int vi, vec2 p, out vec3 lt )
{
    float T = gLabGo, asp = resolution.x / resolution.y, px = 1.0 / resolution.y;
    vec4  h = vec4( labRnd( vi, 1.0 ), labRnd( vi, 2.0 ), labRnd( vi, 3.0 ), labRnd( vi, 4.0 ) );
    float sw = h.x < 0.5 ? -1.0 : 1.0, an = 6.2831853 * h.y;
    vec2  u = vec2( cos( an ), sin( an ) ), v = vec2( -u.y, u.x );
    lt = vec3( 1.0 );
    gLabWay = gLabPiece = vec2( 0.0 );
    gLabUp = 0.0;
    float tilt = labRnd( vi, 5.0 ) - 0.5; // the photo leans, up to 29 degrees
    if ( kind == 0 )
    {
        lt.y = mix( 0.85, 1.15, h.z );
        return rot2( 0.4 * ( h.w - 0.5 ) ) * p * lt.y;
    }
    if ( kind == 1 )
    {
        lt.y = mix( 0.38, 0.6, h.z );
        gLabUp = tilt - an;
        return rot2( an + sw * 0.12 * T ) * p * lt.y;
    }
    if ( kind == 2 )
    { // a ground, a ceiling, a wall on either side
        float a = 1.5707963 * floor( 4.0 * h.y ) + 0.35 * ( h.z - 0.5 );
        vec2  d = vec2( cos( a ), sin( a ) );
        float tl = mix( 0.6, 0.76, h.w ) / ( 0.5 * ( abs( d.x ) * asp + abs( d.y ) ) );
        float den = max( 1.0 - tl * dot( p, d ), 0.1 );
        lt.x = clamp( 0.2 + 0.85 * den, 0.0, 1.0 );
        lt.y = pow( den, -1.6 );
        gLabWay = vec2( 0.0, 1.0 );
        gLabUp = tilt + 1.5707963 - a;
        return 0.85 * vec2( dot( p, vec2( d.y, -d.x ) ), dot( p, d ) ) / den + vec2( 0.0, sw * T );
    }
    if ( kind == 3 )
    { // a shaft of three to six walls, dark in its corners and at its end
        float seg = 6.2831853 / ( 3.0 + floor( 3.99 * h.y ) ), n = floor( 6.2831853 / seg + 0.5 );
        vec2  q = p - 0.13 * vec2( sin( 0.7 * T + 6.0 * h.z ), cos( 0.9 * T + 6.0 * h.w ) );
        float r = length( q ), a = atan( q.y, q.x ) + 6.2831853 * h.w + sw * 0.12 * T;
        float i = floor( a / seg + 0.5 );
        float y = max( r * cos( a - i * seg ), 0.02 ), x = r * sin( a - i * seg ), far = 0.42 / y;
        lt.x = mix( 0.15, 1.0, smoothstep( 0.0, 0.08, ( y * tan( 0.5 * seg ) - abs( x ) ) * far ) )
               * smoothstep( 0.02, 0.3, r );
        lt.y = pow( far, 1.6 );
        gLabWay = vec2( 0.0, 1.0 );
        gLabPiece = vec2( 1.7 * mod( i, n ), 0.0 );
        gLabUp = tilt - 1.5707963 - i * seg + 6.2831853 * h.w; // each wall's own
        return vec2( x * far, 0.9 * ( far - 1.2 ) + 1.5 * T ) + gLabPiece;
    }
    if ( kind == 4 )
    { // one great ball, or many
        float R, id = 0.0;
        vec2  c;
        if ( h.z < 0.5 )
        {
            R = mix( 0.36, 0.47, h.w );
            c = vec2( 0.35 * sin( 0.5 * T + an ), 0.05 * cos( 0.6 * T ) );
        }
        else
        {
            float s = mix( 0.45, 0.75, h.w );
            vec2  S = vec2( 1.0, 1.7320508 ), q = p / s + vec2( 0.3, 0.2 ) + 0.2 * T * u, c1 = floor( q / S + 0.5 ) * S,
                  c2 = ( floor( q / S ) + 0.5 ) * S;
            c = dot( q - c1, q - c1 ) < dot( q - c2, q - c2 ) ? c1 : c2;
            id = c.x * 1.7 + c.y * 2.9;
            c = p + ( c - q ) * s;
            R = 0.47 * s;
        }
        vec2  q = ( p - c ) / R;
        float r = min( length( q ), 0.999 ), nz = sqrt( 1.0 - r * r );
        lt = vec3( 0.25 + 0.75 * nz, min( 1.0 / nz, 5.0 ), smoothstep( 0.0, 2.5 * px, R - length( p - c ) ) );
        gLabWay = v;
        gLabPiece = 2.0 * vec2( hash11( id + 0.3 ), hash11( id + 7.1 ) );
        return q / max( length( q ), 1e-4 ) * asin( r ) * R * 1.15 + sw * T * v + gLabPiece;
    }
    if ( kind == 5 )
    { // drums side by side, turning against each other
        float w = mix( 0.22, 0.5, h.z ), x = dot( p, u ) / w + 0.5 * h.w, id = floor( x + 0.5 ), s = 2.0 * ( x - id );
        float c = sqrt( max( 1.0 - s * s, 0.0 ) );
        lt = vec3( 0.2 + 0.8 * c, min( 1.0 / max( c, 1e-3 ), 5.0 ), 1.0 );
        gLabWay = vec2( 1.0, 0.0 );
        gLabPiece = vec2( 2.0 * hash11( id + 0.5 ), 0.0 );
        gLabUp = tilt - an;
        return vec2( 0.6 * w * asin( clamp( s, -1.0, 1.0 ) ) + ( mod( id, 2.0 ) * 2.0 - 1.0 ) * T, dot( p, v ) )
               + gLabPiece;
    }
    if ( kind == 6 )
    { // cloth in long folds
        vec2  k2 = rot2( 1.1 + h.z ) * u;
        float a = 6.5 * dot( p, u ) + 1.7 * T + 6.0 * h.w, b = 5.0 * dot( p, k2 ) - 1.3 * T + 0.8 * sin( a );
        lt = vec3( 0.72 + 0.28 * ( 0.6 * cos( a ) + 0.4 * cos( b ) ), 1.35, 1.0 );
        return p + 0.06 * u * sin( a ) + 0.05 * k2 * sin( b );
    }
    if ( kind == 7 )
    { // panels of uneven width, sliding past each other
        float w = mix( 0.16, 0.42, h.z ), x = dot( p, u ) / w;
        int   i = int( floor( x ) );
        float lo = float( i ) + 0.5 * ( hash11( float( i ) + 0.4 ) - 0.5 ),
              hi = float( i + 1 ) + 0.5 * ( hash11( float( i + 1 ) + 0.4 ) - 0.5 );
        if ( x < lo )
        {
            i -= 1;
            hi = lo;
            lo = float( i ) + 0.5 * ( hash11( float( i ) + 0.4 ) - 0.5 );
        }
        else if ( x >= hi )
        {
            i += 1;
            lo = hi;
            hi = float( i + 1 ) + 0.5 * ( hash11( float( i + 1 ) + 0.4 ) - 0.5 );
        }
        float fi = float( i ), s = mix( 0.7, 1.25, hash11( fi + 3.3 ) );
        lt = vec3( mix( 0.2, 1.0, smoothstep( 0.0, 0.014, min( x - lo, hi - x ) * w ) )
                       * mix( 0.8, 1.0, hash11( fi + 9.2 ) ),
                   s, 1.0 );
        gLabWay = vec2( 0.0, 1.0 );
        gLabPiece = 2.0 * vec2( hash11( fi + 1.9 ), hash11( fi + 8.8 ) );
        gLabUp = tilt - an;
        return vec2( dot( p, u ),
                     dot( p, v ) + ( mod( fi, 2.0 ) * 2.0 - 1.0 ) * ( 0.4 + 0.6 * hash11( fi + 5.7 ) ) * T )
                   * s
               + gLabPiece;
    }
    if ( kind == 8 )
    { // mirrored wedges: a kaleidoscope
        float sec = 6.2831853 / ( 3.0 + floor( 3.99 * h.z ) ), r = length( p ), a = atan( p.y, p.x ) + sw * 0.15 * T;
        a = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec );
        return r * vec2( cos( a ), sin( a ) ) - vec2( mix( 0.1, 0.4, h.w ), 0.05 );
    }
    if ( kind == 9 )
    { // mirrored rectangles
        vec2 room = vec2( mix( 0.65, 1.1, h.z ), mix( 0.5, 0.85, h.w ) );
        return ( mirrorUV( p / room + 0.5 ) - 0.5 ) * room;
    }
    // sheets lying on a ground, each with a place of its own
    int  n = 3 + int( floor( 2.99 * h.z ) );
    vec2 z = 1.3 * p + 0.3 * sw * T * u;
    lt = vec3( 0.45, 1.3, 1.0 );
    for ( int i = 0; i < 5; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i ), r1 = labRnd( vi, 10.0 + fi ), r2 = labRnd( vi, 20.0 + fi ), r3 = labRnd( vi, 30.0 + fi ),
              r4 = labRnd( vi, 40.0 + fi );
        float a6 = 2.3999632 * fi + an;
        vec2  c = vec2( 0.52, 0.26 ) * vec2( cos( a6 ), sin( a6 ) ) * ( 0.6 + 0.6 * r1 )
                  + 0.06 * vec2( sin( 0.8 * T + 6.0 * r2 ), cos( 0.7 * T + 6.0 * r3 ) );
        vec2  s = vec2( mix( 0.22, 0.38, r2 ), mix( 0.16, 0.3, r3 ) ),
              q = rot2( 0.5 * ( r4 - 0.5 ) + 0.08 * sin( 0.6 * T + 6.0 * r1 ) ) * ( p - c );
        vec2  o = abs( q ) - s;
        float d = max( o.x, o.y ), k = mix( 0.6, 1.1, r1 );
        if ( d < 0.0 )
        {
            gLabPiece = 2.0 * vec2( r2, r4 );
            z = q * k + 0.25 * T * vec2( r1 - 0.5, r3 - 0.5 ) + gLabPiece;
            lt = vec3( mix( 0.2, 1.0, smoothstep( 0.0, 3.0 * px, -d ) ), k, 1.0 );
        }
        else
            lt.x *= mix( 0.45, 1.0, smoothstep( 0.0, 0.07, d ) );
    }
    return z;
}

/**  A look's colour in its room: lit as the room is, with the photo out of focus where the room is not solid.
 *
 * @param col  The look's colour. (in)
 * @param lt   The room's light (labRoom()). (in)
 * @param p    The place on the screen. (in)
 * @param am   How far the look has left the whole photo (gLabAm). (in)
 *
 * @return
 *   The colour.
 **/
vec3 labLit( vec3 col, vec3 lt, vec2 p, float am )
{
    return mix( 0.35 * imgLod( labWhole( 0.8 * p ), 6.0 ), col * mix( 1.0, lt.x, am ), mix( 1.0, lt.z, am ) );
}

/**  A look's photo depth in its room: far away where the room is not solid.
 *
 * @param d   The photo's depth where the look took its colour. (in)
 * @param lt  The room's light (labRoom()). (in)
 * @param am  How far the look has left the whole photo (gLabAm). (in)
 *
 * @return
 *   The depth, 0 far .. 1 near.
 *
 * Beside a ball labRoom() goes on with the place on the ball's rim, the same one all along a ray: the colour there is
 * the photo out of focus, but the depth ran on in rays, and the looks by depth drew them (24.12.2026).
 **/
float labDepth( float d, vec3 lt, float am )
{
    return d * mix( 1.0, lt.z, am );
}

/**  A room's place with the photo upright in it, but for a lean.
 *
 * @param q  The place on the plane, from labRoom(). (in)
 *
 * @return
 *   The place, turned about the middle of the plane.
 *
 * A look unfolds out of the whole photo: the places run from their own in the photo to those in the room (gLabAm).  To
 * a room with the photo on its head the way led through a moment where the photo was drawn out into a line, and to one
 * that mirrored it always: the picture was stretched to five times its size and turned over within a second
 * (seen 24.12.2026 where one lab gave way to the next).  No room mirrors it now but those that are mirrors, and none
 * turns it further than a lean.
 *
 * @sideeffects
 *   Reads gLabUp as labRoom() has left it.
 **/
vec2 labUpright( vec2 q )
{
    return gLabUp == 0.0 ? q : rot2( gLabUp ) * q;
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

/** The seed of the word's random letters. */
float gWord = 0.0;

/**  A random number of a move.
 *
 * @param i  The move's number in the word. (in)
 * @param j  The stream. (in)
 *
 * @return
 *   0..1, the same as long as the move is in force.
 **/
float moveRnd( int i, float j )
{
    return hash21( vec2( float( i ) * 1.37 + gWord, j * 7.31 + 2.3 ) );
}

/**  How far a move has been carried out: it eases in, stays in force and eases out again when it is the oldest.
 *
 * @param age   The time since the move began, in moves. (in)
 * @param n     The word's length. (in)
 * @param ease  How many moves the turn takes. (in)
 *
 * @return
 *   0 (not begun, or unwound) .. 1 (in force).
 **/
float moveShare( float age, float n, float ease )
{
    return smoothstep( 0.0, ease, age ) * ( 1.0 - smoothstep( n, n + ease, age ) );
}

/**  The nearest centre of a honeycomb lattice.
 *
 * @param q  The place, in lattice spacings. (in)
 *
 * @return
 *   The centre.
 **/
vec2 hexCentre( vec2 q )
{
    const vec2 S = vec2( 1.0, 1.7320508 );
    vec2       a = S * floor( q / S + 0.5 );
    vec2       b = S * ( floor( q / S ) + 0.5 );
    return dot( q - a, q - a ) < dot( q - b, q - b ) ? a : b;
}

/**  Takes one move back at a place: where the picture stood before the move.
 *
 * @param kind    The puzzle, 0..7: discs on a honeycomb, discs on squares, strips, rings, square tiles, hexagons,
 *                two wheels, faults. (in)
 * @param vi      The puzzle's variant 0..99: sizes, overlaps, steps of a full turn. (in)
 * @param letter  Which of the puzzle's moves, 0..2. (in)
 * @param i       The move's number in the word. (in)
 * @param pw      The move's signed number of steps. (in)
 * @param age     The time since the move began, in moves. (in)
 * @param n       The word's length. (in)
 * @param tm      The timing: x the ease in moves, y the spread of the parts' delays, z the tremble's depth, w its
 *                clock. (in)
 * @param cell    The size of the parts, in screen heights. (in)
 * @param p       The place. (in)
 * @param seam    The shadow along the edges of the parts that are turning, summed up. (inout) (in,out)
 *
 * @return
 *   The place before the move.
 **/
vec2 moveBack( int kind, int vi, int letter, int i, float pw, float age, float n, vec4 tm, float cell, vec2 p,
               inout float seam )
{
    float L = float( letter );
    vec2  c = vec2( 0.0 );              // the part's centre
    float id = 0.0, sg = 1.0, ed = 1.0; // its number, its sense, the distance to its edge
    float ang = 0.0;                    // the turn of one step
    vec2  sl = vec2( 0.0 );             // or the slide of one step
    if ( kind == 0 || kind == 5 )
    {
        float s = cell * ( kind == 0 ? lv( vi, 1.0, 1.0, 1.5 ) : lv( vi, 1.0, 0.8, 1.2 ) );
        vec2  off = vec2( L * 0.5, L * 0.2886751 ) + vec2( 0.13, 0.31 );
        vec2  h = hexCentre( p / s + off );
        c = ( h - off ) * s;
        vec2 d = p - c;
        id = h.x * 1.7 + h.y * 2.9;
        if ( kind == 0 )
        {
            ed = 0.5 * lv( vi, 2.0, 0.9, 1.0 ) * s - length( d );
            ang = 6.2831853 / float( 3 + lk( vi, 3.0, 4 ) );
        }
        else
        {
            vec2 a = abs( d );
            ed = 0.5 * s - max( a.x, 0.5 * a.x + 0.8660254 * a.y );
            ang = 1.0471976;
        }
    }
    else if ( kind == 1 || kind == 4 )
    {
        float s = cell * ( kind == 1 ? lv( vi, 1.0, 1.0, 1.4 ) : lv( vi, 1.0, 0.7, 1.1 ) );
        vec2  off = vec2( 0.5 * mod( L, 2.0 ), 0.5 * floor( L * 0.5 ) ) + 0.21;
        vec2  h = floor( p / s + off );
        c = ( h + 0.5 - off ) * s;
        vec2 d = p - c;
        id = h.x * 1.7 + h.y * 2.9;
        float par = mod( h.x + h.y, 2.0 );
        ang = 1.5707963;
        if ( kind == 1 )
        {
            ed = 0.5 * lv( vi, 2.0, 0.9, 1.0 ) * s - length( d );
            sg = par > 0.5 ? -1.0 : 1.0;
            ang = 6.2831853 / float( 4 + lk( vi, 3.0, 3 ) );
        }
        else
        {
            ed = par > 0.5 ? 0.5 * s - max( abs( d.x ), abs( d.y ) ) : -1.0;
        }
    }
    else if ( kind == 2 )
    {
        float w = cell * lv( vi, 1.0, 0.35, 0.65 );
        float a = L * 3.14159265 / float( 2 + lk( vi, 2.0, 2 ) ) + lv( vi, 3.0, -0.3, 0.3 );
        vec2  u = vec2( cos( a ), sin( a ) );
        float x = dot( p, vec2( -u.y, u.x ) ) / w + 0.5;
        id = floor( x );
        sg = mod( id, 2.0 ) > 0.5 ? -1.0 : 1.0;
        ed = ( 0.5 - abs( fract( x ) - 0.5 ) ) * w;
        sl = u * w * lv( vi, 4.0, 0.7, 1.3 );
    }
    else if ( kind == 3 )
    {
        float w = cell * lv( vi, 1.0, 0.3, 0.6 );
        c = lv( vi, 2.0, 0.25, 0.5 ) * vec2( cos( 2.0943951 * L + 0.5 ), sin( 2.0943951 * L + 0.5 ) );
        float x = length( p - c ) / w;
        id = floor( x );
        sg = mod( id, 2.0 ) > 0.5 ? -1.0 : 1.0;
        ed = ( 0.5 - abs( fract( x ) - 0.5 ) ) * w;
        ang = 6.2831853 / float( 5 + lk( vi, 3.0, 4 ) );
    }
    else if ( kind == 6 )
    {
        float r = cell * lv( vi, 1.0, 1.0, 1.3 );
        float dst = r / ( vi == 0 ? 2.148961 : lv( vi, 2.0, 1.5, 2.3 ) ); // 2.148961: five steps, and the islands are a
                                                                          // fractal
        c = vec2( mod( L, 2.0 ) > 0.5 ? dst : -dst, L > 1.5 ? dst : 0.0 );
        ed = r - length( p - c );
        sg = 1.0;
        ang = 6.2831853 / float( 5 + lk( vi, 3.0, 4 ) );
    }
    else
    {
        float a = 6.2831853 * moveRnd( i, 1.0 );
        vec2  u = vec2( cos( a ), sin( a ) );
        float x = dot( p, vec2( -u.y, u.x ) ) - 0.7 * ( moveRnd( i, 2.0 ) - 0.5 );
        sg = x > 0.0 ? 1.0 : -1.0;
        ed = abs( x );
        sl = 0.5 * u * cell * lv( vi, 1.0, 0.25, 0.6 );
    }
    if ( ed <= 0.0 )
    {
        seam += 0.5 * exp( ed / 0.006 ) * 4.0 * moveShare( age, n, tm.x ) * ( 1.0 - moveShare( age, n, tm.x ) );
        return p;
    }
    float w = moveShare( age - tm.y * hash11( id * 0.37 + 1.7 ), n, tm.x );
    float f = w * ( pw + tm.z * sin( tm.w + 2.4 * float( i - 7 * ( i / 7 ) ) + 1.3 * id ) );
    seam += exp( -ed / 0.006 ) * 4.0 * w * ( 1.0 - w );
    if ( kind == 2 || kind == 7 )
        return p - sg * f * sl;
    return c + rot2( sg * f * ang ) * ( p - c );
}

/**  One look of the lab: the photo after the last moves of the word.
 *
 * @param k     The classes: x the puzzle, y the word (its variant: the length), z how a move is carried out and
 *              what the shards show, w the room. (in)
 * @param kv    The variants of those classes. (in)
 * @param p0    The place. (in)
 * @param t     The word's clock, in moves. (in)
 * @param cell  The size of the parts. (in)
 * @param tn    How far a move turns, about 1. (in)
 * @param am    How far the look has left the whole photo. (in)
 * @param pan   The slow pan of the photo below the puzzle. (in)
 * @param sw    The swell. (in)
 * @param dep   The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 twistLook( ivec4 k, ivec4 kv, vec2 p0, float t, float cell, float tn, float am, vec2 pan, float sw, out float dep )
{
    int  n = kv.y == 0 ? 4 : 2 + lk( kv.y, 1.0, 8 ); // the word's length: 2..9 moves in force
    vec4 tm = vec4( 0.8, 0.0, 0.0, 0.0 );
    int  way = k.z - 4 * ( k.z / 4 ), show = k.z == 0 ? 0 : k.z - 3 * ( k.z / 3 ); // how a move is made; plain, facets,
                                                                                   // two photos
    if ( way == 1 )
        tm = vec4( lv( kv.z, 1.0, 2.0, 2.8 ), 0.0, 0.0, 0.0 );
    if ( way == 2 )
        tm = vec4( lv( kv.z, 2.0, 0.9, 1.3 ), lv( kv.z, 3.0, 1.0, 1.6 ), 0.0, 0.0 );
    if ( way == 3 )
        tm = vec4( lv( kv.z, 4.0, 1.4, 2.0 ), 0.0, lv( kv.z, 5.0, 0.1, 0.3 ), 1.1 * t );
    vec3  lt;
    vec2  z = labUpright( labRoom( k.w, kv.w, p0, lt ) );
    int   last = int( floor( t ) );
    float f = t - float( last );
    vec3  col = vec3( 0.0 );
    dep = 0.0;
    // the shards are photo at its own scale with hard cuts: four places in the pixel, so the cuts are smooth
    for ( int s = 0; s < 4; ++s )
    {
        vec2  o = vec2( s == 0 ? 0.125 : ( s == 1 ? -0.125 : ( s == 2 ? 0.375 : -0.375 ) ),
                        s == 0 ? 0.375 : ( s == 1 ? -0.375 : ( s == 2 ? -0.125 : 0.125 ) ) );
        vec2  p = z + o * lt.y / resolution.y;
        float seam = 0.0;
        vec2  at = p;
        for ( int j = 0; j < 13; ++j )
        {
            if ( j >= n + 4 )
                break;
            int   i = last - j;
            float pw = 1.0;
            int   letter;
            int   i4 = i - 4 * ( i / 4 ), i6 = i - 6 * ( i / 6 );
            if ( k.y == 0 )
                letter = i - 2 * ( i / 2 );
            else if ( k.y == 1 )
            {
                letter = i - 2 * ( i / 2 );
                pw = i4 < 2 ? 1.0 : -1.0;
            }
            else if ( k.y == 2 )
                letter = i - 3 * ( i / 3 );
            else if ( k.y == 3 )
            {
                letter = int( min( floor( 3.0 * moveRnd( i, 3.0 ) ), 2.0 ) );
                pw = moveRnd( i, 4.0 ) < 0.5 ? 1.0 : -1.0;
            }
            else if ( k.y == 4 )
            {
                letter = i6 < 3 ? i6 : 5 - i6;
                pw = i6 < 3 ? 1.0 : -1.0;
            }
            else
            {
                letter = i - 2 * ( i / 2 );
                pw = 1.0 + floor( 3.0 * moveRnd( i, 5.0 ) );
            }
            p = moveBack( k.x, kv.x, letter, i, pw * tn, float( j ) + f, float( n ), tm, cell, p, seam );
        }
        vec2  uv = mix( labWhole( p0 + o / resolution.y ), p * 0.5 + 0.5 + pan, am );
        float lod = max( log2( max( lt.y, 1.0 ) ) * am, 0.0 );
        vec3  c = imgLod( uv, lod );
        // what a shard shows: the photo, the photo in the light of its own tilt, or the second photo where the moves
        // took it far
        vec2 gone = p - at;
        if ( show == 2 )
            c = mix( c, imgB( uv, lod ), am * smoothstep( 0.34, 0.5, length( gone ) ) ); // the way itself: it grows as
                                                                                         // the shard moves, no draw
        if ( show == 1 )
            c *= 1.0 + am * 0.45 * sin( 5.0 * gone.x + 1.3 ) * cos( 4.0 * gone.y - 0.4 );
        col += c * ( 1.0 - ( 0.3 + 0.35 * sw ) * am * min( seam, 1.0 ) );
        if ( s == 0 )
            dep = photoDepthLod( uv, 1.0 );
    }
    dep = labDepth( dep, lt, am );
    return labLit( 0.25 * col, lt, p0, am );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labActs( seedP * 83.0, ivec4( 8, 6, 7, LabRooms ), p );
    gWord = floor( seedP * 97.0 ) + 3.0;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float t = 64.0 + 0.1 * sceneTime + 2.2 * sceneAdvance;
    float cell = mix( 0.26, 0.46, clamp( cellP, 0.0, 1.0 ) );
    float tn = mix( 0.7, 1.0, clamp( turnP, 0.0, 1.0 ) );
    vec2  pan = 0.35 * vec2( sin( 0.031 * sceneTime + 6.0 * seedP ), cos( 0.023 * sceneTime + 1.1 ) )
                + 0.1 * vec2( sin( 0.6 * audioPhase ), 0.0 );
    vec3  col = vec3( 0.0 );
    float ws = 0.0, dsum = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            float d;
            gLabGo = gLabT[i];
            col += gLabW[i] * twistLook( gLabK[i], gLabV[i], p, t, cell, tn, gLabAm[i], pan, sw, d );
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut( dsum / max( ws, 1e-3 ) );
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * 1.12 * gLabShade, screenP() ) );
}
