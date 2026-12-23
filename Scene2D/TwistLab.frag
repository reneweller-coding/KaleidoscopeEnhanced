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
 *  comes back, moves of one to three steps) and its length (two to nine moves), the third the room it stands in
 *  (the open plane, mirrored rooms, a six-fold or a four-fold kaleidoscope, a honeycomb of mirrors -- reflections
 *  are rigid too), the fourth how a move is carried out (one at a time, in canon, as a wave from cell to cell,
 *  never quite at rest).  The walk changes one stage at a time and cross-fades; a new section changes all four.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float seedP; ///< Seed knob: the walk's seed.
uniform float cellP; ///< Cell size knob, 0..1.
uniform float turnP; ///< Turn knob: how far a move turns.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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
    uv = mirrorUV( uv );
    float w0 = interpolation * photoDepthAmt.x, w1 = ( 1.0 - interpolation ) * photoDepthAmt.y;
    // The sum as it is, not divided by w0 + w1: divided, a photo with a map stood at its full depth from the first
    // frame of the cross-fade out of a photo without one (and to the last frame of the fade into one), and whatever
    // a scene does with the depth came or went in one frame (ChainLab2D in the SpaceAmbient show,
    // Tools/fade_screen.py, 03.12.2026).  Two photos with maps sum to 1 as before.
    return w0 * textureLod( tex0, uv, lod ).a + w1 * textureLod( tex1, uv, lod ).a;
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


// ---- the lab's walk ----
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
/** The share of an epoch a class change takes to cross-fade. */
const float LabFade = 0.2;
/** The classes of the four slots, for each of the (up to four) looks the walk blends. */
ivec4 gLabK[4];
/** The weights of those looks. */
float gLabW[4];
/** The variants (0..99) of the four slots' classes, for each of the looks the walk blends: a class is a family of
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

/**  A class of a slot in an epoch: a hash of the slot, the epoch and the walk's seed.
 *
 * @param s     The slot, 0..3. (in)
 * @param e     The epoch (a whole number). (in)
 * @param seed  The walk's seed. (in)
 * @param n     The number of classes in the slot. (in)
 *
 * @return
 *   The class, 0..n-1.
 **/
int labCls( int s, float e, float seed, int n )
{
    return int(
        min( floor( hash21( vec2( e * 1.7 + seed, float( s ) * 9.13 + 2.1 ) ) * float( n ) ), float( n - 1 ) ) );
}

/**  The lab's walk through its vocabulary, into gLabK (class of every slot) and gLabW (weight of each look).
 *
 * @param seed    The walk's seed, rolled once per activation. (in)
 * @param n       The number of classes of each slot (0: the slot is not used). (in)
 * @param period  The epoch's length in units of the clock (1: about twenty seconds). (in)
 *
 * The slots change one after another (each takes a fifth of an epoch to cross-fade, the others stand), so a look
 * differs from the one it fades into by one class; a new section of the music re-rolls every slot (the old look fades
 * out over eight seconds).  The clock is the music's own advance with a floor of an epoch a minute.  The labPin knobs
 * hold a slot on a class (1 + class), for tests.
 **/
void labWalk( float seed, ivec4 n, float period )
{
    int   n_s = max( int( n.x > 0 ) + int( n.y > 0 ) + int( n.z > 0 ) + int( n.w > 0 ), 1 );
    float clk = ( 0.9 * sceneAdvance + sceneTime / 75.0 ) / period + fract( seed * 0.37 ) * 0.8;
    float m = smoothstep( 0.0, 8.0, audioSectionAge );
    if ( audioSectionPrev == audioSectionId )
        m = 1.0;
    for ( int j = 0; j < 2; ++j )
    {
        float sd = seed + 0.713 * ( j == 0 ? audioSectionPrev : audioSectionId );
        ivec4 base = ivec4( 0 ), alt = ivec4( 0 ), vbase = ivec4( 0 ), valt = ivec4( 0 );
        int   fs = 0;
        float ff = 0.0;
        for ( int s = 0; s < 4; ++s )
        {
            if ( n[s] <= 0 )
                continue;
            float w = clk + float( s ) / float( n_s );
            float e = floor( w );
            // The next epoch's number through an integer: handed over as `e + 1.0`, the compiler folds the sum into
            // the hash's own arithmetic (e * 1.7 + seed), and the class and the variant a slot fades TO were not the
            // ones it HAS an epoch later -- measured on the GPU, the variant differed in 23 % of the handovers and
            // the class in 2 %: the look jumped in the frame its cross-fade ended (LayerCutLab, 02.12.2026).
            float e1 = float( int( e ) + 1 );
            base[s] = labCls( s, e, sd, n[s] );
            alt[s] = labCls( s, e1, sd, n[s] );
            vbase[s] = labVar( s, e, sd );
            valt[s] = labVar( s, e1, sd );
            float f = smoothstep( 1.0 - LabFade, 1.0, w - e );
            if ( f > 0.0 )
            {
                fs = s;
                ff = f;
            }
        }
        float wj = j == 0 ? 1.0 - m : m;
        ivec4 b2 = base, vb2 = vbase;
        b2[fs] = alt[fs];
        vb2[fs] = valt[fs];
        gLabK[2 * j] = base;
        gLabV[2 * j] = vbase;
        gLabW[2 * j] = wj * ( 1.0 - ff );
        gLabK[2 * j + 1] = b2;
        gLabV[2 * j + 1] = vb2;
        gLabW[2 * j + 1] = wj * ff;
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
        }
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
    // snare: a ring of the picture lights up in its own colours; the ring wanders slowly with the music's advance
    float rr = 0.27 + 0.05 * sin( 0.21 * sceneAdvance + 0.4 );
    float ring = exp( -( r - rr ) * ( r - rr ) / ( 0.035 * 0.035 ) );
    col *= 1.0 + 0.55 * k * clamp( audioSnare, 0.0, 1.0 ) * ring;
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

/**  The room the puzzle stands in: the plane folded by mirrors, rigidly.
 *
 * @param kind  The room, 0..4: none, mirrored rectangles, six wedges, four wedges, a honeycomb of mirrors. (in)
 * @param vi    The room's variant 0..99: its size, its turn. (in)
 * @param cell  The size of the puzzle's parts. (in)
 * @param rt    The slow turn of the wedges, in radians. (in)
 * @param p     The place. (in)
 *
 * @return
 *   The place in the room.
 **/
vec2 roomFold( int kind, int vi, float cell, float rt, vec2 p )
{
    if ( kind == 0 )
        return p;
    if ( kind == 1 )
    {
        vec2 room = vec2( lv( vi, 1.0, 0.7, 1.1 ), lv( vi, 2.0, 0.55, 0.85 ) );
        return ( mirrorUV( p / room + 0.5 ) - 0.5 ) * room;
    }
    if ( kind == 2 || kind == 3 )
    {
        float sec = kind == 2 ? 1.0471976 : 1.5707963;
        float r = length( p ), a = atan( p.y, p.x ) + rt;
        a = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec );
        return r * vec2( cos( a ), sin( a ) ) - vec2( lv( vi, 3.0, 0.1, 0.4 ), 0.05 );
    }
    float s = lv( vi, 4.0, 0.7, 1.1 );
    vec2  d = p - s * hexCentre( p / s );
    float a = atan( d.y, d.x );
    a = abs( mod( a + 0.5235988, 1.0471976 ) - 0.5235988 );
    return length( d ) * vec2( cos( a ), sin( a ) ) - vec2( 0.2 * s, 0.05 );
}

/**  One look of the lab: the photo after the last moves of the word.
 *
 * @param k     The classes: x the puzzle, y the word (its variant: the length), z the room, w how a move is carried
 *              out. (in)
 * @param kv    The variants of those classes. (in)
 * @param p0    The place. (in)
 * @param t     The word's clock, in moves. (in)
 * @param cell  The size of the parts. (in)
 * @param tn    How far a move turns, about 1. (in)
 * @param rt    The slow turn of the room's wedges. (in)
 * @param pan   The slow pan of the photo below the puzzle. (in)
 * @param sw    The swell. (in)
 * @param dep   The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 twistLook( ivec4 k, ivec4 kv, vec2 p0, float t, float cell, float tn, float rt, vec2 pan, float sw, out float dep )
{
    int  n = kv.y == 0 ? 4 : 2 + lk( kv.y, 1.0, 8 ); // the word's length: 2..9 moves in force
    vec4 tm = vec4( 0.8, 0.0, 0.0, 0.0 );
    if ( k.w == 1 )
        tm = vec4( lv( kv.w, 1.0, 2.0, 2.8 ), 0.0, 0.0, 0.0 );
    if ( k.w == 2 )
        tm = vec4( lv( kv.w, 2.0, 0.9, 1.3 ), lv( kv.w, 3.0, 1.0, 1.6 ), 0.0, 0.0 );
    if ( k.w == 3 )
        tm = vec4( lv( kv.w, 4.0, 1.4, 2.0 ), 0.0, lv( kv.w, 5.0, 0.1, 0.3 ), 1.1 * t );
    int   last = int( floor( t ) );
    float f = t - float( last );
    vec3  col = vec3( 0.0 );
    dep = 0.0;
    // the shards are photo at its own scale with hard cuts: four places in the pixel, so the cuts are smooth
    for ( int s = 0; s < 4; ++s )
    {
        vec2  o = vec2( s == 0 ? 0.125 : ( s == 1 ? -0.125 : ( s == 2 ? 0.375 : -0.375 ) ),
                        s == 0 ? 0.375 : ( s == 1 ? -0.375 : ( s == 2 ? -0.125 : 0.125 ) ) );
        vec2  p = p0 + o / resolution.y;
        float seam = 0.0;
        p = roomFold( k.z == 0 && k.x == 6 ? 1 : k.z, kv.z, cell, rt, p ); // the two wheels never stand alone in the
                                                                           // open plane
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
        vec2 uv = p * 0.5 + 0.5 + pan;
        col += imgLod( uv, 0.0 ) * ( 1.0 - ( 0.3 + 0.35 * sw ) * min( seam, 1.0 ) );
        if ( s == 0 )
            dep = photoDepthLod( uv, 1.0 );
    }
    return 0.25 * col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 8, 6, 5, 4 ), 1.0 );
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
            col += gLabW[i]
                   * twistLook( gLabK[i], gLabV[i], p, t, cell, tn, 0.02 * sceneTime + 0.5 * audioPhase, pan, sw, d );
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut( dsum / max( ws, 1e-3 ) );
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * 1.12, screenP() ) );
}
