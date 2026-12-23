#version 330 core
/*****************************************************************************\
 *                              BranchLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRANCH LAB: a chain that never chooses.
 *
 *  A map with several answers -- the two square roots of a place, its three cube roots, the two points a lens
 *  throws it from, the four mirror images of a room -- makes every other chain lab pick one (that is what a fold
 *  is).  This one follows them all: every stage sends every place on along each of its branches, so two to five
 *  stages end in a tree of four to thirty-two places of the photo, and the picture is what all of them say together
 *  (a transfer operator, where the other labs compose maps).  Because the answers are only ever taken together, no
 *  seam can show where one branch turns into another: roots, which tear every single-valued chain along a cut,
 *  close here by themselves.  The first stage picks the family of branches, the second the tree's depth and how its
 *  constants wander, the third who speaks for the tree (the leaf nearest to a wandering place, the farthest from
 *  it, the nearest to a ring round it, the nearest to a turning line, the nearest one in the light of all of them),
 *  the fourth the room below.  The walk changes one stage at a time and cross-fades; a new section changes all
 *  four.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how clearly one leaf leads the others: soft passages blend, loud ones cut crisply
 *    audioPhase      -> the turn of the branches against each other (integrated)
 *    audioSectionId/Age -> a new section re-rolls every stage
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *    phase
 *                       each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (the walk's seed), spreadP (how far the branches lie apart), leadP (how clearly one leaf leads),
 *  hueP.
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

uniform float seedP;   ///< Seed knob: the walk's seed, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float leadP;   ///< Lead knob: how clearly one leaf leads, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @depth
uniform vec2 photoDepthAmt; ///< 1 where the photo in tex0 (x) / tex1 (y) carries a depth map in its alpha channel, else
                            ///< 0.
uniform vec2 photoDepthWin; ///< Window depth of the photo's near end (x, depth 1) and far end (y, depth 0), from the
                            ///< host.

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

/**  The square root of a complex number (the branch with a positive real part).
 *
 * @param z  The number. (in)
 *
 * @return
 *   The root.
 **/
vec2 cRoot( vec2 z )
{
    // the larger part from the root, the smaller by division: as a difference of near equals it would be noise along
    // the cut, and a faint line would show there
    float m = sqrt( 0.5 * ( length( z ) + abs( z.x ) ) + 1e-9 );
    float o = abs( z.y ) / ( 2.0 * m );
    float sy = z.y < 0.0 ? -1.0 : 1.0;
    return z.x >= 0.0 ? vec2( m, sy * o ) : vec2( o, sy * m );
}

/**  One branch of a family at a place.
 *
 * @param kind  The family, 0..7: square roots, cube roots, the roots of z + 1/z, a mirror pair, three turns, a
 *              circle's inside and outside, four corners, five petals. (in)
 * @param vi    The family's variant 0..99. (in)
 * @param d     Which branch. (in)
 * @param s     The stage, 0 the first. (in)
 * @param w     The wandering constants of this stage: xy a place, z an angle. (in)
 * @param sp    How far the branches lie apart. (in)
 * @param z     The place, 0 the middle, about -1..1. (in)
 * @param g     The scale so far: how much the photo is magnified or shrunk. (inout) (in,out)
 *
 * @return
 *   The place on that branch.
 **/
vec2 branchOf( int kind, int vi, int d, int s, vec3 w, float sp, vec2 z, inout float g )
{
    float fd = float( d );
    if ( kind == 0 )
    {
        vec2 ro = cRoot( z - w.xy * sp );
        g *= 0.5 / max( length( ro ), 0.12 );
        return ( d == 0 ? ro : -ro ) * lv( vi, 1.0, 0.9, 1.2 );
    }
    if ( kind == 1 )
    {
        vec2  q = z - 0.7 * w.xy * sp;
        float ro = max( length( q ), 1e-4 ), a = atan( q.y, q.x ) / 3.0 + 2.0943951 * fd + 0.4 * w.z;
        float m = pow( ro, 0.3333333 );
        g *= 0.3333333 / max( m * m, 0.05 );
        return m * vec2( cos( a ), sin( a ) ) * lv( vi, 2.0, 0.8, 1.1 );
    }
    if ( kind == 2 )
    {
        vec2 q = z * lv( vi, 3.0, 1.4, 2.2 ) + 0.5 * w.xy;
        vec2 ro = cRoot( vec2( q.x * q.x - q.y * q.y, 2.0 * q.x * q.y ) - vec2( 4.0 * sp * 0.5, 0.0 ) );
        vec2 u = 0.5 * ( d == 0 ? q + ro : q - ro );
        g *= clamp( length( u ) / max( length( ro ), 0.15 ), 0.1, 4.0 );
        return u * 0.9;
    }
    if ( kind == 3 )
    {
        float a = w.z + 1.9 * float( s );
        vec2  n = vec2( cos( a ), sin( a ) );
        vec2  q = z - 0.35 * w.xy;
        if ( d == 1 )
            q -= 2.0 * ( dot( q, n ) - 0.35 * sp ) * n;
        g *= lv( vi, 4.0, 1.0, 1.25 );
        return q * lv( vi, 4.0, 1.0, 1.25 );
    }
    if ( kind == 4 )
    {
        float a = 2.0943951 * fd + 0.5 * w.z;
        vec2  c = 0.55 * sp * vec2( cos( a ), sin( a ) );
        float m = lv( vi, 5.0, 1.0, 1.4 );
        g *= m;
        return rot2( a + w.z ) * ( z - c ) * m;
    }
    if ( kind == 5 )
    {
        if ( d == 0 )
            return rot2( 0.6 * w.z ) * z;
        vec2  q = z - 0.5 * w.xy;
        float rr = max( dot( q, q ), 0.02 ), R = lv( vi, 6.0, 0.35, 0.7 ) * sp;
        g *= R / rr;
        return q * R / rr;
    }
    if ( kind == 6 )
    {
        vec2  c = vec2( d == 0 || d == 2 ? -1.0 : 1.0, d < 2 ? -1.0 : 1.0 );
        float m = lv( vi, 7.0, 1.0, 1.5 );
        g *= m;
        return rot2( 1.5707963 * fd + 0.3 * w.z ) * ( z - 0.45 * sp * c ) * m;
    }
    float a = 1.2566371 * fd + 0.4 * w.z;
    g *= 1.15;
    return rot2( -a ) * ( z - 0.6 * sp * vec2( cos( a ), sin( a ) ) ) * 1.15;
}

/**  One look of the lab: the photo at every leaf of the tree, heard together.
 *
 * @param k     The classes: x the family, y the depth and the wandering, z how the leaves are combined, w the room.
 *              (in)
 * @param kv    The variants of those classes. (in)
 * @param p     The place. (in)
 * @param t     The clock of the wandering. (in)
 * @param ph    The branches' turn, in radians. (in)
 * @param sp    How far the branches lie apart. (in)
 * @param lead  How clearly one leaf leads. (in)
 * @param pan   The slow pan over the photo. (in)
 * @param dep   The photo's depth where the leading colours are taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 branchLook( ivec4 k, ivec4 kv, vec2 p, float t, float ph, float sp, float lead, vec2 pan, out float dep )
{
    int b = k.x == 1 || k.x == 4 ? 3 : ( k.x == 6 ? 4 : ( k.x == 7 ? 5 : 2 ) ); // branches of a stage
    int K = k.y == 0 ? 2 : ( k.y == 1 ? 3 : ( k.y == 2 ? 4 : 5 ) );             // stages
    if ( b == 3 )
        K = min( K, 3 );
    if ( b > 3 )
        K = 2;
    if ( k.x == 0 || k.x == 2 )
        K = min( K, 4 );
    // roots draw the plane together stage by stage and would show the photo as a blur: it is laid out finer below them
    float fine = 0.32
                 * ( k.x == 0 ? pow( 1.85, float( K ) )
                              : ( k.x == 1 ? pow( 2.7, float( K ) ) : ( k.x == 2 ? pow( 2.1, float( K ) ) : 1.0 ) ) );
    int   M = 1;
    for ( int s = 0; s < K; ++s )
        M *= b;
    vec3 w[5];
    for ( int s = 0; s < 5; ++s )
    {
        float fs = float( s );
        float a = lv( kv.y, 1.0, 0.8, 1.2 ) * t + 1.7 * fs + lv( kv.y, 2.0, 0.0, 6.0 );
        w[s] = vec3( 0.55 * cos( a ), 0.55 * sin( a * lv( kv.y, 3.0, 0.6, 0.95 ) + 0.8 ),
                     ph * ( s == 1 || s == 3 ? -1.0 : 1.0 ) + 0.9 * fs );
    }
    vec2 z0 = p * lv( kv.w, 1.0, 1.7, 2.6 );
    if ( k.w == 1 )
    {
        float ro = length( z0 ), a = atan( z0.y, z0.x );
        a = abs( mod( a + 0.5235988, 1.0471976 ) - 0.5235988 );
        z0 = ro * vec2( cos( a ), sin( a ) );
    }
    if ( k.w == 2 )
        z0 = ( mirrorUV( z0 / vec2( 2.4, 1.8 ) + 0.5 ) - 0.5 ) * vec2( 2.4, 1.8 );
    if ( k.w == 3 )
        z0 = rot2( 0.5 * ph ) * z0;
    vec3  sum = vec3( 0.0 ), mean = vec3( 0.0 );
    vec3  avg = imgLod( vec2( 0.5 ), 9.0 );
    vec2  home = lv( kv.z, 1.0, 0.3, 0.7 ) * vec2( cos( 0.7 * t + 2.0 ), sin( 0.9 * t ) ); // the wandering place
    float ws = 0.0, ds = 0.0;
    for ( int m = 0; m < 32; ++m )
    {
        if ( m >= M )
            break;
        vec2  z = z0;
        float g = 1.0;
        int   rest = m;
        for ( int s = 0; s < 5; ++s )
        {
            if ( s >= K )
                break;
            int d = rest - b * ( rest / b );
            rest /= b;
            z = branchOf( k.x, kv.x, d, s, w[s], sp, z, g );
        }
        vec2  uv = z * fine + 0.5 + pan;
        float lod = clamp( log2( max( g * fine * lv( kv.w, 1.0, 1.7, 2.6 ) * 1024.0 / resolution.y, 1.0 ) ), 0.0, 7.0 );
        vec3  c = imgLod( uv, lod );
        float q, h = dot( z - home, z - home ) + 0.02;
        if ( k.z == 2 )
        {
            h = length( z - home ) - lv( kv.z, 4.0, 0.5, 0.9 );
            h = h * h + 0.004;
        }
        if ( k.z == 3 )
        {
            h = dot( z - 0.5 * home, vec2( cos( ph + 1.0 ), sin( ph + 1.0 ) ) );
            h = h * h + 0.004;
        }
        if ( k.z == 1 )
            q = pow( min( h, 40.0 ), 1.1 * lead );
        else
            q = pow( h, -( b > 3 ? 1.0 : 0.6 ) * lead ); // a power, not an exponential: as clear far out as near by
        q /= 1.0 + 0.1 * g;                              // a leaf shrunk to a grain speaks softly
        sum += q * c;
        ds += q * photoDepthLod( uv, max( lod, 1.0 ) );
        ws += q;
        mean += c;
    }
    sum /= max( ws, 1e-30 );
    dep = ds / max( ws, 1e-30 );
    vec3 choir = avg + ( mean / float( M ) - avg ) * sqrt( float( M ) ) * lv( kv.z, 3.0, 0.7, 1.0 );
    if ( k.z == 4 )
        return sum * clamp( mix( 1.0, luma( choir ) / max( luma( avg ), 0.05 ), 0.5 ), 0.55, 1.35 );
    return sum;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 8, 4, 5, 4 ), 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float t = 0.04 * sceneTime + 0.6 * sceneAdvance;
    float ph = 0.015 * sceneTime + 0.4 * sceneAdvance + 0.3 * audioPhase;
    float sp = mix( 0.7, 1.2, clamp( spreadP, 0.0, 1.0 ) );
    float lead = mix( 3.5, 16.0, clamp( leadP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * sw );
    vec2  pan = 0.3 * vec2( sin( 0.013 * sceneTime + 5.0 * seedP ), cos( 0.016 * sceneTime + 0.7 ) );
    vec3  col = vec3( 0.0 );
    float ws = 0.0, dsum = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            float d;
            col += gLabW[i] * branchLook( gLabK[i], gLabV[i], p, t, ph, sp, lead, pan, d );
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut( dsum / max( ws, 1e-3 ) );
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * 1.1, screenP() ) );
}
