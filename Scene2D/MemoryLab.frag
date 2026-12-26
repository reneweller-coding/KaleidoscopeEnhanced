#version 330 core
/*****************************************************************************\
 *                              MemoryLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MEMORY LAB: the photo as a ground that remembers.
 *
 *  Every other lab computes its look anew for each frame; here what a process does to the photo stays, the next
 *  process works on what the last one has left, and what nobody works on heals, slowly, back to the whole photo.
 *  Eleven processes take turns: rain runs together into rivers that carve the photo (its brightness is the land)
 *  and carry its colours down; ice grows in ferns from a germ and melts where it is oldest; the second photo grows
 *  over the first in cushions or leaves and dies back; drops, combs and turns marble the colours of both; wind
 *  blows the sand into ripples; paper glimmers away to the second photo and back, ring after ring; a tide washes
 *  the canvas and leaves the second photo or the first; a skin of spots and mazes breaks out, as fine as the photo
 *  is there; cracks run, pieces drift apart like floes, are joined with lacquer and close, and others run; threads
 *  that find their own ways carry the colours along; and the second photo rises as a relief around whose shapes the
 *  first one's colours stream, and home again.
 *
 *  The field (EffectShader::stepState(), 240 steps a second of the scene's clock, shown between two steps)
 *  holds six tiles of 640 x 360 cells -- the matter (where the colours of a cell come from, the relief, the
 *  water), the cover (the second photo, its age, what is burnt away), the pigment that water and threads
 *  carry, two tiles for the process at work, the heights with their light -- and one row of numbers: what is
 *  at work, the camera and its mirrors on springs, the lamp, the last hits.  An act (labActs()) rolls the
 *  process, the view (the whole photo, near by, a land under a tilted camera, turned, a scope of three to ten
 *  petals, a lattice of three mirrors), the light and the order of the places; the camera goes from view to
 *  view without a cut, and before a third of the processes, never twice in a row, a healing edge brings the
 *  photo back first.
 *  Everything shows the photos' own colours (PHOTO_ONLY).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioKick/Snare -> a hit sets a germ, a drop, a gust, an ember, a crack or a wetting at a place of its own,
 *                       or clears one in the skin and tears one in the net of threads once these stand,
 *                       always inside the frame, in the order the act has rolled; it takes half a second or
 *                       longer to come up, great ones (kicks; where the snare plays alone, one of its hits
 *                       every 2.4 s) stand at least 1.1 s apart; without hits a clock of its own sets them
 *    audioSwell      -> the pace of rain, growth, wind, ember and streams
 *    audioMelodyPitch -> in one of the orders of places the height at which the tune sets them, left to right
 *    audioChromaHue  -> the chord turns the slope, the wind and the way of the waves, slowly
 *    audioValence    -> the chords' mood chooses the species, within seconds: bright, the skin joins to mazes, ice
 *                       branches finer and the net has small meshes; dark, spots, plates and wide ones
 *    audioSectionId/Age -> a new section rolls a new act
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *                       phase each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (the walk's seed), paceP (how fast the processes work), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float     seedP;      ///< Seed knob: the walk's seed, 0..1.
uniform float     paceP;      ///< Pace knob: how fast the processes work, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.
// @state 1920 721 240 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.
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
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
}
/**  Edge strength of the photo (0..1-ish) at a mip level.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The edge strength, about 0..1.
 **/
float texEdge( vec2 uv, float lod )
{
    return length( texGrad( uv, lod ) ) * exp2( lod ) / 1024.0 * 6.0;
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


// ---- the scene's own field (state pass) ----
/**  An integer hash (Wellons' lowbias32).
 *
 * @param x  The input. (in)
 *
 * @return
 *   A well mixed 32-bit value.
 **/
uint stHashU( uint x )
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}
/**  A random number for this cell and this step (state pass): a different one for every k.
 *
 * @param k  Which of the cell's random streams. (in)
 *
 * @return
 *   A pseudo-random number 0..1, the same for the same cell, step and k.
 **/
float stRand( int k )
{
    uvec2 c = uvec2( gl_FragCoord.xy );
    uint  h = stHashU( c.x + stHashU( c.y + stHashU( uint( stateFrame ) * 8u + uint( k ) ) ) );
    return float( h >> 8u ) / 16777216.0;
}
// ---- the field: six tiles of 640 x 360 cells and a row of numbers below them ----

const ivec2 Tile = ivec2( 640, 360 );     ///< the cells of a tile; a tile is the whole canvas
const vec2  TileF = vec2( 640.0, 360.0 ); ///< the same as numbers
const int   CtlRow = 720;                 ///< the row of the numbers: what is at work, camera, lamp, hits
const float Dt = 1.0 / 240.0;             ///< a step in seconds
const int   Events = 8;                   ///< hits that are remembered
const float Healing = 5.0;                ///< the seconds in which the photo heals
const float CrackTurn = 21.0;             ///< the seconds from one set of cracks to the next

const int TMatter = 0;  ///< xy how far the colours of a cell come from (cells), z the relief (-1..1), w water
const int TCover = 1;   ///< x cushions, y their age, then the rest of their place (s), z what is burnt away, w paint:
                        ///< each shows the other photo
const int TPigment = 2; ///< rgb colour that was carried here (times its amount), a its amount
const int TWorkA = 3;   ///< the field of the process at work
const int TWorkB = 4;   ///< its second field
const int TLight = 5; ///< x the height of everything, yz its slope, w the share of light the heights around let through

/// The processes, the classes of the acts' first slot.
/** @{ */
const int PRivers = 0, PFrost = 1, PMoss = 2, PMarble = 3, PSand = 4, PFire = 5;
const int PTide = 6, PSkin = 7, PCrack = 8, PThreads = 9, PStream = 10;
/** @} */

/// The views, the classes of the second slot: the whole photo, near by, a land under a tilted camera, turned, petals, a
/// lattice.
/** @{ */
const int VWhole = 0, VNear = 1, VLand = 2, VTurn = 3, VPetals = 4, VTiles = 5;
/** @} */

/// Where the control row keeps the last hits, the last great hits and the views of the mirrors' next places.  Before
/// them: 0 process, act, seed, age; 1 how much, healing, variant, pace; 2 direction, cushions, time; 3 to 6 the camera,
/// its mirrors and their paces; 7 and 12 lamp and lantern; 8 and 9 the hits' clocks; 10 what changes only out of sight;
/// 11 the view.
/** @{ */
const int CRings = 16, CGreat = 24, CBoxes = 40;
/** @} */

/**  The petals a variant's scope has.
 *
 * @param v  The variant. (in)
 *
 * @return
 *   The number of petals.
 **/
int petals( int v )
{
    int k = lk( v, 25.0, 7 );
    return k == 0 ? 3 : k == 1 ? 4
                    : k == 2   ? 5
                    : k == 3   ? 6
                    : k == 4   ? 7
                    : k == 5   ? 8
                               : 10;
}

// ---- the control row as this fragment has read it ----

int   gProc;   ///< the process at work
float gActNo;  ///< the number of its act
float gSeed;   ///< the seed of its section
float gAge;    ///< its age in seconds
float gEnv;    ///< how much it works, 0..1
float gMend;   ///< the healing before it, 0..1
float gMood;   ///< how bright the chords have been for some seconds, -1..1
float gMost;   ///< which photo lay on top of most of the canvas as the process began, 0 or 1
int   gVar;    ///< its variant
float gPace;   ///< the pace, about 1
float gTime;   ///< seconds since the scene began
vec2  gDir;    ///< the wind, the slope, the way: a unit vector
float gPuff;   ///< 1: what has grown stands in cushions, 0: it lies flat, like paint
float gGrain;  ///< the size of the cushions
vec4  gCam;    ///< the camera: xy its place in the room it has, z zoom (powers of two), w its turn
vec4  gScope;  ///< x tilt, y how far off the middle the petals' mirrors meet, z the inner radius of the triangle of
               ///< mirrors, w their roll
vec2 gFold;    ///< x the number of petals, y the kind of triangle
vec4 gBox;     ///< the ground the frame sees, turned: xy its middle, zw half its size
vec4 gLamp;    ///< the lamp: azimuth, climb, gloss, relief
vec4 gLantern; ///< a lamp near by: xy its place (cells), z how much it is that, w how soft the light is
int  gWant;    ///< the number of the look the acts want now (control row only)
vec2 gHit;     ///< the hit that begins in this step (control row only): x its kind, y its strength

/**  A number of the control row (as the last step left it).
 *
 * @param i  Its place in the row. (in)
 *
 * @return
 *   The number.
 **/
vec4 ctl( int i )
{
    return texelFetch( texState, ivec2( i, CtlRow ), 0 );
}

/**  How far the picture stands between the last two steps, 0..1; right after the seed there is no step before.
 *
 * @return
 *   The share of the newest step.
 **/
float between()
{
    return ctl( 2 ).w < 0.5 * Dt ? 1.0 : clamp( stateFrac, 0.0, 1.0 );
}

/**  The same between the last two steps, for the picture.
 *
 * @param i  Its place in the row. (in)
 *
 * @return
 *   The number.
 **/
vec4 ctlSoft( int i )
{
    return mix( texelFetch( texStatePrev, ivec2( i, CtlRow ), 0 ), ctl( i ), between() );
}

/**  The first cell of a tile.
 *
 * @param t  The tile, TMatter .. TLight. (in)
 *
 * @return
 *   The cell in the texture.
 **/
ivec2 tileAt( int t )
{
    return ivec2( t - 3 * ( t / 3 ), t / 3 ) * Tile;
}

/**  A cell of a tile; beyond the canvas its border goes on.
 *
 * @param tile  The tile, TMatter .. TLight. (in)
 * @param c     The cell. (in)
 *
 * @return
 *   What it holds.
 **/
vec4 cellAt( int tile, ivec2 c )
{
    return texelFetch( texState, clamp( c, ivec2( 0 ), Tile - 1 ) + tileAt( tile ), 0 );
}

/**  A tile between its cells.
 *
 * @param tile  The tile, TMatter .. TLight. (in)
 * @param c     The place, in cells. (in)
 *
 * @return
 *   What lies there.
 **/
vec4 cellLin( int tile, vec2 c )
{
    return texture( texState, ( clamp( c, vec2( 0.5 ), TileF - 0.5 ) + vec2( tileAt( tile ) ) ) / stateRes );
}

/**  The tile smooth to the second order, between the last two steps.
 *
 * @param tile  The tile, TMatter .. TLight. (in)
 * @param c     The place, in cells. (in)
 *
 * @return
 *   What lies there.
 **/
vec4 cellSoft( int tile, vec2 c )
{
    c = clamp( c, vec2( 1.5 ), TileF - 1.5 ) - 0.5;
    vec2 i = floor( c ), f = c - i, f2 = f * f, f3 = f2 * f;
    vec2 w0 = ( 1.0 - 3.0 * f + 3.0 * f2 - f3 ) / 6.0, w1 = ( 4.0 - 6.0 * f2 + 3.0 * f3 ) / 6.0, w3 = f3 / 6.0,
         w2 = 1.0 - w0 - w1 - w3;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 o = i + 0.5 + vec2( tileAt( tile ) );
    vec2 a = ( o - 1.0 + w1 / g0 ) / stateRes, b = ( o + 1.0 + w3 / g1 ) / stateRes;
    vec4 n = g0.y * ( g0.x * texture( texState, a ) + g1.x * texture( texState, vec2( b.x, a.y ) ) )
             + g1.y * ( g0.x * texture( texState, vec2( a.x, b.y ) ) + g1.x * texture( texState, b ) );
    vec4 v = g0.y * ( g0.x * texture( texStatePrev, a ) + g1.x * texture( texStatePrev, vec2( b.x, a.y ) ) )
             + g1.y * ( g0.x * texture( texStatePrev, vec2( a.x, b.y ) ) + g1.x * texture( texStatePrev, b ) );
    return mix( v, n, between() );
}

/**  The tile at a place between the cells, sharp (Catmull-Rom), for what is carried along step by step; never beyond
 * the four cells around the place, or every step would add to the ripples beside an edge.
 *
 * @param tile  The tile, TMatter .. TLight. (in)
 * @param c     The place, in cells. (in)
 *
 * @return
 *   What lies there.
 **/
vec4 cellSharp( int tile, vec2 c )
{
    c = clamp( c, vec2( 0.5 ), TileF - 0.5 ) - 0.5;
    ivec2 i = ivec2( floor( c ) );
    vec2  f = c - vec2( i );
    vec2  w[4];
    w[0] = f * ( -0.5 + f * ( 1.0 - 0.5 * f ) );
    w[1] = 1.0 + f * f * ( -2.5 + 1.5 * f );
    w[2] = f * ( 0.5 + f * ( 2.0 - 1.5 * f ) );
    w[3] = f * f * ( -0.5 + 0.5 * f );
    vec4 s = vec4( 0.0 ), lo = vec4( 1e9 ), hi = vec4( -1e9 );
    for ( int y = 0; y < 4; ++y )
        for ( int x = 0; x < 4; ++x )
        {
            vec4 v = cellAt( tile, i + ivec2( x - 1, y - 1 ) );
            s += w[x].x * w[y].y * v;
            if ( ( x == 1 || x == 2 ) && ( y == 1 || y == 2 ) )
            {
                lo = min( lo, v );
                hi = max( hi, v );
            }
        }
    return clamp( s, lo, hi );
}

/**  Reads the control row into the globals.
 *
 * @param soft  True for the picture: between the last two steps. (in)
 **/
void readControl( bool soft )
{
    float back = soft ? ( between() - 1.0 ) * Dt : 0.0;
    vec4  a = ctl( 0 ), b = soft ? ctlSoft( 1 ) : ctl( 1 ), d = soft ? ctlSoft( 2 ) : ctl( 2 ), f = ctl( 10 );
    gProc = int( a.x + 0.5 );
    gActNo = a.y;
    gSeed = a.z;
    gAge = max( a.w + back, 0.0 );
    gEnv = b.x;
    gMend = b.y;
    gMood = ctl( 9 ).z;
    gMost = ctl( 9 ).w;
    gVar = int( ctl( 1 ).z + 0.5 );
    gPace = b.w;
    gDir = d.xy / max( length( d.xy ), 1e-3 );
    gPuff = d.z;
    gTime = d.w;
    gCam = soft ? ctlSoft( 3 ) : ctl( 3 );
    gScope = soft ? ctlSoft( 5 ) : ctl( 5 );
    gFold = f.xy;
    gGrain = f.z;
    gBox = soft ? ctlSoft( 11 ) : ctl( 11 );
    gLamp = soft ? ctlSoft( 7 ) : ctl( 7 );
    gLantern = soft ? ctlSoft( 12 ) : ctl( 12 );
}

// ---- where the frame looks: mirrors, a camera that tilts, turns, comes near ----

const float Fov = 0.7;                     ///< the frame's height at the distance 1, for the tilted camera
const vec2  Half = vec2( 0.8888889, 0.5 ); ///< half the canvas

/**  The three walls of a triangle of mirrors: 60-60-60, 45-45-90 or 30-60-90 degrees, the three that close without a
 * seam.
 *
 * @param i  The wall, 0..2. (in)
 *
 * @return
 *   Its outward normal.
 **/
vec2 wall( int i )
{
    float a = 1.5707963 + ( i == 0 ? 0.0 : gFold.y < 0.5 ? float( i ) * 2.0943951
                                       : gFold.y < 1.5   ? ( i == 1 ? 2.3561945 : 3.9269908 )
                                                         : ( i == 1 ? 2.6179939 : 4.7123890 ) );
    return vec2( cos( a ), sin( a ) );
}

/**  A place of the frame behind the mirrors that stand in it.
 *
 * @param p  The place of the frame (its height is 1). (in)
 *
 * @return
 *   The place whose picture it shows.
 *
 * Two mirrors that meet in the middle make petals, three around a field a lattice without end; far out they are out of
 * sight, and as they come in the picture stays whole everywhere.
 **/
vec2 mirrors( vec2 p )
{
    p = rot2( gScope.w ) * p;
    if ( gScope.z < 1.04 )
    {
        vec2 a = wall( 0 ), b = wall( 1 ), c = wall( 2 );
        for ( int i = 0; i < 12; ++i )
        {
            vec3  t = vec3( dot( p, a ), dot( p, b ), dot( p, c ) ) - gScope.z;
            float m = max( t.x, max( t.y, t.z ) );
            if ( m <= 0.0 )
                break;
            p -= 2.0 * m * ( m == t.x ? a : m == t.y ? b
                                                     : c );
        }
    }
    float an = 3.14159265 / max( gFold.x, 2.0 ), d = gScope.y * sin( 0.5 * an );
    if ( d < 1.04 )
    {
        vec2 n = vec2( -sin( an ), cos( an ) );
        for ( int i = 0; i < 7; ++i )
        {
            p.y += 2.0 * max( -p.y - d, 0.0 );
            p -= 2.0 * max( dot( p, n ) - d, 0.0 ) * n;
        }
    }
    return p;
}

/**  The place on the ground a place of the frame looks at: xy the place, zw how the look slants (ground per height).
 *
 * @param p  The place of the frame (its height is 1). (in)
 *
 * @return
 *   The place and the slant.
 **/
vec4 ground( vec2 p )
{
    p = mirrors( p );
    float ca = cos( gScope.x ), sa = sin( gScope.x );
    vec3  r = vec3( p.x * Fov, sa + p.y * Fov * ca, p.y * Fov * sa - ca );
    vec2  g = vec2( 0.0, -sa / Fov ) + r.xy * ( ca / Fov ) / max( -r.z, 0.05 );
    mat2  m = rot2( gCam.w );
    return vec4( m * g, m * ( r.xy / min( r.z, -0.05 ) ) );
}

/**  How large the canvas stands in the frame: what the frame sees fits onto it, times the zoom.
 *
 * @return
 *   The canvas' height in units of the frame's, 1 at most.
 **/
float viewScale()
{
    vec2 h = max( gBox.zw, 1e-3 ) / Half;
    return 0.985 * exp2( -gCam.z ) / pow( pow( h.x, 8.0 ) + pow( h.y, 8.0 ), 0.125 );
}

/**  The cell a place of the frame looks at (xy) and how the look slants there (zw, cells per cell of height).
 *
 * @param p  The place of the frame (its height is 1). (in)
 *
 * @return
 *   The cell and the slant.
 **/
vec4 lookAt( vec2 p )
{
    float s = viewScale();
    vec4  g = ground( p );
    vec2  room = max( Half - gBox.zw * s, 0.0 );
    return vec4( ( ( g.xy - gBox.xy ) * s + clamp( gCam.xy, -1.0, 1.0 ) * room ) * 360.0 + 0.5 * TileF, g.zw );
}

/**  The ground the frame sees, turned by the camera, with the mirrors further out by a share: xy its middle, zw half
 * its size (from the border of a 16:9 frame).
 *
 * @param further  The share by which the mirrors stand further out. (in)
 *
 * @return
 *   The box.
 **/
vec4 viewBox( float further )
{
    vec4 keep = gScope;
    vec2 lo = vec2( 9.0 ), hi = vec2( -9.0 );
    gScope.y *= 1.0 + further;
    gScope.z *= 1.0 + further * smoothstep( 0.42, 0.7, gScope.z );
    for ( int i = 0; i < 40; ++i )
    {
        float t = float( i ) / 9.0 - floor( float( i ) / 9.0 + 1e-3 );
        vec2  p = i < 9 ? vec2( 2.0 * t - 1.0, 1.0 ) : i < 18 ? vec2( 1.0, 1.0 - 2.0 * t )
                                                   : i < 27   ? vec2( 1.0 - 2.0 * t, -1.0 )
                                                   : i < 36   ? vec2( -1.0, 2.0 * t - 1.0 )
                                                              : vec2( 0.0 );
        vec2  g = ground( p * Half ).xy;
        if ( i >= 36 )
        { // the corners of the triangle, the place where the petals meet
            int   k = i - 36;
            vec2  a = wall( k % 3 ), b = wall( ( k + 1 ) % 3 ),
                  c = gScope.z * ( a + b ) / ( 1.0 + dot( a, b ) ) * ( 1.0 - smoothstep( 0.5, 1.0, gScope.z ) );
            float an = 1.5707963 / max( gFold.x, 2.0 );
            if ( k == 3 )
                c = -vec2( cos( an ), sin( an ) ) * min( gScope.y, 0.95 ) * ( 1.0 - smoothstep( 0.8, 1.6, gScope.y ) );
            c *= min( 1.0, 1.0 / max( length( c ), 1e-3 ) );
            g = rot2( gCam.w ) * c;
        }
        lo = min( lo, g );
        hi = max( hi, g );
    }
    gScope = keep;
    return vec4( 0.5 * ( lo + hi ), 0.5 * ( hi - lo ) );
}

// ---- two photos, one on top ----

/**  One of two, but not both: what lies on top of something that shows the other photo already shows the first again.
 *
 * @param a  The one, 0..1. (in)
 * @param b  The other, 0..1. (in)
 *
 * @return
 *   0..1.
 **/
float either( float a, float b )
{
    return a + b - 2.0 * a * b;
}

/**  Which photo lies on top at a cell: paint, cushions that lie flat and what is burnt away each show the other one.
 *
 * @param b  The cover there (TCover). (in)
 *
 * @return
 *   0 the first photo, 1 the second.
 *
 * Every process works on the photo on top, whichever it is, and brings up the one below.
 **/
float topOf( vec4 b )
{
    return either( either( smoothstep( 0.42, 0.58, b.w ), smoothstep( 0.42, 0.58, b.x ) * ( 1.0 - gPuff ) ),
                   smoothstep( 0.6, 0.66, b.z ) );
}

/**  The photo that lies on top at a place; with 1 - two the one below it.
 *
 * @param uv   The place in the photo. (in)
 * @param lod  The mip level. (in)
 * @param two  Which one lies on top (topOf()). (in)
 *
 * @return
 *   Its colour there.
 **/
vec3 onTop( vec2 uv, float lod, float two )
{
    if ( two <= 0.0 )
        return imgLod( uv, lod );
    return two >= 1.0 ? imgB( uv, lod ) : mix( imgLod( uv, lod ), imgB( uv, lod ), two );
}

/**  The cover, its cushions one with the paint once they lie flat.
 *
 * @param b  The cover at a cell (TCover). (in)
 *
 * @return
 *   The same, x 0 when gPuff is.
 **/
vec4 flattened( vec4 b )
{
    return gPuff > 0.0 ? b : vec4( 0.0, b.yz, either( b.x, b.w ) );
}

// ---- the control row ----

/**  What the act wants: the number of the look.
 *
 * @return
 *   The look, 0..3 (labActs()).
 **/
int wantedLook()
{
    labActs( seedP * 83.0, ivec4( 11, 6, 5, 6 ), vec2( 0.0 ) );
    float s = labClock.z > 0.5 ? labSection.z : smoothstep( 0.0, 4.5, audioSectionAge );
    return s > 0.5 ? 2 : 0;
}

/**  Whether a hit begins in this step: x its kind (0 none, 1 the kick, 2 the snare, 3 the clock), y its strength.
 *
 * @return
 *   The kind and the strength.
 *
 * The clock strikes when nothing has for a while, and early in a process that has not had a great hit yet.
 **/
vec2 hit()
{
    vec4 q = ctl( 8 );
    if ( audioKick > 0.3 && q.x <= 0.3 && q.z > 0.22 )
        return vec2( 1.0, clamp( audioKick * 1.3, 0.4, 1.0 ) );
    if ( audioSnare > 0.3 && q.y <= 0.3 && q.z > 0.18 )
        return vec2( 2.0, clamp( audioSnare * 1.2, 0.3, 1.0 ) );
    if ( q.z > 1.6 + 1.6 * hash11( q.w + 0.5 ) || ( gEnv > 0.6 && ctl( 9 ).x > max( gAge, 1.1 ) ) )
        return vec2( 3.0, 0.6 );
    return vec2( 0.0 );
}

/**  Whether the hit of this step (gHit) is a great one: a kick or the clock's, at least 1.1 s after the last; where
 * the snare plays alone, one of its hits every 2.4 s, or such a passage would leave the processes without germs.
 *
 * @return
 *   True if it is.
 **/
bool greatHit()
{
    return gHit.x > 0.5 && ctl( 9 ).x > ( gHit.x == 2.0 ? 2.4 : 1.1 );
}

/**  Whether a hit would do something at a place: 0 where the process at work stands already or rests, and for the
 * skin, which a hit clears, where it is bare.
 *
 * @param c  The place, in cells. (in)
 *
 * @return
 *   0 to 1.
 **/
float room( vec2 c )
{
    vec4 w = cellAt( TWorkA, ivec2( c ) );
    if ( gProc == PFrost )
        return ( 1.0 - smoothstep( 0.05, 0.3, w.x ) ) * ( 1.0 - smoothstep( 0.3, 0.7, w.y ) );
    if ( gProc == PFire )
        return 1.0 - step( 1e-3, w.w );
    if ( gProc == PSkin )
        return gAge > 6.0 ? smoothstep( 0.02, 0.15, w.w ) : 1.0;
    if ( gProc == PMoss )
        return step( cellAt( TCover, ivec2( c ) ).y, 0.0 ) * step( cellAt( TCover, ivec2( c ) ).x, 0.1 );
    return 1.0;
}

/**  Where the n-th hit lands, in cells: always inside the frame, in the order the act has chosen.
 *
 * @param n     The number of the hit. (in)
 * @param kind  Its kind (hit()). (in)
 *
 * @return
 *   The place, in cells.
 **/
vec2 hitPlace( float n, float kind )
{
    int   order = int( ctl( 10 ).w + 0.5 );
    float s = hash21( vec2( ctl( 0 ).y, ctl( 0 ).z ) );
    vec2  best = vec2( 320.0, 180.0 );
    float top = -1.0;
    if ( gProc == PMarble && kind != 2.0 )
        n = 0.5 + mod( n, 3.0 ) + 17.0 * s;
    for ( int i = 0; i < 6; ++i )
    {
        vec2 h = hash22( vec2( n * 1.37 + float( i ) * 7.1, seedP * 91.0 + float( i ) ) ) - 0.5,
             seen = h * vec2( 1.6, 0.86 );
        if ( order == 1 )
        {
            vec2 u = vec2( cos( 6.28 * s ), sin( 6.28 * s ) * 0.6 );
            seen = u * 1.5 * h.x + 0.12 * vec2( -u.y, u.x ) * h.y;
        }
        if ( order == 2 )
            seen = ( 0.3 + 0.08 * h.y ) * vec2( 1.35 * cos( 2.39996 * n + h.x ), sin( 2.39996 * n + h.x ) );
        if ( order == 3 )
            seen = abs( h.x ) * 1.78 > abs( h.y ) * 2.0 ? vec2( sign( h.x ) * 0.8, h.y * 0.8 )
                                                        : vec2( h.x * 1.5, sign( h.y ) * 0.43 );
        if ( order == 4 )
            seen = ( mod( n, 2.0 ) < 1.0 ? 1.0 : -1.0 ) * vec2( 0.46, 0.16 * ( s - 0.5 ) ) + 0.28 * h;
        if ( order == 5 )
            seen = vec2( -0.74 + 1.48 * fract( n / 11.0 + s ),
                         mix( -0.36, 0.36, clamp( audioMelodyPitch, 0.0, 1.0 ) ) + 0.1 * h.y );
        if ( i > 2 )
            seen = -seen; // where nothing is free on this side, there is the other
        vec2  c = clamp( lookAt( seen ).xy, vec2( 6.0 ), TileF - 6.0 );
        float e = texEdge( c / TileF, 3.5 ) + 0.3 * hash21( h * 91.0 ) + room( c ) - ( i > 2 ? 0.4 : 0.0 );
        if ( e > top )
        {
            top = e;
            best = c;
        }
    }
    return best;
}

/**  Whether the photo heals before an act: before one of every three, the first or the second of them, so never twice
 * in a row and never more than four acts apart.
 *
 * @param n  The act's number. (in)
 *
 * @return
 *   True if it does.
 **/
bool healsBefore( float n )
{
    return abs( mod( n, 3.0 ) - floor( 2.0 * hash21( vec2( floor( n / 3.0 ), 57.0 * seedP ) ) ) ) < 0.5;
}

/**  What is at work: 0 its class, act, seed and age, 1 how much, the healing before it, its variant, the pace.
 *
 * @param x      Its place in the control row, 0 or 1. (in)
 * @param fresh  True in the seed step. (in)
 *
 * @return
 *   The number after this step.
 **/
vec4 ctlWork( int x, bool fresh )
{
    int  i = gWant;
    vec4 a = ctl( 0 ), b = ctl( 1 ),
         w = vec4( float( gLabK[i].x ), float( gLabAct[i] ), gLabSeed[i], float( gLabV[i].x ) );
    bool other = abs( w.y - a.y ) > 0.1 || abs( w.z - a.z ) > 1e-3 || abs( w.x - a.x ) > 0.1;
    if ( fresh || ( other && b.x <= 0.0 && a.w > 0.5 ) )
    { // the next process begins on what the last one left
        if ( x == 0 )
            return vec4( w.xyz, 0.0 );
        bool heals = healsBefore( w.y ) && abs( w.y - a.y ) > 0.5 && !fresh; // a new section rolls the same act anew:
                                                                             // that is no reason to heal again
        return vec4( 0.0, heals ? 0.0 : 1.0, w.w, fresh ? 1.0 : b.w );
    }
    if ( x == 0 )
        return vec4( a.xyz, a.w + ( b.y >= 1.0 ? Dt : 0.0 ) );
    float env = other && a.w > 8.0 ? b.x - Dt / 2.5 : ( b.y >= 1.0 ? b.x + Dt / 1.5 : b.x );
    float pace = mix( 0.7, 1.35, clamp( audioSwell, 0.0, 1.0 ) ) * mix( 0.75, 1.3, paceP );
    return vec4( clamp( env, 0.0, 1.0 ), min( b.y + Dt / Healing, 1.0 ), b.z, mix( b.w, pace, 0.005 ) );
}

/**  The camera on springs: x 3 and 4 its place, zoom and turn and their paces, 5 and 6 tilt and mirrors and theirs.
 *
 * @param x      Its place in the control row, 3..6. (in)
 * @param fresh  True in the seed step: the springs begin at rest. (in)
 *
 * @return
 *   The number after this step.
 **/
vec4 ctlCamera( int x, bool fresh )
{
    int   i = gWant, k = gLabK[i].y, v = gLabV[i].y;
    float s = hash21( vec2( float( gLabAct[i] ) * 1.3 + 0.7, gLabSeed[i] ) ), t = fresh ? 0.0 : ctl( 2 ).w,
          side = s < 0.5 ? -1.0 : 1.0;
    vec4  have = ctl( x == 3 || x == 4 ? 3 : 5 ), pace = ctl( x == 3 || x == 4 ? 4 : 6 ), want, most;
    if ( x == 3 || x == 4 )
    { // behind mirrors every way counts twice and more: slower there
        float open = min( smoothstep( 0.35, 1.0, gScope.y * sin( 1.5707963 / max( gFold.x, 2.0 ) ) ),
                          smoothstep( 0.55, 1.05, gScope.z ) );
        most = mix( vec4( 0.075, 0.075, 0.08, 0.08 ), vec4( 0.2, 0.2, 0.15, 0.18 ), open );
        want = vec4( 0.85 * sin( 0.113 * t + 6.28 * s ), 0.85 * sin( 0.087 * t + 17.0 * s ), 0.0, 0.0 );
        if ( k == VWhole )
            want.z = 0.07 + 0.06 * sin( 0.13 * t );
        if ( k == VNear )
            want.zw = vec2( lv( v, 20.0, 0.55, 0.95 ) + 0.12 * sin( 0.09 * t ),
                            side * 0.14 * sin( 0.07 * t + 5.0 * s ) );
        if ( k == VLand )
            want.zw = vec2( lv( v, 21.0, 0.0, 0.45 ), side * 0.8 * sin( 0.05 * t + 5.0 * s ) );
        if ( k == VTurn )
            want.zw = vec2( 0.0, side * lv( v, 22.0, 0.5, 1.0 ) * sin( 0.075 * t + 5.0 * s ) );
        if ( k == VPetals || k == VTiles )
            want.zw = vec2( lv( v, 23.0, 0.0, 0.55 ), side * 1.1 * sin( 0.07 * t + 5.0 * s ) );
    }
    else
    {
        float sn = sin( 1.5707963 / max( gFold.x, 2.0 ) );
        if ( gScope.y * sn > 1.04 && abs( gFold.x - float( petals( v ) ) ) > 0.5 )
        {
            sn = sin( 1.5707963 / float( petals( v ) ) );
            have.y = 1.1 / sn;
            pace.y = 0.0;
        } // out of sight: the next mirrors
        most = vec4( 0.16, min( 0.3 / sn, 0.16 + 1.1 * max( have.y - 0.75, 0.0 ) ),
                     0.07 + 0.1 * smoothstep( 0.55, 1.0, have.z ), 0.1 );
        want = vec4( 0.0, 1.1 / sn, 1.15, 0.0 );
        if ( k == VLand )
            want.x = lv( v, 24.0, 0.66, 0.9 );
        if ( k == VPetals )
            want.yw = vec2( 0.0, 0.35 * sin( 0.041 * t + 9.0 * s ) );
        if ( k == VTiles )
            want.zw = vec2( lv( v, 27.0, 0.2, 0.42 ), 0.35 * sin( 0.041 * t + 9.0 * s ) );
    }
    if ( fresh )
        return x == 3 || x == 5 ? want : vec4( 0.0 );
    vec4 to = clamp( pace + Dt * ( 0.5 * ( want - have ) - 1.42 * pace ), -most, most );
    return x == 3 || x == 5 ? have + Dt * to : to;
}

/**  The lamp: 7 its azimuth, climb, gloss and relief, 12 the lantern near by and the softness.
 *
 * @param x      Its place in the control row, 7 or 12. (in)
 * @param fresh  True in the seed step. (in)
 *
 * @return
 *   The number after this step.
 **/
vec4 ctlLamp( int x, bool fresh )
{
    int   i = gWant, k = gLabK[i].z;
    float s = hash21( vec2( float( gLabAct[i] ) * 2.1 + 0.3, gLabSeed[i] ) ), t = fresh ? 0.0 : ctl( 2 ).w;
    vec4  want;
    if ( x == 7 )
    {
        want = vec4( 2.36 + 0.8 * sin( 0.05 * t + 6.28 * s ) + gCam.w, 0.6, 0.2, 1.1 );
        if ( k == 0 )
            want.yzw = vec3( 0.42, 0.15, 1.3 );
        if ( k == 1 )
            want.yzw = vec3( 0.95, 0.05, 0.8 );
        if ( k == 2 )
            want.yzw = vec3( 0.62, 1.0, 1.0 );
        if ( k == 3 )
            want.yzw = vec3( 0.5, 0.45, 1.1 );
        if ( k == 4 )
            want.yzw = vec3( 0.34, 0.6, 1.5 );
    }
    else
        want = vec4( 320.0 + 250.0 * sin( 0.11 * t + 6.28 * s ), 180.0 + 130.0 * sin( 0.083 * t + 11.0 * s ),
                     k == 3 ? 1.0 : 0.0, k == 1 ? 1.0 : 0.0 );
    return fresh ? want : mix( ctl( x ), want, Dt / 2.2 );
}

/**  The two rings of hits, all of them and the great ones: xy where, z the time since, w the strength and the kind.
 *
 * @param x      Its place in the control row, CRings .. CGreat + 7. (in)
 * @param fresh  True in the seed step. (in)
 *
 * @return
 *   The number after this step.
 **/
vec4 ctlHits( int x, bool fresh )
{
    if ( fresh )
        return vec4( 0.0, 0.0, 99.0, 0.0 );
    vec4  e = ctl( x );
    bool  great = x >= CGreat, on = great ? greatHit() : gHit.x > 0.5;
    float n = great ? ctl( 9 ).y : ctl( 8 ).w;
    if ( !on || int( mod( n, float( Events ) ) + 0.5 ) != x - ( great ? CGreat : CRings ) )
        return vec4( e.xy, e.z + Dt, e.w );
    return vec4( hitPlace( great ? n + 500.0 : n, great ? 1.0 : gHit.x ), 0.0, great ? n : gHit.y + 2.0 * gHit.x );
}

/**  A number of the control row after this step.
 *
 * @param x  Its place in the row. (in)
 *
 * @return
 *   The number.
 **/
vec4 controlStep( int x )
{
    bool fresh = stateFrame < 0.5;
    readControl( false );
    gWant = wantedLook();
    gHit = hit();
    int i = gWant;
    if ( fresh )
    { // nothing stands there yet: the first act's own view, at once
        gFold = vec2( float( petals( gLabV[i].y ) ), float( lk( gLabV[i].y, 26.0, 3 ) ) );
        gCam = ctlCamera( 3, true );
        gScope = ctlCamera( 5, true );
    }
    if ( x == 0 || x == 1 )
        return ctlWork( x, fresh );
    if ( x == 2 )
    { // the direction: the chord's, slowly
        float an = 6.2831853 * hash21( vec2( ctl( 0 ).y * 1.7, ctl( 0 ).z + 3.0 ) ) + 1.2 * sin( audioChromaHue )
                   + 0.05 * gTime;
        vec2  to = vec2( cos( an ), sin( an ) );
        float puff = gProc == PMoss ? 1.0 : 0.0;
        if ( fresh )
            return vec4( to, puff, 0.0 );
        bool first = gAge < 0.5 * Dt && ( gMend <= 0.0 || gMend >= 1.0 ); // the first step of a process: nothing shows
                                                                          // it yet
        return vec4( first ? to : mix( ctl( 2 ).xy, to, 0.002 ),
                     clamp( ctl( 2 ).z + ( puff > 0.5 ? Dt : -Dt ) / 1.5, 0.0, 1.0 ), stateFrame * Dt );
    }
    if ( x >= 3 && x <= 6 )
        return ctlCamera( x, fresh );
    if ( x == 7 || x == 12 )
        return ctlLamp( x, fresh );
    if ( x == 8 )
    { // the kick and the snare before, the time since a hit, their number
        vec4 q = ctl( 8 );
        if ( fresh )
            return vec4( 1.0, 1.0, 0.0, 0.0 );
        return vec4( audioKick, audioSnare, gHit.x > 0.5 ? 0.0 : q.z + Dt, gHit.x > 0.5 ? q.w + 1.0 : q.w );
    }
    if ( x == 9 )
    { // the great hits: at least 1.1 s apart; the time since, their number; the mood, the photo on top
        vec4  q = ctl( 9 );
        float mood = clamp( 2.2 * ( audioValence - 0.55 ), -1.0, 1.0 );
        if ( fresh )
            return vec4( 0.0, 0.0, mood, 0.0 );
        mood = mix( q.z, mood, Dt / 3.0 );
        if ( gAge < Dt * 1.5 )
        {
            float two = 0.0;
            for ( int k = 0; k < 144; ++k )
                two += topOf( cellAt( TCover, ivec2( 20 + 40 * ( k % 16 ), 20 + 40 * ( k / 16 ) ) ) );
            q.w = step( 72.0, two );
        }
        return greatHit() ? vec4( 0.0, q.y + 1.0, mood, q.w ) : vec4( q.x + Dt, q.y, mood, q.w );
    }
    if ( x == 10 )
    { // what may change only while nobody sees it
        vec4 q = ctl( 10 );
        if ( fresh || gScope.y * sin( 1.5707963 / max( gFold.x, 2.0 ) ) > 1.04 )
            q.x = float( petals( gLabV[i].y ) );
        if ( fresh || gScope.z > 1.04 )
            q.y = float( lk( gLabV[i].y, 26.0, 3 ) );
        bool other = fresh; // the cushions' size and kind: while none of them stands
        if ( !fresh && gProc == PMoss && gAge < Dt * 1.5 )
        {
            float most = 0.0;
            for ( int k = 0; k < 144; ++k )
                most = max( most, cellAt( TCover, ivec2( 20 + 40 * ( k % 16 ), 20 + 40 * ( k / 16 ) ) ).x );
            other = most < 0.1;
        }
        if ( other )
            q.z = lk( gVar, 19.0, 2 ) == 0 ? lv( gVar, 5.0, 11.0, 24.0 ) : lv( gVar, 5.0, 115.0, 132.0 );
        q.w = float( gLabK[i].w );
        return q;
    }
    if ( x == 11 )
    { // a mirror that comes into the frame sets the view in motion softly
        if ( fresh )
            return viewBox( 0.0 );
        vec4 s = vec4( 0.0 );
        for ( int j = 0; j < 8; ++j )
            s += 0.125 * ctl( CBoxes + j );
        return s;
    }
    if ( x >= CBoxes && x < CBoxes + 8 )
        return viewBox( 0.04 * float( x - CBoxes ) );
    if ( x >= CRings && x < CGreat + Events )
        return ctlHits( x, fresh );
    return vec4( 0.0 );
}

// ---- what the hits leave ----

/**  What the young hits put down at a cell this step: a hump of secs seconds, over a round place of r cells; its sum
 * over time is 1.
 *
 * @param c     The place, in cells. (in)
 * @param r     The drops' size, in cells. (in)
 * @param secs  How long one falls, in seconds. (in)
 *
 * @return
 *   The amount.
 **/
float drops( vec2 c, float r, float secs )
{
    float s = 0.0;
    for ( int i = 0; i < Events; ++i )
    {
        vec4 e = ctl( CRings + i );
        if ( e.z >= secs )
            continue;
        vec2  d = c - e.xy;
        float rr = r * ( 0.6 + 0.8 * hash21( e.xy ) );
        s += mod( e.w, 2.0 ) * exp( -dot( d, d ) / ( rr * rr ) ) * ( 1.0 - cos( 6.2831853 * e.z / secs ) ) / secs * Dt;
    }
    return s;
}

/**  The same for the great hits.
 *
 * @param c     The place, in cells. (in)
 * @param r     The germs' size, in cells. (in)
 * @param secs  How long one takes, in seconds. (in)
 *
 * @return
 *   The amount.
 **/
float germs( vec2 c, float r, float secs )
{
    float s = 0.0;
    for ( int i = 0; i < Events; ++i )
    {
        vec4 e = ctl( CGreat + i );
        if ( e.z >= secs )
            continue;
        vec2 d = c - e.xy;
        s += exp( -dot( d, d ) / ( r * r ) ) * ( 1.0 - cos( 6.2831853 * e.z / secs ) ) / secs * Dt;
    }
    return s;
}

/**  The photo's place under a cell, with what the matter was carried.
 *
 * @param P  The place, in cells. (in)
 * @param a  The matter there (TMatter). (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 photoOf( vec2 P, vec4 a )
{
    return ( P + a.xy ) / TileF;
}

/**  1 inside the canvas, falling to 0 over w cells at its border.
 *
 * @param c  The place, in cells. (in)
 * @param w  The width of the border, in cells. (in)
 *
 * @return
 *   1 inside, 0 at the border.
 **/
float inner( vec2 c, float w )
{
    vec2 d = min( c, TileF - c );
    return smoothstep( 0.0, w, min( d.x, d.y ) );
}

/// The four neighbours of a cell.
const ivec2 Way[4] = ivec2[4]( ivec2( 1, 0 ), ivec2( -1, 0 ), ivec2( 0, 1 ), ivec2( 0, -1 ) );
/// The eight neighbours of a cell, the four near ones first.
const ivec2 Ring8[8] = ivec2[8]( ivec2( 1, 0 ), ivec2( 0, 1 ), ivec2( -1, 0 ), ivec2( 0, -1 ), ivec2( 1, 1 ),
                                 ivec2( -1, 1 ), ivec2( -1, -1 ), ivec2( 1, -1 ) );

/**  The laplacian of a tile, nine points, isotropic.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 *
 * @return
 *   The laplacian.
 **/
vec4 lap9( int tile, ivec2 c )
{
    vec4 s = vec4( 0.0 ), d = vec4( 0.0 );
    for ( int k = 0; k < 4; ++k )
    {
        s += cellAt( tile, c + Ring8[k] );
        d += cellAt( tile, c + Ring8[k + 4] );
    }
    return ( 4.0 * s + d - 20.0 * cellAt( tile, c ) ) / 6.0;
}

/**  What a lasting tile does when nobody works on it: the colours go home, the relief sinks, water dries, the growth
 * gives way from its edges, what is burnt closes again.
 *
 * @param tile  The tile, TMatter, TCover or TPigment. (in)
 * @param c     The cell. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 rested( int tile, ivec2 c )
{
    vec4 v = cellAt( tile, c );
    vec2 P = vec2( c ) + 0.5;
    if ( tile == TMatter )
    {
        float lap = 0.0;
        for ( int k = 0; k < 4; ++k )
            lap += cellAt( TMatter, c + Way[k] ).z - v.z;
        v.xy *= 1.0 - Dt / 22.0;
        v.z = v.z * ( 1.0 - Dt / 40.0 ) + 0.01 * lap;
        v.w *= 1.0 - Dt / 3.0;
    }
    else if ( tile == TCover )
    {
        vec4  l = lap9( TCover, c );
        float nz = valueNoise2( P * 0.12 + 2.0 ), far = valueNoise2( P * 0.15 );
        v.xw = clamp( v.xw + 0.2 * l.xw + 0.2 * v.xw * ( 1.0 - v.xw ) * ( v.xw - 0.55 - 0.3 * nz ), 0.0, 1.0 );
        v.y = max( v.y - Dt, 0.0 );
        v.z = clamp( v.z + 0.2 * l.z + 0.16 * v.z * ( 1.0 - v.z ) * ( v.z - 0.72 - 0.4 * far ), 0.0, 1.0 );
        v = flattened( v );
    }
    else
        v *= 1.0 - Dt / 16.0;
    return v;
}

/**  The healing that goes over the canvas before some processes: x how far a cell lies behind its edge (cells), y the
 * edge's own wave.
 *
 * @param P  The place, in cells. (in)
 *
 * @return
 *   How far behind the edge, and the wave.
 **/
vec2 mendAt( vec2 P )
{
    float s = hash21( vec2( gActNo + 5.0, gSeed ) ), wob = 22.0 * ( valueNoise2( P * 0.02 + 31.0 * s ) - 0.5 );
    float d = s < 0.5 ? length( ( P - 0.5 * TileF ) * vec2( 1.0, 1.2 ) ) : dot( P - 0.5 * TileF, gDir ) + 370.0;
    float far = s < 0.5 ? 400.0 : 760.0, x = gMend * far - d + wob;
    return vec2( x, gMend >= 1.0 ? 0.0 : exp( -x * x / 90.0 ) );
}

// ---- rain and rivers ----

/**  The ground a river runs on: a slope, the brightness of the photo on top as hills, and what the water has carved.
 *
 * @param c  The cell. (in)
 * @param a  The matter there (TMatter). (in)
 *
 * @return
 *   The height, in units of the water's.
 **/
float groundAt( ivec2 c, vec4 a )
{
    vec2  P = vec2( c ) + 0.5;
    float sl = lv( gVar, 1.0, 0.0022, 0.0045 ), kl = lv( gVar, 2.0, 0.10, 0.28 );
    return -sl * dot( P - 0.5 * TileF, gDir ) + kl * luma( onTop( photoOf( P, a ), 2.5, topOf( cellAt( TCover, c ) ) ) )
           + 0.55 * a.z;
}

/**  The outflow from a cell with water d and level hi to a neighbour of level hj, when f flowed the step before.
 *
 * @param f   The outflow of the step before. (in)
 * @param hi  The level of the cell. (in)
 * @param hj  The level of its neighbour. (in)
 * @param d   The water in the cell. (in)
 *
 * @return
 *   The outflow of this step.
 **/
float pipe( float f, float hi, float hj, float d )
{
    return min( max( 0.97 * f + 0.11 * ( hi - hj ), 0.0 ), 0.24 * d );
}

/**  Rain that falls, runs together, carves the photo and carries its colours down (shallow water between virtual
 * pipes).
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 rivers( int tile, ivec2 c, vec4 v )
{
    if ( tile == TCover || tile == TWorkB )
        return v;
    vec4  a = cellAt( TMatter, c ), f = cellAt( TWorkA, c ), out_f, in_f, dn;
    float h = groundAt( c, a ) + a.w;
    for ( int k = 0; k < 4; ++k )
    {
        ivec2 n = c + Way[k];
        vec4  an = cellAt( TMatter, n );
        float hn = groundAt( n, an ) + an.w;
        out_f[k] = pipe( f[k], h, hn, a.w );
        bool outside = any( lessThan( n, ivec2( 0 ) ) ) || any( greaterThanEqual( n, Tile ) );
        in_f[k] = outside ? 0.0 : pipe( cellAt( TWorkA, n )[k ^ 1], hn, h, an.w );
        dn[k] = an.w;
    }
    if ( tile == TWorkA )
        return out_f;
    float go = gEnv * gPace, all = dot( out_f, vec4( 1.0 ) );
    float run = 0.5 * length( vec2( out_f.x - out_f.y + in_f.y - in_f.x, out_f.z - out_f.w + in_f.w - in_f.z ) ),
          bite = smoothstep( 0.0008, 0.02, run );
    vec2  P = vec2( c ) + 0.5;
    if ( tile == TMatter )
    {
        float d = max( a.w + dot( in_f, vec4( 1.0 ) ) - all, 0.0 );
        d += go * ( 0.00008 * ( 0.5 + hash21( P ) ) + 0.25 * drops( P, 16.0, 0.6 ) );
        v.z -= go * 0.007 * bite * max( 1.0 + v.z, 0.0 );
        v.w = d * ( 1.0 - mix( 0.015, 0.0014, gEnv ) );
        return v;
    }
    v = cellAt( TPigment, c ) * ( 1.0 - Dt / 14.0 ) * ( 1.0 - all / max( a.w, 1e-5 ) * 0.98 );
    for ( int k = 0; k < 4; ++k )
        v += cellAt( TPigment, c + Way[k] ) * ( in_f[k] / max( dn[k], 1e-5 ) ) * 0.98;
    return v
           + go * 0.018 * bite * max( 1.0 - v.a, 0.0 )
                 * vec4( onTop( photoOf( P, a ), 2.0, topOf( cellAt( TCover, c ) ) ), 1.0 );
}

// ---- frost ----

/**  Ice that grows in ferns and stars out of the germs of the great hits (a phase field and its warmth, after
 * Kobayashi): WorkA the ice, the warmth, the direction of its axes, its age; WorkB the coefficients of the
 * direction-dependent edge.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 *
 * Old ice melts, the first that grew at first, and once the water has cooled new ice finds room there.
 **/
vec4 frost( int tile, ivec2 c, vec4 v )
{
    vec4  w = cellAt( TWorkA, c );
    vec2  P = vec2( c ) + 0.5;
    float old = lv( gVar, 30.0, 9.0, 14.0 );
    if ( tile == TMatter )
    {
        v.w += ( ( 1.0 - gEnv ) * step( 3.0, gAge ) * 0.05 + step( old, w.w ) * 0.12 ) * w.x * Dt;
        return v;
    }
    if ( tile < TWorkA )
        return v;
    vec4 e = cellAt( TWorkA, c + ivec2( 1, 0 ) ), o = cellAt( TWorkA, c - ivec2( 1, 0 ) ),
         n = cellAt( TWorkA, c + ivec2( 0, 1 ) ), s = cellAt( TWorkA, c - ivec2( 0, 1 ) );
    vec2 g = 0.5 * vec2( e.x - o.x, n.x - s.x );
    if ( tile == TWorkB )
    {
        float de = lv( gVar, 4.0, 0.03, 0.05 ), th = dot( g, g ) > 1e-9 ? atan( -g.y, -g.x ) : 0.0,
              m = lk( gVar, 15.0, 3 ) == 2 ? 4.0 : 6.0;
        float k = 1.0 + de * cos( m * ( th - w.z ) ), kd = -m * de * sin( m * ( th - w.z ) );
        return vec4( k * k - 1.0, k * kd * g.x, k * kd * g.y, 0.0 );
    }
    vec4  l = lap9( TWorkA, c );
    vec4  b = cellAt( TWorkB, c ), be = cellAt( TWorkB, c + ivec2( 1, 0 ) ), bo = cellAt( TWorkB, c - ivec2( 1, 0 ) ),
          bn = cellAt( TWorkB, c + ivec2( 0, 1 ) ), bs = cellAt( TWorkB, c - ivec2( 0, 1 ) );
    float div = ( 1.0 + b.x ) * l.x + dot( 0.5 * vec2( be.x - bo.x, bn.x - bs.x ), g ) + 0.5 * ( bn.y - bs.y )
                - 0.5 * ( be.z - bo.z );
    float m = gEnv > 0.98 || gAge < 3.0 ? 0.2865 * atan( 10.0 * ( 1.0 - w.y ) ) : -0.045; // at the end it melts from
                                                                                          // its edges, in about two
                                                                                          // seconds
    float f = w.x, fn = f + 0.667 * ( 0.111 * div + f * ( 1.0 - f ) * ( f - 0.5 + m + 0.05 * ( stRand( 1 ) - 0.5 ) ) );
    fn = clamp( fn + gEnv * 3.0 * germs( P, 3.5, 0.4 ), 0.0, 1.0 );
    float T = w.y + 0.2 * l.y + ( lv( gVar, 3.0, 1.35, 1.7 ) + 0.12 * gMood ) * ( fn - f ), an = w.z;
    if ( w.w > old && f > 0.0 )
    {
        fn = max( f - Dt / 0.7, 0.0 );
        T = max( w.y, 0.9 );
    }
    if ( fn < 0.02 )
        T *= 1.0 - Dt / 4.0;
    if ( f < 0.02 )
    { // still water takes the direction of the ice beside it
        float top = 0.03;
        for ( int k = 0; k < 8; ++k )
        {
            vec4 q = cellAt( TWorkA, c + Ring8[k] );
            if ( q.x > top )
            {
                top = q.x;
                an = q.z + 0.05 * ( valueNoise2( P * 0.02 + 7.0 * seedP ) - 0.5 );
            }
        }
        for ( int i = 0; i < Events; ++i )
        {
            vec4 ev = ctl( CGreat + i );
            if ( ev.z < 0.1 && length( P - ev.xy ) < 8.0 )
                an = 6.2831853 * hash11( ev.w + 3.3 );
        }
    }
    float years = fn > 0.5 || ( w.w > old && fn > 0.0 ) ? w.w + Dt : fn > 0.0 ? max( w.w - 4.0 * Dt, 0.0 )
                                                                              : 0.0;
    if ( fn > 0.5 && f <= 0.5 )
    { // what fills a gap late is as old as the ice around it, and melts with it
        for ( int k = 0; k < 8; ++k )
        {
            vec4 q = cellAt( TWorkA, c + Ring8[k] );
            years = max( years, q.x > 0.5 ? q.w - 0.08 : 0.0 );
        }
    }
    return vec4( fn, T, an, years );
}

// ---- the photo below grows over the one on top ----

/**  Cushions of the photo below: a front that prefers the dark places of the one on top, grows old and dies back from
 * its oldest part.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 moss( int tile, ivec2 c, vec4 v )
{
    if ( tile != TCover )
        return v;
    vec4  b = cellAt( TCover, c );
    vec2  P = vec2( c ) + 0.5;
    float dark = 1.0 - luma( onTop( P / TileF, 3.0, topOf( b ) ) ),
          nz = valueNoise2( P * 0.09 + 9.0 * seedP ) * 0.6 + 0.4 * valueNoise2( P * 0.24 + 3.0 );
    float a = 0.42 - 0.38 * gEnv * gPace * ( 0.65 + 0.7 * dark ) + 0.5 * ( nz - 0.5 )
              - 0.12 * clamp( cellAt( TMatter, c ).w * 10.0, 0.0, 1.0 );
    float life = lv( gVar, 6.0, 6.0, 10.0 ) * ( 0.7 + 0.6 * nz );
    bool  lives = b.x > 0.5;
    if ( ( lives ? b.y > life : b.y > 0.0 ) || ( gEnv < 0.9 && gAge > 3.0 ) )
        a = 0.88;
    b.x += 0.2 * lap9( TCover, c ).x + 0.2 * b.x * ( 1.0 - b.x ) * ( b.x - a );
    if ( lives && b.y > life + 1.0 )
        b.x -= Dt / 0.8; // the oldest dies wherever it is, and its place rests for four seconds
    b.x = clamp( b.x + gEnv * 4.0 * germs( P, 5.0, 0.5 ), 0.0, 1.0 );
    b.y = b.x > 0.5 ? ( lives ? b.y + Dt : 0.0 ) : ( lives ? 4.0 : max( b.y - Dt, 0.0 ) );
    return vec4( b.xy, v.zw );
}

// ---- marbling ----

const float Stroke = 1.05; ///< seconds a drop spreads and a stroke of the comb takes: less than the great hits lie
                           ///< apart, so only one works

/**  Where the paint at a place was a step ago (xy); z: 1 fresh paint of the second photo, 2 fresh paint of the first,
 * 0 none: then xy is the place of the photo it shows.
 *
 * @param q  The place, in cells. (in)
 *
 * @return
 *   Where from, and which paint.
 **/
vec3 paintFrom( vec2 q )
{
    vec3 from = vec3( q, 0.0 );
    int  kind = lk( gVar, 14.0, 3 );
    for ( int i = 0; i < Events; ++i )
    {
        vec4  e = ctl( CGreat + i );
        float born = gAge - e.z, t0 = e.z / Stroke, h = hash11( e.w + 0.7 );
        if ( t0 > 1.0 || born < 0.0 )
            continue;
        vec2  d = from.xy - e.xy;
        float r2 = dot( d, d );
        if ( born < 12.0 )
        { // a drop that pushes all others aside
            float R = mix( 34.0, 66.0, h ), t1 = min( t0 + Dt / Stroke, 1.0 );
            float A0 = R * R * t0 * t0 * ( 3.0 - 2.0 * t0 ), A1 = R * R * t1 * t1 * ( 3.0 - 2.0 * t1 );
            if ( r2 < A1 )
            { // the drop itself: it wells up in the middle, what came first is its rim
                float rf = sqrt( max( R * R - A1 + r2, 0.0 ) );
                vec2  to = TileF * ( 0.2 + 0.6 * hash22( vec2( e.w * 3.1, 7.0 * seedP ) ) );
                return vec3( to + d / max( sqrt( r2 ), 1e-3 ) * rf * lv( gVar, 28.0, 0.35, 0.95 ),
                             mod( e.w, 2.0 ) < 0.5 ? 1.0 : 2.0 );
            }
            from.xy = e.xy + d * sqrt( 1.0 - ( A1 - A0 ) / r2 );
            continue;
        }
        float rate = ( 1.0 - cos( 6.2831853 * t0 ) ) / Stroke * Dt * inner( from.xy, 60.0 );
        if ( kind == 0 || ( kind == 2 && h < 0.5 ) )
        { // a stroke that winds it up
            float R = mix( 40.0, 95.0, h );
            from.xy = e.xy + rot2( ( h < 0.5 ? -4.5 : 4.5 ) * exp( -r2 / ( R * R ) ) * rate ) * d;
        }
        else
        { // a comb drawn through it
            float an = 1.5707963 * mod( e.w, 2.0 ) + 0.5 * ( h - 0.5 ), T = mix( 34.0, 70.0, h );
            vec2  u = vec2( cos( an ), sin( an ) );
            float x = dot( d, vec2( -u.y, u.x ) ), y = ( x - T * floor( x / T + 0.5 ) ) / ( 0.17 * T );
            from.xy -= u * 85.0 * exp( -y * y ) * rate;
        }
    }
    return from;
}

/**  Drops of both photos' colours that spread in rings, then combs and turns through them; at the end the colours
 * swim home.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 marble( int tile, ivec2 c, vec4 v )
{
    if ( tile >= TWorkA )
        return v;
    vec2 P = vec2( c ) + 0.5;
    vec3 f = paintFrom( P );
    if ( f.z > 0.5 )
    {
        if ( tile == TMatter )
            return vec4( f.xy - P, 0.0, 0.0 );
        return tile == TCover ? vec4( 0.0, 0.0, 0.0, f.z < 1.5 ? 1.0 : 0.0 ) : vec4( 0.0 );
    }
    vec2 d = f.xy - P;
    bool still = dot( d, d ) < 1e-9;
    if ( tile == TMatter )
    {
        vec4 a = still ? cellAt( TMatter, c ) : cellSharp( TMatter, f.xy );
        a.xy = ( a.xy + d ) * ( 1.0 - Dt / mix( 6.0, 60.0, gEnv ) );
        return vec4( a.xy, a.z * ( 1.0 - Dt / 20.0 ), a.w * ( 1.0 - Dt / 3.0 ) );
    }
    if ( tile == TPigment )
        return ( still ? cellAt( TPigment, c ) : max( cellSharp( TPigment, f.xy ), 0.0 ) ) * ( 1.0 - Dt / 16.0 );
    vec4 b = still ? cellAt( TCover, c ) : cellSharp( TCover, f.xy );
    if ( !still )
        b.zw = clamp( b.zw + 0.12 * b.zw * ( 1.0 - b.zw ) * ( b.zw - 0.5 ), 0.0, 1.0 ); // the edges stay sharp however
                                                                                        // far they are drawn out
    return gEnv < 0.99 && gAge > 3.0 ? v : flattened( b );
}

// ---- sand ----

/**  Ripples the wind blows into the sand: a wave equation of crests that wander, split and join (after Swift and
 * Hohenberg), awake where a gust of the music has loosened the sand: WorkA the crest, its curvature, how loose.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 sand( int tile, ivec2 c, vec4 v )
{
    vec2 P = vec2( c ) + 0.5;
    if ( tile == TMatter )
    {
        v.xy -= gDir * gEnv * gPace * 5.0 * clamp( cellAt( TWorkA, c ).z, 0.0, 1.0 ) * inner( P, 50.0 ) * Dt;
        return v;
    }
    if ( tile != TWorkA )
        return v;
    vec4  w = cellAt( TWorkA, c );
    float s = lv( gVar, 7.0, 1.9, 3.6 ), k2 = 1.15;
    vec2  u = gDir, q = P - u * 0.02 * gPace, t = vec2( -u.y, u.x );
    vec4  a = cellLin( TWorkA, q + s * u ), b = cellLin( TWorkA, q - s * u ), f = cellLin( TWorkA, q + s * t ),
          g = cellLin( TWorkA, q - s * t ), m = cellLin( TWorkA, q );
    float loose = max( w.z - Dt / 16.0, 0.0 );
    loose = min( loose + 1.5 * germs( P, 95.0, 0.9 ) + 0.4 * drops( P, 60.0, 0.7 )
                     + Dt / 14.0 * smoothstep( 3.0, 9.0, gAge )
                           * smoothstep( 0.35, 0.65, valueNoise2( P * 0.02 - 0.1 * gTime * gDir + 5.0 ) ),
                 1.4 );
    float r = mix( -0.6, 1.0, clamp( loose, 0.0, 1.0 ) ) * gEnv - 0.6 * ( 1.0 - gEnv );
    float x = m.x
              + 0.045
                    * ( r * m.x - ( a.y + b.y - 2.0 * m.y + k2 * m.y ) - m.x * m.x * m.x + 0.5 * m.x * ( a.x - b.x )
                        + 0.5 * ( f.x + g.x - 2.0 * m.x ) );
    x += 0.06 * ( stRand( 2 ) - 0.5 ) * clamp( loose, 0.0, 1.0 );
    x = mix( x,
             0.25
                 * ( cellAt( TWorkA, c + Way[0] ).x + cellAt( TWorkA, c + Way[1] ).x + cellAt( TWorkA, c + Way[2] ).x
                     + cellAt( TWorkA, c + Way[3] ).x ),
             0.03 );
    return vec4( clamp( x, -2.0, 2.0 ), a.x + b.x - 2.0 * m.x + k2 * m.x, loose, 0.0 );
}

// ---- fire ----

/**  Paper that glimmers away from the places a hit has lit and lets the second photo through.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 *
 * A place that has burnt rests for some seconds; the next front that comes over it burns its way back to the first
 * photo, so rings of the two run after each other: WorkA the heat, the ember, the way it burns (1 to the second photo,
 * -1 back), the rest.
 **/
vec4 fire( int tile, ivec2 c, vec4 v )
{
    vec2 P = vec2( c ) + 0.5;
    vec4 w = cellAt( TWorkA, c ), b = cellAt( TCover, c );
    bool alive = gEnv > 0.98 || gAge < 3.0;
    if ( tile == TCover )
    { // the edge stays smooth, and crumbs between two fronts vanish
        float z = b.z + 0.05 * lap9( TCover, c ).z + 0.08 * b.z * ( 1.0 - b.z ) * ( b.z - 0.5 );
        return vec4( v.xy, alive ? clamp( z + w.z * w.y * Dt / 0.3, 0.0, 1.0 ) : v.z, v.w );
    }
    if ( tile == TMatter || tile == TPigment )
    { // what was carried to a place burns with it
        float k = 1.0 - min( w.y * Dt / 0.06, 1.0 );
        return tile == TMatter ? vec4( v.xy * k, v.zw ) : v * k;
    }
    if ( tile != TWorkA )
        return v;
    vec4  a = cellAt( TMatter, c );
    vec2  uv = photoOf( P, a );
    float nz = 0.6 * valueNoise2( P * 0.06 + 5.0 * seedP ) + 0.4 * valueNoise2( P * 0.19 ),
          rest = lv( gVar, 12.0, 3.0, 5.5 );
    float two = topOf( b ),
          ign = 0.27 + 0.35 * clamp( luma( onTop( uv, 3.0, two ) ) - luma( onTop( uv, 7.0, two ) ), -0.3, 0.3 )
                + 0.34 * ( nz - 0.5 ) + clamp( 6.0 * a.w, 0.0, 1.0 );
    if ( alive && w.w <= 0.0 && w.x > ign )
        w.zw = vec2( b.z > 0.5 ? -1.0 : 1.0, rest + 0.45 );
    float on = alive ? smoothstep( rest, rest + 0.1, w.w ) : 0.0;
    float heat = w.x + 0.1 * lap9( TWorkA, c ).x - w.x * Dt / 0.22 + on * Dt * 14.0 * gPace
                 + gEnv * 3.0 * germs( P, 8.0, 0.5 );
    return vec4( heat, mix( w.y, on, Dt / 0.12 ), w.z, max( w.w - Dt, 0.0 ) );
}

// ---- tide ----

const float Rise = 0.42; ///< the share of a wave's time in which it comes in

/**  The sea at a place: x how far the place lies behind the water's edge (cells), y how the edge moves (up the shore:
 * +), z the wave's number, w 0..1 its way.
 *
 * @param P  The place, in cells. (in)
 *
 * @return
 *   How far behind the edge, the edge's pace, the wave and its way.
 **/
vec4 seaAt( vec2 P )
{
    float T = 8.5, k = floor( gAge / T ), f = gAge / T - k, h = hash11( k + 3.1 * gActNo + 0.5 );
    vec2  u = rot2( 1.1 * ( h - 0.5 ) ) * gDir, t = vec2( -u.y, u.x ), q = P - 0.5 * TileF;
    float far = abs( u.x ) * 320.0 + abs( u.y ) * 180.0, reach = min( 0.55 + 0.35 * k, 1.15 ) * ( 1.0 - 0.12 * h );
    float up = f < Rise ? 0.5 - 0.5 * cos( 3.14159265 * f / Rise )
                        : 0.5 + 0.5 * cos( 3.14159265 * ( f - Rise ) / ( 1.0 - Rise ) );
    float go = f < Rise ? 1.5707963 / Rise * sin( 3.14159265 * f / Rise )
                        : -1.5707963 / ( 1.0 - Rise ) * sin( 3.14159265 * ( f - Rise ) / ( 1.0 - Rise ) );
    float y = dot( q, t ), edge = 26.0 * sin( 0.013 * y + 2.0 * k + 0.3 * gAge )
                                  + 16.0 * ( valueNoise2( vec2( y * 0.03 + 9.0 * k, 0.4 * gAge ) ) - 0.5 )
                                  + 9.0 * ( valueNoise2( vec2( y * 0.09, 0.7 * gAge + 5.0 ) ) - 0.5 );
    float s = up * ( reach * 2.0 * far + edge ) - 12.0 * ( 1.0 - up );
    return vec4( s - dot( q, u ) - far - 60.0 * ( 1.0 - gEnv ), go * reach * 2.0 * far / T, k, f );
}

/**  Waves that wash over the canvas, smooth what stands and carry off what lies on it; the first brings the photo
 * that does not lie there, the next the other one again.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 tide( int tile, ivec2 c, vec4 v )
{
    vec2  P = vec2( c ) + 0.5;
    vec4  s = seaAt( P );
    float under = smoothstep( 0.0, 6.0, s.x );
    if ( tile == TMatter )
    {
        v.w = max( v.w, 0.12 * under );
        v.xyz *= 1.0 - under * Dt / 1.2;
        return v;
    }
    if ( tile == TCover )
    {
        vec4 b = flattened( cellAt( TCover, c ) );
        if ( gEnv < 0.99 && gAge > 3.0 )
            return v; // the last wave leaves what it has brought
        return vec4( b.x * ( 1.0 - under * Dt / 0.5 ), 0.0, v.z * ( 1.0 - under * Dt / 0.8 ),
                     mix( b.w, mod( s.z + gMost, 2.0 ) < 0.5 ? 1.0 : 0.0, under * Dt / 0.5 ) );
    }
    if ( tile == TPigment )
        return v * ( 1.0 - under * Dt );
    if ( tile != TWorkA )
        return v;
    vec4 w = cellLin( TWorkA, P - gDir * min( s.y, 0.0 ) * Dt * smoothstep( -4.0, 8.0, s.x ) );
    w.x = w.x * ( 1.0 - Dt / 2.6 ) + exp( -s.x * s.x / 18.0 ) * Dt * 3.0 * gEnv;
    return w;
}

// ---- a skin of reaction and diffusion ----

/**  Spots, mazes and corals of two stuffs that react and spread (after Gray and Scott), as fine as the photo is
 * there: WorkA one minus the food, the skin, the size of the pattern, the skin slowly, for the eye.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 skin( int tile, ivec2 c, vec4 v )
{
    if ( tile != TWorkA )
        return v;
    vec2  P = vec2( c ) + 0.5, uv = photoOf( P, cellAt( TMatter, c ) );
    vec4  w = cellAt( TWorkA, c ), a = vec4( 0.0 ), d = vec4( 0.0 );
    float two = topOf( cellAt( TCover, c ) ),
          fine = abs( luma( onTop( uv, 1.5, two ) ) - luma( onTop( uv, 4.5, two ) ) );
    float s = mix( w.z <= 0.0 ? 2.0 : w.z, mix( lv( gVar, 8.0, 1.1, 1.7 ), 0.72, smoothstep( 0.0, 0.14, fine ) ),
                   w.z <= 0.0 ? 1.0 : 0.003 );
    for ( int k = 0; k < 4; ++k )
    {
        a += cellLin( TWorkA, P + s * vec2( Ring8[k] ) );
        d += cellLin( TWorkA, P + s * vec2( Ring8[k + 4] ) );
    }
    vec4  l = 0.2 * a + 0.05 * d - w;
    int   k = lk( gVar, 9.0, 4 );
    vec2  fk = k == 0 ? vec2( 0.0545, 0.0620 ) : k == 1 ? vec2( 0.0367, 0.0630 )
                                             : k == 2   ? vec2( 0.0290, 0.0570 )
                                                        : vec2( 0.0390, 0.0588 );
    float way = lv( gVar, 9.5, 0.0, 6.283185 ); // and its kind goes to and fro in slow waves
    fk.y += 0.012 * ( 1.0 - gEnv ) + 0.0015 * ( luma( onTop( uv, 4.0, two ) ) - luma( onTop( uv, 9.0, two ) ) )
            + 0.0009 * sin( dot( P, vec2( cos( way ), sin( way ) ) ) / lv( gVar, 9.7, 38.0, 70.0 ) - 0.55 * gAge )
            - ( gMood > 0.0 ? 0.0011 : 0.0004 ) * gMood;
    float U = 1.0 - w.x, V = w.y, r = U * V * V;
    U += -l.x - r + fk.x * ( 1.0 - U );
    V += 0.5 * l.y + r - ( fk.x + fk.y ) * V;
    if ( gAge > 6.0 )
        V *= 1.0 - min( 8.0 * germs( P, lv( gVar, 8.3, 38.0, 70.0 ), 0.8 ), 1.0 ); // once it stands, a great hit clears
                                                                                   // a place, and it closes again
    else
        V += gEnv * 1.6 * germs( P, 6.0, 0.4 );
    V = min( V + gEnv * 0.5 * drops( P, 4.0, 0.3 ), 1.0 );
    if ( gAge < 6.0 )
        V += gEnv * 3.0 * Dt * ( 1.0 - cos( 9.424778 * gAge ) )
             * smoothstep( 0.988 - 0.05 * smoothstep( 0.02, 0.10, fine ), 1.0,
                           hash21( floor( P / 4.0 ) + 7.0 * floor( gAge * 1.5 ) ) ); // it breaks out first where the
                                                                                     // photo is fine
    V = clamp( V, 0.0, 1.0 );
    return vec4( 1.0 - clamp( U, 0.0, 1.0 ), V, s, w.w + ( V - w.w ) * Dt / 0.3 );
}

// ---- cracks ----

/**  Cracks that run out from a hit and gape, until lacquer runs through them; then they close, and others run in
 * other pieces: WorkA how wide, how far the crack still runs, the lacquer, how far that still runs.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 cracks( int tile, ivec2 c, vec4 v )
{
    if ( tile != TWorkA )
        return v;
    vec2  P = vec2( c ) + 0.5;
    vec4  w = cellAt( TWorkA, c );
    float far = 0.0, seam = 0.0, reach = lv( gVar, 10.0, 90.0, 170.0 ), at = mod( gAge, CrackTurn ),
          shut = smoothstep( 17.0, 19.5, at );
    for ( int k = 0; k < 8; ++k )
    {
        vec4  q = cellAt( TWorkA, c + Ring8[k] );
        float d = k < 4 ? 1.0 : 1.41;
        far = max( far, q.y - d );
        seam = max( seam, q.w - d );
    }
    for ( int i = 0; i < Events; ++i )
    {
        vec4 e = ctl( CGreat + i );
        if ( e.z < Dt * 1.5 && length( P - e.xy ) < 4.0 )
        {
            if ( at < 10.5 )
                far = max( far, reach );
            else
                seam = max( seam, 260.0 );
        }
    }
    float y = max( w.y, far ) - 0.002 * reach * Dt, g = max( w.w, seam );
    if ( at > CrackTurn - 0.1 )
        y = g = 0.0;
    return vec4(
        mix( w.x, clamp( max( y, 0.0 ) / reach * 1.6, 0.0, 1.0 ) * gEnv * ( 1.0 - shut ), Dt / mix( 1.2, 0.4, shut ) ),
        max( y, 0.0 ), mix( w.z, step( 1.0, g ) * gEnv, Dt / 0.8 ), g );
}

// ---- threads ----

/**  The tip of a thread in a cell (w its life, 0: none), none beyond the canvas.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   The tip.
 **/
vec4 tipAt( ivec2 c )
{
    return any( lessThan( c, ivec2( 0 ) ) ) || any( greaterThanEqual( c, Tile ) ) ? vec4( 0.0 ) : cellAt( TWorkA, c );
}

/**  Which of the eight cells around an empty one sends its tip into it: its way from there, or 9 9 where none does.
 *
 * @param c  The empty cell. (in)
 *
 * @return
 *   The way from the cell to the sender.
 **/
ivec2 comesTo( ivec2 c )
{
    int s = int( mod( stateFrame * 5.0, 9.0 ) + 0.5 );
    for ( int i = 0; i < 9; ++i )
    {
        int   k = i + s - ( i + s >= 9 ? 9 : 0 );
        ivec2 o = ivec2( k - 3 * ( k / 3 ) - 1, k / 3 - 1 );
        if ( o == ivec2( 0 ) )
            continue;
        vec4 q = tipAt( c + o );
        if ( q.w <= 0.0 )
            continue;
        vec2 to = vec2( o ) + q.xy + 0.7 * vec2( cos( q.z ), sin( q.z ) );
        if ( to.x >= -0.5 && to.x < 0.5 && to.y >= -0.5 && to.y < 0.5 )
            return o;
    }
    return ivec2( 9 );
}

/**  How much a great hit tears the net at a place: the tips there lose their ways for a second and find new ones.
 *
 * @param P  The place, in cells. (in)
 *
 * @return
 *   0 to 1.
 **/
float torn( vec2 P )
{
    return gAge > 7.0 ? min( germs( P, lv( gVar, 8.3, 45.0, 80.0 ), 1.0 ) / Dt, 1.0 ) : 0.0;
}

/**  A net of threads that finds its own ways (after the slime mould Physarum) and carries the photo's colours along
 * them: WorkA the tips (place in the cell, direction, life), WorkB their trail and the same slowly, for the eye.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 threads( int tile, ivec2 c, vec4 v )
{
    vec2 P = vec2( c ) + 0.5;
    vec4 got = cellAt( TWorkA, c );
    if ( tile == TWorkB )
    {
        vec4  w = cellAt( TWorkB, c ), l = lap9( TWorkB, c );
        float k = lv( gVar, 29.0, 0.0, 1.0 ), t = ( w.x + 0.12 * l.x ) * ( 0.965 - 0.1 * k )
                                                  + ( got.w > 0.0 ? ( 0.09 + 0.2 * k ) * ( 1.0 - torn( P ) ) : 0.0 );
        return vec4( t, w.y + 0.06 * l.y + ( t - w.y ) * Dt / 0.35, 0.0, 0.0 );
    }
    if ( tile == TPigment )
    {
        if ( got.w > 0.0 )
        { // a tip brings the colour along from where it was
            vec4 q = cellLin( TPigment, P + got.xy - 1.4 * vec2( cos( got.z ), sin( got.z ) ) ),
                 ph = vec4( onTop( photoOf( P, cellAt( TMatter, c ) ), 3.0, topOf( cellAt( TCover, c ) ) ), 1.0 );
            v = mix( v, mix( ph, q / max( q.a, 1e-3 ), smoothstep( 0.05, 0.3, q.a ) * 0.985 ), 0.25 );
        }
        return v + 0.02 * lap9( TPigment, c );
    }
    if ( tile != TWorkA )
        return v;
    if ( got.w > 0.0 )
    { // the tip that sits here goes on, if there is room
        vec2  to = got.xy + 0.7 * vec2( cos( got.z ), sin( got.z ) );
        ivec2 o = ivec2( floor( to + 0.5 ) );
        if ( o == ivec2( 0 ) )
            got.xy = to;
        else
        {
            bool outside = any( lessThan( c + o, ivec2( 0 ) ) ) || any( greaterThanEqual( c + o, Tile ) );
            if ( !outside && tipAt( c + o ).w <= 0.0 && comesTo( c + o ) == -o )
                return vec4( 0.0 );
            got.z = 6.2831853 * stRand( 5 ); // no room: another way
        }
    }
    else
    {
        ivec2 o = comesTo( c );
        if ( o.x == 9 )
        {
            float s = gEnv * ( 0.00002 + 0.0006 * ( 1.0 - smoothstep( 1.0, 6.0, gAge ) ) )
                      + gEnv * 6.0 * germs( P, 14.0, 0.5 );
            return stRand( 1 ) < s ? vec4( 0.0, 0.0, 6.2831853 * stRand( 2 ), 1.0 ) : vec4( 0.0 );
        }
        got = cellAt( TWorkA, c + o );
        got.xy += vec2( o ) + 0.7 * vec2( cos( got.z ), sin( got.z ) );
    }
    vec2  at = P + got.xy;
    float sa = lv( gVar, 11.0, 0.4, 0.95 ), sd = lv( gVar, 12.0, 8.0, 14.0 ) - 2.5 * gMood, z = got.z, r = stRand( 3 );
    float F = cellLin( TWorkB, at + sd * vec2( cos( z ), sin( z ) ) ).x,
          A = cellLin( TWorkB, at + sd * vec2( cos( z + sa ), sin( z + sa ) ) ).x,
          B = cellLin( TWorkB, at + sd * vec2( cos( z - sa ), sin( z - sa ) ) ).x;
    if ( torn( P ) > 0.3 )
        z += 3.0 * ( r - 0.5 );
    else if ( F < A && F < B )
        z += r < 0.5 ? 0.35 : -0.35;
    else if ( A > B && A > F )
        z += 0.35;
    else if ( B > A && B > F )
        z -= 0.35;
    return vec4( got.xy, z + 0.12 * ( stRand( 4 ) - 0.5 ), got.w - Dt / ( gEnv > 0.9 || gAge < 3.0 ? 30.0 : 1.5 ) );
}

/**  How strong a trail must be to be seen: more in the variants with thin threads.
 *
 * @return
 *   The threshold.
 **/
float thin()
{
    return lv( gVar, 29.0, 0.0, 0.18 );
}

// ---- streams ----

/**  The way along a photo's contours: around its lights one way, around its darks the other.
 *
 * @param P    The place, in cells. (in)
 * @param two  Which photo, 0 or 1 (onTop()). (in)
 *
 * @return
 *   The way, 0..1 long.
 **/
vec2 contour( vec2 P, float two )
{
    vec2 e = vec2( 9.0, 0.0 );
    vec2 g = vec2( luma( onTop( ( P + e.xy ) / TileF, 4.5, two ) ) - luma( onTop( ( P - e.xy ) / TileF, 4.5, two ) ),
                   luma( onTop( ( P + e.yx ) / TileF, 4.5, two ) ) - luma( onTop( ( P - e.yx ) / TileF, 4.5, two ) ) );
    return vec2( -g.y, g.x ) / ( length( g ) + 0.03 );
}

/**  The photo below rises as a relief where a hit has wetted the one on top (heightOf()), whose colours flow around
 * its shapes and back home again: WorkA how wet.
 *
 * @param tile  The tile. (in)
 * @param c     The cell. (in)
 * @param v     What the cell holds after its rest (rested()); 0 in the working tiles. (in)
 *
 * @return
 *   What the cell holds after this step.
 *
 * Along its own contours a photo flows without a change that could be seen.
 **/
vec4 stream( int tile, ivec2 c, vec4 v )
{
    vec2 P = vec2( c ) + 0.5;
    if ( tile == TWorkA )
    {
        vec4 w = cellAt( TWorkA, c );
        return vec4( clamp( w.x * ( 1.0 - Dt / 9.0 ) + 0.2 * lap9( TWorkA, c ).x
                                + gEnv * ( 1.6 * germs( P, 85.0, 0.9 ) + 0.4 * drops( P, 50.0, 0.6 ) ),
                            0.0, 1.5 ),
                     0.0, 0.0, 0.0 );
    }
    if ( tile != TMatter )
        return v;
    float T = lv( gVar, 16.0, 15.0, 22.0 );
    vec2  d = contour( P, 1.0 - topOf( cellAt( TCover, c ) ) ) * smoothstep( 0.0, 0.8, cellAt( TWorkA, c ).x ) * gEnv
              * gPace * inner( P, 40.0 ) * lv( gVar, 17.0, 20.0, 42.0 ) * sin( 6.2831853 * gAge / T ) * Dt;
    vec4  a = cellSharp( TMatter, P - d );
    return vec4( ( a.xy - d ) * ( 1.0 - Dt / mix( 5.0, 25.0, gEnv ) ) + 0.01 * lap9( TMatter, c ).xy, v.zw );
}

// ---- the heights and their light ----

/**  The height of everything that lies at a cell, in cells.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   The height, in cells.
 **/
float heightOf( ivec2 c )
{
    vec4  a = cellAt( TMatter, c ), w = cellAt( TWorkA, c ), b = cellAt( TCover, c );
    float h = 9.0 * a.z + 4.5 * gPuff * b.x - 3.0 * smoothstep( 0.3, 0.8, b.z ), on = smoothstep( 0.0, 1.0, gEnv );
    if ( gMend < 1.0 )
        h += 5.0 * mendAt( vec2( c ) + 0.5 ).y;
    if ( gProc == PFrost )
        h += on * w.x * ( 1.2 + 1.3 * ( 1.0 - exp( -0.45 * w.w ) ) );
    if ( gProc == PSand )
        h += on * 1.15 * lv( gVar, 7.0, 1.0, 1.7 ) * w.x;
    if ( gProc == PSkin )
        h += on * 3.0 * smoothstep( 0.08, 0.34, w.w );
    if ( gProc == PThreads )
        h += on * 5.0 * smoothstep( 0.1 + thin(), 1.4 + 1.5 * thin(), cellAt( TWorkB, c ).y );
    if ( gProc == PStream )
        h += on * smoothstep( 0.0, 0.8, w.x )
             * ( 3.0 * luma( onTop( photoOf( vec2( c ) + 0.5, a ), 2.0, topOf( b ) ) )
                 + 7.0 * luma( onTop( ( vec2( c ) + 0.5 ) / TileF, 2.5, 1.0 - topOf( b ) ) ) );
    return h;
}

/**  The lamp over a cell: xy the way to it, z how it climbs (cells per cell), w its strength there.
 *
 * @param P  The place, in cells. (in)
 *
 * @return
 *   The way to the lamp, its climb and its strength.
 **/
vec4 lampAt( vec2 P )
{
    vec2  d = gLantern.xy - P;
    float r = sqrt( dot( d, d ) + 500.0 );
    vec4  l = mix( vec4( cos( gLamp.x ), sin( gLamp.x ), gLamp.y, 1.0 ),
                   vec4( d / r, clamp( 90.0 / r, 0.35, 1.6 ), 0.66 + 0.6 * exp( -r * r / 50000.0 ) ), gLantern.z );
    l.xy /= max( length( l.xy ), 1e-3 );
    return l;
}

/**  The light's tile: x the height, yz its slope, w how much light the heights around let through (shadow and
 * closeness).
 *
 * @param c  The cell. (in)
 *
 * @return
 *   What the cell holds after this step.
 **/
vec4 lightStep( ivec2 c )
{
    vec4  me = cellAt( TLight, c ), l = lampAt( vec2( c ) + 0.5 );
    vec2  g = 0.5
              * vec2( cellAt( TLight, c + ivec2( 1, 0 ) ).x - cellAt( TLight, c - ivec2( 1, 0 ) ).x,
                      cellAt( TLight, c + ivec2( 0, 1 ) ).x - cellAt( TLight, c - ivec2( 0, 1 ) ).x );
    float sh = 0.0, near = 0.0;
    for ( int i = 1; i <= 10; ++i )
    { // towards the lamp: what stands in the way
        float d = 1.4 * float( i );
        sh = max( sh, ( cellLin( TLight, vec2( c ) + 0.5 + l.xy * d ).x - me.x - l.z * d ) / ( 1.5 + 0.35 * d ) );
    }
    for ( int k = 0; k < 8; ++k )
    { // all around: how deep the place lies
        vec2 q = vec2( Ring8[k] ) * ( k < 4 ? 5.0 : 3.5 );
        near += max( cellLin( TLight, vec2( c ) + 0.5 + q ).x - me.x, 0.0 )
                + 0.5 * max( cellLin( TLight, vec2( c ) + 0.5 + 2.2 * q ).x - me.x, 0.0 );
    }
    float light = ( 1.0 - 0.55 * ( 1.0 - gLantern.w ) * clamp( sh, 0.0, 1.0 ) )
                  / ( 1.0 + mix( 0.035, 0.07, gLantern.w ) * near );
    return vec4( heightOf( c ), g, stateFrame < 3.0 ? 1.0 : mix( me.w, light, 0.15 ) );
}

/**  One step of the field.
 *
 * @return
 *   What the cell under this fragment holds after the step.
 **/
vec4 stateStep()
{
    ivec2 ip = ivec2( gl_FragCoord.xy );
    if ( ip.y >= CtlRow )
        return controlStep( ip.x );
    ivec2 t = ip / Tile, c = ip - t * Tile;
    int   tile = t.x + 3 * t.y;
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, tile == TLight ? 1.0 : 0.0 );
    readControl( false );
    if ( tile == TLight )
        return lightStep( c );
    if ( tile >= TWorkA && ( gAge < 0.5 * Dt || gMend < 1.0 ) )
        return vec4( 0.0 );
    vec4 v = tile < TWorkA ? rested( tile, c ) : vec4( 0.0 );
    if ( gMend < 1.0 )
        return v * ( 1.0 - smoothstep( 0.0, 40.0, mendAt( vec2( c ) + 0.5 ).x ) * Dt / 0.3 );
    if ( gProc == PRivers )
        return rivers( tile, c, v );
    if ( gProc == PFrost )
        return frost( tile, c, v );
    if ( gProc == PMoss )
        return moss( tile, c, v );
    if ( gProc == PMarble )
        return marble( tile, c, v );
    if ( gProc == PSand )
        return sand( tile, c, v );
    if ( gProc == PFire )
        return fire( tile, c, v );
    if ( gProc == PTide )
        return tide( tile, c, v );
    if ( gProc == PSkin )
        return skin( tile, c, v );
    if ( gProc == PCrack )
        return cracks( tile, c, v );
    if ( gProc == PThreads )
        return threads( tile, c, v );
    return stream( tile, c, v );
}

// ---- the picture ----

/**  A smooth field of hills and hollows without a grid, 0..1 (sines that bend each other).
 *
 * @param q  The place. (in)
 *
 * @return
 *   The height, 0..1.
 **/
float wavy( vec2 q )
{
    q += 0.9 * sin( q.yx * 0.73 + vec2( 1.7, 4.1 ) );
    q = rot2( 1.1 ) * q;
    q += 0.8 * sin( q.yx * 0.91 + vec2( 0.3, 2.2 ) );
    return 0.5 + 0.5 * sin( q.x ) * sin( q.y * 1.07 + 0.8 );
}

/**  The cushions of the second photo at a place: x their height in cells (0: none there), yz the slope, w the
 * cushion's own number.
 *
 * @param c      The place, in cells. (in)
 * @param px     The size of a pixel, in cells: as wide are their edges. (in)
 * @param cover  How much of the pixel they cover, 0..1. (out)
 *
 * @return
 *   Height, slope and number.
 *
 * Two kinds: domes, and leaves that lie over each other.
 **/
vec4 cushions( vec2 c, float px, out float cover )
{
    float S = mod( gGrain, 100.0 );
    bool  leaf = gGrain > 100.0;
    vec2  c0 = floor( c / S );
    vec4  best = vec4( 0.0 ), second = vec4( 0.0 );
    vec2  rim = vec2( 0.0 ); // how much of the pixel these two cover
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = c0 + vec2( float( i ), float( j ) ),
                  q = ( id + 0.5 + 0.7 * ( hash22( id * 1.31 + 7.0 ) - 0.5 ) ) * S;
            vec2  b = cellLin( TCover, q ).xy; // they swell for a while after the front has passed
            float n = hash21( id + 3.0 ), r = S * smoothstep( 0.15, 0.95, b.x )
                                              * ( 0.35 + 0.65 * smoothstep( 0.0, 1.6, b.y ) )
                                              * ( leaf ? 0.8 + 0.25 * n : 0.6 + 0.35 * n );
            if ( r < 0.5 )
                continue;
            vec4  k = vec4( 0.0, 0.0, 0.0, hash21( id + 11.0 ) );
            float cut = 1.0;
            if ( leaf )
            {
                mat2  m = rot2( 9.0 * valueNoise2( q * 0.012 + 3.0 ) + 1.5 * ( n - 0.5 ) );
                vec2  l = ( c - q ) * m / r;
                float w = 0.5 * pow( max( 1.0 - l.x * l.x, 1e-4 ), 0.75 ) * ( 1.0 - 0.35 * l.x ),
                      y = l.y / max( w, 0.02 );
                if ( abs( l.x ) >= 1.0 || abs( y ) >= 1.0 )
                    continue;
                float vein = abs( fract( 4.5 * ( l.x - 0.55 * abs( l.y ) ) + n ) - 0.5 ) - 0.25;
                cut = clamp( r * min( ( 1.0 - abs( y ) ) * w, 0.5 - 0.5 * abs( l.x ) ) / px, 0.0, 1.0 );
                k.x = r * ( 0.25 + 0.75 * k.w ) + 0.35 * r * w * ( 1.0 - y * y );
                k.yz = m
                       * vec2( 0.35 * l.x + 0.35 * vein,
                               -1.1 * y + 0.5 * sign( l.y ) * smoothstep( 0.09, 0.0, abs( l.y ) ) );
            }
            else
            {
                float dd = dot( c - q, c - q );
                if ( dd >= r * r )
                    continue;
                k.x = sqrt( r * r - dd );
                k.yz = ( q - c ) / max( k.x, 0.15 * r );
            }
            if ( k.x > best.x )
            {
                second = best;
                best = k;
                rim = vec2( cut, rim.x );
            }
            else if ( k.x > second.x )
            {
                second = k;
                rim.y = cut;
            }
        }
    cover = leaf ? 1.0 - ( 1.0 - rim.x ) * ( 1.0 - rim.y ) : smoothstep( 0.0, 1.2, best.x );
    if ( second.x <= 0.0 )
        return best;
    if ( leaf )
        return mix( second, best, rim.x / max( cover, 1e-3 ) );
    float share = 0.5
                  - 0.5
                        * smoothstep( 0.0, 1.0,
                                      ( best.x - second.x ) / max( px * length( best.yz - second.yz ), 1e-3 ) );
    return mix( best, second, share ); // the seam between two domes, as wide as a pixel
}

/** A piece of a broken plate. */
struct Plate
{
    float d;    ///< the way to the nearest crack
    vec2  n;    ///< the direction to it
    float edge; ///< that crack's own number
    float id;   ///< the piece's own number
    vec2  mid;  ///< the way to the piece's middle
};

/**  The piece of a plate that is broken into cells of the size 1.
 *
 * @param z  The place, in pieces. (in)
 *
 * @return
 *   The piece.
 **/
Plate plateAt( vec2 z )
{
    vec2  c0 = floor( z ), f = z - c0, mr = vec2( 0.0 ), mg = vec2( 0.0 );
    float md = 8.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  g = vec2( float( i ), float( j ) ), r = g + hash22( ( c0 + g ) * 1.31 + 5.0 ) - f;
            float d = dot( r, r );
            if ( d < md )
            {
                md = d;
                mr = r;
                mg = g;
            }
        }
    Plate s = Plate( 8.0, vec2( 1.0, 0.0 ), 0.0, hash21( c0 + mg + 23.0 ), mr );
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2 g = mg + vec2( float( i ), float( j ) ), r = g + hash22( ( c0 + g ) * 1.31 + 5.0 ) - f;
            if ( dot( mr - r, mr - r ) < 1e-5 )
                continue;
            vec2  n = normalize( r - mr );
            float d = dot( 0.5 * ( mr + r ), n );
            if ( d < s.d )
            {
                s.d = d;
                s.n = n;
                s.edge = hash21( 2.0 * c0 + mg + g + 41.0 );
            }
        }
    return s;
}

/**  The brightest colours near a place of the photo on top: for gold, embers, foam.
 *
 * @param uv   The place in the photo. (in)
 * @param two  Which photo lies on top (topOf()). (in)
 *
 * @return
 *   The colour, its strongest part 1.
 **/
vec3 brightOf( vec2 uv, float two )
{
    vec3  best = vec3( 0.0 );
    float top = -1.0;
    for ( int i = 0; i < 5; ++i )
    {
        vec3  k = onTop( i == 0 ? uv : vec2( 0.2 + 0.6 * float( i & 1 ), i < 3 ? 0.25 : 0.75 ), i == 0 ? 5.0 : 6.0,
                         two );
        float l = luma( k ) * ( 1.0 + 0.8 * satOf( k ) );
        if ( l > top )
        {
            top = l;
            best = k;
        }
    }
    return best / max( max( best.r, max( best.g, best.b ) ), 0.05 );
}

/**  The cell a pixel sees: a look that slants goes down to the relief step by step.
 *
 * @param l  Where the pixel looks and how the look slants (lookAt()). (in)
 *
 * @return
 *   The cell.
 **/
vec2 seenCell( vec4 l )
{
    if ( gScope.x < 0.01 )
        return l.xy;
    float K = 1.5 * smoothstep( 0.0, 0.3, gScope.x ), z = 15.0 * K, dz = 30.0 * K / 26.0, over = 0.0;
    for ( int i = 0; i < 26; ++i )
    {
        float h = cellLin( TLight, l.xy + l.zw * ( z - dz ) ).x * K - ( z - dz );
        if ( h >= 0.0 )
        {
            z -= dz * over / max( over + h, 1e-4 );
            break;
        }
        over = -h;
        z -= dz;
    }
    return l.xy + l.zw * z;
}

/**  Fine needles along the way the ice has grown, 0..1 about 0.5.
 *
 * @param c    The place, in cells. (in)
 * @param way  The way the ice has grown there, a unit vector. (in)
 *
 * @return
 *   The height.
 **/
float needles( vec2 c, vec2 way )
{
    float s = 0.0;
    for ( int i = -4; i <= 4; ++i )
        s += ( 1.0 - 0.2 * abs( float( i ) ) ) * valueNoise2( ( c + way * float( i ) * 1.7 ) * 1.25 );
    return s / 5.0;
}

/** What a pixel shows before the light falls on it. */
struct Stuff
{
    vec2  at;    ///< the cell whose colours lie here
    vec2  slope; ///< how the surface climbs, cells per cell
    vec3  col;   ///< the colour
    float gloss; ///< how much it mirrors the lamp
    float lod;   ///< the photos' mip level where they are carried along
    float fine;  ///< the same where nothing is carried
    float dark;  ///< the photo's own fine relief here: its brightness against its surroundings
    float two;   ///< which photo lies on top: 0 the first, 1 the second (topOf())
};

/**  What a process does to the place the photo is read at, before it is read.
 *
 * @param s    What the pixel shows. (in,out)
 * @param c    The cell it looks at. (in)
 * @param wa   The working tile there (TWorkA). (in)
 * @param sea  The sea there (seaAt()). (in)
 * @param big  The piece of the broken plate there. (in)
 * @param on   How much the process shows, 0..1. (in)
 **/
void bend( inout Stuff s, vec2 c, vec4 wa, vec4 sea, Plate big, float on )
{
    if ( gProc == PSand )
        s.at -= s.slope * 7.0 * on; // the photo rides on the ripples
    if ( gProc == PTide )
        s.at += 5.0
                * ( vec2( wavy( c * 0.09 + vec2( 0.0, 0.9 * gAge ) ), wavy( c.yx * 0.08 + vec2( 3.0, -0.8 * gAge ) ) )
                    - 0.5 )
                * smoothstep( 0.0, 50.0, sea.x );
    if ( gProc == PCrack )
    { // the pieces turn, tilt and part
        float o = clamp( wa.x, 0.0, 1.0 ) * on;
        vec2  h = hash22( vec2( big.id * 91.0, 3.0 ) ) - 0.5, r = big.mid * lv( gVar, 13.0, 62.0, 110.0 );
        s.at += o * ( 20.0 * h + ( rot2( 0.9 * ( h.x + h.y ) ) * r - r ) );
        s.slope += 0.42 * o * h;
    }
}

/**  Water that runs: the photo below it, the colours it carries, and light that drifts along on it.
 *
 * @param s   What the pixel shows. (in,out)
 * @param c   The cell it looks at. (in)
 * @param a   The matter there (TMatter). (in)
 * @param m   The pigment there (TPigment). (in)
 * @param wa  The outflow there (TWorkA). (in)
 * @param on  How much the process shows, 0..1. (in)
 **/
void runningWater( inout Stuff s, vec2 c, vec4 a, vec4 m, vec4 wa, float on )
{
    float wet = smoothstep( 0.02, 0.24, a.w * 14.0 - 0.5 * s.dark ) * on;
    if ( wet <= 0.0 )
        return;
    vec2  run = vec2( wa.x - wa.y, wa.z - wa.w ), d = vec2( 0.0 );
    float v = length( run );
    vec2  u = run / max( v, 1e-4 );
    run = u * 13.0 * smoothstep( 0.0, 0.01, v );
    for ( int i = 0; i < 2; ++i )
    { // two fields of streaks that drift along and take turns
        float f = fract( 0.8 * gTime + 0.5 * float( i ) ), n = 0.0;
        vec2  q = c - run * ( f - 0.5 ) + 23.0 * float( i );
        for ( int k = -3; k <= 3; ++k )
            n += valueNoise2( ( q + u * 3.0 * float( k ) ) * 0.36 ) / 7.0;
        d += ( 1.0 - abs( 2.0 * f - 1.0 ) ) * ( n - 0.5 ) * vec2( -u.y, u.x );
    }
    vec3 pig = m.rgb / max( m.a, 1e-3 );
    s.col = mix( s.col, mix( s.col * 1.05, pig * 1.25, clamp( m.a * 0.7, 0.0, 0.6 ) ), wet );
    s.slope = mix( s.slope, 0.45 * s.slope + 1.8 * d * smoothstep( 0.0004, 0.006, v ), wet );
    s.gloss = mix( s.gloss, 1.6, wet );
}

/**  Ice: the photo seen through it, pale and broken by fine needles that point the way it grew.
 *
 * @param s   What the pixel shows. (in,out)
 * @param c   The cell it looks at. (in)
 * @param wa  The ice there (TWorkA). (in)
 * @param on  How much the process shows, 0..1. (in)
 **/
void iceOn( inout Stuff s, vec2 c, vec4 wa, float on )
{
    float ice = smoothstep( 0.3, 0.75, wa.x ) * on;
    if ( ice <= 0.0 )
        return;
    vec2  e = vec2( 2.5, 0.0 ), g = vec2( cellLin( TWorkA, c + e.xy ).w - cellLin( TWorkA, c - e.xy ).w,
                                          cellLin( TWorkA, c + e.yx ).w - cellLin( TWorkA, c - e.yx ).w );
    vec2  way = -g / max( length( g ), 0.05 );
    float n = needles( c, way ) - 0.5, rim = 4.0 * wa.x * ( 1.0 - wa.x ),
          ring = 0.5 + 0.5 * cos( 5.0 * ( gAge - wa.w ) );
    vec2  across = vec2( -way.y, way.x );
    vec3  seen = onTop( ( s.at + 9.0 * n * across ) / TileF, s.lod + 1.3, s.two ),
          pale = onTop( s.at / TileF, 6.0, s.two );
    pale /= max( max( pale.r, max( pale.g, pale.b ) ), 0.1 );
    float l = 0.62 + 0.9 * n + 0.05 * ring;
    seen = mix( seen * 1.08, pale * l, 0.42 + 0.3 * smoothstep( 0.0, 0.25, n ) ) + 0.07 * pale;
    s.col = mix( s.col, seen, ice ) + 0.25 * pale * rim * on;
    s.slope += ice * 1.3 * n * across;
    s.gloss = mix( s.gloss, 1.3, ice );
}

/**  What the process lays over the photo before the light falls on it.
 *
 * @param s   What the pixel shows. (in,out)
 * @param c   The cell it looks at. (in)
 * @param a   The matter there (TMatter). (in)
 * @param m   The pigment there (TPigment). (in)
 * @param wa  The working tile there (TWorkA). (in)
 * @param wb  The second working tile there (TWorkB). (in)
 * @param on  How much the process shows, 0..1. (in)
 **/
void wear( inout Stuff s, vec2 c, vec4 a, vec4 m, vec4 wa, vec4 wb, float on )
{
    if ( gProc == PRivers )
        runningWater( s, c, a, m, wa, on );
    if ( gProc == PFrost )
        iceOn( s, c, wa, on );
    if ( gProc == PThreads )
    {
        vec3 pig = m.rgb / max( m.a, 1e-3 ), k = pig / max( max( pig.r, max( pig.g, pig.b ) ), 0.2 );
        s.col = mix( s.col, mix( pig, k, 0.6 ) * 1.1, smoothstep( 0.12 + thin(), 0.5 + 1.5 * thin(), wb.y ) * on );
    }
    if ( gProc == PSkin )
    {
        float t = smoothstep( 0.12, 0.26, wa.w ) * on;
        s.col = mix( s.col, onTop( c / TileF, s.fine, 1.0 - s.two ) * 1.05, t );
        s.gloss = mix( s.gloss, 0.9, t );
    }
    if ( gProc == PSand && lk( gVar, 18.0, 2 ) == 1 )
        s.col = mix( s.col, onTop( s.at / TileF, s.lod, 1.0 - s.two ), smoothstep( -0.25, -0.75, wa.x ) * on );
}

/**  The gap between two pieces: the other photo far below, or lacquer in the photo's brightest colour.
 *
 * @param col    The colour of the pieces, lit. (in)
 * @param s      What the pixel shows. (in)
 * @param c      The cell it looks at. (in)
 * @param wa     The cracks there (TWorkA). (in)
 * @param big    The large piece there. (in)
 * @param small  The splinter there. (in)
 * @param px     The size of a pixel, in cells. (in)
 * @param on     How much the process shows, 0..1. (in)
 *
 * @return
 *   The colour with the gaps.
 **/
vec3 gapOn( vec3 col, Stuff s, vec2 c, vec4 wa, Plate big, Plate small, float px, float on )
{
    float S = lv( gVar, 13.0, 62.0, 110.0 ), o = clamp( wa.x, 0.0, 1.0 ) * on, o2 = smoothstep( 0.4, 1.0, o ),
          wide = 7.0 * o * o * ( 0.4 + 1.1 * big.edge ) + 0.5 * o;
    float e = big.d * S - wide, e2 = small.d * S / 3.3 - 0.8 * o2 * small.edge, soft = max( 0.75 * px, 0.25 );
    float to = dot( big.n, lampAt( c ).xy ), from = mix( -e, 2.0 * wide + e, smoothstep( -0.25, 0.25, to ) ); // the way
                                                                                                              // from
                                                                                                              // the
                                                                                                              // piece
                                                                                                              // that
                                                                                                              // stands
                                                                                                              // before
                                                                                                              // the
                                                                                                              // lamp
    vec3  gold = brightOf( s.at / TileF, s.two )
                 * ( 0.80 + 0.16 * wavy( c * 0.16 ) - 0.42 * to * clamp( 1.0 + e / max( wide, 0.5 ), 0.0, 1.0 ) );
    vec3  deep = onTop( ( c + 2.0 * s.slope ) / TileF, s.fine, 1.0 - s.two )
                 * ( 0.22 + 0.78 * smoothstep( 0.0, 6.0, from ) ) * ( 0.6 + 0.4 * smoothstep( 0.0, 2.0, -e ) );
    float lac = smoothstep( 0.2, 0.8, wa.z ), lip = smoothstep( 2.4, 0.0, e ) * smoothstep( 0.03, 0.2, o );
    col *= 1.0 + 0.45 * lip * clamp( to, -0.8, 1.0 );
    col = mix( col, mix( col * 0.25, gold, lac ),
               smoothstep( soft, -soft, e2 ) * smoothstep( 0.4, 0.6, o ) * on * 0.8 );
    return mix( col, mix( deep, gold, lac ), smoothstep( soft, -soft, e ) * smoothstep( 0.02, 0.1, o ) * on );
}

/**  The sea over the shore: light on its ground, a bright lip, and foam that runs ahead and stays behind in lace.
 *
 * @param col   The colour of the ground, lit. (in)
 * @param s     What the pixel shows. (in)
 * @param c     The cell it looks at. (in)
 * @param wa    The foam there (TWorkA). (in)
 * @param sea   The sea there (seaAt()). (in)
 * @param webs  How far the nearest line lies in three webs: the light's, the coarse foam's, the fine foam's. (in)
 * @param on    How much the process shows, 0..1. (in)
 *
 * @return
 *   The colour under the sea.
 **/
vec3 seaOn( vec3 col, Stuff s, vec2 c, vec4 wa, vec4 sea, vec3 webs, float on )
{
    vec3 pale = brightOf( s.at / TileF, s.two );
    pale = mix( vec3( luma( pale ) ), pale, 0.55 );
    float wet = smoothstep( 0.0, 2.0, sea.x + 3.0 * s.dark ) * on,
          web = exp( -9.0 * webs.x ) * smoothstep( 4.0, 40.0, sea.x );
    col = mix( col, col * ( 0.80 + 0.62 * web ) + 0.05 * pale * web, wet );
    col += 0.18 * pale * exp( -sea.x * sea.x / 5.0 ) * on;
    float head = smoothstep( -1.0, 4.0, sea.x ) * exp( -max( sea.x, 0.0 ) / 26.0 )
                 * smoothstep( 10.0, 90.0, sea.y ); // it runs ahead of a wave that comes in
    float foam = clamp( wa.x + 1.5 * head, 0.0, 1.8 ), fine = webs.z, lace = min( webs.y, 0.55 * fine + 0.12 );
    float body = 0.80 + 0.24 * wavy( c * 0.21 ) - 0.18 * smoothstep( 0.08, 0.45, fine );
    float f = smoothstep( 0.0, 0.22, foam * 0.42 - lace ) * ( 0.45 + 0.5 * smoothstep( 0.2, 1.1, foam ) );
    return mix( col, pale * body, clamp( f, 0.0, 0.93 ) * on );
}

const vec2 Plain = vec2( 0.55125, 0.98 ); ///< the whole photo in a 16:9 frame, a little of its border cut off

/** The scene. */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float asp = resolution.x / resolution.y, fit_a = min( 1.0, 1.7777778 / asp );
    if ( labClock.w > 0.5 )
    { // a tiny trial picture of the engine: the photo alone
        vec2 plain = 0.5 + p * Plain * fit_a;
        photoDepthOut( photoDepthLod( plain, 0.0 ) );
        finish( imgLod( plain, 0.0 ) * 1.15 );
        return;
    }
    readControl( true );
    vec4  look = lookAt( p * fit_a );
    vec2  c = seenCell( look );
    float px = viewScale() * 360.0 * fit_a / resolution.y
               * mix( 1.0, 1.0 + 0.6 * length( look.zw ), smoothstep( 0.0, 0.2, gScope.x ) );
    float base = max( log2( px * 2.84 ) - 0.35, 0.0 ), on = smoothstep( 0.0, 1.0, gEnv );
    vec4 a = cellSoft( TMatter, c ), m = cellSoft( TPigment, c ), li = cellSoft( TLight, c ), b = cellSoft( TCover, c );
    vec4  wa = gProc == PMarble || gProc == PMoss || gProc == PThreads ? vec4( 0.0 ) : cellSoft( TWorkA, c ),
          wb = gProc == PThreads ? cellSoft( TWorkB, c ) : vec4( 0.0 );
    vec4  sea = gProc == PTide ? seaAt( c ) : vec4( -99.0, 0.0, 0.0, 0.0 );
    Plate net[3];
    net[0] = Plate( 8.0, vec2( 1.0, 0.0 ), 0.0, 0.0, vec2( 0.0 ) );
    net[1] = net[2] = net[0];
    if ( gProc == PCrack || gProc == PTide )
    { // the plates of the cracks, or the webs of light and foam on the sea
        vec2 z = ( c + 7.0 * ( vec2( fbm3( c * 0.045 ), fbm3( c * 0.045 + 31.0 ) ) - 0.45 ) )
                     / lv( gVar, 13.0, 62.0, 110.0 )
                 + 19.0 * floor( gAge / CrackTurn ),
             z0 = z + 3.0, z1 = z * 3.3 + 11.0, z2 = z;
        if ( gProc == PTide )
        {
            z0 = c * 0.05;
            z0 += 0.30 * sin( z0.yx * 2.3 + vec2( 0.9, -1.1 ) * gAge )
                  + 0.12 * sin( z0.yx * 5.1 + vec2( -1.4, 1.2 ) * gAge );
            z1 = c * 0.15 + 0.25 * vec2( sin( 0.7 * gAge + 0.31 * c.y * 0.15 ), cos( 0.6 * gAge + 0.4 * c.x * 0.15 ) );
            z2 = z1 * 1.9 + 7.0;
        }
        for ( int i = 0; i < ( gProc == PTide ? 3 : 2 ); ++i )
            net[i] = plateAt( i == 0 ? z0 : i == 1 ? z1
                                                   : z2 );
    }
    Stuff s = Stuff( c + a.xy, li.yz, vec3( 0.0 ), gLamp.z, base, base, 0.0, topOf( vec4( b.xy, 0.0, b.w ) ) );
    bend( s, c, wa, sea, net[0], on );
    vec2 dx = dFdx( s.at ), dy = dFdy( s.at );
    s.lod = clamp( 0.5 * log2( max( max( dot( dx, dx ), dot( dy, dy ) ), 1e-6 ) ) + 1.16, base, base + 6.0 ); // where
                                                                                                              // two
                                                                                                              // that
                                                                                                              // came
                                                                                                              // from
                                                                                                              // far
                                                                                                              // apart
                                                                                                              // meet,
                                                                                                              // their
                                                                                                              // mean
    vec2 uv = s.at / TileF;
    s.col = onTop( uv, s.lod, s.two );
    s.dark = luma( onTop( uv, 3.0, s.two ) ) - luma( s.col );
    float burnt = 0.0;
    vec3  below = vec3( 0.0 );
    if ( b.z > 0.003 || a.z < -0.5 )
        below = onTop( uv, s.lod, 1.0 - s.two );
    if ( b.z > 0.003 )
    { // burnt: a brown edge, then the hole
        float z = b.z
                  + 0.35 * ( 0.5 * valueNoise2( c * 0.6 ) + 0.5 * valueNoise2( c * 1.7 ) - 0.5 + 0.8 * s.dark )
                        * smoothstep( 0.0, 0.3, b.z );
        burnt = smoothstep( 0.6, 0.66, z );
        vec3 first = s.col;
        s.dark = mix( s.dark, luma( onTop( uv, 3.0, 1.0 - s.two ) ) - luma( below ), burnt );
        s.col = mix( first * mix( 1.0, 0.12, smoothstep( 0.08, 0.5, z ) ), below, burnt );
        below = mix( below, first, burnt );
        s.two = either( s.two, burnt );
    }
    float cut = smoothstep( -0.6, -0.72, a.z - 0.1 * s.dark ); // where the water has cut deep, the other photo lies
                                                               // below
    s.col = mix( s.col, below, cut );
    s.two = either( s.two, cut );
    s.col = mix( s.col, m.rgb / max( m.a, 1e-3 ),
                 gProc == PThreads || gProc == PRivers ? 0.0 : clamp( m.a * 0.5, 0.0, 0.6 ) );
    wear( s, c, a, m, wa, wb, on );
    if ( gProc != PRivers )
    { // what is still wet
        float wet = smoothstep( 0.02, 0.1, a.w );
        s.col *= mix( 1.0, 0.75, wet );
        s.gloss = max( s.gloss, 0.7 * wet );
    }
    if ( gPuff > 0.02 && b.x > 0.02 )
    { // the photo below grows over it, in cushions or leaves
        float S = mod( gGrain, 100.0 ), far = 0.2 * S, k1, dim;
        vec4  k = cushions( c, px, k1 ), up = lampAt( c ), high = cushions( c + far * up.xy, 0.13 * S, dim ); // what
                                                                                                              // stands
                                                                                                              // between
                                                                                                              // this
                                                                                                              // place
                                                                                                              // and the
                                                                                                              // lamp
        dim *= smoothstep( 0.0, 0.2 * S, high.x - far * min( up.z, 0.7 ) - k.x * k1 ) * smoothstep( 0.0, 0.5, gPuff );
        k1 *= smoothstep( 0.0, 0.5, gPuff );
        s.slope = mix( s.slope, s.slope * 0.3 + 0.8 * k.yz, k1 );
        s.col = mix( s.col,
                     onTop( c / TileF, s.fine, 1.0 - either( smoothstep( 0.42, 0.58, b.w ), burnt ) )
                         * mix( 0.55, 1.12, clamp( k.x * 0.11, 0.0, 1.0 ) ) * ( 0.78 + 0.44 * k.w ),
                     k1 )
                * ( 1.0 - ( 0.68 - 0.3 * gLantern.w ) * dim );
    }
    // the light on the heights
    vec4  lp = lampAt( c );
    vec3  lamp = normalize( vec3( lp.xy, lp.z * 1.6 ) ), n = normalize( vec3( -s.slope * gLamp.w, 1.0 ) ),
          eye = normalize( vec3( look.zw, 1.0 ) ), h = normalize( lamp + eye );
    float light = mix( 1.0, min( max( dot( n, lamp ), 0.0 ) / lamp.z, 1.7 ), mix( 0.74, 0.4, gLantern.w ) )
                  * mix( 0.25, 1.0, li.w ) * lp.w;
    vec3  shine = onTop( uv, 5.0, s.two );
    shine /= max( max( shine.r, max( shine.g, shine.b ) ), 0.1 );
    vec3 col = s.col * light
               + shine * 0.5 * s.gloss * li.w * lp.w
                     * max( pow( max( dot( n, h ), 0.0 ), 60.0 ) - pow( max( h.z, 0.0 ), 60.0 ), 0.0 );
    if ( gProc == PCrack )
        col = gapOn( col, s, c, wa, net[0], net[1], px, on );
    if ( gProc == PFire )
    {
        vec3  f = brightOf( s.at / TileF, s.two );
        float breath = 0.65 * valueNoise2( c * 0.11 + vec2( 0.0, 0.7 * gAge ) )
                       + 0.35 * valueNoise2( c * 0.45 - vec2( 0.6 * gAge, 0.0 ) ),
              z = wa.y * smoothstep( 0.02, 0.3, b.z )
                  * ( 1.0 - 0.85 * smoothstep( 0.4, 0.66, b.z + 0.25 * ( breath - 0.5 ) ) );
        col = mix( col, f * mix( f, vec3( 1.0 ), smoothstep( 0.4, 0.9, z ) ) * ( 0.5 + 0.9 * breath ),
                   smoothstep( 0.05, 0.6, z ) * on );
        col += s.col * f * 1.0 * smoothstep( 0.02, 0.5, wa.x ) * ( 1.0 - smoothstep( 0.1, 0.4, b.z ) ) * on;
    }
    if ( gProc == PTide )
        col = seaOn( col, s, c, wa, sea, vec3( net[0].d, net[1].d, net[2].d ), on );
    photoDepthOut( photoDepthLod( s.at / TileF, s.lod ) );
    finish( voiceRoles( max( col, 0.0 ) * 1.15, p ) );
}
