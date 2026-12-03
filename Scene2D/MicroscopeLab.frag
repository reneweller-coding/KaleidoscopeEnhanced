#version 330 core
/*****************************************************************************\
 *                              MicroscopeLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MICROSCOPE LAB: the photo as a specimen under a microscope, seen by changing contrast methods -- bright field,
 *  dark field (only the edges shine, on black), phase contrast (halos round every change of thickness),
 *  differential interference contrast (a relief lit from one side), crossed polarisers (fringes of the specimen's
 *  thickness), a Rheinberg filter (warm for the flat, cool for the edges).
 *
 *  The specimen's brightness is its optical thickness and its colour the absorption.  The second stage moves the
 *  illumination (turning, oscillating, breathing, two directions side by side), the third the focus (sharp, soft, a
 *  plane of focus sweeping through), the fourth what counts as thickness (brightness, saturation, hue).  The walk
 *  changes one stage at a time and cross-fades; a new section changes all four.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the contrast: the stage lamp opens up as the music swells
 *    audioPhase      -> the illumination's direction and the focus plane's travel (integrated)
 *    audioSectionId/Age -> a new section re-rolls every stage (a new method)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: seedP (the walk's seed), reachP (the scale at which thickness is read), contrastP (the base contrast),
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

uniform float seedP;     ///< Seed knob: the walk's seed, 0..1.
uniform float reachP;    ///< Reach knob: the scale at which thickness is read, 0..1.
uniform float contrastP; ///< Contrast knob: the base contrast, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The specimen's optical thickness at a place.
 *
 * @param uv    The place in the photo. (in)
 * @param lod   The mip level it is read at. (in)
 * @param mode  What counts as thickness: 0 brightness, 1 saturation, 2 hue. (in)
 * @param vi    The thickness' variant 0..99: its curve. (in)
 *
 * @return
 *   The thickness, 0..1.
 **/
float microThick( vec2 uv, float lod, int mode, int vi )
{
    vec3 c = imgLod( uv, lod );
    if ( mode == 1 )
        return pow( satOf( c ), lv( vi, 1.0, 0.4, 1.6 ) );
    if ( mode == 2 )
        return 0.5 + 0.5 * cos( 6.2831853 * ( hueOf( c ) + lv( vi, 2.0, -0.5, 0.5 ) ) );
    return pow( luma( c ), lv( vi, 3.0, 0.4, 1.6 ) );
}

/**  One look of the lab.
 *
 * @param k   The classes: x the method, y the illumination, z the focus, w the thickness. (in)
 * @param kv  The variants of those classes (the constants of each). (in)
 * @param p   The place. (in)
 * @param t   The clock. (in)
 * @param rd  The scale thickness is read at (a mip level). (in)
 * @param ct  The contrast. (in)
 *
 * @return
 *   The colour.
 **/
vec3 microLook( ivec4 k, ivec4 kv, vec2 p, float t, float rd, float ct )
{
    vec2  uv = p * 0.8 + 0.5;
    float lod_f = k.z == 0 ? lv( kv.z, 1.0, 0.0, 0.6 )
                           : ( k.z == 1 ? lv( kv.z, 2.0, 0.4, 3.2 )
                                        : lv( kv.z, 3.0, 0.0, 0.6 )
                                              + lv( kv.z, 4.0, 1.0, 5.0 )
                                                    * ( 0.5
                                                        + 0.5
                                                              * sin( lv( kv.z, 5.0, 1.5, 4.5 ) * p.x
                                                                     + lv( kv.z, 6.0, 1.0, 3.0 ) * p.y
                                                                     + lv( kv.z, 7.0, 0.2, 0.6 ) * t ) ) );
    vec3  C = imgLod( uv, lod_f );
    float ang = k.y == 0
                    ? lv( kv.y, 1.0, 0.1, 0.4 ) * t
                    : ( k.y == 1 ? lv( kv.y, 2.0, 0.5, 1.5 ) * sin( lv( kv.y, 3.0, 0.15, 0.45 ) * t )
                                 : ( k.y == 2 ? lv( kv.y, 4.0, 0.0, 1.6 )
                                              : ( p.x > 0.0
                                                      ? lv( kv.y, 7.0, 0.2, 1.0 ) + lv( kv.y, 9.0, 0.1, 0.3 ) * t
                                                      : lv( kv.y, 8.0, 1.6, 3.2 ) - lv( kv.y, 9.0, 0.1, 0.3 ) * t ) ) );
    float amp = k.y == 2 ? lv( kv.y, 5.0, 0.5, 0.9 ) + lv( kv.y, 6.0, 0.1, 0.5 ) * sin( 0.4 * t ) : 1.0;
    vec2  dir = vec2( cos( ang ), sin( ang ) );
    float e = lv( kv.x, 1.0, 0.002, 0.006 ) * exp2( rd );
    float t_l = microThick( uv + dir * e, rd, k.w, kv.w );
    float t_r = microThick( uv - dir * e, rd, k.w, kv.w );
    float t_u = microThick( uv + vec2( -dir.y, dir.x ) * e, rd, k.w, kv.w );
    float t_d = microThick( uv - vec2( -dir.y, dir.x ) * e, rd, k.w, kv.w );
    float T0 = microThick( uv, rd, k.w, kv.w );
    float g_dir = ( t_l - t_r ) / ( 2.0 * e ) * e * 12.0 * amp;
    float g_mag = length( vec2( t_l - t_r, t_u - t_d ) ) / ( 2.0 * e ) * e * 12.0;
    float tb = microThick( uv, rd + lv( kv.x, 12.0, 1.5, 3.5 ), k.w, kv.w );
    if ( k.x == 0 )
        return C * ( lv( kv.x, 2.0, 0.7, 1.0 ) + lv( kv.x, 3.0, 0.3, 0.9 ) * ( T0 - 0.5 ) * ct )
               * lv( kv.x, 4.0, 0.95, 1.25 );
    if ( k.x == 1 )
        return C
                   * ( lv( kv.x, 5.0, 0.0, 0.1 )
                       + lv( kv.x, 6.0, 1.8, 4.2 ) * ct
                             * smoothstep( lv( kv.x, 7.0, 0.0, 0.04 ), lv( kv.x, 8.0, 0.3, 0.6 ), g_mag ) )
               + lv( kv.x, 9.0, 0.0, 0.2 ) * C * smoothstep( 0.0, 0.4, g_mag );
    if ( k.x == 2 )
        return C * clamp( lv( kv.x, 10.0, 0.6, 1.0 ) + lv( kv.x, 11.0, 1.0, 2.4 ) * ct * ( T0 - tb ), 0.1, 1.5 );
    if ( k.x == 3 )
        return C * clamp( lv( kv.x, 13.0, 0.5, 0.8 ) + lv( kv.x, 14.0, 1.4, 3.8 ) * ct * g_dir * 3.0, 0.1, 1.7 );
    if ( k.x == 4 )
    {
        float ret = T0 * lv( kv.x, 15.0, 2.0, 4.0 ) + lv( kv.x, 16.0, 0.05, 0.15 ) * t;
        float s = sin( 3.14159 * ret );
        return C * ( lv( kv.x, 17.0, 0.1, 0.4 ) + lv( kv.x, 18.0, 0.8, 1.8 ) * ct * s * s );
    }
    float edge = smoothstep( lv( kv.x, 5.0, 0.005, 0.055 ), lv( kv.x, 6.0, 0.15, 0.65 ), g_mag * ct );
    float tn = lv( kv.x, 7.0, 0.2, 1.8 );
    vec3  flat_c = C * ( 1.0 + tn * vec3( 0.1, 0.0, -0.12 ) );
    vec3  edge_c = C * ( 1.0 + tn * vec3( -0.14, -0.03, 0.16 ) );
    return mix( flat_c, edge_c, edge ) * 1.05;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 6, 4, 3, 3 ), 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float rd = 0.8 + 1.8 * clamp( reachP, 0.0, 1.0 );
    float ct = ( 0.6 + 0.7 * clamp( contrastP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * sw );
    float t = sceneTime * 0.6 + 4.0 * audioPhase;
    vec3  col = vec3( 0.0 );
    float ws = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            col += gLabW[i] * microLook( gLabK[i], gLabV[i], p, t, rd, ct );
            ws += gLabW[i];
        }
    }
    finish( voiceRoles( max( col / max( ws, 1e-3 ), 0.0 ), screenP() ) );
}
