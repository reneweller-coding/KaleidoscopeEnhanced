#version 330 core
/*****************************************************************************\
 *                              AtlasLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ATLAS LAB: the photo laid on a globe and spread across the screen by eighteen map projections -- plate carree,
 *  Mercator, Mollweide, sinusoidal, orthographic, stereographic, azimuthal equidistant, Lambert's equal-area
 *  azimuthal, gnomonic, Hammer, Eckert IV, Craster's parabolic, Lambert's cylinder, Miller, Gall's stereographic,
 *  Bonne, Werner's heart, the equidistant cone.
 *
 *  The globe turns about changing axes (spinning, tumbling, precessing, nodding, seen from the pole, tilted, two
 *  axes at once, drifting); a third stage lights it (flat, a turning sun with a soft terminator, a dimmed rim, the
 *  photo two or three times round the world); a fourth chooses the view (the whole map, tiled copies, a zoom, a
 *  deeper zoom). Beyond the outline the photo itself continues, dimmed. It plays in acts (labActs()): every act
 *  shows another class in every stage and stands in a room of its own -- a plane, a ground, balls, cloth, panels
 *  --, and a new section of the music brings another look.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the globe's spin (integrated)
 *    audioHarmAdvance -> the tilt of the axis steps on with each harmonic change (integrated)
 *    audioSwell      -> the light's reach: how deep the night side falls
 *    audioSectionId/Age -> a new section re-rolls every stage
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: seedP (the acts' seed), spinP (the globe's speed), zoomP (the view's size), hueP.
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

uniform float seedP; ///< Seed knob: the acts' seed, 0..1.
uniform float spinP; ///< Spin knob, 0..1.
uniform float zoomP; ///< Zoom knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The way from the whole photo to a room's place, within reach of the middle of the plane, for maps made for the
 * screen.
 *
 * @param q      The place on the plane, straight from labRoom(). (in)
 * @param whole  The place there while the look is still the whole photo. (in)
 * @param go     How far the look has left the whole photo (gLabAm). (in)
 *
 * @return
 *   The place, about 1.3 from the middle at most where the eye is near it.
 *
 * A room travels, and it gives each wall, drum, panel, ball and sheet a piece of the plane of its own: up to nine
 * screen heights from the middle.  The labs' maps were made for the screen, one height across.  A turn of theirs about
 * the middle swept such a wall past at nine times its pace, and a look that left the whole photo had those nine heights
 * to fly in two seconds.  So the pieces lie side by side near the middle here, and only the way of the travel is
 * folded, at the edge where the photo repeats anyway: folded across it as well, every panel would be a small
 * kaleidoscope.
 *
 * It is folded after the way from the whole photo, not before: half of the folded places show the photo mirrored, and a
 * way straight to those drew it out into streaks, over a third to a half of the picture in the rooms that travel
 * (24.12.2026).
 *
 * @sideeffects
 *   Reads gLabWay, gLabPiece and gLabUp as labRoom() has left them.
 **/
vec2 labNear( vec2 q, vec2 whole, float go )
{
    if ( gLabWay == vec2( 0.0 ) && gLabPiece == vec2( 0.0 ) )
        return mix( whole, labUpright( q ), go );
    vec2 r = fract( vec2( 0.7548777, 0.5698403 ) * dot( gLabPiece, vec2( 1.0, 1.37 ) ) ) - 0.5;
    q -= gLabPiece;
    if ( gLabWay == vec2( 0.0 ) )
        return mix( whole, labUpright( q + 0.9 * r ), go );
    vec2 e = vec2( -gLabWay.y, gLabWay.x );
    q = mix( rot2( -gLabUp ) * whole, q + 1.25 * r.y * gLabWay + 0.6 * r.x * e, go );
    float edge = mix( 1.0, 0.625, go ); // the whole photo lies within the first fold, however it leans
    float along = 2.0 * edge * ( 0.5 - abs( fract( 0.25 * dot( q, gLabWay ) / edge + 0.25 ) * 2.0 - 1.0 ) );
    return labUpright( gLabWay * along + e * dot( q, e ) );
}

/**  Where a place on the screen lies on the plane of a look, for a lab whose four slots are all its own.
 *
 * @param i   The look, 0..3. (in)
 * @param p   The place on the screen (screenP()). (in)
 * @param lt  The room's light, cover and solidity (labRoom()), for labShown(). (out)
 *
 * @return
 *   The place on the plane, in screen heights; the whole photo's own while the look has not left it (gLabAm).
 *
 * @sideeffects
 *   Sets gLabGo, gLabLod and what labRoom() sets.
 **/
vec2 labStand( int i, vec2 p, out vec3 lt )
{
    float go = gLabAm[i];
    gLabGo = gLabT[i];
    vec2 q = labNear( labRoom( gLabRoom[i].x, gLabRoom[i].y, p, lt ), ( labWhole( p ) - 0.5 ) / 0.8, go );
    gLabLod = go * log2( max( lt.y, 1.0 ) );
    return q;
}

/**  The photo at a mip level, as coarse as the room makes it there (gLabLod).
 *
 * @param uv   The place in the photo. (in)
 * @param lod  The mip level on the open plane. (in)
 *
 * @return
 *   The colour.
 **/
vec3 labImg( vec2 uv, float lod )
{
    return imgLod( uv, lod + gLabLod );
}

/**  A look as it is shown: growing out of the whole photo, and lit as its room is.
 *
 * @param i    The look, 0..3. (in)
 * @param col  The look's colour at the place that labStand() gave. (in)
 * @param lt   The room's light (labStand()). (in)
 * @param p    The place on the screen. (in)
 *
 * @return
 *   The colour.
 **/
vec3 labShown( int i, vec3 col, vec3 lt, vec2 p )
{
    float am = gLabAm[i];
    return labLit( am < 1.0 ? mix( imgLod( labWhole( p ), 0.5 ), col, smoothstep( 0.0, 0.6, am ) ) : col, lt, p, am );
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

/**  The inverse of a map projection: the place on the globe at a point of the map.
 *
 * @param kind  The projection, 0..17. (in)
 * @param vi    The projection's variant 0..99: its parallels and scales. (in)
 * @param u     The map's coordinates, fitted to the outline's size. (in)
 * @param ok    Whether the point lies inside the map's outline. (out)
 * @param ext   The outline's half extents (its natural scale). (out)
 *
 * @return
 *   Longitude and latitude in radians.
 **/
vec2 atlasInv( int kind, int vi, vec2 u, out float ok, out vec2 ext )
{
    ok = 1.0;
    ext = vec2( 3.14159265, 1.5707963 );
    float rho = length( u );
    float c = 0.0;
    if ( kind == 0 )
        return u;
    if ( kind == 1 )
    {
        ext = vec2( 3.14159265, 3.0 );
        return vec2( u.x, 2.0 * atan( exp( clamp( u.y, -6.0, 6.0 ) ) ) - 1.5707963 );
    }
    if ( kind == 2 )
    {
        ext = vec2( 2.828427, 1.414214 );
        float th = asin( clamp( u.y / 1.414214, -1.0, 1.0 ) );
        float ph = asin( clamp( ( 2.0 * th + sin( 2.0 * th ) ) / 3.14159265, -1.0, 1.0 ) );
        ok = abs( u.x ) <= 2.828427 * cos( th ) && abs( u.y ) <= 1.414214 ? 1.0 : 0.0;
        return vec2( 3.14159265 * u.x / ( 2.828427 * max( cos( th ), 1e-3 ) ), ph );
    }
    if ( kind == 3 )
    {
        float ph = clamp( u.y, -1.5707963, 1.5707963 );
        float lam = u.x / max( cos( ph ), 1e-3 );
        ok = abs( lam ) <= 3.14159265 ? 1.0 : 0.0;
        return vec2( lam, ph );
    }
    if ( kind >= 4 && kind <= 8 )
    {
        if ( kind == 4 )
        {
            ext = vec2( 1.0 );
            c = asin( clamp( rho, 0.0, 1.0 ) );
            ok = rho <= 1.0 ? 1.0 : 0.0;
        }
        else if ( kind == 5 )
        {
            ext = vec2( 2.0 );
            c = 2.0 * atan( rho * 0.5 );
        }
        else if ( kind == 6 )
        {
            ext = vec2( 3.14159265 );
            c = rho;
            ok = rho <= 3.14159265 ? 1.0 : 0.0;
        }
        else if ( kind == 7 )
        {
            ext = vec2( 2.0 );
            c = 2.0 * asin( clamp( rho * 0.5, 0.0, 1.0 ) );
            ok = rho <= 2.0 ? 1.0 : 0.0;
        }
        else
        {
            ext = vec2( 2.0 );
            c = atan( rho );
            ok = c < 1.45 ? 1.0 : 0.0;
        }
        float ph = asin( clamp( u.y * sin( c ) / max( rho, 1e-4 ), -1.0, 1.0 ) );
        float lam = atan( u.x * sin( c ), rho * cos( c ) );
        return vec2( lam, ph );
    }
    if ( kind == 9 )
    {
        ext = vec2( 2.828427, 1.414214 );
        float z2 = 1.0 - ( u.x / 4.0 ) * ( u.x / 4.0 ) - ( u.y / 2.0 ) * ( u.y / 2.0 );
        ok = z2 > 0.0 ? 1.0 : 0.0;
        float z = sqrt( max( z2, 0.0 ) );
        return vec2( 2.0 * atan( z * u.x, 2.0 * ( 2.0 * z * z - 1.0 ) ), asin( clamp( z * u.y, -1.0, 1.0 ) ) );
    }
    if ( kind == 10 )
    {
        ext = vec2( 2.6527, 1.3265 );
        float sn = u.y / 1.3265;
        ok = abs( sn ) <= 1.0 ? 1.0 : 0.0;
        float th = asin( clamp( sn, -1.0, 1.0 ) );
        float ph = asin( clamp( ( th + sin( th ) * cos( th ) + 2.0 * sin( th ) ) / ( 2.0 + 1.5707963 ), -1.0, 1.0 ) );
        return vec2( u.x / ( 0.42223 * ( 1.0 + cos( th ) ) ), ph );
    }
    if ( kind == 11 )
    {
        ext = vec2( 3.07, 1.535 );
        float ph = 3.0 * asin( clamp( u.y / 3.07, -1.0, 1.0 ) );
        ok = abs( u.y ) <= 1.535 ? 1.0 : 0.0;
        float lam = u.x / ( 0.9772 * max( 2.0 * cos( 2.0 * ph / 3.0 ) - 1.0, 1e-3 ) );
        ok *= abs( lam ) <= 3.14159265 ? 1.0 : 0.0;
        return vec2( lam, ph );
    }
    if ( kind == 12 )
    {
        ext = vec2( 3.14159265, 1.0 );
        ok = abs( u.y ) <= 1.0 ? 1.0 : 0.0;
        return vec2( u.x, asin( clamp( u.y, -1.0, 1.0 ) ) );
    }
    if ( kind == 13 )
    {
        ext = vec2( 3.14159265, 2.3 );
        return vec2( u.x, 2.5 * atan( exp( clamp( lv( vi, 3.0, 0.6, 1.0 ) * u.y, -6.0, 6.0 ) ) ) - 0.625 * 3.14159265 );
    }
    if ( kind == 14 )
    {
        ext = vec2( 2.22, 1.71 );
        return vec2( 1.41421 * u.x, 2.0 * atan( u.y / 1.7071 ) );
    }
    if ( kind == 15 || kind == 16 )
    {
        float p1 = kind == 15 ? lv( vi, 4.0, 0.5, 1.0708 ) : 1.5707963;
        float cot = kind == 15 ? 1.0 / tan( p1 ) : 0.0;
        ext = vec2( 2.6, 1.6 );
        u.y -= kind == 15 ? 0.8 : 1.5708;
        float r = sqrt( u.x * u.x + ( cot - u.y ) * ( cot - u.y ) );
        float ph = cot + p1 - r;
        ok = abs( ph ) <= 1.5707963 ? 1.0 : 0.0;
        float lam = r * atan( u.x, cot - u.y ) / max( cos( ph ), 1e-2 );
        ok *= abs( lam ) <= 3.14159265 ? 1.0 : 0.0;
        return vec2( lam, ph );
    }
    float f1 = lv( vi, 6.0, 0.3, 0.7472 );
    float f2 = lv( vi, 8.0, 0.8, 1.2944 );
    float n = ( cos( f1 ) - cos( f2 ) ) / ( f2 - f1 );
    float G = cos( f1 ) / n + f1;
    ext = vec2( 3.3, 2.65 );
    u.y += 1.1;
    float r = sqrt( u.x * u.x + ( G - u.y ) * ( G - u.y ) );
    float ph = G - r;
    ok = abs( ph ) <= 1.5707963 ? 1.0 : 0.0;
    float lam = atan( u.x, G - u.y ) / n;
    ok *= abs( lam ) <= 3.14159265 ? 1.0 : 0.0;
    return vec2( lam, ph );
}

/**  The globe's rotation for a motion law.
 *
 * @param law  The law, 0..7: spin, tumble, precession, nodding, polar view, tilted, two axes, drift. (in)
 * @param vi   The law's variant 0..99: the speeds and angles. (in)
 * @param t    The clock. (in)
 * @param hd   The harmonic advance. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat3 atlasRot( int law, int vi, float t, float hd )
{
    float a = 0.0, b = 0.0, g = 0.0;
    if ( law == 0 )
        a = lv( vi, 1.0, 0.2, 0.5 ) * t;
    else if ( law == 1 )
        b = lv( vi, 1.0, 0.15, 0.45 ) * t;
    else if ( law == 2 )
    {
        a = lv( vi, 1.0, 0.15, 0.45 ) * t;
        b = lv( vi, 2.0, 0.25, 0.75 ) * sin( lv( vi, 3.0, 0.05, 0.15 ) * t );
        g = lv( vi, 4.0, 0.25, 0.75 ) * cos( lv( vi, 3.0, 0.05, 0.15 ) * t );
    }
    else if ( law == 3 )
    {
        a = lv( vi, 1.0, 0.15, 0.35 ) * t;
        b = lv( vi, 2.0, 0.2, 0.6 ) * sin( lv( vi, 3.0, 0.2, 0.5 ) * t );
    }
    else if ( law == 4 )
    {
        a = lv( vi, 1.0, 0.15, 0.45 ) * t;
        b = lv( vi, 5.0, 1.2, 1.9416 );
    }
    else if ( law == 5 )
    {
        a = lv( vi, 1.0, 0.15, 0.45 ) * t;
        b = lv( vi, 5.0, 0.4, 1.1708 ) + lv( vi, 6.0, 0.1, 0.3 ) * sin( lv( vi, 7.0, 0.4, 1.0 ) * hd );
    }
    else if ( law == 6 )
    {
        a = lv( vi, 1.0, 0.12, 0.32 ) * t;
        b = lv( vi, 2.0, 0.08, 0.26 ) * t;
        g = lv( vi, 3.0, 0.05, 0.17 ) * t;
    }
    else
    {
        a = lv( vi, 1.0, 0.05, 0.15 ) * t;
        b = lv( vi, 2.0, 0.15, 0.45 ) * sin( lv( vi, 3.0, 0.025, 0.075 ) * t );
    }
    float ca = cos( a ), sa = sin( a ), cb = cos( b ), sb = sin( b ), cg = cos( g ), sg = sin( g );
    mat3  rz = mat3( ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0 );
    mat3  ry = mat3( cb, 0.0, -sb, 0.0, 1.0, 0.0, sb, 0.0, cb );
    mat3  rx = mat3( 1.0, 0.0, 0.0, 0.0, cg, sg, 0.0, -sg, cg );
    return rz * ry * rx;
}

/**  One look of the lab: the photo on the rotating globe, in a projection.
 *
 * @param k   The classes: x the projection, y the globe's motion, z the light, w the view. (in)
 * @param kv  The variants of those classes (the constants of each). (in)
 * @param p   The place on screen. (in)
 * @param t   The clock. (in)
 * @param hd  The harmonic advance. (in)
 * @param zm  The view's zoom (1: the whole map). (in)
 * @param sw  The swell. (in)
 *
 * @return
 *   The colour.
 **/
vec3 atlasLook( ivec4 k, ivec4 kv, vec2 p, float t, float hd, float zm, float sw )
{
    float ok;
    vec2  ext;
    atlasInv( k.x, kv.x, vec2( 0.0 ), ok, ext );
    float fit = max( ext.x / 0.89, ext.y / 0.5 ) * 0.98;
    vec2  q = p;
    float z = k.w == 2 ? lv( kv.w, 2.0, 1.4, 2.2 ) * zm : ( k.w == 3 ? lv( kv.w, 3.0, 2.5, 4.5 ) * zm : 1.0 );
    q /= z;
    if ( k.w >= 2 )
        q += vec2( lv( kv.w, 4.0, -0.3, 0.3 ), lv( kv.w, 5.0, -0.2, 0.2 ) );
    if ( k.w == 1 )
    {
        vec2 cell = 2.0 * ext / fit * lv( kv.w, 1.0, 0.7, 1.3 );
        q = ( fract( ( q + 0.5 * cell ) / cell ) - 0.5 ) * cell;
    }
    q = rot2( lv( kv.x, 2.0, -0.5, 0.5 ) ) * q;
    q.y *= lv( kv.x, 1.0, 0.75, 1.25 );
    q.x += lv( kv.x, 7.0, -0.2, 0.2 ) * q.y;
    float oky;
    vec2  ll = atlasInv( k.x, kv.x, q * fit, oky, ext );
    vec3  bg = labImg( p * 0.8 + 0.5, 4.5 ) * 0.4;
    if ( oky < 0.5 )
        return bg;
    vec3  s = vec3( cos( ll.y ) * cos( ll.x ), cos( ll.y ) * sin( ll.x ), sin( ll.y ) );
    vec3  s2 = atlasRot( k.y, kv.y, t, hd ) * s;
    float lon = atan( s2.y, s2.x );
    float lat = asin( clamp( s2.z, -1.0, 1.0 ) );
    // the photo on one half of the globe, its surroundings on the other: round the world they close by themselves (two
    // photos are the tile's period and the mirror's), so no meridian mirrors any more
    vec2 uv = vec2( lon / 3.14159265 * ( k.z == 3 ? 2.0 + float( lk( kv.z, 12.0, 2 ) ) : 1.0 ),
                    lat / 3.14159265 + 0.5 );
    vec3 col = labImg( uv, lv( kv.z, 11.0, 0.3, 0.9 ) );
    if ( k.z == 1 )
    {
        float a = lv( kv.z, 1.0, 0.1, 0.3 ) * t;
        float lw = lv( kv.z, 3.0, 0.5, 1.1 );
        vec3  L = normalize( vec3( lv( kv.z, 2.0, 0.4, 1.0 ), lw * cos( a ), lw * sin( a ) ) );
        col *= lv( kv.z, 4.0, 0.15, 0.45 )
               + lv( kv.z, 5.0, 0.5, 1.1 )
                     * smoothstep( -lv( kv.z, 6.0, 0.1, 0.4 ) - 0.3 * ( 1.0 - sw ), lv( kv.z, 7.0, 0.3, 0.6 ),
                                   dot( s, L ) );
    }
    else if ( k.z == 2 )
    {
        float e = length( q * fit / ext );
        col *= 1.0 - lv( kv.z, 8.0, 0.4, 0.8 ) * smoothstep( lv( kv.z, 9.0, 0.4, 0.8 ), lv( kv.z, 10.0, 0.9, 1.3 ), e );
    }
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labActs( seedP * 83.0, ivec4( 18, 8, 4, 4 ), LabRoomsPlain, p );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float t = ( 0.6 + 0.9 * clamp( spinP, 0.0, 1.0 ) ) * ( sceneTime * 0.5 + 4.0 * audioPhase );
    float zm = 0.8 + 0.7 * clamp( zoomP, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    float ws = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            vec3 lt;
            vec2 q = labStand( i, p, lt );
            col += gLabW[i] * labShown( i, atlasLook( gLabK[i], gLabV[i], q, t, audioHarmAdvance, zm, sw ), lt, p );
            ws += gLabW[i];
        }
    }
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * gLabShade, screenP() ) );
}
