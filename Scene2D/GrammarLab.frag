#version 330 core
/*****************************************************************************\
 *                              GrammarLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRAMMAR LAB: the picture as a sentence.
 *
 *  A chain here runs down the scales, not from map to map: a whole room is the first word, a rule writes it out as
 *  two to five smaller ones, the next rule writes each of those out again, and so on for two to five levels (a
 *  derivation in a split grammar; the other chain labs repeat one map over the whole plane).  Every part shows the
 *  photo in a window of its own, and the parts of a part stay inside it, so the eye finds the same thought in the
 *  large and in the small.  The walls are never still: every cut glides to and fro in its own time, carrying
 *  everything that was ever written inside its two halves -- a Mondrian that breathes.  The first stage picks the
 *  rule of the first, third and fifth level (halves, thirds, the golden cut, quarters, a pinwheel of five, a frame
 *  in a frame), the second the rule of the levels between and how deep a derivation goes (two to five levels,
 *  everywhere alike or ending early by chance), the third what a part does with its photo (shows it whole and
 *  small, zooms in with every level, mirrors it, turns it a quarter, shows a piece of its own, folds it at the
 *  diagonal like a quilt), the fourth the room the first word fills (a mirrored room, six wedges, four wedges,
 *  rings round the middle, a room standing on its corner).  The walk changes one stage at a time and cross-fades; a
 *  new section changes all four.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far the walls glide from the middle of their range
 *    audioAdvance    -> the glide itself: the music's advance moves the walls (integrated)
 *    audioSectionId/Age -> a new section re-rolls every stage (another grammar)
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *    phase
 *                       each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (the walk's seed), glideP (how far the walls glide), edgeP (how deep the shadow in the joints
 *  lies), hueP.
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

uniform float seedP;  ///< Seed knob: the walk's seed, 0..1.
uniform float glideP; ///< Glide knob: how far the walls glide, 0..1.
uniform float edgeP;  ///< Edge knob: how deep the shadow in the joints lies, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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

/**  A random number of a part of the derivation.
 *
 * @param id  The part's number (its path from the first word). (in)
 * @param j   The stream. (in)
 *
 * @return
 *   0..1.
 **/
float partRnd( float id, float j )
{
    return hash21( vec2( id * 0.173 + j * 5.31, j * 1.7 + 3.1 ) );
}

/**  Writes a part out by a rule and goes on to the piece the place lies in.
 *
 * @param rule  The rule, 0..6: halves, thirds, the golden cut, quarters, the pinwheel, a frame in a frame, a
 *              diagonal. (in)
 * @param vi    The rule's variant 0..99: where the cuts lie. (in)
 * @param gl    The glide of this part's walls, -1..1 for each of its two cuts. (in)
 * @param wide  Whether the part is cut across its width: told by its size at rest, so the glide never turns a cut.
 *              (in)
 * @param c     The part's middle. (inout) (in,out)
 * @param h     Half its size. (inout) (in,out)
 * @param p     The place. (in)
 * @param id    The part's number; the piece's afterwards. (inout) (in,out)
 * @param ed    The distance to the nearest wall so far. (inout) (in,out)
 **/
void rewrite( int rule, int vi, vec2 gl, bool wide, inout vec2 c, inout vec2 h, vec2 p, inout float id, inout float ed )
{
    vec2  q = p - c; // in the part, -h .. h
    float e = 0.0;
    if ( rule == 0 || rule == 1 || rule == 2 )
    {
        float a = wide ? h.x : h.y, x = wide ? q.x : q.y;
        float lo = -a, hi = a, n;
        if ( rule == 1 )
        {
            float g = lv( vi, 1.0, 0.26, 0.4 ) * a;
            float w0 = -g + 0.3 * a * gl.x, w1 = g + 0.3 * a * gl.y;
            n = x < w0 ? 0.0 : ( x < w1 ? 1.0 : 2.0 );
            if ( n > 0.5 )
                lo = n > 1.5 ? w1 : w0;
            if ( n < 1.5 )
                hi = n < 0.5 ? w0 : w1;
        }
        else
        {
            float w = ( rule == 0 ? 0.0 : ( partRnd( id, 1.0 ) < 0.5 ? -1.0 : 1.0 ) * lv( vi, 2.0, 0.18, 0.29 ) ) * a
                      + 0.42 * a * gl.x;
            n = x < w ? 0.0 : 1.0;
            if ( n > 0.5 )
                lo = w;
            else
                hi = w;
        }
        e = min( x - lo, hi - x );
        if ( wide )
        {
            c.x += 0.5 * ( lo + hi );
            h.x = 0.5 * ( hi - lo );
        }
        else
        {
            c.y += 0.5 * ( lo + hi );
            h.y = 0.5 * ( hi - lo );
        }
        id = id * 3.0 + n + 1.0;
    }
    else if ( rule == 3 )
    {
        vec2 w = 0.4 * h * gl;
        vec2 s = vec2( q.x < w.x ? 0.0 : 1.0, q.y < w.y ? 0.0 : 1.0 );
        vec2 lo = mix( -h, w, s ), hi = mix( w, h, s );
        vec2 d = min( q - lo, hi - q );
        e = min( d.x, d.y );
        c += 0.5 * ( lo + hi );
        h = 0.5 * ( hi - lo );
        id = id * 5.0 + s.x + 2.0 * s.y + 1.0;
    }
    else if ( rule == 4 )
    {
        // the pinwheel: four strips round a middle, each beginning where the last one ends
        float tw = partRnd( id, 2.0 ) < 0.5 ? -1.0 : 1.0;
        vec2  k = vec2( q.x * tw, q.y );
        vec2  a = h * ( lv( vi, 3.0, 0.24, 0.42 ) + 0.16 * gl.x );
        vec2  b = h * ( lv( vi, 3.0, 0.24, 0.42 ) + 0.16 * gl.y );
        vec2  lo, hi;
        float n;
        if ( k.x < b.x && k.y > a.y )
        {
            lo = vec2( -h.x, a.y );
            hi = vec2( b.x, h.y );
            n = 0.0;
        }
        else if ( k.x > b.x && k.y > -b.y )
        {
            lo = vec2( b.x, -b.y );
            hi = h;
            n = 1.0;
        }
        else if ( k.x > -a.x && k.y < -b.y )
        {
            lo = vec2( -a.x, -h.y );
            hi = vec2( h.x, -b.y );
            n = 2.0;
        }
        else if ( k.x < -a.x && k.y < a.y )
        {
            lo = -h;
            hi = vec2( -a.x, a.y );
            n = 3.0;
        }
        else
        {
            lo = vec2( -a.x, -b.y );
            hi = vec2( b.x, a.y );
            n = 4.0;
        }
        vec2 d = min( k - lo, hi - k );
        e = min( d.x, d.y );
        vec2 m = 0.5 * ( lo + hi );
        c += vec2( m.x * tw, m.y );
        h = 0.5 * ( hi - lo );
        id = id * 5.0 + n + 1.0;
    }
    else
    {
        // a frame in a frame: the middle goes on being written, the frame's four strips are cut at the corners
        float w = ( lv( vi, 4.0, 0.3, 0.5 ) + 0.18 * gl.x ) * min( h.x, h.y );
        vec2  in2 = h - w;
        vec2  aq = abs( q );
        if ( aq.x < in2.x && aq.y < in2.y )
        {
            e = min( in2.x - aq.x, in2.y - aq.y );
            h = in2;
            id = id * 5.0 + 1.0;
        }
        else
        {
            // the frame's four strips go round like the pinwheel's, so every corner belongs to one of them
            vec2  lo, hi;
            float n;
            if ( q.x < in2.x && q.y > in2.y )
            {
                lo = vec2( -h.x, in2.y );
                hi = vec2( in2.x, h.y );
                n = 0.0;
            }
            else if ( q.x > in2.x && q.y > -in2.y )
            {
                lo = vec2( in2.x, -in2.y );
                hi = h;
                n = 1.0;
            }
            else if ( q.x > -in2.x && q.y < -in2.y )
            {
                lo = vec2( -in2.x, -h.y );
                hi = vec2( h.x, -in2.y );
                n = 2.0;
            }
            else
            {
                lo = -h;
                hi = vec2( -in2.x, in2.y );
                n = 3.0;
            }
            vec2 d = min( q - lo, hi - q );
            e = min( d.x, d.y );
            c += 0.5 * ( lo + hi );
            h = 0.5 * ( hi - lo );
            id = id * 5.0 + 2.0 + n;
        }
    }
    id = mod( id, 8191.0 );
    ed = min( ed, e );
}

/**  One look of the lab: the sentence written out at a place, and the photo in the last part.
 *
 * @param k     The classes: x the rule of the odd levels, y of the even ones, z what a part does with its photo, w
 *              the room. (in)
 * @param kv    The variants of those classes. (in)
 * @param p     The place. (in)
 * @param t     The clock of the walls. (in)
 * @param gd    How far they glide. (in)
 * @param edge  How deep the shadow in the joints lies. (in)
 * @param rt    The slow turn of a round room. (in)
 * @param pan   The slow pan over the photo. (in)
 * @param dep   The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 grammarLook( ivec4 k, ivec4 kv, vec2 p, float t, float gd, float edge, float rt, vec2 pan, out float dep )
{
    // the first word: a room whose copies fill the plane, so the sentence goes on for ever
    vec2  room = vec2( lv( kv.w, 1.0, 0.75, 1.05 ), lv( kv.w, 2.0, 0.5, 0.75 ) );
    vec2  z = p;
    float squeeze = 1.0;
    if ( k.w == 1 || k.w == 2 )
    {
        float sec = k.w == 1 ? 1.0471976 : 1.5707963;
        float r = length( p ), a = atan( p.y, p.x ) + rt;
        a = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec );
        z = r * vec2( cos( a ), sin( a ) ) - vec2( 0.5 * room.x, 0.0 );
    }
    else if ( k.w == 3 )
    {
        // rings: the logarithm of the radius and the angle, a whole number of rooms round the middle
        float r = max( length( p ), 0.02 );
        float n = 2.0 * float( 1 + lk( kv.w, 3.0, 2 ) );
        z = vec2( ( atan( p.y, p.x ) + rt ) / 6.2831853 * n * 2.0 * room.x,
                  log( r ) * n * 2.0 * room.x / 6.2831853 + 0.3 * room.y );
        squeeze = n * 2.0 * room.x / ( 6.2831853 * r );
    }
    else if ( k.w == 4 )
        z = rot2( 0.7853982 ) * p;
    vec2  q = ( mirrorUV( z / ( 2.0 * room ) + 0.5 ) - 0.5 ) * 2.0 * room;
    vec2  c = vec2( 0.0 ), h = room, h0 = room;
    float id = 1.0, ed = 1.0, zoom = 0.7, scl = 1.0;
    vec2  at = q * zoom; // the place in the photo, rewritten along with the parts
    int   deep = kv.y == 0 ? 3 : 2 + lk( kv.y, 11.0, 4 );
    bool  early = kv.y != 0 && lk( kv.y, 12.0, 2 ) == 1;
    for ( int i = 0; i < 5; ++i )
    {
        if ( i >= deep )
            break;
        if ( i > 0 && early && partRnd( id, 3.0 ) < 0.3 )
            break;
        float r = partRnd( id, 5.0 ), r2 = partRnd( id, 6.0 );
        vec2  gl = gd
                   * vec2( sin( ( 0.6 + 0.8 * r ) * t + 6.2831853 * r2 ),
                           sin( ( 0.6 + 0.8 * r2 ) * t + 6.2831853 * r ) );
        bool  odd = i - 2 * ( i / 2 ) == 1;
        int   rule = odd ? k.y : k.x;
        rewrite( rule, odd ? kv.y : kv.x, gl, h0.x > h0.y, c, h, q, id, ed );
        if ( rule < 3 )
        {
            float f = rule == 1 ? 0.34 : 0.5;
            if ( h0.x > h0.y )
                h0.x *= f;
            else
                h0.y *= f;
        }
        else
            h0 *= 0.5;
        float n = partRnd( id, 7.0 );
        vec2  m = c * zoom; // a part's own turns happen about its own middle
        if ( k.z == 1 )
        {
            float f = lv( kv.z, 1.0, 0.6, 0.8 );
            at = ( at - m ) * f + m;
            scl *= f;
        }
        if ( k.z == 2 )
        {
            if ( n < 0.4 )
                at.x = 2.0 * m.x - at.x;
            else if ( n < 0.8 )
                at.y = 2.0 * m.y - at.y;
        }
        if ( k.z == 3 )
        {
            vec2 d = at - m;
            if ( n < 0.7 )
                d = n < 0.35 ? vec2( -d.y, d.x ) : vec2( d.y, -d.x );
            at = d + m;
        }
    }
    vec2  uv = at;
    float n = partRnd( id, 8.0 ), n2 = partRnd( id, 9.0 );
    if ( k.z == 0 )
    {
        scl = 0.5 / max( max( h.x, h.y ), 0.04 ); // the whole photo, as large as its part lets it be
        uv = ( q - c ) * scl * ( n < 0.5 ? vec2( -1.0, 1.0 ) : vec2( 1.0 ) );
        scl /= zoom;
    }
    if ( k.z == 4 )
    {
        scl = lv( kv.z, 2.0, 0.7, 1.1 );
        uv = ( q - c ) * scl * zoom + vec2( n, n2 ) * 2.0;
    }
    if ( k.z == 5 )
    {
        vec2 d = ( q - c ) / h; // -1..1: folded at one of its diagonals
        if ( n < 0.5 )
            d.x = -d.x;
        if ( d.x < d.y )
            d = d.yx;
        scl = lv( kv.z, 3.0, 0.35, 0.6 );
        uv = d * scl * mix( vec2( max( h0.x, h0.y ) ), h, 0.5 ) * 1.6 + 1.3 * vec2( n2, fract( 7.0 * n2 ) );
        scl *= 2.0;
    }
    uv += 0.5 + pan;
    float lod = clamp( log2( max( 0.7 * scl * squeeze * 1024.0 / resolution.y, 1.0 ) ), 0.0, 5.0 );
    dep = photoDepthLod( uv, max( lod, 1.0 ) );
    // the walls: a soft shadow, and in the last two pixels one colour for both sides, so a gliding wall moves in
    // fractions of a pixel instead of jumping from column to column
    float px = squeeze / resolution.y;
    float shade = smoothstep( 0.0, 1.0, clamp( ed / ( 0.012 + 2.0 * px ), 0.0, 1.0 ) );
    float in1 = smoothstep( 0.0, 1.0, clamp( ed / ( 2.2 * px ), 0.0, 1.0 ) );
    vec3  col = imgLod( uv, lod ) * mix( 1.0, 0.25 + 0.75 * shade, edge ) * ( 0.9 + 0.2 * n2 );
    return mix( 0.45 * imgLod( p * 0.35 + 0.5 + pan, 7.0 ), col, in1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 6, 6, 6, 5 ), 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float t = 0.16 * sceneTime + 3.0 * sceneAdvance;
    float gd = mix( 0.5, 1.0, clamp( glideP, 0.0, 1.0 ) ) * ( 0.7 + 0.3 * sw );
    float edge = mix( 0.3, 0.9, clamp( edgeP, 0.0, 1.0 ) );
    vec2  pan = 0.35 * vec2( sin( 0.031 * sceneTime + 6.0 * seedP ), cos( 0.027 * sceneTime + 1.1 ) );
    vec3  col = vec3( 0.0 );
    float ws = 0.0, dsum = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            float d;
            col += gLabW[i]
                   * grammarLook( gLabK[i], gLabV[i], p, t, gd, edge, 0.02 * sceneTime + 0.4 * audioPhase, pan, d );
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut( dsum / max( ws, 1e-3 ) );
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * 1.2, screenP() ) );
}
