#version 330 core
/*****************************************************************************\
 *                              PhaseLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHASE LAB: everything flows and nothing moves.
 *
 *  This lab has no map at all: every pixel looks at its own place of the photo and nowhere else.  What it changes
 *  is the phase.  The photo is taken apart into five octaves of detail, and each octave into what it is and what it
 *  would be a quarter wave further on (its Riesz transform, the picture's own sine to its cosine); turning the one
 *  into the other lets every edge and every grain travel across its place, forever and in any direction, while the
 *  picture as a whole stays where it is -- motion without movement (Freeman, Adelson and Heeger 1991).  The chain
 *  is a chain of laws for that phase.  The first stage says which way it runs (outwards from the middle, round it,
 *  along a spiral, to one side, round four eddies, along the photo's own colours, inwards from mirrored cells), the
 *  second how the octaves run against each other (together, coarse to fine, the fine ones against the coarse, each
 *  in its own golden time, standing waves), the third how loud the octaves are (as they are, the fine ones raised,
 *  all equally strong, the middle ones, the coarse ones), the fourth the room.  The walk changes one stage at a
 *  time and cross-fades; a new section changes all four.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far the phase takes over from the still photo
 *    audioAdvance    -> the phase itself: the music's advance carries the flow (integrated)
 *    audioSectionId/Age -> a new section re-rolls every stage
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *    phase
 *                       each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (the walk's seed), depthP (how strong the flowing octaves are), curlP (how far the direction
 *  bends), hueP.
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
uniform float depthP; ///< Depth knob, 0..1.
uniform float curlP;  ///< Curl knob: how far the direction bends, 0..1.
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

/**  One texture at a mip level, smooth to the second order (a cubic B-spline out of four linear reads), so the
 * octaves' slopes show no grid.
 *
 * @param s    The texture. (in)
 * @param uv   The point. (in)
 * @param lod  The mip level, a whole number. (in)
 *
 * @return
 *   The smooth value.
 **/
vec3 softTex( sampler2D s, vec2 uv, float lod )
{
    vec2 sz = vec2( textureSize( s, int( lod ) ) );
    vec2 q = uv * sz - 0.5;
    vec2 i = floor( q ), f = q - i;
    vec2 w0 = ( 1.0 - f ) * ( 1.0 - f ) * ( 1.0 - f ) / 6.0, w3 = f * f * f / 6.0;
    vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * ( 2.0 - f ), w2 = 1.0 - w0 - w1 - w3;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 a = ( i - 0.5 + w1 / g0 ) / sz, b = ( i + 1.5 + w3 / g1 ) / sz;
    return g0.y * ( g0.x * textureLod( s, a, lod ).rgb + g1.x * textureLod( s, vec2( b.x, a.y ), lod ).rgb )
           + g1.y * ( g0.x * textureLod( s, vec2( a.x, b.y ), lod ).rgb + g1.x * textureLod( s, b, lod ).rgb );
}

/**  The photo at one scale, smooth.
 *
 * @param uv   The point. (in)
 * @param lod  The scale: a mip level, a whole number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 scaleAt( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    vec3 c = vec3( 0.0 );
    if ( interpolation > 0.001 )
        c += interpolation * softTex( tex0, uv, lod );
    if ( interpolation < 0.999 )
        c += ( 1.0 - interpolation ) * softTex( tex1, uv, lod );
    return c;
}

/**  Which way the phase runs at a place.
 *
 * @param kind  The law, 0..6: outwards, round the middle, a spiral, to one side, four eddies, along the photo's
 *              colours, inwards in mirrored cells. (in)
 * @param vi    The law's variant 0..99. (in)
 * @param p     The place on the screen. (in)
 * @param mc    The photo's broad colour there. (in)
 * @param an    The slow turn of the direction. (in)
 * @param cu    How far the direction bends. (in)
 * @param far   How far the place lies along the way, in radians of the phase. (out)
 *
 * @return
 *   The direction, a unit vector (shorter near a pole, so the pole itself is still).
 **/
vec2 phaseWay( int kind, int vi, vec2 p, vec3 mc, float an, float cu, out float far )
{
    vec2  d;
    float lg = lv( vi, 5.0, 5.0, 11.0 ); // the length of the waves the phase runs in
    far = lg * length( p );
    if ( kind == 3 )
    {
        float a = an + cu * sin( 2.0 * p.x + an ) + cu * cos( 2.3 * p.y );
        far = lg * dot( p, vec2( cos( an ), sin( an ) ) );
        return vec2( cos( a ), sin( a ) );
    }
    if ( kind == 4 )
    {
        vec2 q = p * lv( vi, 1.0, 2.2, 4.2 ) + 0.6 * vec2( cos( an ), sin( an ) );
        d = vec2( sin( q.y ) + 0.4 * sin( 1.7 * q.y + 1.0 ), -sin( q.x ) - 0.4 * sin( 1.3 * q.x ) );
        far = 0.4 * lg * ( cos( q.x ) + cos( q.y ) );
        return d / ( 0.25 + length( d ) );
    }
    if ( kind == 5 )
    {
        float a = an + lv( vi, 2.0, 4.0, 8.0 ) * luma( mc ) + 2.0 * ( mc.r - mc.b );
        far = 1.6 * lg * luma( mc );
        return vec2( cos( a ), sin( a ) );
    }
    if ( kind == 6 )
    {
        vec2 q = p * lv( vi, 3.0, 2.5, 4.5 );
        d = vec2( sin( q.x ), sin( q.y ) );
        far = 0.4 * lg * ( cos( q.x ) + cos( q.y ) );
        return -d / ( 0.2 + length( d ) );
    }
    float r = length( p ), a = kind == 0 ? 0.0 : ( kind == 1 ? 1.5707963 : lv( vi, 4.0, 0.5, 1.1 ) );
    a += cu * 0.6 * sin( 5.0 * r - an );
    if ( kind == 1 )
        far = lg * 0.3 * r;
    return rot2( a ) * p / ( 0.06 + r );
}

/**  Where a place on the screen lies in the photo.
 *
 * @param kind  The room, 0..3: the photo itself, six wedges, four wedges, mirrored rectangles. (in)
 * @param vi    The room's variant 0..99. (in)
 * @param p     The place on the screen. (in)
 * @param rt    The slow turn of the wedges. (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 placeOf( int kind, int vi, vec2 p, float rt )
{
    float sc = lv( vi, 4.0, 0.5, 0.8 );
    if ( kind == 1 || kind == 2 )
    {
        float sec = kind == 1 ? 1.0471976 : 1.5707963;
        float r = length( p ), a = atan( p.y, p.x ) + rt;
        a = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec );
        p = r * vec2( cos( a ), sin( a ) ) - vec2( lv( vi, 1.0, 0.1, 0.5 ), 0.1 );
    }
    if ( kind == 3 )
    {
        vec2 room = vec2( lv( vi, 2.0, 0.6, 1.0 ), lv( vi, 3.0, 0.5, 0.8 ) );
        p = ( mirrorUV( p / room + 0.5 ) - 0.5 ) * room;
    }
    return p * sc + 0.5;
}

/**  One look of the lab.
 *
 * @param k    The classes: x the way of the phase, y the octaves against each other, z their loudness, w the room.
 *             (in)
 * @param kv   The variants of those classes. (in)
 * @param p    The place. (in)
 * @param ph   The phase, in radians. (in)
 * @param an   The slow turn of the directions. (in)
 * @param cu   How far they bend. (in)
 * @param dp   How strong the flowing octaves are. (in)
 * @param rt   The room's slow turn. (in)
 * @param pan  The slow pan over the photo. (in)
 * @param dep  The photo's depth there. (out)
 *
 * @return
 *   The colour.
 **/
vec3 phaseLook( ivec4 k, ivec4 kv, vec2 p, float ph, float an, float cu, float dp, float rt, vec2 pan, out float dep )
{
    vec2  uv = placeOf( k.w, kv.w, p, rt ) + pan;
    vec3  lo = scaleAt( uv, 6.0 );
    float far;
    vec2  u = phaseWay( k.x, kv.x, p, lo, an, cu, far );
    float sc = lv( kv.w, 4.0, 0.5, 0.8 );
    vec3  col = lo;
    for ( int b = 0; b < 5; ++b )
    {
        float fb = float( b ) + 1.0;
        float e = exp2( fb ) / 1024.0;
        vec3  a = scaleAt( uv, fb ), c = scaleAt( uv, fb + 1.0 );
        vec3  band = a - c;
        // the quarter wave: the octave's slope along the way, over the octave's own wave number
        vec2  u1 = placeOf( k.w, kv.w, p + e / sc * u, rt ) + pan, u0 = placeOf( k.w, kv.w, p - e / sc * u, rt ) + pan;
        vec3  gr = ( scaleAt( u1, fb ) - scaleAt( u0, fb ) ) - ( scaleAt( u1, fb + 1.0 ) - scaleAt( u0, fb + 1.0 ) );
        float w = ph - far;
        if ( k.y == 1 )
            w += 1.2 * fb;
        if ( k.y == 2 )
            w *= ( b - 2 * ( b / 2 ) ) == 0 ? 1.0 : -1.0;
        if ( k.y == 3 )
            w = ph * ( 0.7 + 0.15 * fb ) - far + 2.4 * fb;
        if ( k.y == 4 )
            w = 1.9 * sin( ph - far + 0.8 * fb );
        float g = 1.0;
        if ( k.z == 1 )
            g = 2.2 - 0.3 * fb;
        if ( k.z == 2 )
        {
            float s = length( band ) + length( gr );
            g = 0.22 / ( 0.05 + s );
        }
        if ( k.z == 3 )
            g = b == 2 || b == 3 ? 2.0 : 0.5;
        if ( k.z == 4 )
            g = 0.5 + 0.28 * fb;
        // the light flows, the colours stay the photo's own: turned as well they would show its complement half the
        // time
        float l = luma( band ), m = l * cos( w ) - 0.9 * luma( gr ) * sin( w );
        col += band - l + dp * g * m;
    }
    dep = photoDepthLod( uv, 1.0 );
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 7, 5, 5, 4 ), 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float ph = 1.1 * sceneTime + 6.0 * sceneAdvance;
    float an = 0.05 * sceneTime + 0.4 * audioPhase + 6.2831853 * seedP;
    float cu = 1.2 * clamp( curlP, 0.0, 1.0 );
    float dp = mix( 0.85, 1.35, clamp( depthP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * sw );
    float rt = 0.015 * sceneTime + 0.3 * audioPhase;
    vec2  pan = 0.3 * vec2( sin( 0.017 * sceneTime + 5.0 * seedP ), cos( 0.013 * sceneTime + 0.7 ) );
    vec3  col = vec3( 0.0 );
    float ws = 0.0, dsum = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            float d;
            col += gLabW[i] * phaseLook( gLabK[i], gLabV[i], p, ph, an, cu, dp, rt, pan, d );
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut( dsum / max( ws, 1e-3 ) );
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * 1.1, screenP() ) );
}
