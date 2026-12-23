#version 330 core
/*****************************************************************************\
 *                              SelfMapLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SELF MAP LAB: the photo is its own map.
 *
 *  In every other chain lab a formula says where a pixel looks; here the picture does: the pixel reads the photo's
 *  colour where it stands, takes that colour as a direction, goes a step that way, reads again, and so on for three
 *  to nine steps -- a dynamical system whose law is the photo itself (its broad masses, so that neighbours stay
 *  neighbours).  Where the photo sends its places together, cells and veins of one colour gather; where it sends
 *  them apart, the picture opens into marbled bands.  No geometry is drawn: every line of the pattern comes from
 *  the photo, and another photo is another pattern.  The first stage says how a colour becomes a direction (red,
 *  green and blue as three points of the compass, the brightness as an angle, uphill to the light, along the
 *  contours, the hue as an angle, the colour of the photo before, round the middle and back, inward and outward by
 *  the light), the second how the steps follow each other (even, shrinking, growing, to and fro, turning by the
 *  golden angle, with momentum), the third what is read (the last place, the mean of the path, the lightest place
 *  of the path, the last place in the photo before), the fourth the room the journey starts in.  The compass turns
 *  slowly, so the whole marbling flows.  The walk changes one stage at a time and cross-fades; a new section
 *  changes all four.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the length of the steps: the marbling winds further in as the music swells
 *    audioPhase      -> the turn of the compass (integrated)
 *    audioSectionId/Age -> a new section re-rolls every stage
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *    phase
 *                       each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (the walk's seed), stepP (how far a colour sends a pixel), bendP (the compass' bearing: which
 *         way a colour sends), hueP.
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

uniform float     seedP;      ///< Seed knob: the walk's seed, 0..1.
uniform float     stepP;      ///< Step knob: how far a colour sends a pixel, 0..1.
uniform float     bendP;      ///< Bend knob: the compass' bearing: which way a colour sends, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.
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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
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

/**  One texture at a mip level, smooth to the second order (a cubic B-spline out of four linear reads): a coarse mip
 * read linearly has corners at every texel, and a path steered by it would show them as a grid.
 *
 * @param s    The texture. (in)
 * @param uv   The point (mirrored at the edges by the caller). (in)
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

/**  The photo's broad masses, smooth to the second order.
 *
 * @param uv   The point. (in)
 * @param lod  The mip level, a whole number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mass( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    vec3 c = vec3( 0.0 );
    if ( interpolation > 0.001 )
        c += interpolation * softTex( tex0, uv, lod );
    if ( interpolation < 0.999 )
        c += ( 1.0 - interpolation ) * softTex( tex1, uv, lod );
    return c;
}

/**  Three brightnesses as a direction: three points of the compass, a third of a turn apart.
 *
 * @param c  The colour (its grey part cancels out). (in)
 *
 * @return
 *   The direction; its length is the colour's strength.
 **/
vec2 compass( vec3 c )
{
    return vec2( c.r - 0.5 * ( c.g + c.b ), 0.8660254 * ( c.g - c.b ) );
}

/**  Where a colour sends a pixel.
 *
 * @param kind  The law, 0..7: compass, brightness as angle, uphill, along the contours, hue as angle, the photo
 *              before, round the middle, inward and outward. (in)
 * @param vi    The law's variant 0..99: strengths, turns. (in)
 * @param q     The place in the photo. (in)
 * @param nm    How strong the photo's masses are: one over the spread of its light and of its colours. (in)
 * @param avg   The photo's mean colour. (in)
 * @param lod   The mip level of the masses that steer. (in)
 *
 * @return
 *   The step, about 0..1 long.
 **/
vec2 sentBy( int kind, int vi, vec2 q, vec2 nm, vec3 avg, float lod )
{
    if ( kind == 2 || kind == 3 )
    {
        float e = 0.9 * exp2( lod ) / 1024.0;
        vec2  g = vec2( luma( mass( q + vec2( e, 0.0 ), lod ) ) - luma( mass( q - vec2( e, 0.0 ), lod ) ),
                        luma( mass( q + vec2( 0.0, e ), lod ) ) - luma( mass( q - vec2( 0.0, e ), lod ) ) );
        g *= lv( vi, 1.0, 1.1, 1.9 ) * nm.x;
        g /= 1.0 + length( g );
        return kind == 2 ? g : vec2( -g.y, g.x ) + lv( vi, 2.0, -0.4, 0.4 ) * g;
    }
    vec3  c = kind == 5 ? softTex( texPhotoB0, mirrorUV( q ), lod )
                                  * ( 1.0 - smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) ) )
                              + softTex( texPhotoB1, mirrorUV( q ), lod )
                                    * smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) )
                        : mass( q, lod );
    float l = clamp( ( luma( c ) - luma( avg ) ) * nm.x, -3.0, 3.0 ); // about -1..1, whatever the photo's contrast
    if ( kind == 1 )
    {
        float a = lv( vi, 3.0, 1.0, 1.9 ) * l;
        return 0.6 * vec2( cos( a ), sin( a ) );
    }
    if ( kind == 4 )
    {
        float a = 6.2831853 * hueOf( c );
        float g = satOf( c ) * nm.y;
        return 0.9 * g / ( 0.4 + g ) * vec2( cos( a ), sin( a ) );
    }
    if ( kind == 6 || kind == 7 )
    {
        vec2 d = q - 0.5;
        d *= 1.1 * l / ( 1.0 + 0.4 * abs( l ) ) / ( 0.25 + length( d ) );
        return kind == 6 ? vec2( -d.y, d.x ) : d;
    }
    vec3 d = c - avg;
    vec2 v = lv( vi, 4.0, 0.5, 1.0 ) * nm.y * compass( d ) + lv( vi, 5.0, 0.3, 0.9 ) * l * vec2( 0.6, 0.8 );
    return v / ( 1.0 + 0.6 * length( v ) );
}

/**  The room a journey starts in.
 *
 * @param kind  The room, 0..4: the photo itself, six wedges, mirrored rectangles, four wedges, the photo slowly
 *              turning. (in)
 * @param vi    The room's variant 0..99. (in)
 * @param p     The place on the screen. (in)
 * @param rt    The slow turn, in radians. (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 startRoom( int kind, int vi, vec2 p, float rt )
{
    if ( kind == 1 || kind == 3 )
    {
        float sec = kind == 1 ? 1.0471976 : 1.5707963;
        float r = length( p ), a = atan( p.y, p.x ) + rt;
        a = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec );
        return r * vec2( cos( a ), sin( a ) ) * lv( vi, 1.0, 0.6, 1.0 ) + lv( vi, 2.0, -0.2, 0.2 );
    }
    if ( kind == 2 )
    {
        vec2 room = vec2( lv( vi, 3.0, 0.6, 1.0 ), lv( vi, 4.0, 0.5, 0.8 ) );
        return ( mirrorUV( p / room + 0.5 ) - 0.5 ) * room;
    }
    if ( kind == 4 )
        return rot2( rt ) * p * lv( vi, 5.0, 0.6, 1.1 );
    return p * lv( vi, 6.0, 0.6, 1.0 );
}

/**  One look of the lab.
 *
 * @param k    The classes: x how a colour sends, y how the steps follow, z what is read, w the room. (in)
 * @param kv   The variants of those classes. (in)
 * @param p    The place. (in)
 * @param al   The compass' turn, in radians. (in)
 * @param rt   The room's slow turn. (in)
 * @param pan  The slow pan over the photo. (in)
 * @param st   The length of a step, in photo widths. (in)
 * @param avg  The photo's mean colour. (in)
 * @param nm   One over the spread of its light and of its colours. (in)
 * @param dep  The photo's depth where the colour is taken. (out)
 *
 * @return
 *   The colour.
 **/
vec3 selfLook( ivec4 k, ivec4 kv, vec2 p, float al, float rt, vec2 pan, float st, vec3 avg, vec2 nm, out float dep )
{
    vec2  q = startRoom( k.w, kv.w, p, rt ) + 0.5 + pan;
    float lod = kv.x == 0 ? 5.0 : 5.0 + float( lk( kv.x, 9.0, 2 ) ); // how broad the masses are that steer
    int   n = kv.y == 0 ? 6 : 3 + lk( kv.y, 1.0, 7 );
    vec2  mo = vec2( 0.0 );
    vec3  sum = vec3( 0.0 ), best = vec3( 0.0 );
    float ws = 0.0, bs = 0.0;
    mat2  R = rot2( al ), G = rot2( k.y == 4 ? lv( kv.y, 2.0, 1.4, 3.4 ) : 0.0 );
    float len = st * 6.0 / float( n );
    for ( int i = 0; i < 9; ++i )
    {
        if ( i >= n )
            break;
        float u = ( float( i ) + 0.5 ) / float( n );
        float s = len;
        if ( k.y == 1 )
            s *= 2.0 * ( 1.0 - u );
        if ( k.y == 2 )
            s *= 2.0 * u;
        if ( k.y == 3 )
            s *= ( i - 2 * ( i / 2 ) ) == 0 ? 1.7 : -0.7;
        vec2 v = R * sentBy( k.x, kv.x, q, nm, avg, lod );
        if ( k.y == 5 )
        {
            mo = mix( v, mo, lv( kv.y, 3.0, 0.5, 0.75 ) );
            v = 1.3 * mo;
        }
        q += s * v;
        R = G * R;
        if ( k.z == 1 || k.z == 2 )
        {
            vec3  c = imgLod( q, lv( kv.z, 1.0, 1.0, 2.0 ) );
            float w = k.z == 2 ? exp( 9.0 * luma( c ) ) : 0.3 + u;
            sum += w * c;
            ws += w;
        }
    }
    // how far the map stretches one pixel: strands finer than a pixel are averaged, not aliased
    vec2  dx = dFdx( q ), dy = dFdy( q );
    float lo = clamp( log2( max( max( length( dx ), length( dy ) ) * 1024.0, 1.0 ) ) - 0.6, 0.0, 6.0 );
    dep = photoDepthLod( q, max( lo, 1.0 ) );
    vec2  ex = 0.25 * ( dx + dy ), ey = 0.25 * ( dx - dy );
    float lh = max( lo - 0.7, 0.0 );
    vec3  end = 0.25 * ( imgLod( q + ex, lh ) + imgLod( q - ex, lh ) + imgLod( q + ey, lh ) + imgLod( q - ey, lh ) );
    if ( k.z == 1 || k.z == 2 )
        return mix( sum / max( ws, 1e-4 ), end, 0.35 );
    if ( k.z == 3 )
        return mix( imgB( q, lo ), end, 0.25 );
    return end;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 8, 6, 4, 5 ), 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float al = 0.08 * sceneTime + 1.5 * sceneAdvance + 0.4 * audioPhase + 6.2831853 * seedP
               + 3.0 * clamp( bendP, 0.0, 1.0 );
    float rt = 0.015 * sceneTime + 0.3 * audioPhase;
    float st = mix( 0.045, 0.09, clamp( stepP, 0.0, 1.0 ) ) * ( 0.75 + 0.5 * sw );
    vec2  pan = 0.3 * vec2( sin( 0.027 * sceneTime + 5.0 * seedP ), cos( 0.021 * sceneTime + 0.7 ) );
    // the photo's mean and spread from sixteen broad samples: a pale photo steers as firmly as a harsh one
    vec3 avg = vec3( 0.0 );
    for ( int i = 0; i < 16; ++i )
        avg += imgLod( vec2( float( i & 3 ) + 0.5, float( i >> 2 ) + 0.5 ) * 0.25, 6.0 ) / 16.0;
    vec2 va = vec2( 0.0 );
    for ( int i = 0; i < 16; ++i )
    {
        vec3 d = imgLod( vec2( float( i & 3 ) + 0.5, float( i >> 2 ) + 0.5 ) * 0.25, 6.0 ) - avg;
        vec2 h = compass( d );
        va += vec2( luma( d ) * luma( d ), dot( h, h ) ) / 16.0;
    }
    vec2  nm = 1.0 / ( sqrt( va ) + vec2( 0.035, 0.03 ) );
    vec3  col = vec3( 0.0 );
    float ws = 0.0, dsum = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            float d;
            col += gLabW[i] * selfLook( gLabK[i], gLabV[i], p, al, rt, pan, st, avg, nm, d );
            dsum += gLabW[i] * d;
            ws += gLabW[i];
        }
    }
    photoDepthOut( dsum / max( ws, 1e-3 ) );
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ) * 1.15, screenP() ) );
}
