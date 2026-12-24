#version 330 core
/*****************************************************************************\
 *                              ChainLabTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAIN LAB TUNNEL: the chain laboratory as a tunnel, like the original Tunnel scenes -- every start rolls a new
 *  chain of four continuous transforms (the 2D chain lab's classes: global map, symmetry, second map, warp), the
 *  photograph flows through it, and the chain is wrapped around the inside of a tube whose axis winds slowly, so
 *  the vanishing point wanders.
 *
 *  The chain's brightness becomes real depth: the wall is a relief that stands out into the tube, lit by a light
 *  travelling with the camera, with a colour field that follows the chain and wanders with the music.  The camera
 *  flies on the axis and the relief never reaches it.  Endless. In the app the tunnel has sections (23.12.2026,
 *  Tools/scenegen/tube_lib.glsl): with the music's section the next one comes out of the depth, with a tube of its
 *  own -- round, with three to eight sides, twisted, ribbed -- and a wall of its own: a chain, or the photo taken
 *  apart into pieces with joints between them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight and the flow through the chain (integrated, jump-free)
 *    sceneAdvance    -> the chain morphs on to the next transform (integrated)
 *    audioPhase      -> the kaleidoscopes turn, the colours wander (integrated)
 *    audioSwell      -> the strength of the distorting stages (slow; the spread until 04.12.2026)
 *    audioKick       -> the relief crests flare (light)
 *    audioMode       -> the light and the palette: cool in minor, warm in major
 *    audioSwell      -> the relief rises, the colours saturate (slow)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: chainAP / chainBP / chainCP / chainDP (the chain, rolled per start),
 *  pieceP (the photo in pieces on the wall, in the app only), morphP (which
 *  stage, if any, morphs on with the music), depthP (relief
 *  height), styleP (lit photo / glowing crests), speedP (flight speed),
 *  detailP (texture sharpness), paletteP (photo colours / colour field), hueP.
 *  ChainPhotoOnly (chain_classes.PHOTO_ONLY, set since 17.10.2026): only the photo -- styleP and paletteP have no
 *  effect.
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

uniform float chainAP;  ///< Stage A class knob of the chain (global map), 0..1.
uniform float chainBP;  ///< Stage B class knob (symmetry), 0..1.
uniform float chainCP;  ///< Stage C class knob (second map), 0..1.
uniform float chainDP;  ///< Stage D class knob (warp), 0..1.
uniform float pieceP;   ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float morphP;   ///< Morph knob: how the scene changes over time, 0..1.
uniform float depthP;   ///< Depth knob, 0..1.
uniform float styleP;   ///< Look knob, 0..1.
uniform float speedP;   ///< Speed knob, 0..1.
uniform float detailP;  ///< Detail knob, 0..1.
uniform float paletteP; ///< Palette knob: photo colours .. colour field, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


// ---- composable continuous transforms (photo space, centre 0.5) ----
/**  Every stage may be followed by mirrorUV: it is continuous and periodic with the photo's mirror period 2, so
 * stages whose output jumps by whole periods (log-polar at the atan cut) stay seamless, in any order and any
 * number.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param sides  Number of mirror wedges. (in)
 * @param rot    Turn of the folded angle (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tKaleido( vec2 uv, vec2 c, float sides, float rot )
{
    vec2  d = uv - c;
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec ) + rot;
    return c + length( d ) * vec2( cos( a ), sin( a ) );
}
/**  Log-polar spiral about c (arms, scale; zoom runs it inward): an endless zoom.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the spiral. (in)
 * @param arms   Spiral arms (even: seamless when mirrored). (in)
 * @param scale  Scale of the log radius. (in)
 * @param zoom   Zoom phase; running it moves inward. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSpiral( vec2 uv, vec2 c, float arms, float scale, float zoom )
{
    vec2  d = uv - c;
    float a = atan( d.y, d.x );
    // both outputs jump by even integers at the cut (arms even) -> seamless after mirrorUV
    return vec2( log( max( length( d ), 1e-5 ) ) * scale - zoom + a / 3.14159265, a / 3.14159265 * arms * 0.5 );
}
/**  Moebius map streaming the plane from pole pa to pole pb.
 *
 * @param uv     The coordinate. (in)
 * @param pa     The pole the picture streams out of. (in)
 * @param pb     The pole it streams into. (in)
 * @param scale  Scale of the result. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tMobius( vec2 uv, vec2 pa, vec2 pb, float scale )
{
    vec2 z1 = uv - pa, z2 = uv - pb;
    vec2 w = vec2( z1.x * z2.x + z1.y * z2.y, z1.y * z2.x - z1.x * z2.y ) / max( dot( z2, z2 ), 1e-6 );
    return 0.5 + w * scale;
}
/**  The coordinate squared in the complex plane about c (every angle doubled).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the coordinate before squaring. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSquare( vec2 uv, vec2 c, float scale )
{
    vec2 z = ( uv - c ) * scale;
    return c + vec2( z.x * z.x - z.y * z.y, 2.0 * z.x * z.y );
}
/**  Circle inversion about c with radius R.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param R   Radius of the inversion circle. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tInvert( vec2 uv, vec2 c, float R )
{
    vec2 d = uv - c;
    return c + d * R * R / max( dot( d, d ), 1e-5 );
}
/**  Twirl about c: rotation that fades out with the radius.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param amount  Rotation at the centre (radians). (in)
 * @param radius  Radius over which the twirl fades out. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tTwirl( vec2 uv, vec2 c, float amount, float radius )
{
    vec2  d = uv - c;
    float a = amount * exp( -dot( d, d ) / ( radius * radius ) );
    return c + rot2( a ) * d;
}
/**  Iterated fractal fold (angle, scale, iterations).
 *
 * @param uv     The coordinate. (in)
 * @param ang    Turn of each fold (radians). (in)
 * @param scale  Scale of each fold. (in)
 * @param iters  Number of folds, up to 4. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tFold( vec2 uv, float ang, float scale, float iters )
{
    vec2 q = uv - 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= iters )
            break;
        q = abs( q );
        q = rot2( ang ) * q - vec2( 0.12, 0.08 );
        q *= scale;
    }
    return q + 0.5;
}
/**  Square mirror lattice (wallpaper group p4m) with the given cells.
 *
 * @param uv     The coordinate. (in)
 * @param cells  Cells per unit. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tP4m( vec2 uv, float cells )
{
    vec2 f = abs( fract( uv * cells * 0.5 ) * 2.0 - 1.0 );
    return f.y > f.x ? f.yx : f;
}
/**  Rotation of the coordinate about c by a.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param a   Angle in radians. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tRot( vec2 uv, vec2 c, float a )
{
    return c + rot2( a ) * ( uv - c );
}
/**  The classic tunnel: angle around, 1/r along (both jump by whole periods at the cut).
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param depth   Depth scale: the 1/r of the tunnel. (in)
 * @param travel  Flight phase along the tunnel. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tTunnel( vec2 uv, vec2 c, float depth, float travel )
{
    vec2 d = uv - c;
    return vec2( atan( d.y, d.x ) / 3.14159265, depth / max( length( d ), 1e-3 ) + travel );
}
/**  Plain polar unwrap: angle across, radius along.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the radius. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPolar( vec2 uv, vec2 c, float scale )
{
    vec2 d = uv - c;
    return vec2( atan( d.y, d.x ) / 3.14159265, length( d ) * scale );
}
/**  Six-fold mirror tiling (p6m) of the plane, cell size 1/cells.
 *
 * @param uv     The coordinate. (in)
 * @param cells  Cells per unit (cell size 1/cells). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tHex( vec2 uv, float cells )
{
    vec2       q = ( uv - 0.5 ) * cells;
    const vec2 s = vec2( 1.0, 1.7320508 );
    vec2       a = mod( q, s ) - s * 0.5, b = mod( q - s * 0.5, s ) - s * 0.5;
    vec2       h = dot( a, a ) < dot( b, b ) ? a : b;
    float      an = atan( h.y, h.x );
    float      sec = 1.0471976;
    an = abs( mod( an, sec ) - 0.5 * sec );
    return 0.5 + length( h ) * vec2( cos( an ), sin( an ) ) / cells * 2.0;
}
/**  Complex exponential and sine: entire functions, smooth everywhere.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Scale of the coordinate before the exponential. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tExp( vec2 uv, vec2 c, float k )
{
    vec2 z = ( uv - c ) * k;
    return c + exp( z.x ) * vec2( cos( z.y ), sin( z.y ) ) * 0.3;
}
/**  Complex sine of the coordinate about c (a periodic lattice of the photo).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Scale of the coordinate before the sine. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSin( vec2 uv, vec2 c, float k )
{
    vec2 z = ( uv - c ) * k;
    return c + vec2( sin( z.x ) * cosh( z.y ), cos( z.x ) * sinh( z.y ) ) * 0.3;
}
/**  Radial ripple and a sinusoidal shear wave.
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the ripples. (in)
 * @param freq  Ripple frequency. (in)
 * @param amp   Amplitude. (in)
 * @param t     Phase. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tRipple( vec2 uv, vec2 c, float freq, float amp, float t )
{
    vec2  d = uv - c;
    float r = length( d );
    return uv + d / max( r, 1e-4 ) * amp * sin( r * freq - t );
}
/**  Sine wave displacement (frequency, amplitude, time).
 *
 * @param uv    The coordinate. (in)
 * @param freq  Wave frequency. (in)
 * @param amp   Amplitude. (in)
 * @param t     Phase. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tWave( vec2 uv, float freq, float amp, float t )
{
    return uv + amp * vec2( sin( uv.y * freq + t ), sin( uv.x * freq * 1.3 - t * 0.8 ) );
}
/**  Lens: bulge (k > 0) or pinch (k < 0) inside radius R.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param R   Radius of the lens. (in)
 * @param k   Bulge (k > 0) or pinch (k < 0). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tLens( vec2 uv, vec2 c, float R, float k )
{
    vec2  d = uv - c;
    float r = length( d ) / R;
    float f = r < 1.0 ? pow( max( r, 1e-4 ), k ) / max( r, 1e-4 ) : 1.0;
    return c + d * mix( 1.0, f, smoothstep( 1.0, 0.6, r ) );
}
/**  Droste zoom without a spiral: the radius is folded in log scale (a triangle wave in log r), so the picture
 * repeats inward at every scale, mirrored at each repeat; the zoom runs on integrated time.
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param K     Scale ratio between two repeats. (in)
 * @param zoom  Zoom phase; running it moves inward. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tDroste( vec2 uv, vec2 c, float K, float zoom )
{
    vec2  d = uv - c;
    float r = max( length( d ), 1e-5 );
    float u = log( r ) / log( K ) - zoom;
    float tri = abs( fract( u * 0.5 ) * 2.0 - 1.0 ); // 0..1 triangle wave
    return c + d / r * exp( tri * log( K ) ) * 0.15;
}
/**  A single mirror line through c at angle a (the half-plane reflected).
 *
 * @param uv  The coordinate. (in)
 * @param c   A point of the mirror line. (in)
 * @param a   Angle of the mirror line (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tMirrorLine( vec2 uv, vec2 c, float a )
{
    vec2  n = vec2( cos( a ), sin( a ) );
    float s = dot( uv - c, n );
    return uv - n * ( s - abs( s ) );
}

/**  The spiral Droste of Escher's "Print Gallery" as reconstructed by Lenstra and de Smit: in log space the picture
 * is multiplied by beta = 1 - i log(K)/(2 pi), so one turn around the centre is two scale steps K; the log-radius
 * is folded by a mirrored triangle wave of period log K, the angle is kept -- the picture contains itself, turned
 * and shrunk, endlessly, and zooms along the spiral (zoom: integrated time).
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param K     Scale ratio between two repeats. (in)
 * @param zoom  Zoom phase (integrated time). (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * Seamless: one turn shifts the log-radius by exactly one period of the mirrored wave (2 log K; with log K it was half
 * a period, and the mirror showed as a hard seam).
 **/
vec2 tDrosteSpiral( vec2 uv, vec2 c, float K, float zoom )
{
    vec2  d = uv - c;
    vec2  L = vec2( log( max( length( d ), 1e-5 ) ), atan( d.y, d.x ) );
    float lk = log( K ), b = -lk / 3.14159265;      // one turn = TWO mirrored steps (one period of the triangle wave)
    vec2  w = vec2( L.x - b * L.y, L.y + b * L.x ); // (1 + i b) * L
    float u = ( w.x - zoom * lk ) / lk;
    float tri = abs( fract( u * 0.5 ) * 2.0 - 1.0 ); // mirrored, period 2: 0..1..0
    return c + exp( tri * lk - lk ) * vec2( cos( w.y ), sin( w.y ) ) * 0.45;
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
/**  Farris rosettes: sums of z^n conj(z)^m with n - m = k (mod p) -- p-fold rosettes; with k = 1 the pattern has
 * COLOUR TURNING: turning the plane by 2 pi / p turns the picture looked up by the same step, so the photo's
 * colours travel round the rosette.
 *
 * @param r   Radius. (in)
 * @param th  Angle (radians). (in)
 * @param d   Angular frequency. (in)
 * @param e   Exponent of the radius. (in)
 *
 * @return
 *   The complex term.
 *
 * Coefficients turn with time.
 **/
vec2 rosetteTerm( float r, float th, float d, float e )
{
    return pow( r, e ) * vec2( cos( d * th ), sin( d * th ) );
}
/**  Farris rosette: a p-fold symmetric wave pattern about c.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param p   Symmetry order of the rosette. (in)
 * @param k   Base frequency of the wave terms. (in)
 * @param t   Phase of the terms. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tRosette( vec2 uv, vec2 c, float p, float k, float t )
{
    vec2  d0 = ( uv - c ) * 1.7;
    float r = length( d0 ), th = atan( d0.y, d0.x );
    float d1 = k + p, d2 = k - p;
    vec2  f = cmul( cexpi( t * 0.6 ), rosetteTerm( r, th, d1, abs( d1 ) ) )
              + cmul( cexpi( -t * 0.4 + 1.0 ), rosetteTerm( r, th, d2, abs( d2 ) ) ) * 0.8
              + cmul( cexpi( t * 0.3 + 2.0 ), rosetteTerm( r, th, k, abs( k ) + 2.0 ) ) * 0.6;
    return c + f * 0.6; // audit: 0.3 read too small a patch (flat, grey)
}
/**  Hyperbolic Moebius flow: two fixed points on the unit circle, the picture streaming from one to the other along
 * circular arcs (flow parameter = time).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param a   Angle of the two fixed points on the unit circle (radians). (in)
 * @param t   Flow parameter (integrated time). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tHypFlow( vec2 uv, vec2 c, float a, float t )
{
    vec2  z = ( uv - c ) * 2.0;
    vec2  p = cexpi( a ), q = -p;
    vec2  w = cdiv( z - p, z - q ); // fixed points to 0 and infinity
    float lr = 0.5 * log( max( dot( w, w ), 1e-10 ) ) - t, an = atan( w.y, w.x );
    return vec2( lr * 0.5, an / 3.14159265 * 2.0 ); // log-polar of the flow: seamless (angle jumps by 4)
}
/**  Bipolar Droste: the spiral Droste between two holes (log of the cross-ratio).
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param f     Half the distance of the holes. (in)
 * @param K     Scale ratio between two repeats. (in)
 * @param zoom  Zoom phase. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tBiDroste( vec2 uv, vec2 c, float f, float K, float zoom )
{
    vec2  w = cdiv( uv - c + vec2( f, 0.0 ), uv - c - vec2( f, 0.0 ) );
    vec2  L = vec2( 0.5 * log( max( dot( w, w ), 1e-10 ) ), atan( w.y, w.x ) );
    float lk = log( K ), b = -lk / 3.14159265;
    vec2  W = vec2( L.x - b * L.y, L.y + b * L.x );
    float tri = abs( fract( ( W.x / lk - zoom ) * 0.5 ) * 2.0 - 1.0 );
    return c + exp( tri * lk - lk ) * cexpi( W.y ) * 0.45;
}
/**  Hyperbolic spiral r = a / theta: a tunnel whose rings are wound.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param a       Spiral constant. (in)
 * @param wind    Winding of the rings. (in)
 * @param travel  Flight phase along the tunnel. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tHypSpiral( vec2 uv, vec2 c, float a, float wind, float travel )
{
    vec2  d = uv - c;
    float an = atan( d.y, d.x ) / 3.14159265;
    return vec2( a / max( length( d ), 1e-3 ) + an * wind - travel, an * 2.0 );
}
/**  Parabolic coordinates (sigma, tau): nested parabolas, mirror-folded.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param k       Scale of the coordinate. (in)
 * @param travel  Flow phase along the pattern. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tParabCoords( vec2 uv, vec2 c, float k, float travel )
{
    vec2  d = ( uv - c ) * k;
    float r = length( d );
    float sg = sqrt( max( r + d.x, 0.0 ) ), ta = sqrt( max( r - d.x, 0.0 ) );
    return vec2( sg - travel, ta );
}
/**  Cardioid coordinates: sqrt(1 - 4z) with the angle mirrored (the main bulb of the Mandelbrot set unrolled).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Scale of the coordinate. (in)
 * @param t   Turn phase of the result. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tCardioid( vec2 uv, vec2 c, float k, float t )
{
    vec2  z = ( uv - c ) * k;
    vec2  w = vec2( 1.0, 0.0 ) - 4.0 * z;
    float r = sqrt( length( w ) ), a = abs( atan( w.y, w.x ) ) * 0.5;
    return c + r * cexpi( a + t * 0.2 ) * 0.6;
}
/**  Sunflower: two log-spiral families crossed (the parastichies of a seed head).
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param m1    Spirals of the first family. (in)
 * @param m2    Spirals of the second family. (in)
 * @param zoom  Zoom phase. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSunflower( vec2 uv, vec2 c, float m1, float m2, float zoom )
{
    vec2  d = uv - c;
    float lr = log( max( length( d ), 1e-5 ) ) * 1.5 - zoom, an = atan( d.y, d.x ) / 3.14159265;
    return vec2( lr + an * m1, lr - an * m2 );
}
/**  Breathing sphere: the Riemann sphere bulged by a spherical harmonic, turning.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param m   Order of the spherical harmonic that bulges the sphere. (in)
 * @param t   Phase of the turn and the breathing. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tBreathSphere( vec2 uv, vec2 c, float m, float t )
{
    vec2  z = ( uv - c ) * 2.2;
    float s = dot( z, z );
    vec3  P = vec3( 2.0 * z, s - 1.0 ) / ( s + 1.0 );
    P.xz = rot2( t * 0.3 ) * P.xz;
    float ph = atan( P.y, P.x ), th = acos( clamp( P.z, -1.0, 1.0 ) );
    float Y = pow( sin( th ), m ) * cos( m * ph + t );
    P *= 1.0 + 0.35 * Y;
    return c + P.xy / max( 1.3 - P.z, 0.05 ) * 0.5;
}
/**  Cayley transform: the upper half-plane to the disk (and back out again).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Scale of the coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tCayley( vec2 uv, vec2 c, float k )
{
    vec2 w = ( uv - c ) * k;
    return c + cdiv( w - vec2( 0.0, 1.0 ), w + vec2( 0.0, 1.0 ) ) * 0.45;
}
/**  Fisheye / barrel: radius raised to a drifting power.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param e   Exponent of the radius: > 1 barrel, < 1 pincushion. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tFisheye( vec2 uv, vec2 c, float e )
{
    vec2  d = uv - c;
    float r = length( d );
    return c + d * pow( max( r, 1e-4 ) * 1.6, e - 1.0 );
}
/**  Curved kaleidoscope: a kaleidoscope in hyperbolic-disk coordinates -- its mirrors are circular arcs (the fold
 * conjugated by a moving disk automorphism).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param sides  Number of mirror wedges. (in)
 * @param rot    Turn of the folded angle (radians). (in)
 * @param a      The point the mirrors' arcs run through (inside the unit disc). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tCurvedKaleido( vec2 uv, vec2 c, float sides, float rot, vec2 a )
{
    vec2  z = ( uv - c ) * 1.6;
    vec2  w = cdiv( z - a, vec2( 1.0, 0.0 ) - cmul( vec2( a.x, -a.y ), z ) );
    float sec = 6.2831853 / sides;
    float an = abs( mod( atan( w.y, w.x ), sec ) - 0.5 * sec ) + rot;
    w = length( w ) * cexpi( an );
    z = cdiv( w + a, vec2( 1.0, 0.0 ) + cmul( vec2( a.x, -a.y ), w ) );
    return c + z / 1.6;
}
/**  Flow round a cylinder with circulation (potential flow), as a displacement.
 *
 * @param uv        The coordinate. (in)
 * @param c         Centre of the cylinder. (in)
 * @param strength  Strength of the displacement. (in)
 * @param circ      Circulation round the cylinder. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tCylinderFlow( vec2 uv, vec2 c, float strength, float circ )
{
    vec2  z = ( uv - c ) * 4.0;
    float r2 = max( dot( z, z ), 0.36 );
    vec2  zi = cdiv( vec2( 1.0, 0.0 ), cmul( z, z ) );
    vec2  vel = vec2( 1.0, 0.0 ) - zi + circ * vec2( -z.y, z.x ) / r2; // conj(dw/dz)
    return uv + strength * vec2( vel.x, -vel.y ) * 0.03 * smoothstep( 0.36, 1.0, dot( z, z ) );
}
/**  Dipole field lines as a displacement.
 *
 * @param uv        The coordinate. (in)
 * @param c         Centre of the dipole. (in)
 * @param strength  Strength of the displacement. (in)
 * @param t         Phase of the dipole's turn. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tDipole( vec2 uv, vec2 c, float strength, float t )
{
    vec2  d = ( uv - c ) * 3.0;
    vec2  m = cexpi( t * 0.3 );
    float r2 = max( dot( d, d ), 0.05 );
    vec2  B = ( 3.0 * dot( m, d ) * d / r2 - m ) / ( r2 * sqrt( r2 ) );
    return uv + strength * B / ( 1.0 + length( B ) ) * 0.04;
}
/**  Two vortices orbiting each other.
 *
 * @param uv        The coordinate. (in)
 * @param c         Centre the two vortices orbit. (in)
 * @param strength  Spin of each vortex (radians at its centre). (in)
 * @param t         Phase of the orbit. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tVortexPair( vec2 uv, vec2 c, float strength, float t )
{
    for ( int k = 0; k < 2; ++k )
    {
        vec2 pk = c + 0.18 * cexpi( t * 0.5 + 3.14159265 * float( k ) );
        vec2 d = uv - pk;
        uv = pk + rot2( strength * exp( -dot( d, d ) / 0.04 ) ) * d;
    }
    return uv;
}
/**  Interference of two wave sources: displaced along the wave field's gradient.
 *
 * @param uv        The coordinate. (in)
 * @param k         Wave number of both sources. (in)
 * @param strength  Strength of the displacement. (in)
 * @param t         Phase of the waves and the sources' drift. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tInterference( vec2 uv, float k, float strength, float t )
{
    vec2  s1 = vec2( 0.3, 0.5 ) + 0.1 * cexpi( t * 0.2 ), s2 = vec2( 0.7, 0.5 ) - 0.1 * cexpi( t * 0.23 );
    vec2  d1 = uv - s1, d2 = uv - s2;
    float r1 = max( length( d1 ), 1e-3 ), r2 = max( length( d2 ), 1e-3 );
    vec2  g = cos( r1 * k - t * 3.0 ) * d1 / r1 + cos( r2 * k - t * 3.0 ) * d2 / r2;
    return uv + strength * g * 0.01;
}
/**  Kelvin-Helmholtz: a shear layer rolling up into a row of billows.
 *
 * @param uv        The coordinate. (in)
 * @param strength  Strength of the roll-up. (in)
 * @param t         Drift phase of the billows. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tKelvinHelmholtz( vec2 uv, float strength, float t )
{
    float y = uv.y - 0.5;
    float roll = exp( -y * y / 0.02 );
    vec2  cellc = vec2( floor( uv.x * 4.0 + t * 0.2 ) + 0.5 - t * 0.2, 2.0 ) / 4.0; // billow centres drift
    float a = strength * roll * sin( 6.2831853 * ( uv.x * 4.0 + t * 0.2 ) );
    return uv + vec2( 0.04 * strength * tanh( y * 10.0 ), 0.0 ) + 0.03 * vec2( -sin( a ), cos( a ) - 1.0 ) * roll;
}
// ---- round 6 ----
/**  Little planet: the photo as an equirectangular panorama on a turning sphere, seen stereographically (longitude
 * jumps by one mirror period: seamless).
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param zoom  Scale of the coordinate before it is lifted onto the sphere. (in)
 * @param a1    Turn of the sphere about x (radians). (in)
 * @param a2    Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tLittlePlanet( vec2 uv, vec2 c, float zoom, float a1, float a2 )
{
    vec2  z = ( uv - c ) * zoom;
    float s = dot( z, z );
    vec3  P = vec3( 2.0 * z, s - 1.0 ) / ( s + 1.0 );
    P.yz = rot2( a1 ) * P.yz;
    P.xy = rot2( a2 ) * P.xy;
    return vec2( atan( P.y, P.x ) / 3.14159265, asin( clamp( P.z, -1.0, 1.0 ) ) / 1.5707963 * 0.5 + 0.5 );
}
/**  Rotating Mercator: the screen is the Mercator map of a turning sphere that carries the photo stereographically --
 * loxodromes become straight lines.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the coordinate. (in)
 * @param a1     Turn of the sphere about x (radians). (in)
 * @param a2     Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tMercator( vec2 uv, vec2 c, float scale, float a1, float a2 )
{
    vec2  m = ( uv - c ) * scale;
    float lon = m.x * 3.14159265, lat = atan( sinh( m.y * 3.14159265 ) );
    vec3  P = vec3( cos( lat ) * cos( lon ), cos( lat ) * sin( lon ), sin( lat ) );
    P.yz = rot2( a1 ) * P.yz;
    P.xy = rot2( a2 ) * P.xy;
    return c + P.xy / max( 1.0 - P.z, 0.05 ) * 0.9;
}
/**  Chebyshev polynomial T_n (recurrence): the plane folded like cos(n acos z).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Degree of the polynomial. (in)
 * @param k   Scale of the coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tChebyshev( vec2 uv, vec2 c, float n, float k )
{
    vec2 z = ( uv - c ) * k, t0 = vec2( 1.0, 0.0 ), t1 = z;
    for ( int i = 1; i < 7; ++i )
    {
        if ( float( i ) >= n )
            break;
        vec2 t2 = 2.0 * cmul( z, t1 ) - t0;
        t0 = t1;
        t1 = t2;
    }
    return c + t1 * 0.3;
}
/**  Cassini ovals: log-polar of z^2 - a^2 (lemniscate at the critical size).
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param a       Half the distance of the foci (the lemniscate at the critical size). (in)
 * @param travel  Flow phase along the pattern. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tCassini( vec2 uv, vec2 c, float a, float travel )
{
    vec2 z = ( uv - c ) * 2.0;
    vec2 w = cmul( z, z ) - vec2( a * a, 0.0 );
    return vec2( 0.25 * log( max( dot( w, w ), 1e-10 ) ) - travel, atan( w.y, w.x ) / 3.14159265 );
}
/**  p3m1: the equilateral-triangle mirror group (three mirrors through every three-fold centre): hexagonal cell,
 * angle folded into the 60-degree wedge whose rays run through the cell's corners.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param cells  Cells per unit. (in)
 * @param turn   Turn of the lattice (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tTriMirror( vec2 uv, vec2 c, float cells, float turn )
{
    vec2       q = rot2( turn ) * ( uv - c ) * cells;
    const vec2 s = vec2( 1.0, 1.7320508 );
    vec2       a = mod( q, s ) - s * 0.5, b = mod( q - s * 0.5, s ) - s * 0.5;
    vec2       h = dot( a, a ) < dot( b, b ) ? a : b;
    float      an = abs( mod( atan( h.y, h.x ) - 0.5235988, 2.0943951 ) - 1.0471976 );
    return c + length( h ) * cexpi( an ) / cells * 2.0;
}
/**  Pappus chain: inversion about a point turns the arbelos into a strip; the strip mirror-repeated and inverted back
 * gives the endless chain of circles.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param width   Width of the strip (the circles' size). (in)
 * @param travel  Flow phase along the chain. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPappus( vec2 uv, vec2 c, float width, float travel )
{
    vec2 p = c + vec2( 0.35, 0.0 ), d = uv - p;
    vec2 w = d / max( dot( d, d ), 1e-5 );
    w.y = width * ( abs( mod( w.y / width - 1.0 + travel, 4.0 ) - 2.0 ) - 1.0 );
    return p + w / max( dot( w, w ), 1e-5 ) * 0.8;
}
/**  Origami: up to four mirror lines (folds) turning slowly.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Number of folds (up to 4). (in)
 * @param t   Phase of the folds' turning. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tOrigami( vec2 uv, vec2 c, float n, float t )
{
    for ( int k = 0; k < 4; ++k )
    {
        if ( float( k ) >= n )
            break;
        float fk = float( k );
        vec2  nn = cexpi( t * ( 0.1 + 0.03 * fk ) + fk * 1.7 );
        vec2  pk = c + 0.18 * cexpi( fk * 2.3 + t * 0.07 );
        float s = dot( uv - pk, nn );
        uv -= nn * ( s - abs( s ) );
    }
    return uv;
}
/**  Steiner: a kaleidoscope seen through a circle inversion -- its mirrors become circles through the inversion
 * point.
 *
 * @param uv   The coordinate. (in)
 * @param c    Centre of the transform. (in)
 * @param n    Mirrors of the kaleidoscope. (in)
 * @param rot  Turn of the folded angle (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSteiner( vec2 uv, vec2 c, float n, float rot )
{
    vec2  d = ( uv - c ) * 2.0 + vec2( 0.3, 0.0 );
    vec2  w = d / max( dot( d, d ), 1e-6 ) - vec2( 1.2, 0.0 );
    float sec = 6.2831853 / n;
    float an = abs( mod( atan( w.y, w.x ) + rot, sec ) - 0.5 * sec );
    w = length( w ) * cexpi( an ) + vec2( 1.2, 0.0 );
    return c + ( w / max( dot( w, w ), 1e-6 ) - vec2( 0.3, 0.0 ) ) * 0.5;
}
/**  Spiral kaleidoscope: the sectors twist with the log-radius.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param sides  Number of mirror wedges. (in)
 * @param twist  Twist of the sectors per unit of log radius. (in)
 * @param rot    Turn of the folded angle (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSpiralKaleido( vec2 uv, vec2 c, float sides, float twist, float rot )
{
    vec2  d = uv - c;
    float r = max( length( d ), 1e-5 ), sec = 6.2831853 / sides;
    float an = abs( mod( atan( d.y, d.x ) + twist * log( r ) + rot, sec ) - 0.5 * sec );
    return c + r * cexpi( an );
}
// ---- second maps ----
/**  Gravitational lens (point mass): the source seen through an Einstein ring.
 *
 * @param uv   The coordinate. (in)
 * @param c    Centre of the frame. (in)
 * @param rE   Einstein radius of the lens. (in)
 * @param pos  Position of the mass relative to c. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tGravLens( vec2 uv, vec2 c, float rE, vec2 pos )
{
    vec2 d = uv - c - pos;
    return uv - rE * rE * d / max( dot( d, d ), 1e-5 );
}
/**  Binary lens: two masses orbiting -- caustic folds.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the orbit. (in)
 * @param rE  Einstein radius. (in)
 * @param t   Orbit phase (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tBinaryLens( vec2 uv, vec2 c, float rE, float t )
{
    vec2 d1 = uv - c - 0.12 * cexpi( t ), d2 = uv - c + 0.12 * cexpi( t );
    return uv - rE * rE * ( d1 / max( dot( d1, d1 ), 1e-5 ) + 0.6 * d2 / max( dot( d2, d2 ), 1e-5 ) );
}
/**  Lorentz boost (hyperbolic rotation): squeezed along the diagonals.
 *
 * @param uv   The coordinate. (in)
 * @param c    Centre of the transform. (in)
 * @param phi  Rapidity of the boost. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tBoost( vec2 uv, vec2 c, float phi )
{
    vec2  d = uv - c;
    float ch = cosh( phi ), sh = sinh( phi );
    return c + vec2( d.x * ch + d.y * sh, d.x * sh + d.y * ch );
}
/**  Log vortex: turned by an angle growing with log r (a spiral sink).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Turn per unit of log radius. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tLogVortex( vec2 uv, vec2 c, float k )
{
    vec2 d = uv - c;
    return c + rot2( k * log( max( length( d ), 1e-4 ) ) ) * d;
}
/**  Zone lens: the magnification oscillates with r^2 (a smooth Fresnel lens).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param a   Strength of the magnification's oscillation. (in)
 * @param k   Frequency of the zones in r^2. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tZoneLens( vec2 uv, vec2 c, float a, float k )
{
    vec2 d = uv - c;
    return c + d * ( 1.0 + a * sin( k * dot( d, d ) ) );
}
// ---- flows ----
/**  Gravitational wave: plus and cross polarisation, travelling out.
 *
 * @param uv  The coordinate. (in)
 * @param c   Source of the wave. (in)
 * @param h   Strain amplitude. (in)
 * @param t   Phase of the wave. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tGravWave( vec2 uv, vec2 c, float h, float t )
{
    vec2  d = uv - c;
    float ph = sin( length( d ) * 25.0 - t * 3.0 ) * exp( -length( d ) * 1.5 );
    return uv + h * ph * ( cos( t * 0.3 ) * vec2( d.x, -d.y ) + sin( t * 0.3 ) * vec2( d.y, d.x ) );
}
/**  Convection cells: displaced along the gradient of a hexagonal wave field.
 *
 * @param uv  The coordinate. (in)
 * @param k   Wave number of the hexagonal field. (in)
 * @param s   Strength of the displacement. (in)
 * @param t   Phase of the field. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tConvection( vec2 uv, float k, float s, float t )
{
    vec2 g = vec2( 0.0 );
    for ( int j = 0; j < 3; ++j )
    {
        vec2 e = cexpi( 2.0943951 * float( j ) );
        g -= k * e * sin( k * dot( e, uv ) + t * 0.3 );
    }
    return uv + s * g * 0.002;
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
/**  Sets the variant a stage's sub-variant stands for (gVar, gVa, gVb): the first hundredth of 0..1 is variant 0, the
 * original look.
 *
 * @param v  The sub-variant 0..1 of the stage. (in)
 * @param k  The class's branch number. (in)
 **/
void chainSetVar( float v, int k )
{
    float vi = floor( clamp( v, 0.0, 0.9999 ) * 100.0 );
    if ( vi < 0.5 )
    {
        gVar = -1.0;
        gVa = vec4( 0.5 );
        gVb = vec4( 0.5 );
        return;
    }
    gVar = fract( sin( vi * 12.9898 + float( k ) * 78.233 ) * 43758.5453 );
    gVa = fract( sin( gVar * 127.1 + 17.0 + vec4( 0.0, 311.7, 623.4, 935.1 ) ) * 43758.5453 );
    gVb = fract( sin( gVar * 127.1 + 17.0 + vec4( 1246.8, 1558.5, 1870.2, 2181.9 ) ) * 43758.5453 );
}
/**  Archimedean spiral coordinates: r against the angle -- arms of equal spacing; one turn shifts both outputs by
 * exactly one mirror period.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param k       Spacing of the arms (scale of the radius). (in)
 * @param travel  Flow phase along the pattern. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tArchimedes( vec2 uv, vec2 c, float k, float travel )
{
    vec2  d = uv - c;
    float r = length( d ) * k, a = atan( d.y, d.x ) / 3.14159265;
    return vec2( r - a - travel, r + a );
}
/**  Bend: the picture turned by an angle that grows across it (a bounded bend).
 *
 * @param uv  The coordinate. (in)
 * @param k   Turn across the picture (radians per unit). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tBend( vec2 uv, float k )
{
    return 0.5 + rot2( k * ( uv.x - 0.5 ) ) * ( uv - 0.5 );
}
/**  Parabolic stream: in inverted coordinates a plain translation -- circles all touching at one point, the picture
 * streaming through them (a parabolic Moebius flow).
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param scale   Scale of the coordinate. (in)
 * @param travel  Translation in the inverted coordinates. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tParabolic( vec2 uv, vec2 c, float scale, float travel )
{
    vec2 z = ( uv - c ) * scale;
    vec2 w = vec2( z.x, -z.y ) / max( dot( z, z ), 1e-5 );
    return w * 0.3 + vec2( travel, 0.0 );
}
/**  Elliptic coordinates around two foci: confocal ellipses and hyperbolas.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param f       Half the distance of the foci. (in)
 * @param travel  Flow phase along the pattern. (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * nu uses acos without the sign of y (mirror-symmetric, hence continuous).
 **/
vec2 tElliptic( vec2 uv, vec2 c, float f, float travel )
{
    vec2  d = uv - c;
    float r1 = length( d + vec2( f, 0.0 ) ), r2 = length( d - vec2( f, 0.0 ) );
    float mu = log( max( ( r1 + r2 ) / ( 2.0 * f ), 1.0 )
                    + sqrt( max( pow( ( r1 + r2 ) / ( 2.0 * f ), 2.0 ) - 1.0, 0.0 ) ) );
    float nu = acos( clamp( ( r1 - r2 ) / ( 2.0 * f ), -1.0, 1.0 ) );
    return vec2( mu * 0.6 - travel, nu / 3.14159265 * 2.0 );
}
/**  tan z: the plane in stripes, each a whole sphere of picture between two poles.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Scale of the coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tTanLattice( vec2 uv, vec2 c, float k )
{
    vec2  z = ( uv - c ) * k;
    float den = cos( 2.0 * z.x ) + cosh( 2.0 * z.y );
    return c + vec2( sin( 2.0 * z.x ), sinh( 2.0 * z.y ) ) / max( den, 1e-4 ) * 0.25;
}
/**  Mirrored power: z^alpha with the angle mirrored first (|arg z|), so any alpha -- also a drifting one -- stays
 * continuous.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param alpha  Exponent of the power (may drift). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPowerMirror( vec2 uv, vec2 c, float alpha )
{
    vec2  d = ( uv - c ) * 2.0;
    float r = length( d ), a = abs( atan( d.y, d.x ) );
    return c + pow( r, alpha ) * vec2( cos( alpha * a ), sin( alpha * a ) ) * 0.45;
}
/**  Bipolar coordinates around two foci at c -/+ (f, 0): sigma (the angle the foci subtend) across, tau (log ratio of
 * the distances) along -- the picture streams out of one focus into the other.
 *
 * @param uv      The coordinate. (in)
 * @param c       Midpoint between the foci. (in)
 * @param f       Half the distance of the foci. (in)
 * @param bands   Bands across (whole number). (in)
 * @param travel  Flow phase along the bands. (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * sigma/pi jumps by 2 on the segment between the foci, so `bands` must be whole.
 **/
vec2 tBipolar( vec2 uv, vec2 c, float f, float bands, float travel )
{
    vec2  z = uv - c;
    vec2  a = z + vec2( f, 0.0 ), b = z - vec2( f, 0.0 );
    float sigma = atan( a.y * b.x - a.x * b.y, a.x * b.x + a.y * b.y );
    float tau = 0.5 * log( max( dot( a, a ), 1e-8 ) / max( dot( b, b ), 1e-8 ) );
    return vec2( sigma / 3.14159265 * bands, tau * 0.35 - travel );
}
/**  The rotating Riemann sphere: the plane lifted onto the sphere (inverse stereographic projection), the sphere
 * turned about two axes, and projected back -- the picture streams out of one pole and into the other.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the coordinate. (in)
 * @param a1     Turn of the sphere about x (radians). (in)
 * @param a2     Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * (An elliptic Moebius map, continuous except at the pole's image.)
 **/
vec2 tRiemann( vec2 uv, vec2 c, float scale, float a1, float a2 )
{
    vec2  z = ( uv - c ) * scale;
    float s = dot( z, z );
    vec3  P = vec3( 2.0 * z, s - 1.0 ) / ( s + 1.0 );
    P.yz = rot2( a1 ) * P.yz;
    P.xy = rot2( a2 ) * P.xy;
    return c + P.xy / max( 1.0 - P.z, 1e-3 ) / scale;
}
/**  Loxodromic stream: the Moebius map sending the two poles to 0 and infinity, then log-polar -- the picture screws
 * out of one pole and into the other along spirals.
 *
 * @param uv     The coordinate. (in)
 * @param pa     The pole the picture screws out of. (in)
 * @param pb     The pole it screws into. (in)
 * @param twist  Twist of the spirals (whole number: seamless). (in)
 * @param flow   Flow phase along the spirals. (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * (log|w| + i arg w, mirror-repeated: arg jumps by 2 pi on the segment between the poles, i.e. by a whole number of
 * periods when the angle is scaled by 1/pi and `twist` stays whole.)
 **/
vec2 tLoxo( vec2 uv, vec2 pa, vec2 pb, float twist, float flow )
{
    vec2  z1 = uv - pa, z2 = uv - pb;
    vec2  w = vec2( z1.x * z2.x + z1.y * z2.y, z1.y * z2.x - z1.x * z2.y ) / max( dot( z2, z2 ), 1e-6 );
    float lr = 0.5 * log( max( dot( w, w ), 1e-10 ) ), an = atan( w.y, w.x ) / 3.14159265;
    return vec2( lr * 0.3 + an * twist - flow, an * 2.0 + lr * 0.15 );
}
/**  Blossom: the radius swells and shrinks with the angle, n whole petals.
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param n     Number of petals (whole). (in)
 * @param amp   How far the radius swells and shrinks. (in)
 * @param turn  Turn of the petals (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPetal( vec2 uv, vec2 c, float n, float amp, float turn )
{
    vec2  d = uv - c;
    float a = atan( d.y, d.x );
    return c + d * ( 1.0 + amp * sin( n * a + turn ) );
}
/**  Joukowski map w = z + R^2 / z (the airfoil map): circles become wings.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param R      Radius of the circle that becomes the wing. (in)
 * @param scale  Scale of the coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tJoukowski( vec2 uv, vec2 c, float R, float scale )
{
    vec2 z = ( uv - c ) * scale;
    vec2 iz = vec2( z.x, -z.y ) / max( dot( z, z ), 1e-5 );
    return c + ( z + R * R * iz ) * 0.5;
}

/// @cond
vec2 chain( vec2 p );
/// @endcond
/** @{ */
vec2 gChainM, gChainDx, gChainDy; ///< mirrored chain coordinate of this pixel and its derivatives per pixel
/** @} */
const bool ChainPhotoOnly = true; ///< only the photos' own textures: no line looks, no colour field
                                  ///< (chain_classes.PHOTO_ONLY)
// @chainclasses spaceP mirrored lattice|log-spherical Droste|twisted 3D Droste|icosahedral lattice|log-cylindrical Droste|polar ring tunnel|noise-warped lattice|4D-rotated lattice|bent cells|gyroid-warped lattice|octahedral lattice|turning lattice|torus-wrapped world|hyperbolic half-space|rolled world|hexagonal lattice|twisted lattice|double helix|helix|inverted lattice
// @chainclasses coreP no fold core|octahedral KIFS|Sierpinski octahedron|twisted octahedral KIFS|polyhedral kaleidoscope|Mandelbulb|tetrahedral KIFS|icosahedral KIFS|plane folds|dodecahedral KIFS|Mandalay box|sphere-inversion box fold|Apollonian sphere packing|pseudo-Kleinian|Menger sponge|kaliset|cross-Menger|amazing surface|spherical KIFS|hyperbolic honeycomb|mixed Sierpinski|Kleinian fold
// @chainclasses bodyP pills|gears|twisted pillars|Steinmetz solids|balls|chain links|superquadrics|octahedra|blocks|Neovius surface|linked rings|icosahedra|hollow spheres|rhombic dodecahedra|Schwarz P surface|stellated octahedra|Schwarz D surface|tori|Lidinoid|crosses|gyroid membrane|rod lattice
// @chainclasses chainAP none|spherical harmonic fault|circle inversion|kaleidoscope|complex sine|square root sheet|tan lattice|bipolar Droste|breathing sphere|polar unwrap|rose fold|Chebyshev fold|complex exponential|Moebius stream|sunflower spirals|cardioid coordinates|Cassini ovals|lemniscate coordinates|rotating Mercator|hyperbolic spiral|Escher spiral Droste|loxodromic stream|Archimedean spiral|epitrochoid unrolling|hyperbolic Moebius flow|elliptic coordinates|parabolic stream|little planet|Droste zoom|parabolic coordinates|rotating Riemann sphere|log-polar spiral|tunnel|bipolar stream
// @chainclasses chainBP none|mirror line|origami folds|curved kaleidoscope|Whitney cusp fold|p4m lattice|p6m lattice|Fibonacci-word mirror|Pappus chain|Steiner kaleidoscope|kaleidoscope|spiral kaleidoscope|polar tent fold|iterated fold|p3m1 triangle mirror
// @chainclasses chainCP none|lens|Veselago lens|cylinder lens|zone lens|axicon|Fresnel step lens|Farris rosette|compound eye lens|fisheye|Luneburg lens|Maxwell fish eye|gravitational lens|binary lens|Lorentz boost|lower mirage|blossom|inversion|Joukowski map|kaleidoscope|log vortex|Cayley transform|mirrored power|complex square|spiral|tunnel
// @chainclasses chainDP none|turning|Langmuir cells|bend|Ekman spiral|convection cells|cylinder flow|dipole field|twirl|Kelvin-Helmholtz rolls|vortex pair|Kida vortex|wave interference|Faraday standing waves|ripple|Gerstner waves|Airy wave packet|gravitational wave|shear wave
// @chainclasses styleP photo
// @chainclasses pieceP none|collage|sliding strips|patchwork|brick courses|turning wheels|triangles|turning rings|broken pane|woven bands|round windows|sliding puzzle|paper cut|stepped corners|sunflower cells|jigsaw|uneven panes|lamellae|shingles|floating sheets|folding screen|stacked blocks|corridor|ring of screens|floor and sky|turning drums|marbles|turning flaps|facets|fan of cards|tumbling boxes|copies in copies|turned lattice|spiral cells|frames in frames|rosette tiles|windmills|Pythagoras tiles|two-pole cells|golden squares|flight over the photo|brush strokes|waving cloth|folded map|squeezed glass|swaying|eddies|parts of the motif, turned|parts of the motif, turning half round one by one|parts of the motif, floating at their depth|the motif stays, its surroundings change
// @chainord chainAP 11|8|0|7|21|33|42|5|48|6|3|41|40|52|44|34|16|13|29|31|20|19|43|4|39|12|1|2|10
// @chainord chainBP 0|5|20|10|3|2|19|21|1|22|4|18
// @chainord chainCP 0|5|17|9|12|13|14|15|8|3|7|6|16|11|10|4|1|2
// @chainord chainDP 0|5|8|18|10|11|1|14|12|13|3|19|15|2
// @chainord pieceP 0|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50
// @chaingroups pieceP 18|12|9|7|4
// @chainplain chainAP
/** @{ */
float gT, gTC, gSpread, gRot, gMw, gH; ///< gT: The chain's (or scene's) time this frame; gTC: The chain's time for this
                                       ///< pixel (gT plus the tilt across the picture); gSpread: The spectral spread
                                       ///< this frame, 0..1; gRot: The rotation phase this frame; gMw: The chain's
                                       ///< morph position this frame (integrated); gH: Depth of the wall relief this
                                       ///< frame (at most 0.59: the axis stays free).
/** @} */
/** @{ */
vec2 gCw, gCt; ///< gCw: Centre of the wandering transforms this frame (drifts slowly); gCt: Second centre of the
               ///< wandering transforms this frame.
/** @} */
// The stage index and a sub-variant 0..1 from one rolled knob.
float gIdW = 1.0; ///< how much of the chain is 'none' or too weak to carry it (product over the stages)
/**  Class position of a knob value (n classes).
 *
 * @param x  The knob value, 0..1. (in)
 * @param n  Number of classes. (in)
 *
 * @return
 *   The class, 0..n-1.
 **/
int pickStage( float x, int n )
{
    return int( min( floor( clamp( x, 0.0, 1.0 ) * float( n ) ), float( n - 1 ) ) );
}
/**  Sub-variant of a knob value within its class, 0..1.
 *
 * @param x  The knob value, 0..1. (in)
 * @param n  Number of classes. (in)
 *
 * @return
 *   The position within the class, 0..1.
 **/
float subVar( float x, int n )
{
    return fract( clamp( x, 0.0, 0.9999 ) * float( n ) );
}
/**  An even arm count 2..8 from a sub-variant (seamless with mirroring).
 *
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The arm count, even, 2..8.
 **/
float evenArms( float v )
{
    return 2.0 * ( 1.0 + floor( v * 3.99 ) );
} // 2, 4, 6, 8 (seamless spiral)
/**  A mirror count 5..9 from a sub-variant.
 *
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The mirror count, 5..9.
 **/
float sides( float v )
{
    return 5.0 + floor( v * 4.99 );
} // 5 .. 9 mirrors

/**  The classes of every stage in order of energy (calm .. energetic): a knob value, rolled or walked, picks a
 * position on that scale, so the music's energy can choose the region (EffectShader::stepChainWalk).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The class of stage A at that position.
 **/
int orda( int i )
{
    if ( i == 0 )
        return 11;
    if ( i == 1 )
        return 8;
    if ( i == 2 )
        return 0;
    if ( i == 3 )
        return 7;
    if ( i == 4 )
        return 21;
    if ( i == 5 )
        return 33;
    if ( i == 6 )
        return 42;
    if ( i == 7 )
        return 5;
    if ( i == 8 )
        return 48;
    if ( i == 9 )
        return 6;
    if ( i == 10 )
        return 3;
    if ( i == 11 )
        return 41;
    if ( i == 12 )
        return 40;
    if ( i == 13 )
        return 52;
    if ( i == 14 )
        return 44;
    if ( i == 15 )
        return 34;
    if ( i == 16 )
        return 16;
    if ( i == 17 )
        return 13;
    if ( i == 18 )
        return 29;
    if ( i == 19 )
        return 31;
    if ( i == 20 )
        return 20;
    if ( i == 21 )
        return 19;
    if ( i == 22 )
        return 43;
    if ( i == 23 )
        return 4;
    if ( i == 24 )
        return 39;
    if ( i == 25 )
        return 12;
    if ( i == 26 )
        return 1;
    if ( i == 27 )
        return 2;
    return 10;
} // tunnel subset, 29 classes
/**  The classes of stage B in order of energy (calm .. energetic).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The class of stage B at that position.
 **/
int ordb( int i )
{
    if ( i == 0 )
        return 0;
    if ( i == 1 )
        return 5;
    if ( i == 2 )
        return 20;
    if ( i == 3 )
        return 10;
    if ( i == 4 )
        return 3;
    if ( i == 5 )
        return 2;
    if ( i == 6 )
        return 19;
    if ( i == 7 )
        return 21;
    if ( i == 8 )
        return 1;
    if ( i == 9 )
        return 22;
    if ( i == 10 )
        return 4;
    return 18;
} // tunnel subset, 12 classes
/**  The classes of stage C in order of energy (calm .. energetic).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The class of stage C at that position.
 **/
int ordc( int i )
{
    if ( i == 0 )
        return 0;
    if ( i == 1 )
        return 5;
    if ( i == 2 )
        return 17;
    if ( i == 3 )
        return 9;
    if ( i == 4 )
        return 12;
    if ( i == 5 )
        return 13;
    if ( i == 6 )
        return 14;
    if ( i == 7 )
        return 15;
    if ( i == 8 )
        return 8;
    if ( i == 9 )
        return 3;
    if ( i == 10 )
        return 7;
    if ( i == 11 )
        return 6;
    if ( i == 12 )
        return 16;
    if ( i == 13 )
        return 11;
    if ( i == 14 )
        return 10;
    if ( i == 15 )
        return 4;
    if ( i == 16 )
        return 1;
    return 2;
} // energy order, 18 classes
/**  The classes of stage D in order of energy (calm .. energetic).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The class of stage D at that position.
 **/
int ordd( int i )
{
    if ( i == 0 )
        return 0;
    if ( i == 1 )
        return 5;
    if ( i == 2 )
        return 8;
    if ( i == 3 )
        return 18;
    if ( i == 4 )
        return 10;
    if ( i == 5 )
        return 11;
    if ( i == 6 )
        return 1;
    if ( i == 7 )
        return 14;
    if ( i == 8 )
        return 12;
    if ( i == 9 )
        return 13;
    if ( i == 10 )
        return 3;
    if ( i == 11 )
        return 19;
    if ( i == 12 )
        return 15;
    return 2;
} // tunnel subset, 14 classes
// photo, relief, contours, flow, glowing edges
// The app's walk: per stage (shown knob value, target, fade 0..1); walkHost = 1
// when the app steers (otherwise the hash walk below runs, e.g. in the editor).
/** @{ */
uniform vec3 walkA, walkB, walkC, walkD, walkS; ///< walkA: Stage A of the app's walk: (shown class, target class,
                                                ///< fade); walkB: Stage B of the app's walk: (shown class, target
                                                ///< class, fade); walkC: Stage C of the app's walk: (shown class,
                                                ///< target class, fade); walkD: Stage D of the app's walk: (shown
                                                ///< class, target class, fade); walkS: The style of the app's walk:
                                                ///< (shown class, target class, fade).
/** @} */
uniform float walkHost; ///< 1 when the app walks this lab's stages (walk uniforms valid).

// Stage A: a global map.
#ifndef SPEC_A0
/**  Stage A (mirrors and symmetries): transform k of its energy scale.
 *
 * @param uv  The coordinate. (in)
 * @param k   Position of the transform on the stage's energy scale. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageAk( vec2 uv, int k, float v )
{
    k = orda( k );
    chainSetVar( v, k );
    if ( k == 43 )
        return tLittlePlanet( uv, gCw, 2.0 + 1.5 * v, 0.6 * sin( gTC * 0.3 ), gTC * 0.4 + gRot );
    if ( k == 44 )
        return tMercator( uv, gCw, 1.2 + 0.8 * v, 0.5 * sin( gTC * 0.3 ) + 0.8, gTC * 0.4 + gRot );
    if ( k == 48 )
        return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gTC * 0.2 ) );
    if ( k == 52 )
        return tCassini( uv, gCt, 0.6 + 0.4 * sin( gTC * 0.25 ), gTC * 1.2 );
    if ( k == 31 )
        return tHypFlow( uv, gCw, v * 3.0, gTC * 0.8 );
    if ( k == 33 )
        return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gTC * 0.5 );
    if ( k == 34 )
        return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
    if ( k == 39 )
        return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gTC * 1.5 );
    if ( k == 40 )
        return tCardioid( uv, gCw, 2.5 + v, gTC );
    if ( k == 41 )
        return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gTC * 0.6 );
    if ( k == 42 )
        return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gTC );
    if ( k == 29 )
        return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gTC * 2.0 );
    if ( k == 19 )
        return tParabolic( uv, gCw, 0.8 + 0.6 * v, gTC * 0.8 );
    if ( k == 20 )
        return tElliptic( uv, gCt, 0.15 + 0.1 * v, gTC * 1.5 );
    if ( k == 21 )
        return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
    if ( k == 16 )
        return tDrosteSpiral( uv, gCt, 2.5 + 3.5 * v, gTC * 0.6 );
    if ( k == 13 )
    {
        vec2 pa = gCw + 0.25 * vec2( cos( gTC * 0.3 ), sin( gTC * 0.3 ) ),
             pb = gCw - 0.25 * vec2( cos( gTC * 0.3 ), sin( gTC * 0.3 ) );
        return tLoxo( uv, pa, pb, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
    }
    if ( k == 11 )
        return uv; // none: the chain starts at stage B
    if ( k == 12 )
        return tRiemann( uv, gCw, 2.0 + 1.5 * v, 0.7 * sin( gTC * 0.4 ) + v * 3.0, gTC * 0.8 + gRot );
    if ( k == 0 )
        return tKaleido( uv, gCw, sides( v ), gRot );
    if ( k == 1 )
        return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 0.8 + 0.4 * v, gTC * 2.0 );
    if ( k == 2 )
        return tTunnel( uv, gCt, 0.2 + 0.1 * v, gTC * 3.0 );
    if ( k == 3 )
    {
        vec2 pa = vec2( 0.5 ) + 0.3 * vec2( sin( gTC ), cos( gTC * 0.7 ) ),
             pb = vec2( 0.5 ) - 0.3 * vec2( sin( gTC * 0.8 ), cos( gTC ) );
        return tMobius( uv, pa, pb, 0.25 + 0.2 * gSpread );
    }
    if ( k == 4 )
        return tDroste( uv, gCt, 2.0 + floor( v * 2.99 ), gTC * 1.5 );
    if ( k == 5 )
        return tPolar( uv, gCt, 1.2 + 0.8 * v );
    if ( k == 6 )
        return tExp( uv, gCw, 3.0 + 1.5 * v + 1.5 * gSpread );
    if ( k == 7 )
        return tSin( uv, gCw, 3.5 + 1.5 * v + 1.5 * gSpread );
    if ( k == 8 )
        return tInvert( uv, gCw, 0.22 + 0.08 * v + 0.1 * gSpread );
    return tBipolar( uv, gCt, 0.15 + 0.1 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
}
#else
/**  Stage A's transform fixed at compile time (SPEC_A0: the shown end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageAk0( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_A0 == 43
    return tLittlePlanet( uv, gCw, 2.0 + 1.5 * v, 0.6 * sin( gTC * 0.3 ), gTC * 0.4 + gRot );
#elif SPEC_A0 == 44
    return tMercator( uv, gCw, 1.2 + 0.8 * v, 0.5 * sin( gTC * 0.3 ) + 0.8, gTC * 0.4 + gRot );
#elif SPEC_A0 == 48
    return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gTC * 0.2 ) );
#elif SPEC_A0 == 52
    return tCassini( uv, gCt, 0.6 + 0.4 * sin( gTC * 0.25 ), gTC * 1.2 );
#elif SPEC_A0 == 31
    return tHypFlow( uv, gCw, v * 3.0, gTC * 0.8 );
#elif SPEC_A0 == 33
    return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gTC * 0.5 );
#elif SPEC_A0 == 34
    return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
#elif SPEC_A0 == 39
    return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gTC * 1.5 );
#elif SPEC_A0 == 40
    return tCardioid( uv, gCw, 2.5 + v, gTC );
#elif SPEC_A0 == 41
    return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gTC * 0.6 );
#elif SPEC_A0 == 42
    return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gTC );
#elif SPEC_A0 == 29
    return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gTC * 2.0 );
#elif SPEC_A0 == 19
    return tParabolic( uv, gCw, 0.8 + 0.6 * v, gTC * 0.8 );
#elif SPEC_A0 == 20
    return tElliptic( uv, gCt, 0.15 + 0.1 * v, gTC * 1.5 );
#elif SPEC_A0 == 21
    return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
#elif SPEC_A0 == 16
    return tDrosteSpiral( uv, gCt, 2.5 + 3.5 * v, gTC * 0.6 );
#elif SPEC_A0 == 13
    {
        vec2 pa = gCw + 0.25 * vec2( cos( gTC * 0.3 ), sin( gTC * 0.3 ) ),
             pb = gCw - 0.25 * vec2( cos( gTC * 0.3 ), sin( gTC * 0.3 ) );
        return tLoxo( uv, pa, pb, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
    }
#elif SPEC_A0 == 11
    return uv;
#elif SPEC_A0 == 12
    return tRiemann( uv, gCw, 2.0 + 1.5 * v, 0.7 * sin( gTC * 0.4 ) + v * 3.0, gTC * 0.8 + gRot );
#elif SPEC_A0 == 0
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_A0 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 0.8 + 0.4 * v, gTC * 2.0 );
#elif SPEC_A0 == 2
    return tTunnel( uv, gCt, 0.2 + 0.1 * v, gTC * 3.0 );
#elif SPEC_A0 == 3
    {
        vec2 pa = vec2( 0.5 ) + 0.3 * vec2( sin( gTC ), cos( gTC * 0.7 ) ),
             pb = vec2( 0.5 ) - 0.3 * vec2( sin( gTC * 0.8 ), cos( gTC ) );
        return tMobius( uv, pa, pb, 0.25 + 0.2 * gSpread );
    }
#elif SPEC_A0 == 4
    return tDroste( uv, gCt, 2.0 + floor( v * 2.99 ), gTC * 1.5 );
#elif SPEC_A0 == 5
    return tPolar( uv, gCt, 1.2 + 0.8 * v );
#elif SPEC_A0 == 6
    return tExp( uv, gCw, 3.0 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A0 == 7
    return tSin( uv, gCw, 3.5 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A0 == 8
    return tInvert( uv, gCw, 0.22 + 0.08 * v + 0.1 * gSpread );
#else
    return tBipolar( uv, gCt, 0.15 + 0.1 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
#endif
    return uv;
}

/**  Stage A's transform fixed at compile time (SPEC_A1: the target end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageAk1( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_A1 == 43
    return tLittlePlanet( uv, gCw, 2.0 + 1.5 * v, 0.6 * sin( gTC * 0.3 ), gTC * 0.4 + gRot );
#elif SPEC_A1 == 44
    return tMercator( uv, gCw, 1.2 + 0.8 * v, 0.5 * sin( gTC * 0.3 ) + 0.8, gTC * 0.4 + gRot );
#elif SPEC_A1 == 48
    return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gTC * 0.2 ) );
#elif SPEC_A1 == 52
    return tCassini( uv, gCt, 0.6 + 0.4 * sin( gTC * 0.25 ), gTC * 1.2 );
#elif SPEC_A1 == 31
    return tHypFlow( uv, gCw, v * 3.0, gTC * 0.8 );
#elif SPEC_A1 == 33
    return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gTC * 0.5 );
#elif SPEC_A1 == 34
    return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
#elif SPEC_A1 == 39
    return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gTC * 1.5 );
#elif SPEC_A1 == 40
    return tCardioid( uv, gCw, 2.5 + v, gTC );
#elif SPEC_A1 == 41
    return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gTC * 0.6 );
#elif SPEC_A1 == 42
    return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gTC );
#elif SPEC_A1 == 29
    return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gTC * 2.0 );
#elif SPEC_A1 == 19
    return tParabolic( uv, gCw, 0.8 + 0.6 * v, gTC * 0.8 );
#elif SPEC_A1 == 20
    return tElliptic( uv, gCt, 0.15 + 0.1 * v, gTC * 1.5 );
#elif SPEC_A1 == 21
    return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
#elif SPEC_A1 == 16
    return tDrosteSpiral( uv, gCt, 2.5 + 3.5 * v, gTC * 0.6 );
#elif SPEC_A1 == 13
    {
        vec2 pa = gCw + 0.25 * vec2( cos( gTC * 0.3 ), sin( gTC * 0.3 ) ),
             pb = gCw - 0.25 * vec2( cos( gTC * 0.3 ), sin( gTC * 0.3 ) );
        return tLoxo( uv, pa, pb, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
    }
#elif SPEC_A1 == 11
    return uv;
#elif SPEC_A1 == 12
    return tRiemann( uv, gCw, 2.0 + 1.5 * v, 0.7 * sin( gTC * 0.4 ) + v * 3.0, gTC * 0.8 + gRot );
#elif SPEC_A1 == 0
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_A1 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 0.8 + 0.4 * v, gTC * 2.0 );
#elif SPEC_A1 == 2
    return tTunnel( uv, gCt, 0.2 + 0.1 * v, gTC * 3.0 );
#elif SPEC_A1 == 3
    {
        vec2 pa = vec2( 0.5 ) + 0.3 * vec2( sin( gTC ), cos( gTC * 0.7 ) ),
             pb = vec2( 0.5 ) - 0.3 * vec2( sin( gTC * 0.8 ), cos( gTC ) );
        return tMobius( uv, pa, pb, 0.25 + 0.2 * gSpread );
    }
#elif SPEC_A1 == 4
    return tDroste( uv, gCt, 2.0 + floor( v * 2.99 ), gTC * 1.5 );
#elif SPEC_A1 == 5
    return tPolar( uv, gCt, 1.2 + 0.8 * v );
#elif SPEC_A1 == 6
    return tExp( uv, gCw, 3.0 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A1 == 7
    return tSin( uv, gCw, 3.5 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A1 == 8
    return tInvert( uv, gCw, 0.22 + 0.08 * v + 0.1 * gSpread );
#else
    return tBipolar( uv, gCt, 0.15 + 0.1 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
#endif
    return uv;
}

#endif
// Stage B: a symmetry.
#ifndef SPEC_B0
/**  Stage B (maps and tilings): transform k of its energy scale.
 *
 * @param uv  The coordinate. (in)
 * @param k   Position of the transform on the stage's energy scale. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageBk( vec2 uv, int k, float v )
{
    k = ordb( k );
    chainSetVar( v, k );
    if ( k == 18 )
        return tTriMirror( uv, gCw, 2.0 + 1.5 * v, gRot );
    if ( k == 19 )
        return tPappus( uv, gCw, 0.25 + 0.2 * v, gTC * 0.5 );
    if ( k == 20 )
        return tOrigami( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
    if ( k == 21 )
        return tSteiner( uv, gCw, sides( v ), gRot );
    if ( k == 22 )
        return tSpiralKaleido( uv, gCw, sides( v ), 1.0 + 1.5 * sin( gTC * 0.2 ), gRot );
    if ( k == 10 )
        return tCurvedKaleido( uv, gCw, sides( v ), gRot, 0.4 * vec2( sin( gTC * 0.3 ), cos( gTC * 0.23 ) ) );
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tKaleido( uv, gCw, sides( v ), gRot );
    if ( k == 2 )
        return tHex( uv, 2.0 + 1.5 * v );
    if ( k == 3 )
        return tP4m( uv, 2.0 + 1.5 * v );
    if ( k == 4 )
        return tFold( uv, 0.4 + 0.3 * sin( gTC ), 1.2 + 0.1 * v, 3.0 );
    return tMirrorLine( uv, vec2( 0.5 ), gRot * 2.0 + v * 3.14 );
}
#else
/**  Stage B's transform fixed at compile time (SPEC_B0: the shown end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageBk0( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_B0 == 18
    return tTriMirror( uv, gCw, 2.0 + 1.5 * v, gRot );
#elif SPEC_B0 == 19
    return tPappus( uv, gCw, 0.25 + 0.2 * v, gTC * 0.5 );
#elif SPEC_B0 == 20
    return tOrigami( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
#elif SPEC_B0 == 21
    return tSteiner( uv, gCw, sides( v ), gRot );
#elif SPEC_B0 == 22
    return tSpiralKaleido( uv, gCw, sides( v ), 1.0 + 1.5 * sin( gTC * 0.2 ), gRot );
#elif SPEC_B0 == 10
    return tCurvedKaleido( uv, gCw, sides( v ), gRot, 0.4 * vec2( sin( gTC * 0.3 ), cos( gTC * 0.23 ) ) );
#elif SPEC_B0 == 0
    return uv;
#elif SPEC_B0 == 1
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_B0 == 2
    return tHex( uv, 2.0 + 1.5 * v );
#elif SPEC_B0 == 3
    return tP4m( uv, 2.0 + 1.5 * v );
#elif SPEC_B0 == 4
    return tFold( uv, 0.4 + 0.3 * sin( gTC ), 1.2 + 0.1 * v, 3.0 );
#else
    return tMirrorLine( uv, vec2( 0.5 ), gRot * 2.0 + v * 3.14 );
#endif
    return uv;
}

/**  Stage B's transform fixed at compile time (SPEC_B1: the target end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageBk1( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_B1 == 18
    return tTriMirror( uv, gCw, 2.0 + 1.5 * v, gRot );
#elif SPEC_B1 == 19
    return tPappus( uv, gCw, 0.25 + 0.2 * v, gTC * 0.5 );
#elif SPEC_B1 == 20
    return tOrigami( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
#elif SPEC_B1 == 21
    return tSteiner( uv, gCw, sides( v ), gRot );
#elif SPEC_B1 == 22
    return tSpiralKaleido( uv, gCw, sides( v ), 1.0 + 1.5 * sin( gTC * 0.2 ), gRot );
#elif SPEC_B1 == 10
    return tCurvedKaleido( uv, gCw, sides( v ), gRot, 0.4 * vec2( sin( gTC * 0.3 ), cos( gTC * 0.23 ) ) );
#elif SPEC_B1 == 0
    return uv;
#elif SPEC_B1 == 1
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_B1 == 2
    return tHex( uv, 2.0 + 1.5 * v );
#elif SPEC_B1 == 3
    return tP4m( uv, 2.0 + 1.5 * v );
#elif SPEC_B1 == 4
    return tFold( uv, 0.4 + 0.3 * sin( gTC ), 1.2 + 0.1 * v, 3.0 );
#else
    return tMirrorLine( uv, vec2( 0.5 ), gRot * 2.0 + v * 3.14 );
#endif
    return uv;
}

#endif
// Stage C: a second global map.
#ifndef SPEC_C0
/**  Stage C (lenses and folds): transform k of its energy scale.
 *
 * @param uv  The coordinate. (in)
 * @param k   Position of the transform on the stage's energy scale. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageCk( vec2 uv, int k, float v )
{
    k = ordc( k );
    chainSetVar( v, k );
    if ( k == 13 )
        return tGravLens( uv, gCw, 0.12 + 0.06 * v, 0.2 * vec2( sin( gTC * 0.4 ), cos( gTC * 0.31 ) ) );
    if ( k == 14 )
        return tBinaryLens( uv, gCw, 0.1 + 0.05 * v, gTC * 0.5 );
    if ( k == 15 )
        return tBoost( uv, gCw, 0.6 * sin( gTC * 0.3 + v * 6.28 ) );
    if ( k == 16 )
        return tLogVortex( uv, gCw, 0.5 + 1.0 * sin( gTC * 0.2 ) );
    if ( k == 17 )
        return tZoneLens( uv, gCw, 0.15 + 0.1 * v, 30.0 + 20.0 * v );
    if ( k == 11 )
        return tCayley( uv, gCw, 2.0 + 2.0 * v );
    if ( k == 12 )
        return tFisheye( uv, gCw, 0.6 + 0.8 * v + 0.2 * sin( gTC * 0.3 ) );
    if ( k == 10 )
        return tPowerMirror( uv, gCw, 0.5 + 2.3 * v + 0.3 * sin( gTC * 0.3 ) ) /* 0.5: the square-root fold */;
    if ( k == 9 )
        return tRosette( uv, gCw, 3.0 + floor( v * 5.99 ), fract( v * 6.0 ) < 0.5 ? 0.0 : 1.0, gTC * 1.5 );
    if ( k == 8 )
        return tPetal( uv, gCw, 3.0 + floor( v * 5.99 ), 0.15 + 0.2 * gSpread, gTC * 2.0 );
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 1.0, gTC * 1.5 );
    if ( k == 2 )
        return tTunnel( uv, gCt, 0.25, gTC * 2.5 );
    if ( k == 3 )
        return tInvert( uv, gCw, 0.28 + 0.1 * gSpread );
    if ( k == 4 )
        return tSquare( uv, gCw, 1.4 + 0.4 * v + 0.6 * gSpread );
    if ( k == 5 )
        return tLens( uv, gCw, 0.35 + 0.15 * v, 0.4 + 0.4 * sin( gTC ) );
    if ( k == 6 )
        return tKaleido( uv, vec2( 0.5 ), sides( v ), -gRot );
    return tJoukowski( uv, gCw, 0.5 + 0.2 * sin( gTC * 0.4 ) + 0.1 * v, 2.0 );
}
#else
/**  Stage C's transform fixed at compile time (SPEC_C0: the shown end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageCk0( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_C0 == 13
    return tGravLens( uv, gCw, 0.12 + 0.06 * v, 0.2 * vec2( sin( gTC * 0.4 ), cos( gTC * 0.31 ) ) );
#elif SPEC_C0 == 14
    return tBinaryLens( uv, gCw, 0.1 + 0.05 * v, gTC * 0.5 );
#elif SPEC_C0 == 15
    return tBoost( uv, gCw, 0.6 * sin( gTC * 0.3 + v * 6.28 ) );
#elif SPEC_C0 == 16
    return tLogVortex( uv, gCw, 0.5 + 1.0 * sin( gTC * 0.2 ) );
#elif SPEC_C0 == 17
    return tZoneLens( uv, gCw, 0.15 + 0.1 * v, 30.0 + 20.0 * v );
#elif SPEC_C0 == 11
    return tCayley( uv, gCw, 2.0 + 2.0 * v );
#elif SPEC_C0 == 12
    return tFisheye( uv, gCw, 0.6 + 0.8 * v + 0.2 * sin( gTC * 0.3 ) );
#elif SPEC_C0 == 10
    return tPowerMirror( uv, gCw, 0.5 + 2.3 * v + 0.3 * sin( gTC * 0.3 ) ) /* 0.5: the square-root fold */;
#elif SPEC_C0 == 9
    return tRosette( uv, gCw, 3.0 + floor( v * 5.99 ), fract( v * 6.0 ) < 0.5 ? 0.0 : 1.0, gTC * 1.5 );
#elif SPEC_C0 == 8
    return tPetal( uv, gCw, 3.0 + floor( v * 5.99 ), 0.15 + 0.2 * gSpread, gTC * 2.0 );
#elif SPEC_C0 == 0
    return uv;
#elif SPEC_C0 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 1.0, gTC * 1.5 );
#elif SPEC_C0 == 2
    return tTunnel( uv, gCt, 0.25, gTC * 2.5 );
#elif SPEC_C0 == 3
    return tInvert( uv, gCw, 0.28 + 0.1 * gSpread );
#elif SPEC_C0 == 4
    return tSquare( uv, gCw, 1.4 + 0.4 * v + 0.6 * gSpread );
#elif SPEC_C0 == 5
    return tLens( uv, gCw, 0.35 + 0.15 * v, 0.4 + 0.4 * sin( gTC ) );
#elif SPEC_C0 == 6
    return tKaleido( uv, vec2( 0.5 ), sides( v ), -gRot );
#else
    return tJoukowski( uv, gCw, 0.5 + 0.2 * sin( gTC * 0.4 ) + 0.1 * v, 2.0 );
#endif
    return uv;
}

/**  Stage C's transform fixed at compile time (SPEC_C1: the target end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageCk1( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_C1 == 13
    return tGravLens( uv, gCw, 0.12 + 0.06 * v, 0.2 * vec2( sin( gTC * 0.4 ), cos( gTC * 0.31 ) ) );
#elif SPEC_C1 == 14
    return tBinaryLens( uv, gCw, 0.1 + 0.05 * v, gTC * 0.5 );
#elif SPEC_C1 == 15
    return tBoost( uv, gCw, 0.6 * sin( gTC * 0.3 + v * 6.28 ) );
#elif SPEC_C1 == 16
    return tLogVortex( uv, gCw, 0.5 + 1.0 * sin( gTC * 0.2 ) );
#elif SPEC_C1 == 17
    return tZoneLens( uv, gCw, 0.15 + 0.1 * v, 30.0 + 20.0 * v );
#elif SPEC_C1 == 11
    return tCayley( uv, gCw, 2.0 + 2.0 * v );
#elif SPEC_C1 == 12
    return tFisheye( uv, gCw, 0.6 + 0.8 * v + 0.2 * sin( gTC * 0.3 ) );
#elif SPEC_C1 == 10
    return tPowerMirror( uv, gCw, 0.5 + 2.3 * v + 0.3 * sin( gTC * 0.3 ) ) /* 0.5: the square-root fold */;
#elif SPEC_C1 == 9
    return tRosette( uv, gCw, 3.0 + floor( v * 5.99 ), fract( v * 6.0 ) < 0.5 ? 0.0 : 1.0, gTC * 1.5 );
#elif SPEC_C1 == 8
    return tPetal( uv, gCw, 3.0 + floor( v * 5.99 ), 0.15 + 0.2 * gSpread, gTC * 2.0 );
#elif SPEC_C1 == 0
    return uv;
#elif SPEC_C1 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 1.0, gTC * 1.5 );
#elif SPEC_C1 == 2
    return tTunnel( uv, gCt, 0.25, gTC * 2.5 );
#elif SPEC_C1 == 3
    return tInvert( uv, gCw, 0.28 + 0.1 * gSpread );
#elif SPEC_C1 == 4
    return tSquare( uv, gCw, 1.4 + 0.4 * v + 0.6 * gSpread );
#elif SPEC_C1 == 5
    return tLens( uv, gCw, 0.35 + 0.15 * v, 0.4 + 0.4 * sin( gTC ) );
#elif SPEC_C1 == 6
    return tKaleido( uv, vec2( 0.5 ), sides( v ), -gRot );
#else
    return tJoukowski( uv, gCw, 0.5 + 0.2 * sin( gTC * 0.4 ) + 0.1 * v, 2.0 );
#endif
    return uv;
}

#endif
// Stage D: a warp.
#ifndef SPEC_D0
/**  Stage D (flows): transform k of its energy scale.
 *
 * @param uv  The coordinate. (in)
 * @param k   Position of the transform on the stage's energy scale. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageDk( vec2 uv, int k, float v )
{
    k = ordd( k );
    chainSetVar( v, k );
    if ( k == 15 )
        return tGravWave( uv, gCw, 0.4 + 0.6 * gSpread, gTC * 2.0 );
    if ( k == 18 )
        return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gTC * 2.0 );
    if ( k == 19 )
        return tGerstner( uv, 1.0 + gSpread, gTC * 3.0 );
    if ( k == 10 )
        return tCylinderFlow( uv, gCw, 1.0 + gSpread, 0.5 * sin( gTC * 0.3 ) );
    if ( k == 11 )
        return tDipole( uv, gCw, 1.0 + gSpread, gTC );
    if ( k == 12 )
        return tVortexPair( uv, gCw, 2.0 + 2.0 * gSpread, gTC );
    if ( k == 13 )
        return tInterference( uv, 40.0 + 20.0 * v, 1.0 + gSpread, gTC * 2.0 );
    if ( k == 14 )
        return tKelvinHelmholtz( uv, 1.0 + gSpread, gTC );
    if ( k == 8 )
        return tBend( uv, 1.8 * sin( gTC * 0.4 + v * 6.28 ) );
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tTwirl( uv, gCw, 2.5 * sin( gTC * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
    if ( k == 2 )
        return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gTC * 4.0 );
    if ( k == 3 )
        return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gTC * 8.0 );
    return tRot( uv, vec2( 0.5 ), 0.5 * sin( gTC * 0.3 + v * 6.28 ) );
}
#else
/**  Stage D's transform fixed at compile time (SPEC_D0: the shown end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageDk0( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_D0 == 15
    return tGravWave( uv, gCw, 0.4 + 0.6 * gSpread, gTC * 2.0 );
#elif SPEC_D0 == 18
    return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D0 == 19
    return tGerstner( uv, 1.0 + gSpread, gTC * 3.0 );
#elif SPEC_D0 == 10
    return tCylinderFlow( uv, gCw, 1.0 + gSpread, 0.5 * sin( gTC * 0.3 ) );
#elif SPEC_D0 == 11
    return tDipole( uv, gCw, 1.0 + gSpread, gTC );
#elif SPEC_D0 == 12
    return tVortexPair( uv, gCw, 2.0 + 2.0 * gSpread, gTC );
#elif SPEC_D0 == 13
    return tInterference( uv, 40.0 + 20.0 * v, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D0 == 14
    return tKelvinHelmholtz( uv, 1.0 + gSpread, gTC );
#elif SPEC_D0 == 8
    return tBend( uv, 1.8 * sin( gTC * 0.4 + v * 6.28 ) );
#elif SPEC_D0 == 0
    return uv;
#elif SPEC_D0 == 1
    return tTwirl( uv, gCw, 2.5 * sin( gTC * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
#elif SPEC_D0 == 2
    return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gTC * 4.0 );
#elif SPEC_D0 == 3
    return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gTC * 8.0 );
#else
    return tRot( uv, vec2( 0.5 ), 0.5 * sin( gTC * 0.3 + v * 6.28 ) );
#endif
    return uv;
}

/**  Stage D's transform fixed at compile time (SPEC_D1: the target end of a specialised pass).
 *
 * @param uv  The coordinate. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageDk1( vec2 uv, float v )
{
    chainSetVar( v, k );

#if SPEC_D1 == 15
    return tGravWave( uv, gCw, 0.4 + 0.6 * gSpread, gTC * 2.0 );
#elif SPEC_D1 == 18
    return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D1 == 19
    return tGerstner( uv, 1.0 + gSpread, gTC * 3.0 );
#elif SPEC_D1 == 10
    return tCylinderFlow( uv, gCw, 1.0 + gSpread, 0.5 * sin( gTC * 0.3 ) );
#elif SPEC_D1 == 11
    return tDipole( uv, gCw, 1.0 + gSpread, gTC );
#elif SPEC_D1 == 12
    return tVortexPair( uv, gCw, 2.0 + 2.0 * gSpread, gTC );
#elif SPEC_D1 == 13
    return tInterference( uv, 40.0 + 20.0 * v, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D1 == 14
    return tKelvinHelmholtz( uv, 1.0 + gSpread, gTC );
#elif SPEC_D1 == 8
    return tBend( uv, 1.8 * sin( gTC * 0.4 + v * 6.28 ) );
#elif SPEC_D1 == 0
    return uv;
#elif SPEC_D1 == 1
    return tTwirl( uv, gCw, 2.5 * sin( gTC * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
#elif SPEC_D1 == 2
    return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gTC * 4.0 );
#elif SPEC_D1 == 3
    return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gTC * 8.0 );
#else
    return tRot( uv, vec2( 0.5 ), 0.5 * sin( gTC * 0.3 + v * 6.28 ) );
#endif
    return uv;
}

#endif

/**  Chain walk.
 *
 * @return
 *   True if every stage walks (morphP from 0.5).
 *
 * morphP is rolled once per start: below 0.15  the chain stays as rolled; 0.15..0.5   one stage (A, B, C or D) walks
 * on; from 0.5    EVERY stage walks, and the style with them -- one lab scene can play for hours without ever
 * repeating. A walking stage holds a transform, then cross-fades to another one picked by hash, with a fresh
 * sub-variant (mirrors, arms, {p,q} ...), so it roams its whole class instead of cycling.  In the all-stages walk the
 * four stages are staggered by a quarter, so mostly one fades at a time.  The fade mixes the two MIRRORED outputs, each
 * continuous: the picture never jumps.  Driven by time and the integrated music (sceneAdvance surges on flux and
 * harmonic changes).
 **/
bool walkAll()
{
    return clamp( morphP, 0.0, 1.0 ) >= 0.5;
}
/**  Whether a stage walks: none below morphP 0.15, one chosen stage up to 0.5, every stage from 0.5.
 *
 * @param stage  The stage, 1..4 (A..D). (in)
 *
 * @return
 *   True if the stage walks.
 **/
bool walks( int stage )
{
    float m = clamp( morphP, 0.0, 1.0 );
    if ( m < 0.15 )
        return false;
    if ( m >= 0.5 )
        return true;
    return int( min( floor( ( m - 0.15 ) / 0.35 * 4.0 ), 3.0 ) ) + 1 == stage;
}
/**  The transform (k) and sub-variant (v) shown in walk cycle c; cycle 0 is the rolled one.
 *
 * @param c     The walk cycle (0 = the rolled pick). (in)
 * @param k0    The rolled transform. (in)
 * @param v0    The rolled sub-variant. (in)
 * @param n     Number of transforms of the stage. (in)
 * @param salt  Per-stage salt of the hash. (in)
 * @param k     Receives the transform. (out)
 * @param v     Receives the sub-variant. (out)
 *
 * (The next position is handed over as float(int(c) + 1), not c + 1.0: see the labs' walk in gen.py -- folded into c
 * * 7.31 + s, the class a stage faded to was another one than it had a step later, in 29 % of the handovers.)
 **/
void walkPick( float c, int k0, float v0, int n, float salt, out int k, out float v )
{
    if ( c < 0.5 )
    {
        k = k0;
        v = v0;
        return;
    }
    float s = salt + 17.0 * ( chainAP + 2.0 * chainBP + 3.0 * chainCP + 5.0 * chainDP ); // each start walks its own way
    k = int( min( floor( hash11( c * 7.31 + s ) * float( n ) ), float( n - 1 ) ) );
    v = hash11( c * 3.17 + s * 1.7 + 0.5 );
}
/**  A stage's position in its walk (staggered by a quarter per stage when every stage walks).
 *
 * @param stage  The stage, 1..4 (A..D). (in)
 *
 * @return
 *   The walk position (whole part: the cycle).
 **/
float walkPos( int stage )
{
    return walkAll() ? 0.5 * gMw + 0.25 * float( stage - 1 ) : gMw;
}
/**  The cross-fade weight within a walk cycle: hold, then fade to the next transform.
 *
 * @param kf  The walk position. (in)
 *
 * @return
 *   The weight of the next transform, 0..1.
 **/
float walkFade( float kf )
{
    return smoothstep( walkAll() ? 0.7 : 0.55, 1.0, fract( kf ) );
}
/**  Cross-fade of two coordinates after mirroring both (a seamless morph between two transforms).
 *
 * @param a  One coordinate. (in)
 * @param b  The other. (in)
 * @param f  The weight of b, 0..1. (in)
 *
 * @return
 *   The mixed coordinate.
 **/
vec2 morphMix( vec2 a, vec2 b, float f )
{
    return mix( mirrorUV( a ), mirrorUV( b ), f );
}
/**  Stage A of the chain: the rolled (or walked) transform, cross-faded while the walk changes it.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageA( vec2 uv )
{
    // Decide first (the class shown, the class faded to, the fade), then
    // evaluate: the class switch is inlined at most twice.
    int   k0 = pickStage( chainAP, 29 );
    float v0 = subVar( chainAP, 29 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 1 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkA.z );
            ka = pickStage( walkA.x, 29 );
            va = subVar( walkA.x, 29 );
            kb = pickStage( walkA.y, 29 );
            vb = subVar( walkA.y, 29 );
        }
        else
        {
            float kf = walkPos( 1 ), c = floor( kf );
            walkPick( c, k0, v0, 29, 1.3, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 29, 1.3, kb, vb );
            f = walkFade( kf );
        }
    }
    gIdW *= ( ka <= 0 ? 1.0 - f : 0.0 ) + ( kb <= 0 ? f : 0.0 );
#ifdef SPEC_A0
    vec2 r = stageAk0( uv, va );
    if ( f > 0.0 )
        r = morphMix( r, stageAk1( uv, vb ), f );
#else
    vec2 r = stageAk( uv, ka, va );
    if ( f > 0.0 )
        r = morphMix( r, stageAk( uv, kb, vb ), f );
#endif
    return r;
}
/**  Stage B of the chain: the rolled (or walked) transform, cross-faded while the walk changes it.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageB( vec2 uv )
{
    // Decide first (the class shown, the class faded to, the fade), then
    // evaluate: the class switch is inlined at most twice.
    int   k0 = pickStage( chainBP, 12 );
    float v0 = subVar( chainBP, 12 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 2 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkB.z );
            ka = pickStage( walkB.x, 12 );
            va = subVar( walkB.x, 12 );
            kb = pickStage( walkB.y, 12 );
            vb = subVar( walkB.y, 12 );
        }
        else
        {
            float kf = walkPos( 2 ), c = floor( kf );
            walkPick( c, k0, v0, 12, 2.9, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 12, 2.9, kb, vb );
            f = walkFade( kf );
        }
    }
    gIdW *= ( ka <= 2 ? 1.0 - f : 0.0 ) + ( kb <= 2 ? f : 0.0 );
#ifdef SPEC_B0
    vec2 r = stageBk0( uv, va );
    if ( f > 0.0 )
        r = morphMix( r, stageBk1( uv, vb ), f );
#else
    vec2 r = stageBk( uv, ka, va );
    if ( f > 0.0 )
        r = morphMix( r, stageBk( uv, kb, vb ), f );
#endif
    return r;
}
/**  Stage C of the chain: the rolled (or walked) transform, cross-faded while the walk changes it.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageC( vec2 uv )
{
    // Decide first (the class shown, the class faded to, the fade), then
    // evaluate: the class switch is inlined at most twice.
    int   k0 = pickStage( chainCP, 18 );
    float v0 = subVar( chainCP, 18 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 3 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkC.z );
            ka = pickStage( walkC.x, 18 );
            va = subVar( walkC.x, 18 );
            kb = pickStage( walkC.y, 18 );
            vb = subVar( walkC.y, 18 );
        }
        else
        {
            float kf = walkPos( 3 ), c = floor( kf );
            walkPick( c, k0, v0, 18, 4.7, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 18, 4.7, kb, vb );
            f = walkFade( kf );
        }
    }
    gIdW *= ( ka <= 1 ? 1.0 - f : 0.0 ) + ( kb <= 1 ? f : 0.0 );
#ifdef SPEC_C0
    vec2 r = stageCk0( uv, va );
    if ( f > 0.0 )
        r = morphMix( r, stageCk1( uv, vb ), f );
#else
    vec2 r = stageCk( uv, ka, va );
    if ( f > 0.0 )
        r = morphMix( r, stageCk( uv, kb, vb ), f );
#endif
    return r;
}
/**  Music in the structure: the warp stage breathes with the slow swell -- 55 % of its displacement in a quiet
 * passage, all of it at full swell (a partial warp: continuous at any strength).
 *
 * @param uv  The coordinate before the warp stage. (in)
 * @param r   The coordinate after it. (in)
 * @param b   The warp stage's transform (0, 1 and 5 do not breathe). (in)
 *
 * @return
 *   The coordinate with the stage's displacement scaled by the swell.
 *
 * Not for none, twirl and turning: no rotation on the music.
 **/
vec2 breathD( vec2 uv, vec2 r, int b )
{
    if ( b == 0 || b == 1 || b == 5 )
        return r;
    return morphMix( uv, r, 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) );
}
#ifndef SPEC_D0
/**  Stage D's transform k, its displacement breathing with the swell (see breathD()).
 *
 * @param uv  The coordinate. (in)
 * @param k   Position of the transform on the stage's energy scale. (in)
 * @param v   Sub-variant, 0..1. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageDs( vec2 uv, int k, float v )
{
    return breathD( uv, stageDk( uv, k, v ), ordd( k ) );
}
#endif
/**  Stage D of the chain: the rolled (or walked) transform, cross-faded while the walk changes it.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 stageD( vec2 uv )
{
    // Decide first (the class shown, the class faded to, the fade), then
    // evaluate: the class switch is inlined at most twice.
    int   k0 = pickStage( chainDP, 14 );
    float v0 = subVar( chainDP, 14 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 4 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkD.z );
            ka = pickStage( walkD.x, 14 );
            va = subVar( walkD.x, 14 );
            kb = pickStage( walkD.y, 14 );
            vb = subVar( walkD.y, 14 );
        }
        else
        {
            float kf = walkPos( 4 ), c = floor( kf );
            walkPick( c, k0, v0, 14, 6.1, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 14, 6.1, kb, vb );
            f = walkFade( kf );
        }
    }
    gIdW *= ( ka <= 2 ? 1.0 - f : 0.0 ) + ( kb <= 2 ? f : 0.0 );
#ifdef SPEC_D0
    vec2 r = breathD( uv, stageDk0( uv, va ), SPEC_D0 );
    if ( f > 0.0 )
        r = morphMix( r, breathD( uv, stageDk1( uv, vb ), SPEC_D1 ), f );
#else
    vec2 r = stageDs( uv, ka, va );
    if ( f > 0.0 )
        r = morphMix( r, stageDs( uv, kb, vb ), f );
#endif
    return r;
}
// The time tilt (tiltP): the chain's own time t0 + a x + b y across the
// picture -- a cut through its space-time volume (x, y, t), so every place
// shows another moment of the chain.  Its direction: while the app walks the
// lab, one per music section (a returning section returns to its own, eased
// over seconds: tiltA); otherwise turning slowly with the clock.  Its strength
// follows the slow swell.  0 below tiltP 0.15.  The uniforms live here (not in
// the labs' knob lists) so every lab built on these stages compiles.
uniform float tiltP; ///< Tilt knob, 0..1.
uniform float tiltA; ///< The tilt's direction (radians) while the app walks the lab (walkHost).
/**  Time tilt of the chain: a linear ramp across the picture, along the tilt direction.
 *
 * @param q  The pixel's coordinate. (in)
 *
 * @return
 *   The tilt offset (added to the chain's time).
 **/
float chainTiltZ( vec2 q )
{
    float k = smoothstep( 0.15, 1.0, tiltP ) * 0.6 * ( 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) );
    float a = walkHost > 0.5 ? tiltA : 0.011 * sceneTime;
    return k * dot( vec2( cos( a ), sin( a ) ), q );
}
// Afterglow (glowP): the last frame's picture as a fading phosphor veil -- the
// new frame is never darker than a decayed copy of the previous one, so slow
// chains leave soft trails and a fast change a short shimmer.  Off below 0.15;
// the decay stays below 0.8 so the composited frame (exposure, bloom) cannot
// feed itself up.
uniform float     glowP;        ///< Glow / afterglow knob, 0..1.
uniform sampler2D texPrevFrame; ///< the last frame, fully composited (unit 34)
/**  Afterglow: the brighter of the colour and the decayed previous frame (from glowP 0.15).
 *
 * @param col  The frame's colour. (in)
 *
 * @return
 *   The colour with the afterglow.
 **/
vec3 chainAfterglow( vec3 col )
{
    if ( glowP <= 0.15 )
        return col;
    vec3 prev = texture( texPrevFrame, gl_FragCoord.xy / resolution ).rgb;
    return max( col, prev * ( 0.78 * smoothstep( 0.15, 1.0, glowP ) ) );
}

/**  The scene's chain of transforms: a coordinate in, the transformed coordinate out.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The coordinate after the chain.
 **/
vec2 chain( vec2 uv )
{
    // Fixed order A -> B -> C -> D: the chain runs in every march step here,
    // and the free order (a switch over the four stages at every position)
    // tripled its cost.
    gIdW = 1.0;
    float tz = chainTiltZ( uv * 2.0 - 1.0 ); // the time tilt on the wall (tiltP)
    float t0 = gTC, r0 = gRot;
    gTC += tz;
    gRot += 0.5 * tz; // the wall's chain runs on gTC
    uv = stageA( uv );
    uv = mirrorUV( uv );
    uv = stageB( uv );
    uv = mirrorUV( uv );
    uv = stageC( uv );
    uv = mirrorUV( uv );
    uv = stageD( uv );
    if ( gIdW > 0.0 )
        uv = morphMix( uv, tKaleido( mirrorUV( uv ), gCw, 6.0, gRot ), gIdW );
    gTC = t0;
    gRot = r0;
    return uv;
}
/**  The tube's axis winds slowly: the vanishing point wanders.
 *
 * @param z  Depth along the tube. (in)
 *
 * @return
 *   The axis's x/y offset.
 **/
vec2 axisXY( float z )
{
    return vec2( 0.35 * sin( z * 0.11 ) + 0.15 * sin( z * 0.27 + 1.0 ),
                 0.3 * sin( z * 0.087 + 0.6 ) + 0.12 * cos( z * 0.21 ) );
}
uniform vec3 walkPiece; ///< the app's walk of stage P: the class shown (it changes with the section, never by a fade)
/**  The tube.
 *
 * @param q  The point in the tunnel. (in)
 *
 * @return
 *   The distance.
 *
 * The functions from here to farLight() are the lab with one round tube and a chain on its wall, as the preset editor
 * shows it; the app's last pass has its own (Tools/scenegen/tube_lib.glsl): sections that follow each other, each with
 * a tube of its own and a chain or pieces of the photo (pieceP) on its wall. How far q is from the wall without its
 * relief.
 **/
float tubeR( vec3 q )
{
    return 1.0 - length( q.xy - axisXY( q.z ) );
}
/**  The way out of the tube at q (towards its axis).
 *
 * @param q  The point in the tunnel. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 tubeN( vec3 q )
{
    return -normalize( vec3( q.xy - axisXY( q.z ), 0.0 ) );
}
/**  Wall units per unit of the way.
 *
 * @return
 *   The scale.
 **/
float wallScale()
{
    return 0.32;
}
/**  Wall coordinates: angle around (jumps by a whole mirror period at the atan cut, so mirrorUV makes it seamless)
 * and depth along.
 *
 * @param q  The point. (in)
 *
 * @return
 *   The wall coordinate (mirrored into 0..1).
 **/
vec2 wallUV( vec3 q )
{
    vec2 d = q.xy - axisXY( q.z );
    return mirrorUV( vec2( atan( d.y, d.x ) / 3.14159265, q.z * 0.32 ) ); // 2 units around = 6.3 world units: about
                                                                          // square
}
/**  The photo on the wall at w, where the chain ends at c.
 *
 * @param w    The place on the wall (wallUV()). (in)
 * @param c    Where the chain ends. (in)
 * @param lod  Mip level of the photo. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 wallPhoto( vec2 w, vec2 c, float lod )
{
    return imgLod( c, lod );
}
/**  The height of the relief: the photo's brightness.
 *
 * @param w    The place on the wall (wallUV()). (in)
 * @param c    Where the chain ends. (in)
 * @param lod  Mip level of the photo. (in)
 *
 * @return
 *   The height, 0..1.
 **/
float wallRelief( vec2 w, vec2 c, float lod )
{
    return luma( imgLod( c, lod ) );
}
/**  How far the relief rises at q (it lies flat where two sections meet).
 *
 * @param q  The point in the tunnel. (in)
 *
 * @return
 *   A factor, 0..1.
 **/
float wallRise( vec3 q )
{
    return 1.0;
}
/**  The light on the wall itself (joints between pieces).
 *
 * @param q   The point in the tunnel. (in)
 * @param w   The place on the wall (wallUV()). (in)
 * @param fp  How much of the wall a pixel covers. (in)
 *
 * @return
 *   A factor.
 **/
float wallLight( vec3 q, vec2 w, float fp )
{
    return 1.0;
}
/**  The light at the far end of the tunnel.
 *
 * @return
 *   A factor for the haze's light.
 **/
float farLight()
{
    return 1.0;
}
/**  Distance to the wall: radius 1 minus the relief (the chain's smooth brightness).
 *
 * @param w  The wall coordinate. (in)
 * @param c  The chain's coordinate there. (in)
 *
 * @return
 *   The relief height, 0..1.
 *
 * The relief height: the chain's brightness, blurred more where the chain squeezes the photo (its local stretch J), so
 * the relief never gets finer than it can be drawn -- otherwise it turns into sub-pixel spikes.
 **/
float wallHeight( vec2 w, vec2 c )
{
    float J = length( mirrorUV( chain( w + vec2( 0.01, 0.01 ) ) ) - mirrorUV( c ) ) / 0.0141;
    return wallRelief( w, c, 4.0 + clamp( log2( max( J, 1.0 ) ), 0.0, 5.0 ) );
}
/**  Distance to the tube's wall: radius 1 minus the relief.
 *
 * @param q  The point. (in)
 * @param c  Receives the chain's coordinate there. (out)
 *
 * @return
 *   The distance.
 **/
float tunnelD( vec3 q, out vec2 c )
{
    vec2 w = wallUV( q );
    c = chain( w );
    // In the march one chain per step: the relief blurred by a fixed amount
    // (the stretch-dependent blur of wallHeight needs a second chain).
    return tubeR( q ) - gH * wallRise( q ) * wallRelief( w, c, 5.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    gT = ( 0.3 + 0.5 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 2.0 * audioAdvance;
    gTC = ( 0.03 + 0.06 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 0.25 * audioAdvance;
    gSpread = clamp( audioSwell, 0.0, 1.0 ); // the swell (the spectral spread until 04.12.2026: a shape of the whole
                                             // frame on a fast value)
    gRot = 0.02 * sceneTime + 0.2 * audioPhase;
    gMw = 0.012 * sceneTime + 0.15 * sceneAdvance;
    gCw = vec2( 0.5 ) + 0.15 * vec2( sin( 0.017 * sceneTime ), cos( 0.013 * sceneTime ) );
    gCt = vec2( 0.5 )
          + vec2( 0.22 * sin( 0.023 * sceneTime + 0.3 * sin( 0.011 * sceneTime ) ), 0.16 * cos( 0.019 * sceneTime ) );
    gH = ( 0.15 + 0.3 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.8 + 0.3 * swell ); // at most 0.59: the axis stays free
    // Camera on the axis, looking at the axis ahead.
    vec3  ro = vec3( axisXY( gT ), gT );
    vec3  ta = vec3( axisXY( gT + 2.5 ), gT + 2.5 );
    vec3  fw = normalize( ta - ro );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) );
    vec3  rd = mat3( rt, cross( fw, rt ), fw ) * normalize( vec3( p, 1.2 ) );
    float t = 0.05;
    float d = 1.0;
    vec2  c = vec2( 0.5 );
    bool  hit = false;
    // Phase 1: inside radius 1 - gH no relief can reach, so up to there the
    // wall is the plain tube -- no chain per step (the chain in every step
    // was most of the frame: 8 ms at 2880x1620).
    for ( int i = 0; i < 64; ++i )
    {
        vec3  q = ro + rd * t;
        float db = tubeR( q ) - gH;
        if ( db < 0.01 || t > 28.0 )
            break;
        t += db * 0.9;
    }
    // Phase 2: through the relief layer with the chain.
    for ( int i = 0; i < 90; ++i )
    {
        d = tunnelD( ro + rd * t, c );
        if ( d < 0.0015 * t * ( 1.0 + 0.2 * t ) )
        {
            hit = true;
            break;
        } // far away, in the haze, less exactly
        t += d * 0.55;
        if ( t > 28.0 )
            break;
    }
    float hue_f = hueP * 0.159 + 0.12 * audioPhase + 0.004 * sceneTime + 0.3 * mode;
    vec3  fog_c = hsv2rgb( vec3( fract( hue_f + 0.5 ), 0.5, 1.0 ) ) * ( 0.04 + 0.08 * swell );
    if ( ChainPhotoOnly )
        fog_c = imgLod( vec2( 0.5 ) + 0.2 * p, 6.0 ) * ( 0.12 + 0.24 * swell ) * farLight(); // the photo's own colour
    vec3 col = fog_c;
    if ( hit )
    {
        vec3 q = ro + rd * t;
        vec2 cc;
        vec2 e = vec2( 1.0, -1.0 ) * max( 0.004, 0.003 * t ); // wider with distance: no sub-pixel grain
        vec3 n = normalize( e.xyy * tunnelD( q + e.xyy, cc ) + e.yyx * tunnelD( q + e.yyx, cc )
                            + e.yxy * tunnelD( q + e.yxy, cc ) + e.xxx * tunnelD( q + e.xxx, cc ) );
        // Colour footprint from the chain itself (as in imgChain): the chain one
        // pixel away along both wall axes, per axis the smaller one-sided
        // difference, so a mirror seam on one side does not blur the other.
        // Across the tube a pixel covers t/res of wall; along it (grazing view)
        // that divided by the cosine of the viewing angle -- up to ~30x longer.
        vec2  w0 = wallUV( q );
        vec3  n_tube = tubeN( q );
        float px_w = t * 2.0 / resolution.y * wallScale();
        float px_z = px_w / max( abs( dot( n_tube, rd ) ), 0.03 );
        c = chain( w0 );
        vec2  m0c = mirrorUV( c );
        float fx = min( length( mirrorUV( chain( w0 + vec2( px_w, 0.0 ) ) ) - m0c ),
                        length( m0c - mirrorUV( chain( w0 - vec2( px_w, 0.0 ) ) ) ) );
        float fy = min( length( mirrorUV( chain( w0 + vec2( 0.0, px_z ) ) ) - m0c ),
                        length( m0c - mirrorUV( chain( w0 - vec2( 0.0, px_z ) ) ) ) );
        float lod = clamp( log2( max( max( fx, fy ) * 1024.0, 1.0 ) ) + 1.0 - 1.2 * clamp( detailP, 0.0, 1.0 ), 0.0,
                           9.0 );
        // Where the chain squeezes the photo below a pixel, its relief is only
        // grain: fade the relief normal toward the smooth tube normal there.
        n = normalize(
            mix( n_tube, n, clamp( 1.0 - ( log2( max( max( fx, fy ) * 1024.0, 1.0 ) ) - 4.0 ) / 2.5, 0.0, 1.0 ) ) );
        vec3  ph = wallPhoto( w0, c, lod );
        float m0 = luma( ph );
        float hgt = wallHeight( w0, c ); // relief height 0..1 (crest = 1)
        vec2  cm = mirrorUV( c );
        // The hue follows the chain's coordinates -- but not where they change
        // faster than a pixel (that would be colour noise): fade by the footprint.
        float hue_w = clamp( 1.0 - ( log2( max( max( fx, fy ) * 1024.0, 1.0 ) ) - 3.0 ) / 3.0, 0.0, 1.0 );
        // Calm colours, as in the 2D lab (17.10.2026): a soft swing of +-0.13 turns round the base hue instead of
        // 1.5 turns per unit of the chain's coordinates, moderate saturation.
        float h = hue_f + hue_w * 0.13 * ( 0.6 * sin( 6.2831853 * cm.x ) + 0.4 * sin( 6.2831853 * cm.y + 1.3 ) )
                  + 0.03 * m0;
        vec3  field = hsv2rgb( vec3( fract( h ), 0.55 + 0.25 * swell, 1.0 ) ) * ( 0.35 + 1.3 * m0 );
        vec3  tex = max( ( ph - m0 ) * ( ChainPhotoOnly ? 1.0 : 1.35 ) + m0, 0.0 ); // ChainPhotoOnly: the photo's own
                                                                                    // colours
        if ( !ChainPhotoOnly )
            tex = mix( tex, field, 0.15 + 0.45 * clamp( paletteP, 0.0, 1.0 ) );
        vec3 lc = ChainPhotoOnly ? vec3( 1.0 )
                                 : mix( vec3( 0.75, 0.88, 1.1 ), vec3( 1.12, 0.92, 0.72 ), mode ); // white: the photo's
                                                                                                   // colours
        // A light travelling with the camera plus a slow circling key light.
        vec3  lh = normalize( ro + vec3( 0.0, 0.0, 1.5 ) - q );
        float la = 0.13 * sceneTime;
        vec3  Lk = normalize( vec3( cos( la ), sin( la ), 0.4 ) );
        float diff = 0.55 * max( dot( n, lh ), 0.0 ) + 0.35 * ( 0.5 + 0.5 * dot( n, Lk ) ); // wrapped key: no dark half
        float spec = pow( max( dot( reflect( -lh, n ), -rd ), 0.0 ), 24.0 );
        float ao = 0.45 + 0.55 * hgt; // the valleys of the relief lie in shade
        vec3  surf = ( tex * lc * ( 0.5 + 1.25 * diff ) * ao + lc * spec * ( 0.15 + 0.35 * swell ) )
                     * wallLight( q, w0, px_w );
        // Glowing crests: the relief's ridges light up in the palette colour.
        float crest = smoothstep( 0.45, 0.85, hgt );
        float fres = pow( 1.0 - abs( dot( n, -rd ) ), 3.0 );
        // The crests glow in the photo's own colour (its broad colour, its own saturation over a brightness floor,
        // full brightness), tinted by the field's hue where the photo is grey (17.10.2026).
        vec3  phc = imgLod( c, lod + 4.5 );
        float pmx = max( phc.r, max( phc.g, phc.b ) );
        float psat = ( pmx - min( phc.r, min( phc.g, phc.b ) ) ) / max( pmx, 0.25 );
        vec3  own = pow( mix( vec3( 1.0 ), phc / max( pmx, 1e-3 ), clamp( psat * 2.0, 0.0, 1.0 ) ), vec3( 1.5 ) );
        float own_w = ( 0.5 + 0.4 * smoothstep( 0.06, 0.3, psat ) ) * ( 1.0 - 0.5 * clamp( paletteP, 0.0, 1.0 ) );
        vec3  glow = mix( hsv2rgb( vec3( fract( h ), 0.5 + 0.2 * swell, 1.0 ) ), own, own_w )
                     * ( crest * ( 0.6 + 1.2 * kick ) + fres * 0.5 );
        float st = ChainPhotoOnly ? 0.0 : clamp( styleP, 0.0, 1.0 ); // ChainPhotoOnly: no glowing crests
        vec3  sc = mix( surf + glow * ( ChainPhotoOnly ? 0.0 : 0.25 * ( 0.5 + kick ) ), glow + surf * 0.55,
                        smoothstep( 0.35, 0.65, st ) );
        col = mix( fog_c, sc, exp( -t * ( 0.07 + 0.03 * swell ) ) );
    }
    finish( voiceRoles( chainAfterglow( col ), screenP() ) );
}
