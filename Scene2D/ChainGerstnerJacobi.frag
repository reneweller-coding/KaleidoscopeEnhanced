#version 330 core
/*****************************************************************************\
 *                              ChainGerstnerJacobi.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAINGERSTNERJACOBI: a chain of continuous transforms -- rolling Gerstner waves, then a Jacobi elliptic
 *  wallpaper.
 *
 *  Every stage is continuous and the stages are joined by the photo's mirror repeat, so the whole map is seamless;
 *  the photograph flows through it endlessly and never repeats.  Rendered as the photo, as a lit relief of it, or
 *  as glowing edges or as glowing contour lines (styleP blends through them).  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flow through the chain (integrated, jump-free)
 *    audioPhase      -> the kaleidoscope turns (integrated)
 *    audioSwell      -> the strength of the distorting stages (slow; the spread until 04.12.2026)
 *    audioKick       -> the edges flare (light)
 *    audioMode       -> the tint: cool in minor, warm in major
 *    audioSwell      -> the relief light (slow)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: styleP (photo / relief / glowing edges / contour lines), speedP (flow speed), detailP (texture
 *  sharpness), hueP.
 *  ChainPhotoOnly (chain_classes.PHOTO_ONLY, set since 17.10.2026): only the photo in its own colours -- styleP has
 *  no
 *  effect, no edge glints on the kick, no tint with the mode.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float styleP;  ///< Look knob, 0..1.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float detailP; ///< Detail knob, 0..1.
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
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
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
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


/**  The complex number e^(i a).
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The unit complex number (cos a, sin a).
 **/
vec2 cexpi( float a )
{
    return vec2( cos( a ), sin( a ) );
}
/**  Complex multiplication.
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-8 );
}
// ---- Peirce quincuncial: the plane as a square-tiled sphere ----
/**  Complex sine.
 *
 * @param a  The complex argument. (in)
 *
 * @return
 *   sin a.
 **/
vec2 csin( vec2 a )
{
    return vec2( sin( a.x ) * cosh( a.y ), cos( a.x ) * sinh( a.y ) );
}
/**  Complex cosine.
 *
 * @param a  The complex argument. (in)
 *
 * @return
 *   cos a.
 **/
vec2 ccos( vec2 a )
{
    return vec2( cos( a.x ) * cosh( a.y ), -sin( a.x ) * sinh( a.y ) );
}
// ---- round 5 ----
/**  Jacobi theta functions for m = 1/2 (q = e^-pi), all four, complex argument.
 *
 * @param v   The complex argument. (in)
 * @param t1  Receives theta 1. (out)
 * @param t2  Receives theta 2. (out)
 * @param t3  Receives theta 3. (out)
 * @param t4  Receives theta 4. (out)
 **/
void thetaAll( vec2 v, out vec2 t1, out vec2 t2, out vec2 t3, out vec2 t4 )
{
    float n = floor( v.y / 3.14159265 + 0.5 );
    v -= n * vec2( 3.14159265, 3.14159265 );
    v.x = mod( v.x + 3.14159265, 6.2831853 ) - 3.14159265;
    const float q14 = 0.4559381, q94 = 0.0008505, q1 = 0.0432139, q4 = 3.487e-6;
    t1 = 2.0 * ( q14 * csin( v ) - q94 * csin( 3.0 * v ) );
    t2 = 2.0 * ( q14 * ccos( v ) + q94 * ccos( 3.0 * v ) );
    t3 = vec2( 1.0, 0.0 ) + 2.0 * ( q1 * ccos( 2.0 * v ) + q4 * ccos( 4.0 * v ) );
    t4 = vec2( 1.0, 0.0 ) + 2.0 * ( -q1 * ccos( 2.0 * v ) + q4 * ccos( 4.0 * v ) );
}
/**  sn and dn wallpapers (other poles and zeros than cn), values turned with time.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the lattice. (in)
 * @param which  0 for sn, 1 for dn. (in)
 * @param t      Turn phase of the values. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tJacobiWall( vec2 uv, vec2 c, float scale, int which, float t )
{
    vec2 z = ( uv - c ) * scale * 1.8540747;
    vec2 t1, t2, t3, t4;
    thetaAll( z * 0.8472131, t1, t2, t3, t4 );
    vec2 f = which == 0 ? cdiv( t1, t4 ) * 1.1803 : cdiv( t3, t4 ) * 0.8409; // sn: th3(0)/th2(0); dn: th4(0)/th3(0)
    return c + cmul( f, cexpi( t * 0.3 ) ) * 0.3;
}
/**  Gerstner waves: three trochoidal waves, horizontal displacement.
 *
 * @param uv  The coordinate. (in)
 * @param A   Amplitude of the waves. (in)
 * @param t   Phase of the waves. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tGerstner( vec2 uv, float A, float t )
{
    for ( int j = 0; j < 3; ++j )
    {
        vec2 dir = cexpi( 0.7 + 1.9 * float( j ) );
        uv += A * dir * cos( dot( dir, uv ) * ( 14.0 + 5.0 * float( j ) ) - t * ( 1.5 + 0.4 * float( j ) ) ) * 0.022;
    }
    return uv;
}
// ---- round 7 (23.10.2026): forty more transforms for the flat chain labs ----
// ---- variants (24.10.2026): a hundred looks for every class of this round ----
/** The variant of the class in use: -1 for variant 0 (the original look), else a hash of its number, 0..1 (set by the
 * stage through chainSetVar() before it calls a class). */
float gVar = 0.0;
/** The variant's first four pseudo-random numbers, 0..1 (all 0.5 for variant 0). */
vec4 gVa = vec4( 0.5 );
/** The variant's last four pseudo-random numbers, 0..1 (all 0.5 for variant 0). */
vec4 gVb = vec4( 0.5 );
/// @cond
vec2 chain( vec2 p );
/// @endcond
/** @{ */
vec2 gChainM, gChainDx, gChainDy; ///< mirrored chain coordinate of this pixel and its derivatives per pixel
/** @} */
/**  The chain's photo read with a seam-proof footprint (per axis the smaller of the two one-sided differences) and
 * the screen-space luma gradient.
 *
 * @param p     The pixel's centred coordinate. (in)
 * @param bias  Bias added to the footprint's mip level. (in)
 * @param grad  Receives the luma gradient of the photo there. (out)
 *
 * @return
 *   The photo colour through the chain (RGB).
 **/
vec3 imgChain( vec2 p, float bias, out vec2 grad )
{
    vec2 c0 = chain( p );
    vec2 m0 = mirrorUV( c0 );
    // Footprint from the screen derivatives of the MIRRORED coordinate: it is
    // continuous over every seam of the chain, so one evaluation suffices
    // (it used to be five, each an inlined copy of the whole chain).
    vec2 dx = dFdx( m0 ), dy = dFdy( m0 );
    gChainM = m0;
    gChainDx = dx;
    gChainDy = dy;
    float lod = clamp( log2( max( max( length( dx ), length( dy ) ) * 1024.0, 1.0 ) ) + bias, 0.0, 9.0 );
    vec3  col = imgLod( c0, lod );
    float l = luma( col );
    grad = vec2( dFdx( l ), dFdy( l ) ) * 1.5; // luma change per 1.5 px, as before
    return col;
}

const bool ChainPhotoOnly = true; ///< only the photos' own textures: no line looks, no colour field
                                  ///< (chain_classes.PHOTO_ONLY)
/** @{ */
float gT, gSpread; ///< gT: The chain's (or scene's) time this frame; gSpread: The spectral spread this frame, 0..1.
/** @} */
/**  The scene's chain of transforms: a coordinate in, the transformed coordinate out.
 *
 * @param p  The coordinate. (in)
 *
 * @return
 *   The coordinate after the chain.
 **/
vec2 chain( vec2 p )
{
    vec2 uv = p * 0.5 + 0.5;
    vec2 cw = vec2( 0.5 ) + 0.15 * vec2( sin( 0.017 * sceneTime ), cos( 0.013 * sceneTime ) );
    uv = tGerstner( uv, 1.0 + gSpread, gT * 3.0 );
    uv = mirrorUV( uv );
    uv = tJacobiWall( uv, cw, 5.5, 0, gT );
    return uv;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    gT = ( 0.03 + 0.06 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 0.25 * audioAdvance;
    gSpread = clamp( audioSwell, 0.0, 1.0 ); // the swell (the spectral spread until 04.12.2026: a shape of the whole
                                             // frame on a fast value)
    vec2 grad;
    vec3 ph = imgChain( p, 1.0 - 1.2 * clamp( detailP, 0.0, 1.0 ), grad );
    // The photo's depth where the chain ends, at the colour's mip level (26.11.2026): for the depth effects, the
    // parallax and the stereo; the colour does not change.
    float d_lod = clamp( log2( max( max( length( gChainDx ), length( gChainDy ) ) * 1024.0, 1.0 ) ) + 1.0
                             - 1.2 * clamp( detailP, 0.0, 1.0 ),
                         0.0, 9.0 );
    photoDepthOut( photoDepthLod( gChainM, d_lod ) );
    float m = luma( ph );
    vec3  photo = max( ( ph - m ) * ( ChainPhotoOnly ? 1.0 : 1.4 ) + m, 0.0 );
    // Relief: the chain's photo lit from a slowly circling light.
    float la = 0.1 * sceneTime;
    float relief = clamp( 0.5 + dot( grad, vec2( cos( la ), sin( la ) ) ) * 5.0, 0.0, 1.0 );
    vec3  relief_c = photo * ( 0.3 + 1.2 * relief ) + vec3( 1.0 ) * pow( relief, 6.0 ) * ( 0.1 + 0.3 * swell );
    // Glowing edges: gradient magnitude as neon in the photo's colour, over the photo held down to a sixth (at 6 %
    // the frame was near black wherever the chain is smooth: ChainHexTunnel's catalogue frames, mean 3 of 255).
    float edge = smoothstep( 0.02, 0.25, length( grad ) );
    vec3  neon = glowColour( ph, p, hueP * 0.159 ) * edge * ( 1.2 + 0.48 * kick ) + photo * 0.16; // (the kick at 40 %
                                                                                                  // since
                                                                                                  // 04.12.2026: 1.2
                                                                                                  // + 1.2, V7d)
    // Isolines of the chain's luma: glowing contour lines.
    float xi = m * 12.0 - gT * 6.0; // the contour lines flow uphill (integrated, jump-free)
    float pxi = fwidth( xi ) + 1e-4;
    float iso = smoothstep( pxi * 1.5, 0.0, abs( fract( xi ) - 0.5 ) - 0.5 + pxi * 1.5 );
    vec3  iso_c = glowColour( ph, p, hueP * 0.159 ) * iso * ( 1.0 + kick ) + photo * 0.16;
    float st = ChainPhotoOnly ? 0.0 : clamp( styleP, 0.0, 1.0 ) * 3.0; // 0 photo, 1 relief, 2 edges, 3 isolines
    vec3  col = mix( photo, relief_c, smoothstep( 0.0, 1.0, st ) );
    col = mix( col, neon, smoothstep( 1.0, 2.0, st ) );
    col = mix( col, iso_c, smoothstep( 2.0, 3.0, st ) );
    if ( !ChainPhotoOnly )
    {
        col *= mix( vec3( 0.9, 0.97, 1.08 ), vec3( 1.08, 0.98, 0.9 ), mode );
        col += glowColour( ph, p, hueP * 0.159 ) * edge * kick * 0.3 * ( 1.0 - smoothstep( 1.0, 2.0, st ) );
    }
    finish( voiceRoles( col, p ) );
}
