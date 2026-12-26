#version 330 core
/*****************************************************************************\
 *                              ChainLab2D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAIN LAB 2D: the chain laboratory -- every time the scene starts it rolls a new chain of up to four continuous
 *  transforms from four classes (each with 'none' at its calm end): a global map (kaleidoscope, log-polar spiral,
 *  tunnel, Moebius, Droste, polar, exponential, sine, inversion, hyperbolic Poincare tiling, bipolar stream,
 *  rotating Riemann sphere, loxodromic stream, Farris wallpaper functions, the hyperbolic band, Escher's spiral
 *  Droste, Peirce's quincuncial sphere), a symmetry (none, kaleidoscope, p6m, p4m, iterated fold, mirror line,
 *  Apollonian inversion fold, Penrose mirror), a second global map (none, spiral, tunnel, inversion, square, lens,
 *  kaleidoscope, Joukowski, blossom, Farris rosette) and a warp (none, twirl, shear wave, ripple, domain warp,
 *  turning).
 *
 *  With the sub-variants (number of mirrors, spiral arms, lattice size) that is tens of thousands of chains in one
 *  file. Every stage is continuous and the stages are joined by the photo's mirror repeat, so each chain is
 *  seamless; the photograph flows through it without end.  Rendered as the photo, a lit relief, glowing edges,
 *  flowing contour lines or combed flow (noise in the chain's space smeared along its contours), with a colour
 *  field that follows the chain's own coordinates and wanders with the music.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flow through the chain (integrated, jump-free)
 *    sceneAdvance    -> the chain morphs on to the next transform (integrated)
 *    audioPhase      -> the kaleidoscopes turn, the colour field wanders (integrated)
 *    audioSwell      -> the strength of the distorting stages (slow; the spread until 04.12.2026)
 *    audioKick       -> the edges flare (light)
 *    audioMode       -> the tint and the palette: cool in minor, warm in major
 *    audioSwell      -> the relief light and the palette saturation (slow)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *    depthLook 6     -> frequency by depth (plan P3, 27.11.2026): the bass (audioKick, audioBass) brightens
 *                       the photo's near layer, the mids (audioMid) raise the colour of its middle layer, the highs
 *                       (audioHat, audioHigh) set fine round glints into its far layer; light and colour only
 *
 *  Knobs: chainAP / chainBP / chainCP / chainDP (the transform of each stage and
 *  its sub-variant -- rolled once per start, so the chain never switches while it
 *  runs), orderP (the order of the four stages: one of 24), morphP (the chain walk: none, one stage, or every stage
 *  and the
 *  look -- driven by the music, always as a cross-fade), styleP (photo / relief / glowing edges / contour lines /
 *  flow), speedP (flow
 *  speed), detailP (texture sharpness), paletteP (photo colours / colour field), hueP.
 *  pieceP (23.12.2026): the photo taken apart before the chain, 0 = whole -- 50 ways to cut it up, lay it out in
 *  space,
 *  nest it in itself or bend it, every piece under a matrix of its own and none of them a mirror.  The app shows
 *  the lab in
 *  acts (EffectShader::stepActs()): worlds of seven kinds (a mirror chain, a map, a flow, cut pieces, pieces in
 *  space,
 *  nested pieces, a mosaic of chains) follow each other at the music's sections, no kind returning before the
 *  others were
 *  shown, and at times two worlds stand in one picture, parted by a soft mask.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;      ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBass;        ///< Bass band level (60-150 Hz), 0..1.
uniform float audioMid;         ///< Mid band level (500-2000 Hz), 0..1.
uniform float audioHigh;        ///< High band level (above 6 kHz), 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float     chainAP;    ///< Stage A class knob of the chain (global map), 0..1.
uniform float     chainBP;    ///< Stage B class knob (symmetry), 0..1.
uniform float     chainCP;    ///< Stage C class knob (second map), 0..1.
uniform float     chainDP;    ///< Stage D class knob (warp), 0..1.
uniform float     pieceP;     ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float     orderP;     ///< Order of the chain's four stages (one of 24), 0..1.
uniform float     morphP;     ///< Morph knob: how the scene changes over time, 0..1.
uniform float     styleP;     ///< Look knob, 0..1.
uniform float     speedP;     ///< Speed knob, 0..1.
uniform float     detailP;    ///< Detail knob, 0..1.
uniform float     paletteP;   ///< Palette knob: photo colours .. colour field, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.
// @depth
uniform vec2 photoDepthAmt; ///< 1 where the photo in tex0 (x) / tex1 (y) carries a depth map in its alpha channel, else
                            ///< 0.
uniform vec2 photoDepthWin; ///< Window depth of the photo's near end (x, depth 1) and far end (y, depth 0), from the
                            ///< host.
uniform vec4 photoFocus;    ///< Subject centre of the photo in tex0 (xy) and tex1 (zw), texture coordinates.
uniform vec4 photoSubject;  ///< Depth threshold (subject = depth >= it) and confidence of the photo in tex0 (xy), tex1
                            ///< (zw).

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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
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
/**  Push a colour toward full saturation, keeping its hue (neon from a photo).
 *
 * @param c  The colour. (in)
 * @param k  Exponent: the higher, the purer (and darker) the neon. (in)
 *
 * @return
 *   The saturated colour.
 **/
vec3 neonOf( vec3 c, float k )
{
    vec3 n = c / max( max( c.r, max( c.g, c.b ) ), 1e-3 );
    return pow( max( n, 0.0 ), vec3( k ) );
}
/**  The photo along an endless scroll in y without mirror seams: the photo repeats mirrored, so a scroll crosses a
 * visible fold every unit; two reads half a period apart are cross-faded so each fold is hidden by the other.
 *
 * @param uv   Coordinate in the photo; y may run on endlessly. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour (RGB).
 **/
vec3 imgScroll( vec2 uv, float lod )
{
    float w = abs( fract( uv.y ) - 0.5 ) * 2.0; // 1 at the fold, 0 between
    w = smoothstep( 0.55, 1.0, w );
    return mix( imgLod( uv, lod ), imgLod( uv + vec2( 0.37, 0.5 ), lod ), w );
}
/**  Height from the photo: broad masses plus a share of the detail.
 *
 * @param uv        Coordinate in the photo. (in)
 * @param lodBroad  Mip level of the broad masses. (in)
 * @param detail    Share of the detail three mip levels finer, 0..1. (in)
 *
 * @return
 *   The height (luma of the photo), 0..1.
 **/
float texHeight( vec2 uv, float lodBroad, float detail )
{
    return mix( luma( imgLod( uv, lodBroad ) ), luma( imgLod( uv, max( lodBroad - 3.0, 0.0 ) ) ), detail );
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

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
/**  Smooth minimum of two distances (blend width k).
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth minimum.
 **/
float smin( float a, float b, float k )
{
    float h = clamp( 0.5 + 0.5 * ( b - a ) / k, 0.0, 1.0 );
    return mix( b, a, h ) - k * h * ( 1.0 - h );
}
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
}
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
}
/**  Other channels than RGB: the photo's structure, read through the kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 *
 * Gradient / edges / Laplacian are rotation invariant in magnitude, so they stay seamless across the mirror folds
 * (direction-based colours would not).
 **/
vec2 imgKGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0 + 0.001;
    return vec2( luma( imgK( uv + vec2( e, 0.0 ), lod ) ) - luma( imgK( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgK( uv + vec2( 0.0, e ), lod ) ) - luma( imgK( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
}
/**  Edge strength of the kaleidoscoped photo.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The edge strength.
 **/
float imgKEdge( vec2 uv, float lod )
{
    return length( imgKGrad( uv, lod ) ) * ( exp2( lod ) / 1024.0 + 0.001 ) * 6.0;
}
/**  Laplacian of the kaleidoscoped photo's luma (ridges and valleys).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The Laplacian of the luma (ridges > 0).
 **/
float imgKLap( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0 + 0.001;
    float c = luma( imgK( uv, lod ) );
    return ( luma( imgK( uv + vec2( e, 0.0 ), lod ) ) + luma( imgK( uv - vec2( e, 0.0 ), lod ) )
             + luma( imgK( uv + vec2( 0.0, e ), lod ) ) + luma( imgK( uv - vec2( 0.0, e ), lod ) ) - 4.0 * c )
           * 4.0;
}
/**  Embossed relief of the kaleidoscoped photo, lit from a direction.
 *
 * @param uv        Coordinate in the photo. (in)
 * @param lod       Mip level of the photo (0 = full detail). (in)
 * @param lightDir  Direction of the light in the image plane. (in)
 *
 * @return
 *   The relief shade, 0..1 (0.5 = flat).
 **/
float imgKRelief( vec2 uv, float lod, vec2 lightDir )
{
    vec2 g = imgKGrad( uv, lod ) * ( exp2( lod ) / 1024.0 + 0.001 ) * 8.0;
    return clamp( 0.5 + dot( g, normalize( lightDir ) ), 0.0, 1.0 );
}
/**  A second continuous transform: the photo wound into a log-polar spiral that zooms forever (Droste-like).
 *
 * @param uv    Coordinate in the photo. (in)
 * @param arms  Spiral arms (even: seamless at the atan cut). (in)
 * @param zoom  Zoom phase on integrated time. (in)
 *
 * @return
 *   The spiral coordinate (log radius and angle).
 *
 * angle/pi spans one mirror period, so the atan cut is seamless; the zoom runs on integrated time, never jumps.
 **/
vec2 spiralUV( vec2 uv, float arms, float zoom )
{
    vec2  d = uv - 0.5;
    float r = max( length( d ), 1e-4 );
    float a = atan( d.y, d.x );
    // Both coordinates jump by whole mirror periods (2) at the cut: the shear
    // a/pi jumps by 2, and a/pi*arms/2 by arms (arms must be even).
    return vec2( log( r ) * 0.5 - zoom + a / 3.14159265, a / 3.14159265 * arms * 0.5 );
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


// ---- the subject anchor ----
/**  The photos at a point, each shifted by an offset of its own (the subject anchor, plan M2), and their depth.
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param o0   The offset of the photo in tex0. (in)
 * @param o1   The offset of the photo in tex1. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The cross-faded colour (rgb) and the depth, 0 far .. 1 near (w; as photoDepthLod()).
 **/
vec4 imgDepthOff( vec2 uv, vec2 o0, vec2 o1, float lod )
{
    vec4  a = textureLod( tex0, mirrorUV( uv + o0 ), lod ), b = textureLod( tex1, mirrorUV( uv + o1 ), lod );
    float w0 = interpolation * photoDepthAmt.x, w1 = ( 1.0 - interpolation ) * photoDepthAmt.y;
    return vec4( ( interpolation * a + ( 1.0 - interpolation ) * b ).rgb, w0 * a.a + w1 * b.a ); // (the plain sum)
}

/**  How far one photo's subject lies from the picture's centre (plan M2): the shift that puts it where the fold's
 * centre samples -- zero without a depth map or a sure measure, so such a photo stays centred.
 *
 * @param f     The photo's subject centre, texture coordinates (photoFocus). (in)
 * @param conf  The confidence of the measure, 0..1 (photoSubject). (in)
 * @param amt   1 where the photo has a depth map (photoDepthAmt). (in)
 *
 * @return
 *   The offset from the picture's centre to the subject.
 **/
vec2 anchorOff( vec2 f, float conf, float amt )
{
    return ( f - 0.5 ) * smoothstep( 0.45, 0.55, conf ) * amt; // the maps trust a centre from conf 0.5 (26.11.)
}


// ---- frequency by depth (plan P3, 27.11.2026) ----
/**  A constant of the frequency-by-depth look, set by its variant inside a range (variant 0: the middle of every
 * range; the rule of the variant round of 23.10.2026).
 *
 * @param vi  The variant, 0..99. (in)
 * @param j   The constant's number. (in)
 * @param lo  The range's low end. (in)
 * @param hi  The range's high end. (in)
 *
 * @return
 *   The constant.
 *
 * The same formula as ChainLab2D's dv().
 **/
float fdVar( int vi, float j, float lo, float hi )
{
    return vi == 0 ? 0.5 * ( lo + hi )
                   : mix( lo, hi, fract( sin( float( vi ) * 12.9898 + j * 78.233 + 3.7 ) * 43758.5453 ) );
}

/**  The layers of frequency by depth: where far turns into middle (x) and middle into near (y), and the softness of
 * both edges (z) -- around the photos' mean depth (the depth map's 1 x 1 mip, cross-faded like the colour).
 *
 * @param vi  The variant, 0..99. (in)
 *
 * @return
 *   The two edges and their half width.
 *
 * Fixed thirds of the depth missed the photos: the maps are stretched between their 2nd and 98th percentile, but a
 * photo that recedes keeps most of its pixels far (the screening photo: mean 0.22 in the chain's view), and the near
 * layer was nearly empty.
 **/
vec3 fdLayers( int vi )
{
    float m = photoDepthLod( vec2( 0.5 ), 12.0 );
    float h = fdVar( vi, 12.0, 0.10, 0.18 );
    return vec3( m - h, m + h, fdVar( vi, 14.0, 0.05, 0.10 ) );
}

/**  Frequency by depth: the photo's depth splits the picture softly into near, middle and far (fdLayers(): around the
 * photo's mean depth); the bass (the kick's hit and the bass line under it) brightens the near layer, the mids
 * raise the colour of the middle one (its chroma around its luma), the highs (the hi-hat and the high band) set
 * fine round glints into the far one -- jittered points in cells of 1/64 .. 1/100 of the height, each with a size
 * and a twinkle of its own, the field drifting with the music's advance (rule V8e: the jitter (+-0.2) and the
 * radius (<= 0.24) keep every point inside its cell).
 *
 * @param col   The colour: the photo's own, at the pixel. (in)
 * @param d     The photo's depth there, 0 far .. 1 near. (in)
 * @param p     The centred screen position (screenP()). (in)
 * @param tint  The photo's broad colour there (a coarse mip). (in)
 * @param vi    The variant, 0..99. (in)
 *
 * @return
 *   The colour with the music in its layers.
 *
 * Every signal is a continuous envelope; nothing moves.  Where neither photo has a depth map the colour stays as it is,
 * and a cross-fade fades the look. The near layer's light and the glints carry the photo's own colour there brought up
 * to full brightness (as the chain lab's glow does): a gain alone left a dark photo dark -- on the screening photo (the
 * chain's picture at 18 of 255) the first version's glints added 0.2 of 255 to the far layer, and the eye saw none.
 * The sizes are those of 27.11.2026 evening (look6labs): the first ones (lift 16..32 %, a quarter of the own colour;
 * cells 1/110..1/170, 20..34 % lit, gain 1.2..2.2, half the own colour) read +2.1 of 255 in the near third and +0.4 in
 * the far one -- right in direction, too small to see.  The same evening the near layer's lift was bound to the room up
 * to white (the user asked for more; a gain on the colour gave a dark photo almost nothing and would have burnt a
 * bright one out): the lift is a gain of 2 and 0.8 of the own colour at full brightness, both times the room up to
 * white, so a dark near layer gains most and a bright one only what is left to white (the first try, gain 1 and 0.6
 * within the room, measured weaker than the old gain: the near layers of the test photos are their bright parts).  The
 * near layer's light follows the kick's envelope (below 3 Hz, a part of the picture), the far layer's only fine points
 * (the hat is too fast for a layer's light: temporal budget).
 **/
vec3 freqDepth( vec3 col, float d, vec2 p, vec3 tint, int vi )
{
    float have = interpolation * photoDepthAmt.x + ( 1.0 - interpolation ) * photoDepthAmt.y;
    vec3  t = fdLayers( vi );
    float w_n = smoothstep( t.y - t.z, t.y + t.z, d ) * have;
    float w_f = ( 1.0 - smoothstep( t.x - t.z, t.x + t.z, d ) ) * have;
    float w_m = max( have - w_n - w_f, 0.0 );
    vec3  own = tint / max( max( tint.r, max( tint.g, tint.b ) ), 0.05 ); // tint is a coarse mip: no grain to lift
    float bn = fdVar( vi, 16.0, 0.45, 0.75 ) * clamp( 0.7 * audioKick + 0.3 * clamp( audioBass, 0.0, 1.0 ), 0.0, 1.0 )
               * w_n;
    float head = 1.0 - clamp( luma( col ), 0.0, 1.0 ); // the room up to white
    col = col * ( 1.0 + 2.0 * bn * head ) + 0.8 * bn * head * own;
    float l = luma( col );
    col = max( l + ( col - l ) * ( 1.0 + fdVar( vi, 17.0, 0.5, 1.1 ) * clamp( audioMid, 0.0, 1.0 ) * w_m ), 0.0 );
    float hi = clamp( 0.8 * audioHat + 0.2 * audioHigh, 0.0, 1.0 );
    vec2  g = p * fdVar( vi, 18.0, 64.0, 100.0 ) + vec2( 0.29, 0.13 ) * sceneAdvance;
    vec2  gc = floor( g );
    vec2  gf = fract( g ) - 0.5 - 0.4 * ( hash22( gc + 3.0 ) - 0.5 );
    float gs = 0.6 + 0.4 * hash21( gc + 11.0 );
    float pt = step( fdVar( vi, 19.0, 0.44, 0.60 ), hash21( gc + 29.0 ) )
               * smoothstep( 0.24 * gs, 0.06 * gs, length( gf ) );
    float tw = 0.55 + 0.45 * sin( 6.2831853 * hash21( gc + 7.0 ) + 1.1 * sceneAdvance );
    float gl = fdVar( vi, 20.0, 2.4, 3.6 ) * hi * pt * tw * w_f;
    return col * ( 1.0 + gl ) + 0.8 * gl * own;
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
/**  Flowing domain warp by noise (strength, time).
 *
 * @param uv        The coordinate. (in)
 * @param strength  Strength of the warp. (in)
 * @param t         Flow phase. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tWarp( vec2 uv, float strength, float t )
{
    return uv + strength * ( vec2( fbm3( uv * 3.0 + vec2( t, 0.0 ) ), fbm3( uv * 3.0 + vec2( 5.2, -t ) ) ) - 0.5 );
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

/**  The {p,q} reflection folding inside the unit disk (shared by the disk and the band model).
 *
 * @param z  The point inside the unit disc. (in)
 * @param p  Sides of each polygon of the {p,q} tiling. (in)
 * @param q  Polygons meeting at each vertex. (in)
 *
 * @return
 *   The point folded into the tiling's fundamental triangle.
 *
 * The wedge fold is the identity inside the wedge; until 22.10.2026 it turned the wedge over (an -> a - an), a mirror
 * at its bisector that is no mirror of the tiling, and the tiles' edges broke apart.
 **/
vec2 poincareFold( vec2 z, float p, float q )
{
    float a = 3.14159265 / p;
    float cq = cos( 3.14159265 / q ), sa = sin( a );
    float R = 1.0 / sqrt( max( cq * cq / ( sa * sa ) - 1.0, 1e-4 ) );
    vec2  cc = vec2( R * cq / sa, 0.0 );
    for ( int i = 0; i < 14; ++i )
    {
        float an = atan( z.y, z.x );
        an = a - abs( mod( an, 2.0 * a ) - a ); // mirror into the wedge [0, pi/p]
        z = length( z ) * vec2( cos( an ), sin( an ) );
        vec2  d = z - cc;
        float dd = dot( d, d );
        if ( dd < R * R )
            z = cc + d * ( R * R / dd ); // mirror in the orthogonal circle
    }
    return z;
}
/**  Poincare-disc transform about c (zoom, move: hyperbolic drift).
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the disc. (in)
 * @param p     Sides of each polygon of the {p,q} tiling. (in)
 * @param q     Polygons meeting at each vertex. (in)
 * @param zoom  Scale of the disc. (in)
 * @param move  Hyperbolic drift: a point inside the unit disc. (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * Hyperbolic {p,q} tiling of the Poincare disk, built only from mirrors (the p-fold kaleidoscope and the inversion in a
 * circle orthogonal to the rim), so the map is continuous; the outside of the disk is folded in by the inversion in the
 * rim.  `move` is a point inside the disk: the disk automorphism z -> (z - a) / (1 - conj(a) z) carries the tiling
 * along it (a flight through the hyperbolic plane).  Needs 1/p + 1/q < 1/2.
 **/
vec2 tPoincare( vec2 uv, vec2 c, float p, float q, float zoom, vec2 move )
{
    vec2  z = ( uv - c ) * zoom;
    float r2 = dot( z, z );
    if ( r2 > 1.0 )
        z /= r2; // fold the outside in (continuous at the rim)
    vec2 nu = z - move, de = vec2( 1.0, 0.0 ) - vec2( move.x * z.x + move.y * z.y, move.x * z.y - move.y * z.x );
    z = vec2( nu.x * de.x + nu.y * de.y, nu.y * de.x - nu.x * de.y ) / max( dot( de, de ), 1e-6 );
    return c + poincareFold( z, p, q ) * 0.9;
}
/**  The hyperbolic plane in the BAND model (the hyperbolic Mercator: a line of the plane becomes the band's axis), z
 * = tanh(pi w / 4).
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param p       Sides of each polygon of the {p,q} tiling. (in)
 * @param q       Polygons meeting at each vertex. (in)
 * @param height  Height of the band on screen. (in)
 * @param travel  Translation along the band (an exact hyperbolic motion). (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * The screen's height is mirror-folded into the band, so the tiling runs as an endless strip; a shift along the band is
 * an exact hyperbolic translation -- the strip flows without end.
 **/
vec2 tHyperBand( vec2 uv, vec2 c, float p, float q, float height, float travel )
{
    vec2 w = ( uv - c ) * vec2( 4.0, 2.0 / height );
    w.y = abs( fract( w.y * 0.5 + 0.5 ) * 2.0 - 1.0 ) * 2.0 - 1.0; // triangle wave: mirrored at the band's rims
    w.y *= 0.985;                                                  // the rims are the circle at infinity
    w.x += 3.0 * sin( travel / 3.0 ); // to and fro: far along the band the numbers ran out and it was noise
    w *= 0.7853982;                                                // pi / 4
    // tanh of a complex number: (sinh 2x + i sin 2y) / (cosh 2x + cos 2y)
    float den = cosh( 2.0 * w.x ) + cos( 2.0 * w.y );
    vec2  z = vec2( sinh( 2.0 * w.x ), sin( 2.0 * w.y ) ) / max( den, 1e-4 );
    return c + poincareFold( z, p, q ) * 0.9;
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
/**  Three-fold (hexagonal) wave term for the Farris wallpapers.
 *
 * @param X  The point in lattice units. (in)
 * @param n  First wave number. (in)
 * @param m  Second wave number. (in)
 *
 * @return
 *   The complex wave term.
 **/
vec2 hexWave3( vec2 X, float n, float m )
{
    const float Tau = 6.2831853;
    vec2        Y = vec2( X.x + X.y * 0.5773503, X.y * 1.1547005 );
    return ( cexpi( Tau * ( n * Y.x + m * Y.y ) ) + cexpi( Tau * ( m * Y.x - ( n + m ) * Y.y ) )
             + cexpi( Tau * ( -( n + m ) * Y.x + n * Y.y ) ) )
           / 3.0;
}
/**  Four-fold (square) wave term for the Farris wallpapers.
 *
 * @param X  The point in lattice units. (in)
 * @param n  First wave number. (in)
 * @param m  Second wave number. (in)
 *
 * @return
 *   The complex wave term.
 **/
vec2 sqWave4( vec2 X, float n, float m )
{
    const float Tau = 6.2831853;
    return ( cexpi( Tau * ( n * X.x + m * X.y ) ) + cexpi( Tau * ( -m * X.x + n * X.y ) )
             + cexpi( Tau * ( -n * X.x - m * X.y ) ) + cexpi( Tau * ( m * X.x - n * X.y ) ) )
           / 4.0;
}
/**  One Farris wave term of a wallpaper symmetry.
 *
 * @param X     The point in lattice units. (in)
 * @param kind  Wallpaper group (see cexpi's description). (in)
 * @param n     First wave number. (in)
 * @param m     Second wave number. (in)
 *
 * @return
 *   The complex wave term.
 **/
vec2 farrisWave( vec2 X, int kind, float n, float m )
{
    const float Tau = 6.2831853;
    if ( kind == 6 )
        return 0.5 * ( hexWave3( X, n, m ) + hexWave3( X, m, n ) ); // p3m1: p3 + mirrors
    if ( kind >= 10 )
    {                                                                                    // p1, p2, pm, cm
        vec2 Z = kind == 13 ? X * vec2( 0.8, 1.3 ) : vec2( X.x + 0.3 * X.y, X.y * 1.1 ); // oblique / centred lattice
        vec2 w = cexpi( Tau * ( n * Z.x + m * Z.y ) );
        if ( kind == 11 )
            w += cexpi( -Tau * ( n * Z.x + m * Z.y ) ); // p2: half-turns
        if ( kind == 12 || kind == 13 )
            w += cexpi( Tau * ( n * Z.x - m * Z.y ) ); // pm / cm: one mirror
        return w / ( kind == 10 ? 1.0 : 2.0 );
    }
    if ( kind == 7 )
        return 0.5 * ( hexWave3( X, n, m ) + hexWave3( X, -m, -n ) ); // p31m
    if ( kind == 8 )
        return 0.5 * ( sqWave4( X, n, m ) + ( mod( n + m, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * sqWave4( X, m, n ) ); // p4g: p4
                                                                                                             // + glides
    if ( kind == 9 )
    { // cmm: centred rectangular, mirrors both ways
        vec2 Z = X * vec2( 0.8, 1.3 );
        return 0.25
               * ( cexpi( Tau * ( n * Z.x + m * Z.y ) ) + cexpi( -Tau * ( n * Z.x + m * Z.y ) )
                   + cexpi( Tau * ( n * Z.x - m * Z.y ) ) + cexpi( -Tau * ( n * Z.x - m * Z.y ) ) );
    }
    if ( kind == 1 || kind == 2 )
    { // hexagonal lattice coordinates
        vec2 Y = vec2( X.x + X.y * 0.5773503, X.y * 1.1547005 );
        vec2 w = cexpi( Tau * ( n * Y.x + m * Y.y ) ) + cexpi( Tau * ( m * Y.x - ( n + m ) * Y.y ) )
                 + cexpi( Tau * ( -( n + m ) * Y.x + n * Y.y ) );
        if ( kind == 2 )
            w += cexpi( -Tau * ( n * Y.x + m * Y.y ) ) + cexpi( -Tau * ( m * Y.x - ( n + m ) * Y.y ) )
                 + cexpi( -Tau * ( -( n + m ) * Y.x + n * Y.y ) );
        return w / ( kind == 2 ? 6.0 : 3.0 );
    }
    if ( kind == 4 || kind == 5 )
    {                                                // glide groups on a rectangular lattice
        float sg = mod( n, 2.0 ) < 0.5 ? 1.0 : -1.0; // (-1)^n: the half-step of the glide
        vec2  w = cexpi( Tau * ( n * X.x + m * X.y * 0.7 ) ) + sg * cexpi( Tau * ( n * X.x - m * X.y * 0.7 ) );
        if ( kind == 5 )
            w += cexpi( -Tau * ( n * X.x + m * X.y * 0.7 ) ) + sg * cexpi( Tau * ( -n * X.x + m * X.y * 0.7 ) );
        return w / ( kind == 5 ? 4.0 : 2.0 );
    }
    vec2 w = cexpi( Tau * ( n * X.x + m * X.y ) ) + cexpi( Tau * ( -m * X.x + n * X.y ) )
             + cexpi( Tau * ( -n * X.x - m * X.y ) ) + cexpi( Tau * ( m * X.x - n * X.y ) );
    if ( kind == 3 )
        w += cexpi( Tau * ( m * X.x + n * X.y ) ) + cexpi( Tau * ( -n * X.x + m * X.y ) )
             + cexpi( Tau * ( -m * X.x - n * X.y ) ) + cexpi( Tau * ( n * X.x - m * X.y ) );
    return w / ( kind == 3 ? 8.0 : 4.0 );
}
/**  Wallpaper-group transform about c (kind: the group, cells: cells per unit, t: phase).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param kind   Wallpaper group: which wave terms are combined. (in)
 * @param cells  Cells per unit. (in)
 * @param t      Phase of the wave terms. (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * Farris wallpaper functions ("Creating Symmetry", 2015): sums of plane waves averaged over a symmetry group are smooth
 * complex functions with exactly that symmetry; their value at a point picks the photo's pixel.  Three waves whose
 * amplitudes and phases drift with time: the wallpaper keeps changing while keeping its symmetry.  kind 0: p4 (square),
 * 1: p3 (hexagonal), 2: p6, 3: p4m (square with mirrors), 4: pg, 5: pgg (glide reflections -- impossible as a fold,
 * natural as a wave function), 6: p3m1, 7: p31m, 8: p4g, 9: cmm.
 **/
vec2 tFarris( vec2 uv, vec2 c, int kind, float cells, float t )
{
    vec2 X = ( uv - c ) * cells;
    vec2 f = cmul( cexpi( t * 0.7 ), farrisWave( X, kind, 1.0, 0.0 ) ) * ( 0.8 + 0.2 * sin( t * 0.31 ) )
             + cmul( cexpi( -t * 0.5 + 1.0 ), farrisWave( X, kind, 1.0, 1.0 ) ) * ( 0.6 + 0.4 * sin( t * 0.23 + 2.0 ) )
             + cmul( cexpi( t * 0.9 + 2.0 ), farrisWave( X, kind, 2.0, kind == 3 ? 1.0 : -1.0 ) )
                   * ( 0.4 + 0.3 * sin( t * 0.17 + 4.0 ) )
             + ( kind == 3 ? cmul( cexpi( -t * 0.6 ), farrisWave( X, kind, 3.0, 1.0 ) ) * 0.5
                           : vec2( 0.0 ) ); // p4m: chiral waves made symmetric by the mirrors
    return c + f * 0.35;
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
/**  Numerator and denominator of the Jacobi cn function via theta series.
 *
 * @param v  The complex argument. (in)
 * @param N  Receives the numerator. (out)
 * @param D  Receives the denominator. (out)
 *
 * cn(u; m = 1/2) is doubly periodic on a square lattice (its periods 4K and 2K + 2iK, with K = K' = 1.8540747) and maps
 * each square onto the Riemann sphere: Peirce's quincuncial projection, inverted.  For m = 1/2 the theta nome is q =
 * exp(-pi), so three terms of each series are exact to float precision.  cn = (th4(0)/th2(0)) * th2(v) / th4(v), v = pi
 * u / (2K).
 **/
void cnTheta( vec2 v, out vec2 N, out vec2 D )
{
    // reduce by the periods (2 pi and pi + i pi in v): the series stay small
    float n = floor( v.y / 3.14159265 + 0.5 );
    v -= n * vec2( 3.14159265, 3.14159265 );
    v.x = mod( v.x + 3.14159265, 6.2831853 ) - 3.14159265;
    const float q14 = 0.4559381, q94 = 0.0008505, q254 = 1.6e-9; // q^(1/4), q^(9/4), q^(25/4)
    const float q1 = 0.0432139, q4 = 3.487e-6;                   // q, q^4
    vec2        th2 = 2.0 * ( q14 * ccos( v ) + q94 * ccos( 3.0 * v ) + q254 * ccos( 5.0 * v ) );
    vec2        th4 = vec2( 1.0, 0.0 ) + 2.0 * ( -q1 * ccos( 2.0 * v ) + q4 * ccos( 4.0 * v ) );
    N = th2 * ( 1.0 - 2.0 * q1 + 2.0 * q4 ) / ( 2.0 * ( q14 + q94 + q254 ) ); // th4(0) / th2(0)
    D = th4;
}
/**  The picture on a turning sphere, seen through Peirce's square tiling.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the tiling. (in)
 * @param a1     Turn of the sphere about x (radians). (in)
 * @param a2     Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * The sphere point is lifted from N/D without dividing (poles are harmless), turned about two axes, and projected back
 * stereographically.
 **/
vec2 tQuincunx( vec2 uv, vec2 c, float scale, float a1, float a2 )
{
    vec2 z = ( uv - c ) * scale * 1.8540747;
    z = vec2( z.x - z.y, z.x + z.y ) * 0.7071068; // squares upright
    vec2 N, D;
    cnTheta( z * 0.8472131, N, D );                                  // pi / (2K)
    vec2  ND = vec2( N.x * D.x + N.y * D.y, N.y * D.x - N.x * D.y ); // N * conj(D)
    float nn = dot( N, N ), dd = dot( D, D );
    vec3  P = vec3( 2.0 * ND, nn - dd ) / max( nn + dd, 1e-12 );
    P.yz = rot2( a1 ) * P.yz;
    P.xy = rot2( a2 ) * P.xy;
    return c + P.xy / max( 1.0 - P.z, 1e-3 ) * 0.4;
}
/**  Apollonian inversion fold: mirrored repetition and inversion in the unit circle, alternating -- the circle
 * packings and limit-set lace of Kleinian groups (Indra's Pearls), built only from continuous steps (a mirrored
 * triangle wave instead of the usual fract, an unconditional inversion).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param s      Strength of the inversion (the squared radius it inverts in). (in)
 * @param iters  Number of iterations. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tApollo( vec2 uv, vec2 c, float s, float iters )
{
    vec2 p = ( uv - c ) * 2.2;
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = abs( fract( p * 0.5 + 0.5 ) * 2.0 - 1.0 ) * 2.0 - 1.0; // mirrored repeat, period 4 (continuous)
        p *= s / max( dot( p, p ), 1e-3 );
    }
    return c + p * 0.25;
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
// ---- Penrose rhombus tiling (de Bruijn's pentagrid) ----
/**  Direction of pentagrid family j.
 *
 * @param j  The family, 0..4. (in)
 *
 * @return
 *   The family's unit direction.
 **/
vec2 pentE( int j )
{
    float a = 1.2566371 * float( j );
    return vec2( cos( a ), sin( a ) );
}
/**  Pentagrid offset of family j.
 *
 * @param j  The family, 0..4. (in)
 * @param g  Offsets of the first four families. (in)
 *
 * @return
 *   The family's offset (the fifth makes the sum 0).
 **/
float pentG( int j, vec4 g )
{
    return j == 0 ? g.x : j == 1 ? g.y
                      : j == 2   ? g.z
                      : j == 3   ? g.w
                                 : -( g.x + g.y + g.z + g.w );
}
/**  Finds the Penrose rhomb a point lies in (de Bruijn pentagrid).
 *
 * @param x     The point in grid units. (in)
 * @param g     Offsets of four grid families (the fifth makes the sum 0). (in)
 * @param ab    Receives the point's position inside the rhomb, 0..1 along both edges. (out)
 * @param rr    Receives the first family of the rhomb. (out)
 * @param ss    Receives the second family. (out)
 * @param base  Receives the rhomb's corner. (out)
 * @param nrs   Receives the line indices of both families at the crossing. (out)
 *
 * @return
 *   True if the rhomb was found.
 *
 * Five families of parallel lines (directions e_j = 72 deg apart, offsets gam_j with sum 0).  Every crossing of a line
 * of family r (value n_r) with one of family s (n_s) is a rhombus with edges e_r, e_s; its corner is sum_j K_j e_j with
 * K_j = ceil(p . e_j + gam_j) at the crossing p, and K_r, K_s = n_r, n_s.  The tiling is about 5/2 times the pentagrid,
 * so the crossings near x * 0.4 are searched (3 x 3 per pair of families).  Returns the rhombus coordinates a, b in [0,
 * 1] (x = base + a e_r + b e_s).
 **/
bool penroseFind( vec2 x, vec4 g, out vec2 ab, out int rr, out int ss, out vec2 base, out vec2 nrs )
{
    vec2 pg = x * 0.4;
    ab = vec2( 0.5 );
    rr = 0;
    ss = 1;
    base = vec2( 0.0 );
    nrs = vec2( 0.0 );
    for ( int r = 0; r < 4; ++r )
        for ( int s = 1; s < 5; ++s )
        {
            if ( s <= r )
                continue;
            vec2  er = pentE( r ), es = pentE( s );
            float gr = pentG( r, g ), gs = pentG( s, g );
            float det = er.x * es.y - er.y * es.x;
            float nr0 = floor( dot( pg, er ) + gr ), ns0 = floor( dot( pg, es ) + gs );
            for ( int dr = -1; dr <= 1; ++dr )
                for ( int ds = -1; ds <= 1; ++ds )
                {
                    float nr = nr0 + float( dr ), ns = ns0 + float( ds );
                    vec2  p = vec2( ( nr - gr ) * es.y - ( ns - gs ) * er.y, ( ns - gs ) * er.x - ( nr - gr ) * es.x )
                              / det;
                    vec2  b0 = nr * er + ns * es;
                    for ( int j = 0; j < 5; ++j )
                        if ( j != r && j != s )
                            b0 += ceil( dot( p, pentE( j ) ) + pentG( j, g ) ) * pentE( j );
                    vec2  d = x - b0;
                    float a = ( d.x * es.y - d.y * es.x ) / det, b = ( er.x * d.y - er.y * d.x ) / det;
                    if ( a >= 0.0 && a <= 1.0 && b >= 0.0 && b <= 1.0 )
                    {
                        ab = vec2( a, b );
                        rr = r;
                        ss = s;
                        base = b0;
                        nrs = vec2( nr, ns );
                        return true;
                    }
                }
        }
    return false;
}
/**  Penrose mirror: the rhombus coordinates folded symmetrically -- distances to the nearer edge of each pair,
 * sorted.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param cells  Cells per unit. (in)
 * @param drift  Offset of the pentagrid (makes it drift). (in)
 * @param g      Offsets of four of the five grid families (the fifth makes the sum 0). (in)
 *
 * @return
 *   The transformed coordinate.
 *
 * On a shared edge both tiles give the same pair (0, position along the edge, folded), so the map is continuous: a
 * quasi-periodic kaleidoscope that never repeats.
 **/
vec2 tPenrose( vec2 uv, vec2 c, float cells, vec2 drift, vec4 g )
{
    vec2 ab, base, nrs;
    int  r, s;
    penroseFind( ( uv - c ) * cells + drift, g, ab, r, s, base, nrs );
    vec2 f = min( ab, 1.0 - ab );
    return c + vec2( min( f.x, f.y ), max( f.x, f.y ) ) * 0.9;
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
/**  Wandering poles: sum of k / (z - p_k) -- a rational map, flowers around every pole.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Number of poles (up to 5). (in)
 * @param t   Phase of the poles' wandering. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPoles( vec2 uv, vec2 c, float n, float t )
{
    vec2 z = ( uv - c ) * 2.0, f = vec2( 0.0 );
    for ( int k = 0; k < 5; ++k )
    {
        if ( float( k ) >= n )
            break;
        float fk = float( k );
        vec2  pk = 0.7 * vec2( sin( t * ( 0.21 + 0.05 * fk ) + fk * 1.9 ), cos( t * ( 0.17 + 0.04 * fk ) + fk * 2.7 ) );
        f += cdiv( cexpi( fk * 1.3 ), z - pk ) * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 );
    }
    return c + f * 0.35;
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
/**  Riemann zeta, partial sum of n^-s: a few rotating spirals interfering.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param terms  Terms of the partial sum (up to 7). (in)
 * @param t      Shift along the imaginary axis. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tZeta( vec2 uv, vec2 c, float terms, float t )
{
    vec2 sv = ( uv - c ) * vec2( 2.0, 14.0 ) + vec2( 0.5, t );
    vec2 f = vec2( 0.0 );
    for ( int n = 1; n <= 7; ++n )
    {
        if ( float( n ) > terms )
            break;
        float ln = log( float( n ) );
        f += exp( -sv.x * ln ) * cexpi( -sv.y * ln );
    }
    return c + f * 0.2;
}
/**  Mandelbrot parameter map: z = 0, z <- z^2 + (the point), a few times.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the small wander of the parameter. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tMandel( vec2 uv, vec2 c, float steps, float t )
{
    vec2 k = ( uv - c ) * 2.2 + vec2( -0.5, 0.0 ) + 0.1 * cexpi( t * 0.2 );
    vec2 z = vec2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        z = cmul( z, z ) + k;
    }
    return c + z * 0.55;
}
/**  Burning ship: |Re| and |Im| before squaring (the mirror makes the ship).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the wander of the parameter k. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tShip( vec2 uv, vec2 c, float steps, float t )
{
    vec2 z = ( uv - c ) * 2.2, k = vec2( -0.4, -0.55 ) + 0.12 * cexpi( t * 0.2 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        z = abs( z );
        z = cmul( z, z ) + k;
    }
    return c + z * 0.55;
}
/**  Phoenix Julia: z_{n+1} = z^2 + k + p z_{n-1} (a memory term).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the wander of the parameter k. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPhoenix( vec2 uv, vec2 c, float steps, float t )
{
    vec2 z = ( uv - c ) * 2.2, zp = vec2( 0.0 );
    vec2 k = vec2( 0.5667, 0.0 ) + 0.05 * cexpi( t * 0.2 ), pp = vec2( -0.5, 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        vec2 zn = cmul( z, z ) + k + cmul( pp, zp );
        zp = z;
        z = zn;
    }
    return c + z * 0.3;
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
/**  Levy C-curve fold: turn 45 deg, scale sqrt 2, mirror -- repeated.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param iters  Number of iterations. (in)
 * @param turn   Turn of the coordinate before folding (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tLevy( vec2 uv, vec2 c, float iters, float turn )
{
    vec2  p = rot2( turn ) * ( uv - c ) * 2.0;
    float sc = 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = rot2( 0.7853982 ) * p * 1.4142136;
        sc *= 1.4142136;
        p.x = abs( p.x ) - 0.7;
    }
    return c + p / sc * 1.2;
}
/**  Pythagoras-tree fold: mirror, turn 45 deg about the branch point, scale sqrt 2.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param iters  Number of iterations. (in)
 * @param bend   Bend of the branches (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPythagoras( vec2 uv, vec2 c, float iters, float bend )
{
    vec2  p = ( uv - c ) * 2.5 + vec2( 0.0, 0.8 );
    float sc = 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p.x = abs( p.x );
        p -= vec2( 0.0, 1.0 );
        p = rot2( 0.7853982 + bend ) * p * 1.4142136;
        sc *= 1.4142136;
    }
    return c + p / sc * 0.9;
}
/**  Vicsek (cross) fold: abs, sort, scale 3 about the arm.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param iters  Number of iterations. (in)
 * @param turn   Turn of the coordinate before folding (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tVicsek( vec2 uv, vec2 c, float iters, float turn )
{
    vec2  p = rot2( turn ) * ( uv - c ) * 2.0;
    float sc = 1.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = abs( p );
        if ( p.x < p.y )
            p = p.yx;
        p = p * 3.0 - vec2( 2.0, 0.0 );
        sc *= 3.0;
    }
    return c + p / sc * 1.5;
}
// ---- multigrid quasicrystals (de Bruijn): N line families at pi/N ----
/**  Direction of multigrid family j.
 *
 * @param j  The family. (in)
 * @param N  Number of families. (in)
 *
 * @return
 *   The family's unit direction.
 **/
vec2 gridE( int j, float N )
{
    float a = 3.14159265 * float( j ) / N;
    return vec2( cos( a ), sin( a ) );
}
/**  Offset of multigrid family j.
 *
 * @param j  The family. (in)
 *
 * @return
 *   The family's offset.
 **/
float gridG( int j )
{
    return fract( 0.1234 + 0.6180339 * float( j ) ) - 0.5;
}
/**  Finds the rhomb a point lies in (de Bruijn multigrid of N families).
 *
 * @param x     The point in grid units. (in)
 * @param N     Number of grid families (5..7). (in)
 * @param ab    Receives the point's position inside the rhomb, 0..1 along both edges. (out)
 * @param rr    Receives the first family of the rhomb. (out)
 * @param ss    Receives the second family. (out)
 * @param base  Receives the rhomb's corner. (out)
 * @param nrs   Receives the line indices of both families at the crossing. (out)
 *
 * @return
 *   True if the rhomb was found.
 *
 * N = 4: Ammann-Beenker (8-fold), N = 5: Penrose (10-fold), N = 6: 12-fold, N = 7: 14-fold.  As penroseFind, for any N
 * (up to 7).
 **/
bool multiGridFind( vec2 x, float N, out vec2 ab, out int rr, out int ss, out vec2 base, out vec2 nrs )
{
    vec2 pg = x * 2.0 / N;
    ab = vec2( 0.5 );
    rr = 0;
    ss = 1;
    base = vec2( 0.0 );
    nrs = vec2( 0.0 );
    for ( int r = 0; r < 6; ++r )
    {
        if ( float( r ) >= N - 1.0 )
            break;
        for ( int s = 1; s < 7; ++s )
        {
            if ( s <= r || float( s ) >= N )
                continue;
            vec2  er = gridE( r, N ), es = gridE( s, N );
            float gr = gridG( r ), gs = gridG( s );
            float det = er.x * es.y - er.y * es.x;
            float nr0 = floor( dot( pg, er ) + gr ), ns0 = floor( dot( pg, es ) + gs );
            for ( int dr = -1; dr <= 1; ++dr )
                for ( int ds = -1; ds <= 1; ++ds )
                {
                    float nr = nr0 + float( dr ), ns = ns0 + float( ds );
                    vec2  p = vec2( ( nr - gr ) * es.y - ( ns - gs ) * er.y, ( ns - gs ) * er.x - ( nr - gr ) * es.x )
                              / det;
                    vec2  b0 = nr * er + ns * es;
                    for ( int j = 0; j < 7; ++j )
                    {
                        if ( float( j ) >= N )
                            break;
                        if ( j != r && j != s )
                            b0 += ceil( dot( p, gridE( j, N ) ) + gridG( j ) ) * gridE( j, N );
                    }
                    vec2  d = x - b0;
                    float a = ( d.x * es.y - d.y * es.x ) / det, b = ( er.x * d.y - er.y * d.x ) / det;
                    if ( a >= 0.0 && a <= 1.0 && b >= 0.0 && b <= 1.0 )
                    {
                        ab = vec2( a, b );
                        rr = r;
                        ss = s;
                        base = b0;
                        nrs = vec2( nr, ns );
                        return true;
                    }
                }
        }
    }
    return false;
}
/**  Quasicrystal mirror of N-fold symmetry about c.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param N      Symmetry order of the quasicrystal (number of grid families). (in)
 * @param cells  Cells per unit. (in)
 * @param drift  Offset of the grid (makes it drift). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tQuasiMirror( vec2 uv, vec2 c, float N, float cells, vec2 drift )
{
    vec2 ab, base, nrs;
    int  r, s;
    multiGridFind( ( uv - c ) * cells + drift, N, ab, r, s, base, nrs );
    vec2 f = min( ab, 1.0 - ab );
    return c + vec2( min( f.x, f.y ), max( f.x, f.y ) ) * 0.9;
}
// ---- flows (stage D): smooth displacements ----
/**  Karman street: vortices of alternating spin shed from an obstacle, drifting downstream and fading in and out (no
 * vortex ever appears or vanishes at once).
 *
 * @param uv        The coordinate. (in)
 * @param strength  Strength of the displacement. (in)
 * @param t         Phase of the shedding (the vortices' life). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tKarman( vec2 uv, float strength, float t )
{
    for ( int k = 0; k < 6; ++k )
    {
        float fk = float( k );
        float ph = fract( t * 0.08 + fk / 6.0 ); // life 0..1, positions wrap while invisible
        vec2  pk = vec2( -0.1 + 1.2 * ph, 0.5 + ( mod( fk, 2.0 ) < 0.5 ? 0.12 : -0.12 ) );
        float life = sin( 3.14159265 * ph );
        vec2  d = uv - pk;
        float g = strength * life * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * exp( -dot( d, d ) / 0.02 );
        uv = pk + rot2( g ) * d;
    }
    return uv;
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
/**  Weierstrass p on the square lattice (lemniscatic case): p ~ 1/sn^2.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the lattice. (in)
 * @param t      Turn phase of the values. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tWeierstrass( vec2 uv, vec2 c, float scale, float t )
{
    vec2 z = ( uv - c ) * scale * 1.8540747;
    vec2 t1, t2, t3, t4;
    thetaAll( z * 0.8472131, t1, t2, t3, t4 );
    vec2 q = cdiv( t4, t1 ) * 0.8473; // 1 / sn
    return c + cmul( cmul( q, q ), cexpi( t * 0.3 ) ) * 0.12;
}
/**  Schwarz-Christoffel: the unit disk onto a regular n-gon, sc(z) = z 2F1(1/n, 2/n; 1 + 1/n; z^n); outside the disk
 * folded in.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Sides of the polygon. (in)
 * @param t   Turn phase of the disc. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tPolygonMap( vec2 uv, vec2 c, float n, float t )
{
    vec2  z = cmul( ( uv - c ) * 2.2, cexpi( t * 0.2 ) );
    float r2 = dot( z, z );
    if ( r2 > 1.0 )
        z /= r2;
    vec2 zn = vec2( 1.0, 0.0 );
    for ( int k = 0; k < 6; ++k )
    {
        if ( float( k ) >= n )
            break;
        zn = cmul( zn, z );
    }
    float a = 1.0 / n, b = 2.0 / n, cc = 1.0 + 1.0 / n;
    vec2  term = vec2( 1.0, 0.0 ), sum = vec2( 1.0, 0.0 );
    for ( int k = 0; k < 12; ++k )
    {
        float fk = float( k );
        term = cmul( term, zn ) * ( ( a + fk ) * ( b + fk ) / ( ( cc + fk ) * ( fk + 1.0 ) ) );
        sum += term;
    }
    return c + cmul( z, sum ) * 1.3;
}
/**  Jacobi theta_3 with a wandering complex nome: quasi-periodic waves.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param k   Scale of the coordinate. (in)
 * @param t   Phase of the nome's wander. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tThetaWave( vec2 uv, vec2 c, float k, float t )
{
    vec2 z = ( uv - c ) * k;
    vec2 q = 0.55 * cexpi( t * 0.3 ), q2 = cmul( q, q );
    vec2 f = vec2( 1.0, 0.0 ), qsq = vec2( 1.0, 0.0 ), qp = q;
    for ( int n = 1; n <= 4; ++n )
    {
        qsq = cmul( qsq, qp );
        qp = cmul( qp, q2 ); // q^(n^2)
        f += 2.0 * cmul( qsq, ccos( 2.0 * float( n ) * z ) );
    }
    return c + f * 0.55;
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
/**  Henon map, a few steps (a drifting).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the drift of the parameter a. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tHenon( vec2 uv, vec2 c, float steps, float t )
{
    vec2  p = ( uv - c ) * 2.5;
    float a = 1.2 + 0.2 * sin( t * 0.2 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        p = vec2( 1.0 - a * p.x * p.x + p.y, 0.3 * p.x );
    }
    return c + p * 0.4;
}
/**  Ikeda map (the laser in a ring cavity), a few steps.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the drift of the parameter u. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tIkeda( vec2 uv, vec2 c, float steps, float t )
{
    vec2  z = ( uv - c ) * 3.0;
    float u = 0.8 + 0.1 * sin( t * 0.2 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        z = vec2( 1.0, 0.0 ) + u * cmul( z, cexpi( 0.4 - 6.0 / ( 1.0 + dot( z, z ) ) ) );
    }
    return c + z * 0.3;
}
/**  Chirikov standard map (kicked rotor): islands and chaos.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param K      Strength of the kick. (in)
 * @param steps  Number of iterations. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tChirikov( vec2 uv, vec2 c, float K, float steps )
{
    vec2 q = ( uv - c ) * 6.2831853;
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        q.y += K * sin( q.x );
        q.x += q.y;
    }
    return c + q / 6.2831853 * 1.2;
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
/**  Klein's tetrahedral / octahedral invariants: rational maps with the symmetry of a Platonic solid on a turning
 * sphere; f(1/z) = f(z), so |z| > 1 is folded in (no overflow, continuous); the value is read as a sphere point.
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param kind  Which invariant: tetrahedral (< 0.5) or octahedral. (in)
 * @param a1    Turn of the sphere about x (radians). (in)
 * @param a2    Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tKleinInv( vec2 uv, vec2 c, float kind, float a1, float a2 )
{
    vec2  z = ( uv - c ) * 2.0;
    float s = dot( z, z );
    vec3  P = vec3( 2.0 * z, s - 1.0 ) / ( s + 1.0 );
    P.yz = rot2( a1 ) * P.yz;
    P.xy = rot2( a2 ) * P.xy;
    z = P.xy / max( 1.0 - P.z, 1e-3 );
    if ( dot( z, z ) > 1.0 )
        z = vec2( z.x, -z.y ) / dot( z, z );
    vec2 z2 = cmul( z, z ), z4 = cmul( z2, z2 ), N, D;
    if ( kind < 0.5 )
    {
        vec2 i2 = vec2( -z2.y, z2.x ) * 3.4641016;
        vec2 phi = z4 - i2 + vec2( 1.0, 0.0 ), psi = z4 + i2 + vec2( 1.0, 0.0 );
        N = cmul( cmul( phi, phi ), phi );
        D = cmul( cmul( psi, psi ), psi );
    }
    else
    {
        vec2 a = cmul( z4, z4 ) + 14.0 * z4 + vec2( 1.0, 0.0 );
        vec2 b = z4 - vec2( 1.0, 0.0 ), b2 = cmul( b, b );
        N = cmul( cmul( a, a ), a );
        D = 108.0 * cmul( z4, cmul( b2, b2 ) );
    }
    float nn = dot( N, N ), dd = dot( D, D );
    vec2  ND = vec2( N.x * D.x + N.y * D.y, N.y * D.x - N.x * D.y );
    vec3  Q = vec3( 2.0 * ND, nn - dd ) / max( nn + dd, 1e-20 );
    return vec2( atan( Q.y, Q.x ) / 3.14159265, asin( clamp( Q.z, -1.0, 1.0 ) ) / 1.5707963 * 0.5 + 0.5 );
}
/**  Gumowski-Mira map, a few steps.
 *
 * @param x   The argument. (in)
 * @param mu  The map's parameter mu. (in)
 *
 * @return
 *   f(x).
 **/
float gmF( float x, float mu )
{
    return mu * x + 2.0 * ( 1.0 - mu ) * x * x / ( 1.0 + x * x );
}
/**  Gumowski-Mira map iterated on the coordinate (a chaotic web).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param mu     The map's parameter mu. (in)
 * @param steps  Number of iterations. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tGumowski( vec2 uv, vec2 c, float mu, float steps )
{
    vec2 p = ( uv - c ) * 12.0;
    for ( int i = 0; i < 5; ++i )
    {
        if ( float( i ) >= steps )
            break;
        float x = p.y + 0.008 * ( 1.0 - 0.05 * p.y * p.y ) * p.y + gmF( p.x, mu );
        p = vec2( x, -p.x + gmF( x, mu ) );
    }
    return c + p * 0.05;
}
/**  Zaslavsky web map: a kick and a turn by 2 pi / q -- a q-fold stochastic web.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param q      Symmetry of the web: the turn per step is 2 pi / q. (in)
 * @param K      Strength of the kick. (in)
 * @param steps  Number of iterations. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tZaslavsky( vec2 uv, vec2 c, float q, float K, float steps )
{
    vec2  p = ( uv - c ) * 18.0;
    float a = 6.2831853 / q;
    for ( int i = 0; i < 5; ++i )
    {
        if ( float( i ) >= steps )
            break;
        float u = p.x + K * sin( p.y );
        p = vec2( u * cos( a ) + p.y * sin( a ), -u * sin( a ) + p.y * cos( a ) );
    }
    return c + p / 18.0;
}
/**  Spherical Droste: a twisted Droste between two antipodal points of a turning sphere -- the poles travel, even
 * through infinity.
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param K     Scale ratio between two repeats. (in)
 * @param zoom  Zoom phase. (in)
 * @param a1    Turn of the sphere about x (radians). (in)
 * @param a2    Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSphereDroste( vec2 uv, vec2 c, float K, float zoom, float a1, float a2 )
{
    vec2  z = ( uv - c ) * 2.0;
    float s = dot( z, z );
    vec3  P = vec3( 2.0 * z, s - 1.0 ) / ( s + 1.0 );
    P.yz = rot2( a1 ) * P.yz;
    P.xy = rot2( a2 ) * P.xy;
    vec2  w = P.xy / max( 1.0 - P.z, 1e-4 );
    vec2  L = vec2( log( max( length( w ), 1e-6 ) ), atan( w.y, w.x ) );
    float lk = log( K ), b = -lk / 3.14159265;
    vec2  W = vec2( L.x - b * L.y, L.y + b * L.x );
    float tri = abs( fract( ( W.x / lk - zoom ) * 0.5 ) * 2.0 - 1.0 );
    return c + exp( tri * lk - lk ) * cexpi( W.y ) * 0.9;
}
/**  Cubic Julia: z^3 + k, k wandering.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the wander of k. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tJulia3( vec2 uv, vec2 c, float steps, float t )
{
    vec2 z = ( uv - c ) * 2.2, k = 0.55 * cexpi( t * 0.13 + 1.0 );
    for ( int i = 0; i < 3; ++i )
    {
        if ( float( i ) >= steps )
            break;
        z = cmul( cmul( z, z ), z ) + k;
    }
    return c + z * 0.55;
}
/**  Magnet map (the Ising-model fractal, type I): z <- ((z^2 + k - 1) / (2z + k - 2))^2.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the wander of k. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tMagnet( vec2 uv, vec2 c, float steps, float t )
{
    vec2 z = ( uv - c ) * 2.5, k = vec2( 1.2, 0.3 ) + 0.25 * cexpi( t * 0.17 );
    for ( int i = 0; i < 3; ++i )
    {
        if ( float( i ) >= steps )
            break;
        z = cdiv( cmul( z, z ) + k - vec2( 1.0, 0.0 ), 2.0 * z + k - vec2( 2.0, 0.0 ) );
        z = cmul( z, z );
    }
    return c + z * 0.6;
}
/**  Hyperbolic Droste: Escher's spiral Droste read as a point of the Poincare disk and folded into a {p,q} tiling --
 * self-similar and hyperbolic at once.
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param K     Scale ratio between two repeats. (in)
 * @param zoom  Zoom phase. (in)
 * @param p     Sides of each polygon of the tiling. (in)
 * @param q     Polygons meeting at each vertex. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tHypDroste( vec2 uv, vec2 c, float K, float zoom, float p, float q )
{
    vec2 w = ( tDrosteSpiral( uv, c, K, zoom ) - c ) / 0.45 * 0.97;
    return c + poincareFold( w, p, q ) * 0.9;
}
// ---- symmetries ----
/**  The modular group PSL(2,Z) as a mirror group ((2,3,inf) triangles): in the half-plane, mirrors x = 0, x = 1/2 and
 * the unit circle, repeated.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param scale   Scale of the coordinate. (in)
 * @param travel  Horizontal shift in the half-plane. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tModular( vec2 uv, vec2 c, float scale, float travel )
{
    vec2 w = ( uv - c ) * scale;
    w.y = abs( w.y ) + 0.03;
    w.x += travel;
    for ( int i = 0; i < 12; ++i )
    {
        w.x = abs( fract( w.x + 0.5 ) - 0.5 );
        float r2 = dot( w, w );
        if ( r2 < 1.0 )
            w /= r2;
    }
    return c + vec2( w.x, log( w.y ) * 0.6 ) * 0.9;
}
/**  Schottky mirror group: inversions in four circles (tangent at r = 0.707).
 *
 * @param uv    The coordinate. (in)
 * @param c     Centre of the transform. (in)
 * @param r     Radius of the four mirror circles. (in)
 * @param turn  Turn of the coordinate (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSchottky( vec2 uv, vec2 c, float r, float turn )
{
    // four circles (tangent at r = 0.707) and a fifth, large one that mirrors
    // the outside in: the whole plane becomes the group's lace
    vec2        z = rot2( turn ) * ( uv - c ) * 3.0;
    const float R0 = 1.75;
    for ( int i = 0; i < 8; ++i )
    {
        float zz = dot( z, z );
        if ( zz > R0 * R0 )
            z *= R0 * R0 / zz;
        for ( int k = 0; k < 4; ++k )
        {
            vec2  cc = cexpi( 1.5707963 * float( k ) ), d = z - cc;
            float dd = dot( d, d );
            if ( dd < r * r )
                z = cc + d * ( r * r / dd );
        }
    }
    return c + z * 0.5;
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
/**  Double gyre (the textbook time-periodic flow), advected four steps.
 *
 * @param uv  The coordinate. (in)
 * @param A   Amplitude of the flow. (in)
 * @param t   Phase of the period. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tDoubleGyre( vec2 uv, float A, float t )
{
    vec2  p = mirrorUV( uv ) * vec2( 2.0, 1.0 );
    float s = 0.25 * sin( 0.6 * t );
    for ( int i = 0; i < 4; ++i )
    {
        float f = s * p.x * p.x + ( 1.0 - 2.0 * s ) * p.x, dfx = 2.0 * s * p.x + 1.0 - 2.0 * s;
        p += 0.08 * 3.14159265 * A
             * vec2( -sin( 3.14159265 * f ) * cos( 3.14159265 * p.y ),
                     cos( 3.14159265 * f ) * sin( 3.14159265 * p.y ) * dfx );
    }
    return p / vec2( 2.0, 1.0 );
}
/**  Taylor-Green vortices, amplitude breathing.
 *
 * @param uv  The coordinate. (in)
 * @param A   Amplitude of the vortices. (in)
 * @param t   Phase of the breathing. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tTaylorGreen( vec2 uv, float A, float t )
{
    vec2  p = uv * 9.424778;
    float a = A * sin( t * 0.4 );
    for ( int i = 0; i < 4; ++i )
        p += 0.16 * a * vec2( sin( p.x ) * cos( p.y ), -cos( p.x ) * sin( p.y ) );
    return p / 9.424778;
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
/**  The variant's pseudo-random number of one stream.
 *
 * @param j  The stream, a whole number 0..7. (in)
 *
 * @return
 *   0..1; 0.5 for variant 0, so that vv() gives the middle of its range.
 **/
float vr( float j )
{
    int i = int( j );
    return i < 4 ? gVa[i] : gVb[i - 4];
}
/**  A constant of the class, set by the variant inside a range.
 *
 * @param j   The stream. (in)
 * @param lo  The lower end. (in)
 * @param hi  The upper end; variant 0 gives the middle. (in)
 *
 * @return
 *   The constant.
 **/
float vv( float j, float lo, float hi )
{
    return mix( lo, hi, vr( j ) );
}
/**  A choice of the class, set by the variant.
 *
 * @param j  The stream. (in)
 * @param n  The number of choices. (in)
 *
 * @return
 *   0 .. n-1; 0 (the original choice) for variant 0.
 **/
float vk( float j, float n )
{
    return gVar < 0.0 ? 0.0 : min( floor( vr( j ) * n ), n - 1.0 );
}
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
/**  Stage A: coordinate maps ------------------------------------------------------------------------------------
 * Tinkerbell map: x' = x^2 - y^2 + a x + b y, y' = 2 x y + c x + d y, the strange attractor's loops.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param steps  The number of steps. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tTinkerbell( vec2 uv, vec2 c, float steps, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 1.7, 2.3 );
    float a = vv( 2.0, 0.82, 0.98 ) + 0.08 * sin( t * 0.2 ), b = vv( 3.0, -0.66, -0.54 ) + 0.05 * cos( t * 0.17 );
    float cx = vv( 4.0, 1.4, 2.6 ), cy = vv( 5.0, 0.2, 0.8 );
    for ( int i = 0; i < 3; ++i )
    {
        if ( float( i ) >= steps )
            break;
        p = vec2( p.x * p.x - p.y * p.y + a * p.x + b * p.y, 2.0 * p.x * p.y + cx * p.x + cy * p.y );
        p *= 1.0 / ( 1.0 + 0.12 * dot( p, p ) );
    }
    return c + p * vv( 6.0, 0.4, 0.6 );
}
/**  Lozi map: the piecewise linear Henon, |x| for x^2: straight kinks instead of soft loops.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param steps  The number of steps. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tLozi( vec2 uv, vec2 c, float steps, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 1.9, 3.1 );
    float a = vv( 2.0, 1.4, 1.8 ) + 0.12 * sin( t * 0.2 ), b = vv( 3.0, 0.3, 0.7 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        p = vec2( 1.0 - a * abs( p.x ) + b * p.y, p.x );
    }
    return c + p * vv( 4.0, 0.3, 0.5 );
}
/**  Hopalong (Martin): x' = y - sgn(x) sqrt|b x - c|, y' = a - x.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param a   The first parameter. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tHopalong( vec2 uv, vec2 c, float a, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 2.4, 3.6 );
    float bb = vv( 2.0, 0.7, 1.3 ), cc0 = vv( 3.0, 0.25, 0.55 );
    for ( int i = 0; i < 3; ++i )
        p = vec2( p.y - sign( p.x ) * sqrt( abs( bb * p.x - ( cc0 + 0.2 * sin( t * 0.15 ) ) ) ), a - p.x );
    return c + p * vv( 4.0, 0.24, 0.36 );
}
/**  Gingerbreadman map: x' = 1 - y + |x|, y' = x.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param k   The knob of the transform. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tGingerbread( vec2 uv, vec2 c, float k, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 3.2, 4.8 );
    float o = vv( 2.0, 0.6, 1.4 );
    for ( int i = 0; i < 4; ++i )
        p = vec2( o - p.y + k * abs( p.x ), p.x );
    return c + p * ( vv( 3.0, 0.13, 0.19 ) + 0.02 * sin( t * 0.2 ) );
}
/**  Bogdanov map: the normal form of the Bogdanov-Takens bifurcation, spirals about a fixed point.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param k   The knob of the transform. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tBogdanov( vec2 uv, vec2 c, float k, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 2.0, 3.0 );
    float mu = vv( 2.0, 0.04, 0.16 ) + 0.05 * sin( t * 0.2 ), o = vv( 3.0, 0.6, 1.4 );
    for ( int i = 0; i < 3; ++i )
    {
        p.y += k * p.x * ( p.x - o ) + mu * p.x * p.y;
        p.x += p.y;
    }
    return c + p * vv( 4.0, 0.36, 0.54 );
}
/**  Lemniscate coordinates: bipolar coordinates of z^2 with the poles +-a^2: figures of eight, the poles in the ears.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param a   The first parameter. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tLemniscate( vec2 uv, vec2 c, float a, float t )
{
    vec2  z = ( uv - c ) * vv( 1.0, 2.4, 3.6 );
    vec2  w = cmul( z, z );
    float a2 = a * a * vv( 2.0, 0.7, 1.3 );
    vec2  q = cdiv( w - vec2( a2, 0.0 ), w + vec2( a2, 0.0 ) );
    return vec2( 0.5 * log( max( dot( q, q ), 1e-6 ) ) * vv( 3.0, 0.7, 1.1 ) + 0.05 * t,
                 atan( q.y, q.x ) / 3.14159265 * vv( 4.0, 1.5, 2.5 ) );
}
/**  Schwarz-Christoffel: the disc onto a regular hexagon, w = z * integral_0^1 (1 - (s z)^6)^(-1/3) ds; outside the
 * circle of radius 0.9 the plane is inverted into it (continuous on the circle).
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param scale  The scale. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tScHexagon( vec2 uv, vec2 c, float scale, float t )
{
    float nn = gVar < 0.0 ? 6.0 : 3.0 + vk( 1.0, 6.0 );
    vec2  z = rot2( 0.1 * sin( t * 0.2 ) + vv( 2.0, -0.3, 0.3 ) ) * ( uv - c ) * scale;
    float r = length( z );
    if ( r > 0.9 )
        z *= 0.81 / ( r * r );
    vec2 w = vec2( 0.0 );
    for ( int i = 0; i < 8; ++i )
    {
        float s = ( float( i ) + 0.5 ) / 8.0;
        vec2  q = z * s;
        float qr = length( q ), qa = atan( q.y, q.x );
        vec2  qn = pow( qr, nn ) * vec2( cos( nn * qa ), sin( nn * qa ) );
        vec2  d = vec2( 1.0, 0.0 ) - qn;
        float m = max( length( d ), 1e-3 ), ph = atan( d.y, d.x );
        w += pow( m, -2.0 / nn ) * vec2( cos( 2.0 * ph / nn ), -sin( 2.0 * ph / nn ) );
    }
    return c + cmul( z, w / 8.0 ) * vv( 3.0, 0.45, 0.65 );
}
/**  Rose fold: the polar mirror at r = R(theta) of a k-petal rose, petals folded into each other.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param k   The knob of the transform. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tRoseFold( vec2 uv, vec2 c, float k, float t )
{
    float kk = k + vk( 5.0, 4.0 );
    vec2  p = rot2( vv( 6.0, -0.5, 0.5 ) ) * ( uv - c ) * vv( 1.0, 2.4, 3.6 );
    float r = length( p ), sec = 6.2831853 / kk;
    float an = abs( mod( atan( p.y, p.x ) + 0.1 * t, sec ) - 0.5 * sec );
    float R = vv( 2.0, 0.2, 0.5 )
              + ( 1.0 - vv( 2.0, 0.2, 0.5 ) ) * pow( abs( cos( 0.5 * kk * an ) ), vv( 3.0, 0.5, 1.5 ) );
    float rr = R * abs( mod( r / R + 1.0, 2.0 ) - 1.0 );
    return c + rr * vec2( cos( an ), sin( an ) ) * vv( 4.0, 0.3, 0.5 );
}
/**  Epitrochoid unrolling: the point moves as the pen of a gear rolling in a ring: rho (e^{i th} - d e^{i (m+1) th}).
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param m   A parameter of the transform. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tEpitrochoid( vec2 uv, vec2 c, float m, float t )
{
    vec2  d = uv - c;
    float rho = length( d ), th = atan( d.y, d.x ) + 0.1 * t;
    float dd = vv( 1.0, 0.5, 1.0 ) + 0.15 * sin( t * 0.2 );
    float mm = m + vk( 2.0, 3.0 );
    return c + rho * ( cexpi( th ) - dd / ( mm + 1.0 ) * cexpi( ( mm + 1.0 ) * th ) ) * vv( 3.0, 0.9, 1.3 );
}
/**  Modular lambda function: lambda = (theta_2 / theta_3)^4 of the nome q = exp(i pi tau), three cusps 0, 1,
 * infinity.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param scale  The scale. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tLambda( vec2 uv, vec2 c, float scale, float t )
{
    vec2 tau = ( uv - c ) * scale + vec2( vv( 1.0, -0.3, 0.3 ) + 0.5 * sin( t * 0.1 ), 0.0 );
    tau.y = abs( tau.y ) + vv( 2.0, 0.1, 0.3 );
    vec2 q = exp( -3.14159265 * tau.y ) * cexpi( 3.14159265 * tau.x );
    vec2 q2 = cmul( q, q ), q4 = cmul( q2, q2 ), q9 = cmul( q4, cmul( q4, q ) );
    vec2 th3 = vec2( 1.0, 0.0 ) + 2.0 * ( q + q4 + q9 );
    vec2 qq = exp( -0.7853982 * tau.y ) * cexpi( 0.7853982 * tau.x );
    vec2 th2 = 2.0 * cmul( qq, vec2( 1.0, 0.0 ) + q2 + cmul( q4, q2 ) );
    vec2 r = cdiv( th2, th3 );
    vec2 l = cmul( cmul( r, r ), cmul( r, r ) );
    return c + l * vv( 3.0, 0.35, 0.65 ) / ( 1.0 + vv( 4.0, 0.2, 0.4 ) * length( l ) );
}
/**  Ford circles: the point is inverted in the circle that holds it (p/q, radius 1/(2 q^2)), mirror-periodic along
 * the axis.
 *
 * @param uv    The point to transform. (in)
 * @param c     The centre of the map. (in)
 * @param rank  A parameter of the transform. (in)
 * @param t     The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tFord( vec2 uv, vec2 c, float rank, float t )
{
    float ys = vv( 1.0, 0.65, 0.95 ), rs = vv( 2.0, 0.42, 0.58 );
    vec2  z = vec2( abs( fract( ( uv.x - c.x + 0.5 ) * 0.5 ) * 2.0 - 1.0 ),
                    abs( fract( ( uv.y - c.y + 0.5 ) * 0.5 ) * 2.0 - 1.0 ) * ys );
    z.x += vv( 3.0, 0.02, 0.08 ) * sin( t * 0.2 );
    for ( int round = 0; round < 2; ++round )
    {
        for ( int i = 0; i < 9; ++i )
        {
            float q = i < 2 ? 1.0 : ( i < 3 ? 2.0 : ( i < 5 ? 3.0 : ( i < 7 ? 4.0 : 5.0 ) ) );
            float p0 = i == 0
                           ? 0.0
                           : ( i == 1
                                   ? 1.0
                                   : ( i == 2
                                           ? 0.5
                                           : ( i == 3 ? 0.3333
                                                      : ( i == 4 ? 0.6667
                                                                 : ( i == 5 ? 0.25
                                                                            : ( i == 6 ? 0.75
                                                                                       : ( i == 7 ? 0.2
                                                                                                  : 0.4 ) ) ) ) ) ) );
            if ( float( i ) >= 3.0 + 2.0 * rank )
                break;
            float R = rs / ( q * q );
            vec2  ctr = vec2( p0, R ), d = z - ctr;
            float dd = dot( d, d );
            if ( dd < R * R )
                z = ctr + d * ( R * R / max( dd, 1e-5 ) );
        }
    }
    return vec2( z.x, z.y / ys );
}
/**  Square root with its branch cut: |sqrt(z)| in both coordinates, so the two sheets agree on the cut.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param scale  The scale. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tSqrtSheet( vec2 uv, vec2 c, float scale, float t )
{
    vec2  z = rot2( vv( 1.0, 0.1, 0.3 ) * t + vv( 4.0, -1.0, 1.0 ) ) * ( uv - c ) * scale;
    float r = length( z ), th = atan( z.y, z.x );
    float e = vv( 2.0, 0.34, 0.66 );
    vec2  w = pow( r, e ) * vec2( cos( e * th ), sin( e * th ) );
    return c + abs( w ) * vv( 3.0, 0.55, 0.85 );
}
/**  Gamma function's poles: the principal parts of Gamma at 0, -1, -2 ... (residues (-1)^k / k!), funnels in the
 * plane.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param shift  A parameter of the transform. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tGammaPoles( vec2 uv, vec2 c, float shift, float t )
{
    vec2  z = ( uv - c ) * vv( 1.0, 3.2, 4.8 ) + vec2( vv( 2.0, -2.1, -0.9 ) + shift + 0.4 * sin( t * 0.1 ), 0.0 );
    vec2  f = vec2( 0.0 );
    float res = 1.0;
    for ( int k = 0; k < 6; ++k )
    {
        vec2 d = z + vec2( float( k ), 0.0 );
        f += res * vec2( d.x, -d.y ) / max( dot( d, d ), 1e-3 );
        res *= -1.0 / float( k + 1 );
    }
    return c + f * vv( 3.0, 0.25, 0.45 ) / ( 1.0 + 0.3 * length( f ) );
}
/**  Spherical harmonic fault: the photo moves by Y * grad Y of a real harmonic of the sphere (nodal lines cut it into
 * fields).
 *
 * @param p  The point. (in)
 * @param m  A parameter of the transform. (in)
 *
 * @return
 *   The value.
 **/
float shY( vec3 p, int m )
{
    if ( m == 0 )
        return 3.0 * p.z * p.z - 1.0;
    if ( m == 1 )
        return 3.0 * p.x * p.z;
    if ( m == 2 )
        return p.x * p.x - p.y * p.y;
    if ( m == 3 )
        return p.z * ( 5.0 * p.z * p.z - 3.0 );
    if ( m == 4 )
        return p.x * ( 5.0 * p.z * p.z - 1.0 );
    return p.x * p.x * p.x - 3.0 * p.x * p.y * p.y;
}
/**  A transform of the flat chain labs.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param which  Which variant. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tHarmonicFault( vec2 uv, vec2 c, float which, float t )
{
    int m = int( min( which, 5.0 ) );
    m = int( mod( float( m ) + vk( 1.0, 6.0 ), 6.0 ) );
    vec2  z = rot2( vv( 4.0, -0.8, 0.8 ) ) * ( uv - c ) * vv( 2.0, 1.6, 2.4 );
    float e = 0.01;
    vec3  P0 = vec3( 2.0 * z, dot( z, z ) - 1.0 ) / ( dot( z, z ) + 1.0 );
    vec2  zx = z + vec2( e, 0.0 ), zy = z + vec2( 0.0, e );
    vec3  Px = vec3( 2.0 * zx, dot( zx, zx ) - 1.0 ) / ( dot( zx, zx ) + 1.0 ),
          py = vec3( 2.0 * zy, dot( zy, zy ) - 1.0 ) / ( dot( zy, zy ) + 1.0 );
    float y0 = shY( P0, m );
    vec2  g = vec2( shY( Px, m ) - y0, shY( py, m ) - y0 ) / e;
    return uv + vv( 3.0, 0.1, 0.14 ) * y0 * g * cos( t * 0.4 ) * 0.2;
}
/**  Stage B: folds and mirrors ----------------------------------------------------------------------------------
 * Heighway dragon fold: the dragon curve's turn by 45 degrees and scale sqrt 2, the fold turned right or left in
 * turn.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param iters  The number of iterations. (in)
 * @param turn   A parameter of the transform. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tDragonFold( vec2 uv, vec2 c, float iters, float turn )
{
    vec2  p = rot2( turn ) * ( uv - c ) * vv( 4.0, 1.7, 2.3 );
    float ang = vv( 1.0, 0.6, 0.97 ), off = vv( 2.0, 0.5, 0.9 ), s0 = vv( 3.0, 1.3, 1.53 );
    float sc = 1.0, sg = 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = rot2( ang * sg ) * p * s0;
        sc *= s0;
        p.x = abs( p.x ) - off;
        sg = -sg;
    }
    return c + p / sc * 1.2;
}
/**  Gosper fold: seven-fold flowsnake, scale sqrt 7 and the angle 19.1 degrees, the fold across the axis.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param iters  The number of iterations. (in)
 * @param turn   A parameter of the transform. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tGosperFold( vec2 uv, vec2 c, float iters, float turn )
{
    vec2  p = rot2( turn ) * ( uv - c ) * vv( 4.0, 1.7, 2.3 );
    float ang = vv( 1.0, 0.25, 0.42 ), off = vv( 2.0, 1.2, 2.0 ), s0 = vv( 3.0, 2.3, 2.9 );
    float sc = 1.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p.y = abs( p.y );
        p = rot2( ang ) * p * s0;
        sc *= s0;
        p.x -= off;
    }
    return c + p / sc * 1.3;
}
/**  Fibonacci-word mirror: mirror lines at the points of the Fibonacci quasi-lattice (gaps 1.618 and 1 in the order
 * of the word); the picture is the distance to the nearest mirror, so it never repeats.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param scale  The scale. (in)
 * @param ang    A parameter of the transform. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tFibonacciMirror( vec2 uv, vec2 c, float scale, float ang )
{
    vec2 p = rot2( ang ) * ( uv - c ) * scale;
    if ( vk( 3.0, 2.0 ) > 0.5 )
        p = p.yx;
    float x = p.x + 40.0;
    float k0 = floor( x / 1.382 );
    float best = 9.0;
    for ( int j = -1; j <= 2; ++j )
    {
        float k = max( k0 + float( j ), 0.0 );
        float y = k + 0.618034 * floor( ( k + 1.0 ) / 1.618034 );
        best = min( best, abs( x - y ) );
    }
    return c + vec2( best * vv( 2.0, 0.7, 1.1 ), p.y * vv( 1.0, 0.4, 0.8 ) );
}
/**  Thue-Morse mirror: the slope of a zigzag flips where the Thue-Morse sequence says, never periodic, never random.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param w   A parameter of the transform. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tThueMorseMirror( vec2 uv, vec2 c, float w, float t )
{
    vec2 p = ( uv - c ) * w + vec2( vv( 3.0, 0.15, 0.45 ) * sin( t * 0.1 ), 0.0 );
    if ( vk( 4.0, 2.0 ) > 0.5 )
        p = p.yx;
    float k = floor( p.x );
    float kk = mod( k, 4096.0 );
    int   n = int( kk ), bits = 0;
    for ( int i = 0; i < 12; ++i )
        bits += ( n >> i ) & 1;
    float sg = ( bits & 1 ) == 0 ? 1.0 : -1.0;
    float kodd = mod( kk, 2.0 );
    int   pb = 0, n1 = max( n - 1, 0 );
    for ( int i = 0; i < 12; ++i )
        pb += ( n1 >> i ) & 1;
    float S = kodd > 0.5 ? ( ( pb & 1 ) == 0 ? 1.0 : -1.0 ) : 0.0;
    float x = S + sg * ( p.x - k );
    return c + vec2( x * vv( 1.0, 0.3, 0.6 ), p.y * vv( 2.0, 0.3, 0.6 ) );
}
/**  Cantor mirror: the distance to the Cantor set along both axes (a devil's carpet of folds).
 *
 * @param x  The value. (in)
 *
 * @return
 *   The value.
 **/
float cantorDist( float x )
{
    x = abs( fract( x * 0.5 + 0.5 ) * 2.0 - 1.0 );
    float sc = 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( x < 0.3333333 )
        {
            x *= 3.0;
            sc /= 3.0;
        }
        else if ( x > 0.6666667 )
        {
            x = ( x - 0.6666667 ) * 3.0;
            sc /= 3.0;
        }
        else
            return min( x - 0.3333333, 0.6666667 - x ) * sc;
    }
    return 0.0;
}
/**  A transform of the flat chain labs.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param scale  The scale. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tCantorMirror( vec2 uv, vec2 c, float scale, float t )
{
    vec2 p = rot2( vv( 6.0, -0.6, 0.6 ) ) * ( uv - c ) * scale + vv( 5.0, 0.3, 0.7 );
    if ( vk( 3.0, 2.0 ) > 0.5 )
        p = p.yx;
    return c
           + vec2( cantorDist( p.x * vv( 7.0, 0.7, 1.3 ) + vv( 2.0, 0.02, 0.08 ) * sin( t * 0.2 ) ),
                   cantorDist( p.y * vv( 1.0, 0.6, 1.4 ) ) )
                 * vv( 4.0, 2.4, 3.6 );
}
/**  Tent-map fold: the triangle wave doubled again and again, binary mirrors at every scale.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param iters  The number of iterations. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tTentFold( vec2 uv, vec2 c, float iters, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 1.1, 1.7 ) + 0.5 + 0.03 * vec2( sin( t * 0.2 ), cos( t * 0.17 ) );
    float s1 = vv( 2.0, 0.2, 0.5 ), s2 = vv( 3.0, 0.1, 0.3 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = abs( fract( p * 0.5 + 0.5 ) * 2.0 - 1.0 );
        p = 1.0 - abs( 1.0 - 2.0 * p );
        p = vec2( p.x + s1 * p.y, p.y + s2 * p.x );
    }
    return c + p * vv( 4.0, 1.0, 1.4 ) - 0.3;
}
/**  Cat-map fold: the hyperbolic automorphism [[2,1],[1,1]] of the torus, each round folded by a mirror repeat.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param iters  The number of iterations. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tCatFold( vec2 uv, vec2 c, float iters, float t )
{
    vec2  p = ( uv - c ) * vv( 1.0, 0.9, 1.5 ) + 0.5;
    float mi = vk( 2.0, 5.0 );
    vec4 M = mi < 0.5
                 ? vec4( 2.0, 1.0, 1.0, 1.0 )
                 : ( mi < 1.5 ? vec4( 1.0, 1.0, 1.0, 2.0 )
                              : ( mi < 2.5 ? vec4( 3.0, 1.0, 2.0, 1.0 )
                                           : ( mi < 3.5 ? vec4( 2.0, 1.0, 3.0, 2.0 ) : vec4( 1.0, 2.0, 1.0, 1.0 ) ) ) );
    for ( int i = 0; i < 3; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = vec2( M.x * p.x + M.y * p.y, M.z * p.x + M.w * p.y ) + vv( 3.0, 0.02, 0.08 ) * sin( t * 0.2 );
        p = abs( fract( p * 0.5 + 0.5 ) * 2.0 - 1.0 );
    }
    return c + p - 0.5;
}
/**  Kaleidoscopic fold with a turn: abs, a shift, a turn that grows, a scale of 1.6: lace of a triangle's fold.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param iters  The number of iterations. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tKifsTriangle( vec2 uv, vec2 c, float iters, float t )
{
    vec2  p = ( uv - c ) * vv( 6.0, 1.7, 2.3 );
    float sc = 1.0, s0 = vv( 5.0, 1.4, 1.9 );
    vec2  off = vec2( vv( 1.0, 0.35, 0.65 ), vv( 2.0, 0.2, 0.4 ) );
    for ( int i = 0; i < 5; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p = abs( p );
        p -= off;
        p = rot2( vv( 3.0, 0.3, 0.7 ) + 0.15 * sin( t * 0.25 ) + vv( 4.0, 0.05, 0.2 ) * float( i ) ) * p;
        p *= s0;
        sc *= s0;
    }
    return c + p / sc * 1.4;
}
/**  Whitney cusp fold: (x, y) -> (x, y^3 + a x y): the plane folds along a cusp and the photo lies over itself.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param a   The first parameter. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tWhitneyCusp( vec2 uv, vec2 c, float a, float t )
{
    vec2 p = ( uv - c ) * vv( 1.0, 1.7, 2.7 );
    if ( vk( 4.0, 2.0 ) > 0.5 )
        p = p.yx;
    float aa = a * ( 1.0 + 0.3 * sin( t * 0.3 ) );
    return c + vec2( p.x, p.y * p.y * p.y * vv( 2.0, 0.3, 0.7 ) + aa * p.x * p.y ) * vv( 3.0, 0.4, 0.6 );
}
/**  Polar tent fold: the tent map in radius and angle at once, petals within petals.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param iters  The number of iterations. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tPolarTent( vec2 uv, vec2 c, float iters, float t )
{
    vec2  p = uv - c;
    float na = 1.0 + vk( 1.0, 4.0 );
    float r = length( p ) * vv( 2.0, 1.6, 2.4 ), a = ( atan( p.y, p.x ) / 3.14159265 * 0.5 + 0.5 ) * na + 0.02 * t;
    for ( int i = 0; i < 3; ++i )
    {
        if ( float( i ) >= iters )
            break;
        r = 1.0 - abs( 1.0 - 2.0 * abs( fract( r * 0.5 + 0.5 ) * 2.0 - 1.0 ) );
        a = 1.0 - abs( 1.0 - 2.0 * abs( fract( a * 0.5 + 0.5 ) * 2.0 - 1.0 ) );
    }
    float th = a * 6.2831853 / na;
    return c + r * vec2( cos( th ), sin( th ) ) * vv( 3.0, 0.4, 0.6 );
}
/**  Stage C: lenses ---------------------------------------------------------------------------------------------
 * Cylinder lens: stretched or squeezed in one direction only, the photo drawn into bands.
 *
 * @param uv   The point to transform. (in)
 * @param c    The centre of the map. (in)
 * @param k    The knob of the transform. (in)
 * @param ang  A parameter of the transform. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tCylinderLens( vec2 uv, vec2 c, float k, float ang )
{
    float a2 = ang + vv( 2.0, -1.5, 1.5 );
    vec2  d = rot2( a2 ) * ( uv - c );
    d.x *= vv( 1.0, 0.04, 0.7 ) + k;
    d.y *= 1.0 + vv( 3.0, -0.7, 0.7 ) * length( d );
    return c + rot2( -a2 ) * d;
}
/**  Axicon: a cone lens bends every ray by the same angle toward the axis: a ring caustic of radius k.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param k   The knob of the transform. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tAxicon( vec2 uv, vec2 c, float k, float t )
{
    vec2  d = uv - c;
    float r = sqrt( dot( d, d ) + 0.002 );
    float sw = vv( 2.0, -0.5, 0.5 );
    return uv
           - ( d + sw * vec2( -d.y, d.x ) ) / r * k
                 * ( 1.0 - vv( 1.0, 0.1, 0.3 ) + vv( 1.0, 0.1, 0.3 ) * sin( t * 0.3 ) );
}
/**  Fresnel step lens: concentric zones, each a slice of a lens: the picture slips back at every step (soft ramps).
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param zones  The number of zones. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tFresnelStep( vec2 uv, vec2 c, float zones, float t )
{
    vec2  d = uv - c;
    float f = fract( length( d ) * zones - vv( 3.0, 0.02, 0.08 ) * t );
    float e0 = vv( 1.0, 0.7, 0.95 );
    float saw = smoothstep( 0.0, e0, f ) * ( 1.0 - smoothstep( e0, 1.0, f ) );
    return c + d * ( 1.0 - vv( 2.0, 0.2, 0.4 ) * ( saw - 0.5 ) );
}
/**  Compound eye: a grid of lenslets, each showing the photo a little turned and flipped (displacement dies at the
 * cell edge).
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param cells  The number of cells. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tCompoundEye( vec2 uv, vec2 c, float cells, float t )
{
    float ra = vv( 3.0, -0.4, 0.4 );
    vec2  q = rot2( ra ) * ( uv - c ) * cells;
    vec2  f = fract( q + 0.5 ) - 0.5;
    vec2  e = abs( f ) * 2.0;
    float edge = 1.0 - max( e.x, e.y ) * max( e.x, e.y );
    float sg = ( mod( floor( q.x + 0.5 ) + floor( q.y + 0.5 ), 2.0 ) < 0.5 ) ? 1.0 : -1.0;
    vec2  fo = rot2( -ra ) * f;
    return uv - vv( 1.0, 1.2, 2.0 ) * sg * fo / cells * edge
           - vv( 2.0, 0.2, 0.6 ) * rot2( 0.3 * sin( t * 0.2 ) ) * fo / cells * edge;
}
/**  Luneburg lens: a ball of refractive index sqrt(2 - r^2) focuses parallel rays on the far rim.
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param R   The radius. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tLuneburg( vec2 uv, vec2 c, float R, float t )
{
    vec2  d = ( uv - c ) / R;
    float r2 = dot( d, d );
    float sp = vv( 1.0, 0.1, 0.3 );
    vec2  dir = vec2( cos( sp * t + vv( 3.0, -1.5, 1.5 ) ), sin( sp * t + vv( 3.0, -1.5, 1.5 ) ) );
    float s = ( 1.0 - sqrt( max( 1.0 - r2, 0.0 ) ) ) * smoothstep( 1.05, 0.85, sqrt( r2 ) );
    return uv + dir * s * R * vv( 2.0, 0.9, 1.5 );
}
/**  Maxwell fish eye: every point is imaged on another, the photo turned inside out in a disc (blended into the rim).
 *
 * @param uv  The point to transform. (in)
 * @param c   The centre of the map. (in)
 * @param R   The radius. (in)
 * @param t   The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tMaxwell( vec2 uv, vec2 c, float R, float t )
{
    vec2  cc = c + vec2( vv( 5.0, -0.15, 0.15 ), vv( 6.0, -0.15, 0.15 ) );
    float RR = R * vv( 7.0, 0.7, 1.35 );
    vec2  d = ( uv - cc ) / RR;
    float r2 = dot( d, d );
    vec2  inv = -d / max( r2, vv( 1.0, 0.03, 0.12 ) ) * vv( 2.0, 0.25, 0.75 ) + d * vv( 3.0, 0.25, 0.75 );
    float w = smoothstep( vv( 4.0, 0.9, 1.1 ), vv( 4.0, 0.9, 1.1 ) - 0.2, sqrt( r2 ) );
    return cc + mix( d, inv, w ) * RR;
}
/**  Veselago lens: negative refraction in a slab: inside it the image inverts and focuses twice.
 *
 * @param uv     The point to transform. (in)
 * @param c      The centre of the map. (in)
 * @param thick  The thickness. (in)
 * @param t      The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tVeselago( vec2 uv, vec2 c, float thick, float t )
{
    if ( vk( 5.0, 2.0 ) > 0.5 )
    {
        uv = uv.yx;
        c = c.yx;
    }
    float th = thick * vv( 3.0, 0.6, 1.5 );
    float y0 = c.y + vv( 1.0, -0.2, 0.2 ) * sin( t * 0.2 ) + vv( 4.0, -0.25, 0.25 );
    float tilt = vv( 2.0, -0.4, 0.4 );
    float s = uv.y - y0 + tilt * ( uv.x - c.x );
    float a = abs( s );
    float inside = 1.0 - smoothstep( th * 0.9, th, a );
    float s2 = s * ( 2.0 * a / th - 1.0 );
    vec2  r = vec2( uv.x, y0 + mix( s, s2, inside ) - tilt * ( uv.x - c.x ) );
    return vk( 5.0, 2.0 ) > 0.5 ? r.yx : r;
}
/**  Inferior mirage: the sky mirrored into the ground along a hot horizon, with a shimmer in the seam.
 *
 * @param uv   The point to transform. (in)
 * @param c    The centre of the map. (in)
 * @param amp  The amplitude. (in)
 * @param t    The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tMirage( vec2 uv, vec2 c, float amp, float t )
{
    float h = c.y + vv( 3.0, -0.22, 0.22 ) + vv( 4.0, -0.25, 0.25 ) * ( uv.x - c.x );
    float d = uv.y - h;
    float wd = vv( 2.0, 0.002, 0.008 );
    float shimmer = exp( -d * d / wd ) * amp * 0.02 * vv( 6.0, 0.5, 1.8 )
                    * sin( vv( 1.0, 30.0, 90.0 ) * uv.x + 3.0 * t + 20.0 * d );
    return vec2( uv.x + shimmer + 0.01 * amp * sin( 25.0 * d + t ) * exp( -d * d / 0.02 ),
                 h + abs( d ) * vv( 5.0, 0.6, 1.4 ) );
}
/**  Stage D: flows and waves ------------------------------------------------------------------------------------
 * Langmuir cells: counter-rotating roll pairs along the wind, drift lines gather in the convergence zones.
 *
 * @param uv        The point to transform. (in)
 * @param cells     The number of cells. (in)
 * @param strength  The strength. (in)
 * @param t         The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tLangmuir( vec2 uv, float cells, float strength, float t )
{
    if ( vk( 4.0, 2.0 ) > 0.5 )
        uv = uv.yx;
    float k = 6.2831853 * cells;
    float ph = k * uv.x + 0.3 * t;
    vec2  r = uv + strength * vv( 1.0, 0.02, 0.04 ) * vec2( sin( ph ), 0.0 )
              + strength * vv( 2.0, 0.03, 0.07 )
                    * vec2( 0.0, cos( ph ) * sin( vv( 3.0, 0.4, 1.0 ) * uv.y * k * 0.3 + t * 0.2 ) );
    return vk( 4.0, 2.0 ) > 0.5 ? r.yx : r;
}
/**  Ekman spiral: the current turns with depth and thins: layers of the photo, each at another angle.
 *
 * @param uv        The point to transform. (in)
 * @param rate      The rate. (in)
 * @param strength  The strength. (in)
 * @param t         The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tEkman( vec2 uv, float rate, float strength, float t )
{
    float depth = uv.y * vv( 1.0, 2.2, 3.8 );
    float a = rate * depth + 0.2 * t;
    return uv
           + strength * 0.05 * exp( -vv( 2.0, 0.3, 0.7 ) * depth ) * vec2( cos( a ), sin( a ) ) * vv( 3.0, 2.2, 3.8 );
}
/**  Capillary ring waves: short ripples round many sources, crossing into lattices.
 *
 * @param uv        The point to transform. (in)
 * @param n         The count. (in)
 * @param strength  The strength. (in)
 * @param t         The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tCapillary( vec2 uv, float n, float strength, float t )
{
    vec2  d = vec2( 0.0 );
    float off = vk( 3.0, 100.0 );
    float n2 = min( n + vk( 5.0, 3.0 ), 6.0 );
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= n2 )
            break;
        vec2  s = vec2( hash11( float( i ) * 3.1 + 1.0 + off ), hash11( float( i ) * 5.7 + 2.0 + off ) );
        vec2  e = uv - s;
        float r = length( e );
        d += e / max( r, 1e-3 ) * sin( vv( 1.0, 40.0, 100.0 ) * r - 3.0 * t + float( i ) )
             / ( 1.0 + vv( 2.0, 4.0, 12.0 ) * r );
    }
    return uv + strength * 0.04 * vv( 4.0, 0.6, 1.6 ) * d;
}
/**  KdV soliton train: sech^2 humps of different height that pass through each other; the photo rides them.
 *
 * @param uv        The point to transform. (in)
 * @param strength  The strength. (in)
 * @param t         The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tSolitons( vec2 uv, float strength, float t )
{
    float h = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        float sp = vv( 1.0, 0.4, 0.8 ) + vv( 2.0, 0.35, 0.65 ) * float( i );
        float x0 = fract( 0.05 * t * sp + 0.27 * float( i ) + vv( 5.0, -0.2, 0.2 ) ) * 2.0 - 0.5;
        float u = ( uv.x - x0 ) * ( vv( 3.0, 2.0, 4.0 ) + 2.0 * sp );
        float sh = 1.0 / cosh( u );
        h += sp * sh * sh;
    }
    return uv + vec2( 0.0, strength * vv( 4.0, 0.1, 0.22 ) * h );
}
/**  Airy wave packet: displacement along a curve that accelerates like a parabola, with side lobes behind it.
 *
 * @param x  The value. (in)
 *
 * @return
 *   The value.
 **/
float airyApprox( float x )
{
    if ( x > 1.0 )
        return exp( -0.6667 * x * sqrt( x ) ) / ( 3.5449 * sqrt( sqrt( x ) ) );
    if ( x < -1.0 )
    {
        float a = -x;
        return sin( 0.6667 * a * sqrt( a ) + 0.7853982 ) / ( 1.7725 * sqrt( sqrt( a ) ) );
    }
    return 0.3550 - 0.2588 * x + 0.0592 * x * x * x;
}
/**  A transform of the flat chain labs.
 *
 * @param uv        The point to transform. (in)
 * @param c         The centre of the map. (in)
 * @param strength  The strength. (in)
 * @param t         The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tAiryPacket( vec2 uv, vec2 c, float strength, float t )
{
    bool  sw = vk( 5.0, 2.0 ) > 0.5;
    vec2  u2 = sw ? uv.yx : uv, c2 = sw ? c.yx : c;
    float x = ( u2.x - c2.x ) * vv( 1.0, 4.0, 8.0 ) - vv( 4.0, 0.2, 0.6 ) * t;
    float a = airyApprox( x * vv( 2.0, 0.6, 1.0 ) );
    vec2  r = u2 + vec2( 0.0, strength * 0.25 * vv( 6.0, 0.6, 1.6 ) * a )
              + vec2( vv( 3.0, 0.02, 0.1 ) * strength * a * a, 0.0 );
    return sw ? r.yx : r;
}
/**  Kida vortex: an elliptical patch of constant vorticity, turning as a whole, its rim wavy.
 *
 * @param uv   The point to transform. (in)
 * @param c    The centre of the map. (in)
 * @param ell  A parameter of the transform. (in)
 * @param t    The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tKida( vec2 uv, vec2 c, float ell, float t )
{
    float sp = vv( 1.0, 0.05, 0.15 );
    vec2  d = rot2( sp * t ) * ( uv - c );
    float ph = atan( d.y, d.x );
    float rho = length( vec2( d.x / ell, d.y * ell ) ) * 3.0
                * ( 1.0 + vv( 3.0, 0.06, 0.18 ) * sin( ( 3.0 + vk( 2.0, 3.0 ) ) * ph + 0.6 * t ) );
    float th = vv( 4.0, 1.2, 2.4 ) * ( rho < 1.0 ? 1.0 : 1.0 / ( rho * rho ) );
    return c + rot2( -sp * t ) * ( rot2( th * sin( 0.4 * t + 1.0 ) ) * d );
}
/**  Lamb-Oseen vortex row: soft vortices of alternating sense in a row (Gamma / 2 pi r^2 (1 - exp(-r^2 / rc^2))).
 *
 * @param uv   The point to transform. (in)
 * @param c    The centre of the map. (in)
 * @param gap  A parameter of the transform. (in)
 * @param t    The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tLambOseenRow( vec2 uv, vec2 c, float gap, float t )
{
    vec2 cm = vk( 4.0, 2.0 ) > 0.5 ? c.yx : c;
    if ( vk( 4.0, 2.0 ) > 0.5 )
        uv = uv.yx;
    float gp = gap * vv( 5.0, 0.7, 1.4 );
    float row = cm.y + vv( 3.0, -0.2, 0.2 );
    for ( int i = -2; i <= 2; ++i )
    {
        float xi = cm.x + ( float( i ) + fract( 0.05 * t ) ) * gp;
        vec2  d = uv - vec2( xi, row );
        float r2 = dot( d, d );
        float sg = mod( float( i ) + floor( 0.05 * t ), 2.0 ) < 0.5 ? 1.0 : -1.0;
        uv = vec2( xi, row )
             + rot2( sg * vv( 2.0, 1.6, 4.2 ) * ( 1.0 - exp( -r2 / vv( 1.0, 0.01, 0.04 ) ) ) / ( 1.0 + 40.0 * r2 )
                     * ( 0.5 + 0.5 * sin( t * 0.3 + float( i ) ) ) )
                   * d;
    }
    return vk( 4.0, 2.0 ) > 0.5 ? uv.yx : uv;
}
/**  Faraday standing waves: a vibrating surface's square or hexagonal standing wave pattern.
 *
 * @param uv        The point to transform. (in)
 * @param hex       A parameter of the transform. (in)
 * @param strength  The strength. (in)
 * @param t         The scene's clock. (in)
 *
 * @return
 *   The transformed point.
 **/
vec2 tFaraday( vec2 uv, float hex, float strength, float t )
{
    vec2  g = vec2( 0.0 );
    float amp = cos( t * vv( 2.0, 0.4, 1.2 ) );
    int   n = hex < 0.5 ? 2 : 3;
    if ( vk( 4.0, 3.0 ) > 1.5 )
        n = 3;
    mat2 R = rot2( vv( 3.0, -0.8, 0.8 ) );
    for ( int j = 0; j < 3; ++j )
    {
        if ( j >= n )
            break;
        vec2 e = R
                 * ( hex < 0.5 && n == 2 ? ( j == 0 ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) )
                                         : cexpi( 1.0471976 * float( j ) ) );
        g -= e * sin( vv( 1.0, 12.0, 40.0 ) * dot( e, uv ) );
    }
    return uv + strength * 0.02 * vv( 5.0, 1.0, 3.2 ) * amp * g;
}
// ---- idea round 4 ----
/**  Farris frieze: a power series in w = exp(i z) -- periodic along the band, fading across it; the band folded
 * (mirrored) so friezes stack endlessly.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param period  Period of the frieze along the band. (in)
 * @param t       Phase of the terms. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tFrieze( vec2 uv, vec2 c, float period, float t )
{
    vec2 z = ( uv - c ) * vec2( 6.2831853 / period, 3.0 );
    z.y = abs( fract( z.y / 3.0 * 0.5 + 0.25 ) * 2.0 - 1.0 ) * 1.5; // mirrored band, 0..1.5
    vec2 w = exp( -z.y ) * cexpi( z.x );
    vec2 w2 = cmul( w, w ), w3 = cmul( w2, w );
    vec2 f = cmul( cexpi( t * 0.5 ), w ) + cmul( cexpi( -t * 0.7 + 1.0 ), w2 ) * 0.7
             + cmul( cexpi( t * 0.3 + 2.0 ), w3 ) * 0.5;
    return c + f * 0.4;
}
/**  Jacobi sn/cn wallpaper: cn itself (m = 1/2) as a doubly periodic picture, its value turned with time (the colours
 * travel round every cell).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param scale  Scale of the lattice. (in)
 * @param t      Turn phase of the values. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tEllipticWall( vec2 uv, vec2 c, float scale, float t )
{
    vec2 z = ( uv - c ) * scale * 1.8540747;
    vec2 N, D;
    cnTheta( z * 0.8472131, N, D );
    vec2 zeta = cdiv( N, D );
    return c + cmul( zeta, cexpi( t * 0.3 ) ) * 0.3;
}
/**  The hyperbolic plane in the upper half-plane: z = (w - i)/(w + i) to the disk; the lower half is the mirror
 * image; a horizontal shift is an exact hyperbolic (parabolic) motion -- the tiling crawls along the horizon line.
 *
 * @param uv      The coordinate. (in)
 * @param c       Centre of the transform. (in)
 * @param p       Sides of each polygon of the {p,q} tiling. (in)
 * @param q       Polygons meeting at each vertex. (in)
 * @param scale   Scale of the half-plane. (in)
 * @param travel  Horizontal shift (an exact parabolic motion). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tHalfPlane( vec2 uv, vec2 c, float p, float q, float scale, float travel )
{
    vec2 w = ( uv - c ) * scale;
    w.y = abs( w.y ) + 0.04;
    w.x += travel;
    vec2 z = cdiv( w - vec2( 0.0, 1.0 ), w + vec2( 0.0, 1.0 ) );
    return c + poincareFold( z, p, q ) * 0.9;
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
/**  Koch fold: the snowflake's mirrors and a scale of 3, repeated.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param iters  Number of iterations. (in)
 * @param turn   Turn of the coordinate before folding (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tKoch( vec2 uv, vec2 c, float iters, float turn )
{
    vec2       p = rot2( turn ) * ( uv - c ) * 2.0;
    const vec2 n = vec2( -0.5, 0.8660254 );
    float      sc = 1.0;
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= iters )
            break;
        p.x = abs( p.x );
        p.x -= 0.5;
        p -= 2.0 * min( 0.0, dot( p, n ) ) * n;
        p *= 3.0;
        sc *= 3.0;
        p.x -= 1.5;
    }
    return c + p / sc * 1.4;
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
// ---- idea round 3 ----
/**  Blaschke product: z * prod (z - a)/(1 - conj(a) z) -- the unit disk wrapped onto itself several times around
 * zeros that wander; conformal, continuous (its poles lie outside the disk and only fold far picture in).
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Number of zeros (how often the disc is wrapped). (in)
 * @param t   Phase of the zeros' wander. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tBlaschke( vec2 uv, vec2 c, float n, float t )
{
    vec2 z = ( uv - c ) * 2.2, B = z;
    for ( int k = 0; k < 4; ++k )
    {
        if ( float( k ) >= n )
            break;
        float fk = float( k );
        vec2  a = 0.55 * vec2( cos( t * ( 0.3 + 0.07 * fk ) + fk * 2.1 ), sin( t * ( 0.23 + 0.05 * fk ) + fk * 1.3 ) );
        B = cmul( B, cdiv( z - a, vec2( 1.0, 0.0 ) - cmul( vec2( a.x, -a.y ), z ) ) );
    }
    return c + B * 0.9; // spot check: 0.45 read too small a patch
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
/**  Newton's method for z^3 = w, a few steps: the picture folded along the fractal borders of the three basins (a
 * rational map: continuous off its poles).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase (integrated time). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tNewton( vec2 uv, vec2 c, float steps, float t )
{
    vec2 z = ( uv - c ) * 2.4, w = cexpi( t * 0.3 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        vec2 z2 = cmul( z, z );
        z -= cdiv( cmul( z2, z ) - w, 3.0 * z2 );
    }
    // far out the plane folds back over a sphere: past a pole the point used to race over the photo
    z /= 1.0 + dot( z, z ) / 16.0;
    return c + z * 0.4;
}
/**  Newton's method for z^n = w (n = 3..5): n basins, fractal borders.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param n      Power n of z^n = w (3..5): the number of basins. (in)
 * @param t      Phase (integrated time). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tNewtonN( vec2 uv, vec2 c, float steps, float n, float t )
{
    vec2 z = ( uv - c ) * 2.4, w = cexpi( t * 0.3 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        vec2 zn1 = vec2( 1.0, 0.0 );
        for ( int k = 0; k < 4; ++k )
        {
            if ( float( k ) >= n - 1.0 )
                break;
            zn1 = cmul( zn1, z );
        }
        z -= cdiv( cmul( zn1, z ) - w, n * zn1 );
    }
    // far out the plane folds back over a sphere: past a pole the point used to race over the photo
    z /= 1.0 + dot( z, z ) / 16.0;
    return c + z * 0.4;
}
/**  Julia map: z -> z^2 + k a few times, k wandering near the Mandelbrot border.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param steps  Number of iterations. (in)
 * @param t      Phase of the wander of k near the Mandelbrot border. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tJulia( vec2 uv, vec2 c, float steps, float t )
{
    vec2 z = ( uv - c ) * 2.4;
    vec2 k = 0.7885 * cexpi( t * 0.15 + 0.4 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= steps )
            break;
        z = cmul( z, z ) + k;
    }
    return c + z * 0.35;
}
/**  The polyhedral fold (Knighty) on the Riemann sphere: the plane lifted onto the turning sphere, folded by the
 * tetrahedral/octahedral/icosahedral mirrors, projected back -- a spherical kaleidoscope with 12..120 copies.
 *
 * @param p  The point on the sphere. (in)
 * @param n  Symmetry: 3 tetrahedral, 4 octahedral, 5 icosahedral. (in)
 *
 * @return
 *   The point folded into the fundamental triangle.
 **/
vec3 polyFold( vec3 p, float n )
{
    float cospin = cos( 3.14159265 / n ), scospin = sqrt( max( 0.75 - cospin * cospin, 1e-4 ) );
    vec3  nc = vec3( -0.5, -cospin, scospin );
    for ( int i = 0; i < 5; ++i )
    {
        if ( float( i ) >= n )
            break;
        p.xy = abs( p.xy );
        p -= 2.0 * min( 0.0, dot( p, nc ) ) * nc;
    }
    return p;
}
/**  The plane as a sphere, folded by a spherical kaleidoscope.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Mirrors of the spherical kaleidoscope. (in)
 * @param a1  Turn of the sphere about x (radians). (in)
 * @param a2  Turn of the sphere about z (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSphereKaleido( vec2 uv, vec2 c, float n, float a1, float a2 )
{
    vec2  z = ( uv - c ) * 2.5;
    float s = dot( z, z );
    vec3  P = vec3( 2.0 * z, s - 1.0 ) / ( s + 1.0 );
    P.yz = rot2( a1 ) * P.yz;
    P.xz = rot2( a2 ) * P.xz;
    P = polyFold( P, n );
    return c + P.xy / max( 1.0 - P.z, 1e-3 ) * 1.2;
}
/**  Quasicrystal (de Bruijn): n plane waves in n directions -- a pattern with n-fold symmetry that never repeats;
 * phases drift, the pattern breathes.
 *
 * @param uv  The coordinate. (in)
 * @param c   Centre of the transform. (in)
 * @param n   Number of plane-wave directions (the symmetry order). (in)
 * @param k   Spatial frequency of the waves. (in)
 * @param t   Phase (integrated time). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tQuasi( vec2 uv, vec2 c, float n, float k, float t )
{
    vec2 x = ( uv - c ) * k, f = vec2( 0.0 );
    for ( int j = 0; j < 7; ++j )
    {
        if ( float( j ) >= n )
            break;
        float a = 3.14159265 * float( j ) / n;
        f += cexpi( dot( x, vec2( cos( a ), sin( a ) ) ) * 6.2831853 + t * ( 0.5 + 0.13 * float( j ) ) );
    }
    return c + f / n * 0.6;
}
/**  Sierpinski fold: the three mirrors of a triangle, then scale 2 -- a continuous iterated function system (every
 * step a reflection or a scale).
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param iters  Number of iterations. (in)
 * @param turn   Turn of the coordinate before folding (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSierpinski( vec2 uv, vec2 c, float iters, float turn )
{
    vec2 q = ( uv - c ) * 2.0;
    vec2 n1 = vec2( -0.8660254, 0.5 ), n2 = vec2( 0.8660254, 0.5 );
    for ( int i = 0; i < 4; ++i )
    {
        if ( float( i ) >= iters )
            break;
        q.x = abs( q.x );
        q -= 2.0 * min( 0.0, dot( q, n1 ) ) * n1;
        q -= 2.0 * min( 0.0, dot( q, n2 ) ) * n2;
        q = rot2( turn ) * q;
        q = q * 2.0 - vec2( 0.0, 1.0 );
    }
    return c + q * 0.12;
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
/**  Vortex street: four point vortices of alternating spin drifting past; each turns the picture near it by a bounded
 * angle (a smooth, divergence-free flow).
 *
 * @param uv        The coordinate. (in)
 * @param strength  Spin of each vortex. (in)
 * @param t         Drift phase of the vortices. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tVortexStreet( vec2 uv, float strength, float t )
{
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        vec2  pk = vec2( 0.5 + 0.45 * sin( t * 0.21 + fk * 1.57 ),
                         0.5 + ( mod( fk, 2.0 ) - 0.5 ) * 0.35 + 0.1 * sin( t * 0.3 + fk ) );
        vec2  d = uv - pk;
        float g = strength * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * exp( -dot( d, d ) / 0.03 );
        uv = pk + rot2( g ) * d;
    }
    return uv;
}
/**  Curl flow: displaced along the curl of a noise field -- divergence-free, so the picture swirls like a fluid
 * without bunching up.
 *
 * @param uv        The coordinate. (in)
 * @param strength  Strength of the displacement. (in)
 * @param t         Flow phase of the noise field. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tCurl( vec2 uv, float strength, float t )
{
    const float e = 0.01;
    vec2        q = uv * 3.0 + vec2( 0.3 * t, -0.2 * t );
    float       a = fbm3( q + vec2( 0.0, e ) ), b = fbm3( q - vec2( 0.0, e ) );
    float       c1 = fbm3( q + vec2( e, 0.0 ) ), d1 = fbm3( q - vec2( e, 0.0 ) );
    return uv + strength * vec2( a - b, -( c1 - d1 ) ) / ( 2.0 * e ) * 0.02;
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
/**  A loop count the compiler cannot see through (it depends on a uniform), so the loop is NOT unrolled and its body
 * -- a whole chain -- is inlined once.
 *
 * @param n  The count. (in)
 *
 * @return
 *   n (plus a uniform-dependent 0).
 **/
int loopN( int n )
{
    return n + int( min( interpolation, 0.0 ) );
}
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
// @chainclasses chainAP none|Farris frieze|spherical harmonic fault|burning ship|Chirikov map|gingerbreadman map|cubic Julia|Weierstrass p|Jacobi sn/dn wallpaper|wandering poles|gamma function poles|Zaslavsky web|Bogdanov map|Henon map|Lozi map|Tinkerbell map|Ikeda map|Hopalong map|circle inversion|Farris wallpaper|kaleidoscope|complex sine|square root sheet|tan lattice|Mandelbrot map|Jacobi cn wallpaper|Ford circle inversion|Gumowski-Mira|bipolar Droste|Phoenix Julia|breathing sphere|Klein invariants|modular lambda function|polar unwrap|rose fold|Blaschke product|hyperbolic Droste|quasicrystal|Schwarz-Christoffel hexagon|Chebyshev fold|hyperbolic band|hyperbolic half-plane|Newton map|magnet map|complex exponential|Julia map|Moebius stream|sunflower spirals|cardioid coordinates|zeta partial sum|Cassini ovals|lemniscate coordinates|Peirce quincuncial sphere|rotating Mercator|hyperbolic spiral|Escher spiral Droste|loxodromic stream|Archimedean spiral|epitrochoid unrolling|hyperbolic Moebius flow|elliptic coordinates|theta wave|parabolic stream|little planet|Droste zoom|parabolic coordinates|rotating Riemann sphere|log-polar spiral|sphere kaleidoscope|tunnel|bipolar stream|hyperbolic Poincare tiling
// @chainclasses chainBP none|mirror line|tent map fold|origami folds|curved kaleidoscope|Whitney cusp fold|p4m lattice|p6m lattice|Sierpinski fold|Cantor mirror|Pythagoras-tree fold|Fibonacci-word mirror|Pappus chain|Steiner kaleidoscope|Vicsek fold|Thue-Morse mirror|Levy C fold|Heighway dragon fold|kaleidoscope|Ammann-Beenker mirror|Penrose mirror|12-fold quasicrystal mirror|spiral kaleidoscope|polar tent fold|Schottky mirror|modular group mirror|Koch fold|Gosper flake fold|iterated fold|cat map fold|Apollonian inversion fold|KIFS triangle fold|p3m1 triangle mirror
// @chainclasses chainCP none|lens|Veselago lens|cylinder lens|zone lens|axicon|Fresnel step lens|Farris rosette|compound eye lens|fisheye|Luneburg lens|Maxwell fish eye|gravitational lens|binary lens|Lorentz boost|lower mirage|blossom|inversion|Joukowski map|kaleidoscope|log vortex|Cayley transform|mirrored power|complex square|spiral|tunnel
// @chainclasses chainDP none|turning|Langmuir cells|bend|Ekman spiral|convection cells|cylinder flow|curl flow|dipole field|twirl|Kelvin-Helmholtz rolls|Lamb-Oseen vortex row|vortex pair|Kida vortex|Taylor-Green vortices|domain warp|wave interference|Faraday standing waves|KdV soliton train|double gyre|ripple|capillary ring waves|Gerstner waves|Airy wave packet|vortex street|Karman street|gravitational wave|shear wave
// @chainclasses styleP photo
// @chainclasses orderP A → B → C → D|A → B → D → C|A → C → B → D|A → C → D → B|A → D → B → C|A → D → C → B|B → A → C → D|B → A → D → C|B → C → A → D|B → C → D → A|B → D → A → C|B → D → C → A|C → A → B → D|C → A → D → B|C → B → A → D|C → B → D → A|C → D → A → B|C → D → B → A|D → A → B → C|D → A → C → B|D → B → A → C|D → B → C → A|D → C → A → B|D → C → B → A
// @chainclasses pieceP none|collage|sliding strips|patchwork|brick courses|turning wheels|triangles|turning rings|broken pane|woven bands|round windows|sliding puzzle|paper cut|stepped corners|sunflower cells|jigsaw|uneven panes|lamellae|shingles|floating sheets|folding screen|stacked blocks|corridor|ring of screens|floor and sky|turning drums|marbles|turning flaps|facets|fan of cards|tumbling boxes|copies in copies|turned lattice|spiral cells|frames in frames|rosette tiles|windmills|Pythagoras tiles|two-pole cells|golden squares|flight over the photo|brush strokes|waving cloth|folded map|squeezed glass|swaying|eddies|parts of the motif, turned|parts of the motif, turning half round one by one|parts of the motif, floating at their depth|the motif stays, its surroundings change
// @chainord chainAP 11|26|71|37|51|61|57|45|30|32|70|55|62|49|59|58|50|60|8|14|0|7|69|21|36|27|68|54|33|38|42|53|67|5|65|18|56|25|64|48|15|28|22|46|6|23|3|41|40|35|52|63|17|44|34|16|13|29|66|31|20|47|19|43|4|39|12|1|24|2|10|9
// @chainord chainBP 0|5|28|20|10|31|3|2|7|27|12|25|19|21|13|26|11|23|1|14|8|15|22|32|17|16|9|24|4|29|6|30|18
// @chainord chainCP 0|5|24|18|17|19|20|9|21|12|22|23|13|14|15|25|8|3|7|6|16|11|10|4|1|2
// @chainord chainDP 0|5|20|8|21|18|10|7|11|1|14|26|12|25|17|4|13|27|23|16|3|22|19|24|6|9|15|2
// @chainturn chainAP 31|33|47|50|54|56|57|59|63|67|69|70
// @chainturn chainCP 24|25
// @chainmirror chainAP 51
// @chainnear chainAP 3|6|9|10|12|13|18|21|23|24|28|29|32|35|38|39|40|43|44|45|46|49|51|53|55|61|62|64|66|70|71
// @chainnear chainBP 13
// @chainnear chainCP 4|7|17|21|23
// @chainord pieceP 0|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50
// @chaingroups pieceP 18|12|9|7|4
// @chainopening chainAP 28|36|54|55|56|59|62|64|67|69|70
// @chainopening chainBP
// @chainopening chainCP 24|25
// @chainopening chainDP
// @chainplain chainAP 5|6|7|8|12|13|14|15|16|31|61
// @chainplain chainBP 10|17|26|27|29
// @chainss chainAP 4|40|47|49|57|61|68
// @chainss chainBP 25|30
/** @{ */
float gT, gSpread, gRot, gMw; ///< gT: The chain's (or scene's) time this frame; gSpread: The spectral spread this
                              ///< frame, 0..1; gRot: The rotation phase this frame; gMw: The chain's morph position
                              ///< this frame (integrated).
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
        return 26;
    if ( i == 2 )
        return 71;
    if ( i == 3 )
        return 37;
    if ( i == 4 )
        return 51;
    if ( i == 5 )
        return 61;
    if ( i == 6 )
        return 57;
    if ( i == 7 )
        return 45;
    if ( i == 8 )
        return 30;
    if ( i == 9 )
        return 32;
    if ( i == 10 )
        return 70;
    if ( i == 11 )
        return 55;
    if ( i == 12 )
        return 62;
    if ( i == 13 )
        return 49;
    if ( i == 14 )
        return 59;
    if ( i == 15 )
        return 58;
    if ( i == 16 )
        return 50;
    if ( i == 17 )
        return 60;
    if ( i == 18 )
        return 8;
    if ( i == 19 )
        return 14;
    if ( i == 20 )
        return 0;
    if ( i == 21 )
        return 7;
    if ( i == 22 )
        return 69;
    if ( i == 23 )
        return 21;
    if ( i == 24 )
        return 36;
    if ( i == 25 )
        return 27;
    if ( i == 26 )
        return 68;
    if ( i == 27 )
        return 54;
    if ( i == 28 )
        return 33;
    if ( i == 29 )
        return 38;
    if ( i == 30 )
        return 42;
    if ( i == 31 )
        return 53;
    if ( i == 32 )
        return 67;
    if ( i == 33 )
        return 5;
    if ( i == 34 )
        return 65;
    if ( i == 35 )
        return 18;
    if ( i == 36 )
        return 56;
    if ( i == 37 )
        return 25;
    if ( i == 38 )
        return 64;
    if ( i == 39 )
        return 48;
    if ( i == 40 )
        return 15;
    if ( i == 41 )
        return 28;
    if ( i == 42 )
        return 22;
    if ( i == 43 )
        return 46;
    if ( i == 44 )
        return 6;
    if ( i == 45 )
        return 23;
    if ( i == 46 )
        return 3;
    if ( i == 47 )
        return 41;
    if ( i == 48 )
        return 40;
    if ( i == 49 )
        return 35;
    if ( i == 50 )
        return 52;
    if ( i == 51 )
        return 63;
    if ( i == 52 )
        return 17;
    if ( i == 53 )
        return 44;
    if ( i == 54 )
        return 34;
    if ( i == 55 )
        return 16;
    if ( i == 56 )
        return 13;
    if ( i == 57 )
        return 29;
    if ( i == 58 )
        return 66;
    if ( i == 59 )
        return 31;
    if ( i == 60 )
        return 20;
    if ( i == 61 )
        return 47;
    if ( i == 62 )
        return 19;
    if ( i == 63 )
        return 43;
    if ( i == 64 )
        return 4;
    if ( i == 65 )
        return 39;
    if ( i == 66 )
        return 12;
    if ( i == 67 )
        return 1;
    if ( i == 68 )
        return 24;
    if ( i == 69 )
        return 2;
    if ( i == 70 )
        return 10;
    return 9;
} // energy order, 72 classes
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
        return 28;
    if ( i == 3 )
        return 20;
    if ( i == 4 )
        return 10;
    if ( i == 5 )
        return 31;
    if ( i == 6 )
        return 3;
    if ( i == 7 )
        return 2;
    if ( i == 8 )
        return 7;
    if ( i == 9 )
        return 27;
    if ( i == 10 )
        return 12;
    if ( i == 11 )
        return 25;
    if ( i == 12 )
        return 19;
    if ( i == 13 )
        return 21;
    if ( i == 14 )
        return 13;
    if ( i == 15 )
        return 26;
    if ( i == 16 )
        return 11;
    if ( i == 17 )
        return 23;
    if ( i == 18 )
        return 1;
    if ( i == 19 )
        return 14;
    if ( i == 20 )
        return 8;
    if ( i == 21 )
        return 15;
    if ( i == 22 )
        return 22;
    if ( i == 23 )
        return 32;
    if ( i == 24 )
        return 17;
    if ( i == 25 )
        return 16;
    if ( i == 26 )
        return 9;
    if ( i == 27 )
        return 24;
    if ( i == 28 )
        return 4;
    if ( i == 29 )
        return 29;
    if ( i == 30 )
        return 6;
    if ( i == 31 )
        return 30;
    return 18;
} // energy order, 33 classes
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
        return 24;
    if ( i == 3 )
        return 18;
    if ( i == 4 )
        return 17;
    if ( i == 5 )
        return 19;
    if ( i == 6 )
        return 20;
    if ( i == 7 )
        return 9;
    if ( i == 8 )
        return 21;
    if ( i == 9 )
        return 12;
    if ( i == 10 )
        return 22;
    if ( i == 11 )
        return 23;
    if ( i == 12 )
        return 13;
    if ( i == 13 )
        return 14;
    if ( i == 14 )
        return 15;
    if ( i == 15 )
        return 25;
    if ( i == 16 )
        return 8;
    if ( i == 17 )
        return 3;
    if ( i == 18 )
        return 7;
    if ( i == 19 )
        return 6;
    if ( i == 20 )
        return 16;
    if ( i == 21 )
        return 11;
    if ( i == 22 )
        return 10;
    if ( i == 23 )
        return 4;
    if ( i == 24 )
        return 1;
    return 2;
} // energy order, 26 classes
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
        return 20;
    if ( i == 3 )
        return 8;
    if ( i == 4 )
        return 21;
    if ( i == 5 )
        return 18;
    if ( i == 6 )
        return 10;
    if ( i == 7 )
        return 7;
    if ( i == 8 )
        return 11;
    if ( i == 9 )
        return 1;
    if ( i == 10 )
        return 14;
    if ( i == 11 )
        return 26;
    if ( i == 12 )
        return 12;
    if ( i == 13 )
        return 25;
    if ( i == 14 )
        return 17;
    if ( i == 15 )
        return 4;
    if ( i == 16 )
        return 13;
    if ( i == 17 )
        return 27;
    if ( i == 18 )
        return 23;
    if ( i == 19 )
        return 16;
    if ( i == 20 )
        return 3;
    if ( i == 21 )
        return 22;
    if ( i == 22 )
        return 19;
    if ( i == 23 )
        return 24;
    if ( i == 24 )
        return 6;
    if ( i == 25 )
        return 9;
    if ( i == 26 )
        return 15;
    return 2;
} // energy order, 28 classes
/**  The style classes in order of energy (calm .. energetic).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The style class at that position.
 **/
int ords( int i )
{
    if ( i == 0 )
        return 0;
    if ( i == 1 )
        return 1;
    if ( i == 2 )
        return 3;
    if ( i == 3 )
        return 4;
    return 2;
} // photo, relief, contours, flow, glowing edges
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
    if ( k == 58 )
        return tTinkerbell( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
    if ( k == 59 )
        return tLozi( uv, gCw, 3.0, gT );
    if ( k == 60 )
        return tHopalong( uv, gCw, 0.6 + 0.8 * v, gT );
    if ( k == 61 )
        return tGingerbread( uv, gCw, 0.8 + 0.4 * v, gT );
    if ( k == 62 )
        return tBogdanov( uv, gCw, 0.9 + 0.5 * v, gT );
    if ( k == 63 )
        return tLemniscate( uv, gCw, 0.35 + 0.25 * v, gT );
    if ( k == 64 )
        return tScHexagon( uv, gCw, 1.6 + 0.8 * v, gT );
    if ( k == 65 )
        return tRoseFold( uv, gCw, 3.0 + floor( v * 5.99 ), gT );
    if ( k == 66 )
        return tEpitrochoid( uv, gCw, 2.0 + floor( v * 3.99 ), gT );
    if ( k == 67 )
        return tLambda( uv, gCw, 1.6 + 1.2 * v, gT );
    if ( k == 68 )
        return tFord( uv, gCw, floor( v * 3.99 ), gT );
    if ( k == 69 )
        return tSqrtSheet( uv, gCw, 2.0 + 2.0 * v, gT );
    if ( k == 70 )
        return tGammaPoles( uv, gCw, v * 2.0, gT );
    if ( k == 71 )
        return tHarmonicFault( uv, gCw, floor( v * 5.99 ), gT );
    if ( k == 43 )
        return tLittlePlanet( uv, gCw, 2.0 + 1.5 * v, 0.6 * sin( gT * 0.3 ), gT * 0.4 + gRot );
    if ( k == 44 )
        return tMercator( uv, gCw, 1.2 + 0.8 * v, 0.5 * sin( gT * 0.3 ) + 0.8, gT * 0.4 + gRot );
    if ( k == 45 )
        return tWeierstrass( uv, gCw, 2.0 + 2.0 * v, gT );
    if ( k == 46 )
        return tMagnet( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
    if ( k == 47 )
        return tThetaWave( uv, gCw, 3.0 + 3.0 * v, gT );
    if ( k == 48 )
        return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gT * 0.2 ) );
    if ( k == 49 )
        return tHenon( uv, gCw, 3.0, gT );
    if ( k == 50 )
        return tIkeda( uv, gCw, 3.0, gT );
    if ( k == 51 )
        return tChirikov( uv, gCw, 1.3 + 0.7 * v + 0.3 * sin( gT * 0.2 ), 4.0 );
    if ( k == 52 )
        return tCassini( uv, gCt, 0.6 + 0.4 * sin( gT * 0.25 ), gT * 1.2 );
    if ( k == 53 )
        return tKleinInv( uv, gCw, v < 0.5 ? 0.0 : 1.0, 0.6 * sin( gT * 0.3 ), gT * 0.3 + gRot );
    if ( k == 54 )
        return tGumowski( uv, gCw, -0.4 + 0.3 * sin( gT * 0.15 ) + 0.2 * v, 3.0 );
    if ( k == 55 )
        return tZaslavsky( uv, gCw, 4.0 + floor( v * 3.99 ), 1.0 + 0.4 * sin( gT * 0.2 ), 4.0 );
    if ( k == 56 )
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHypDroste( uv, gCt, 2.5 + 2.0 * fract( v * 3.0 ), gT * 0.5, pq.x, pq.y );
    }
    if ( k == 57 )
        return tJulia3( uv, gCw, 2.0, gT );
    if ( k == 30 )
        return tJacobiWall( uv, gCw, 2.0 + 2.0 * v, v < 0.5 ? 0 : 1, gT );
    if ( k == 31 )
        return tHypFlow( uv, gCw, v * 3.0, gT * 0.8 );
    if ( k == 32 )
        return tPoles( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
    if ( k == 33 )
        return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gT * 0.5 );
    if ( k == 34 )
        return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gT * 2.0 );
    if ( k == 35 )
        return tZeta( uv, gCw, 4.0 + floor( v * 3.99 ), gT * 2.0 );
    if ( k == 36 )
        return tMandel( uv, gCw, 4.0, gT );
    if ( k == 37 )
        return tShip( uv, gCw, 4.0, gT );
    if ( k == 38 )
        return tPhoenix( uv, gCw, 3.0, gT );
    if ( k == 39 )
        return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gT * 1.5 );
    if ( k == 40 )
        return tCardioid( uv, gCw, 2.5 + v, gT );
    if ( k == 41 )
        return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gT * 0.6 );
    if ( k == 42 )
        return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gT );
    if ( k == 26 )
        return tFrieze( uv, gCw, 0.35 + 0.3 * v, gT * 1.5 );
    if ( k == 27 )
        return tEllipticWall( uv, gCw, 2.0 + 2.0 * v, gT );
    if ( k == 28 )
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHalfPlane( uv, gCt, pq.x, pq.y, 3.0 + 2.0 * v, gT * 0.8 );
    }
    if ( k == 29 )
        return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gT * 2.0 );
    if ( k == 18 )
        return tBlaschke( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
    if ( k == 19 )
        return tParabolic( uv, gCw, 0.8 + 0.6 * v, gT * 0.8 );
    if ( k == 20 )
        return tElliptic( uv, gCt, 0.15 + 0.1 * v, gT * 1.5 );
    if ( k == 21 )
        return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
    if ( k == 22 )
        return tNewtonN( uv, gCw, 2.0 + floor( fract( v * 2.0 ) * 1.99 ), 3.0 + floor( v * 2.99 ), gT );
    if ( k == 23 )
        return tJulia( uv, gCw, 3.0, gT );
    if ( k == 24 )
        return tSphereKaleido( uv, gCw, 3.0 + floor( v * 2.99 ), 0.4 * sin( gT * 0.3 ), gT * 0.4 + gRot );
    if ( k == 25 )
        return tQuasi( uv, gCw, v < 0.5 ? 5.0 : 7.0, 2.0 + 1.5 * fract( v * 2.0 ), gT * 1.5 );
    if ( k == 17 )
        return tQuincunx( uv, gCw, 3.0 + 2.0 * v, 0.5 * sin( gT * 0.37 ) + v * 2.0, gT * 0.5 + gRot );
    if ( k == 14 )
        return tFarris( uv, gCw, int( floor( v * 13.99 ) ), 1.5 + gSpread, gT * 1.5 );
    if ( k == 15 )
    {
        int  j = int( floor( v * 3.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                          : j == 2   ? vec2( 4.0, 5.0 )
                                                     : vec2( 6.0, 4.0 );
        return tHyperBand( uv, gCt, pq.x, pq.y, 0.8 + 0.4 * v, gT * 1.2 );
    }
    if ( k == 16 )
        return tDrosteSpiral( uv, gCt, 2.5 + 3.5 * v, gT * 0.6 );
    if ( k == 13 )
    {
        vec2 pa = gCw + 0.25 * vec2( cos( gT * 0.3 ), sin( gT * 0.3 ) ),
             pb = gCw - 0.25 * vec2( cos( gT * 0.3 ), sin( gT * 0.3 ) );
        return tLoxo( uv, pa, pb, 1.0 + floor( v * 2.99 ), gT * 2.0 );
    }
    if ( k == 11 )
        return uv; // none: the chain starts at stage B
    if ( k == 12 )
        return tRiemann( uv, gCw, 2.0 + 1.5 * v, 0.7 * sin( gT * 0.4 ) + v * 3.0, gT * 0.8 + gRot );
    if ( k == 0 )
        return tKaleido( uv, gCw, sides( v ), gRot );
    if ( k == 1 )
        return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 0.8 + 0.4 * v, gT * 2.0 );
    if ( k == 2 )
        return tTunnel( uv, gCt, 0.2 + 0.1 * v, gT * 3.0 );
    if ( k == 3 )
    {
        vec2 pa = vec2( 0.5 ) + 0.3 * vec2( sin( gT ), cos( gT * 0.7 ) ),
             pb = vec2( 0.5 ) - 0.3 * vec2( sin( gT * 0.8 ), cos( gT ) );
        return tMobius( uv, pa, pb, 0.25 + 0.2 * gSpread );
    }
    if ( k == 4 )
        return tDroste( uv, gCt, 2.0 + floor( v * 2.99 ), gT * 1.5 );
    if ( k == 5 )
        return tPolar( uv, gCt, 1.2 + 0.8 * v );
    if ( k == 6 )
        return tExp( uv, gCw, 3.0 + 1.5 * v + 1.5 * gSpread );
    if ( k == 7 )
        return tSin( uv, gCw, 3.5 + 1.5 * v + 1.5 * gSpread );
    if ( k == 8 )
        return tInvert( uv, gCw, 0.22 + 0.08 * v + 0.1 * gSpread );
    if ( k == 9 )
    {
        // {p,q} from the sub-variant: (5,4) (4,5) (6,4) (7,3) (8,3) (4,6)
        int  j = int( floor( v * 5.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 4.0, 5.0 )
                                          : j == 2   ? vec2( 6.0, 4.0 )
                                          : j == 3   ? vec2( 7.0, 3.0 )
                                          : j == 4   ? vec2( 8.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tPoincare( uv, vec2( 0.5 ), pq.x, pq.y, 2.2, 0.45 * vec2( sin( gT * 0.7 ), sin( gT * 0.53 + 1.0 ) ) );
    }
    return tBipolar( uv, gCt, 0.15 + 0.1 * v, 1.0 + floor( v * 2.99 ), gT * 2.0 );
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

#if SPEC_A0 == 58
    return tTinkerbell( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_A0 == 59
    return tLozi( uv, gCw, 3.0, gT );
#elif SPEC_A0 == 60
    return tHopalong( uv, gCw, 0.6 + 0.8 * v, gT );
#elif SPEC_A0 == 61
    return tGingerbread( uv, gCw, 0.8 + 0.4 * v, gT );
#elif SPEC_A0 == 62
    return tBogdanov( uv, gCw, 0.9 + 0.5 * v, gT );
#elif SPEC_A0 == 63
    return tLemniscate( uv, gCw, 0.35 + 0.25 * v, gT );
#elif SPEC_A0 == 64
    return tScHexagon( uv, gCw, 1.6 + 0.8 * v, gT );
#elif SPEC_A0 == 65
    return tRoseFold( uv, gCw, 3.0 + floor( v * 5.99 ), gT );
#elif SPEC_A0 == 66
    return tEpitrochoid( uv, gCw, 2.0 + floor( v * 3.99 ), gT );
#elif SPEC_A0 == 67
    return tLambda( uv, gCw, 1.6 + 1.2 * v, gT );
#elif SPEC_A0 == 68
    return tFord( uv, gCw, floor( v * 3.99 ), gT );
#elif SPEC_A0 == 69
    return tSqrtSheet( uv, gCw, 2.0 + 2.0 * v, gT );
#elif SPEC_A0 == 70
    return tGammaPoles( uv, gCw, v * 2.0, gT );
#elif SPEC_A0 == 71
    return tHarmonicFault( uv, gCw, floor( v * 5.99 ), gT );
#elif SPEC_A0 == 43
    return tLittlePlanet( uv, gCw, 2.0 + 1.5 * v, 0.6 * sin( gT * 0.3 ), gT * 0.4 + gRot );
#elif SPEC_A0 == 44
    return tMercator( uv, gCw, 1.2 + 0.8 * v, 0.5 * sin( gT * 0.3 ) + 0.8, gT * 0.4 + gRot );
#elif SPEC_A0 == 45
    return tWeierstrass( uv, gCw, 2.0 + 2.0 * v, gT );
#elif SPEC_A0 == 46
    return tMagnet( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_A0 == 47
    return tThetaWave( uv, gCw, 3.0 + 3.0 * v, gT );
#elif SPEC_A0 == 48
    return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gT * 0.2 ) );
#elif SPEC_A0 == 49
    return tHenon( uv, gCw, 3.0, gT );
#elif SPEC_A0 == 50
    return tIkeda( uv, gCw, 3.0, gT );
#elif SPEC_A0 == 51
    return tChirikov( uv, gCw, 1.3 + 0.7 * v + 0.3 * sin( gT * 0.2 ), 4.0 );
#elif SPEC_A0 == 52
    return tCassini( uv, gCt, 0.6 + 0.4 * sin( gT * 0.25 ), gT * 1.2 );
#elif SPEC_A0 == 53
    return tKleinInv( uv, gCw, v < 0.5 ? 0.0 : 1.0, 0.6 * sin( gT * 0.3 ), gT * 0.3 + gRot );
#elif SPEC_A0 == 54
    return tGumowski( uv, gCw, -0.4 + 0.3 * sin( gT * 0.15 ) + 0.2 * v, 3.0 );
#elif SPEC_A0 == 55
    return tZaslavsky( uv, gCw, 4.0 + floor( v * 3.99 ), 1.0 + 0.4 * sin( gT * 0.2 ), 4.0 );
#elif SPEC_A0 == 56
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHypDroste( uv, gCt, 2.5 + 2.0 * fract( v * 3.0 ), gT * 0.5, pq.x, pq.y );
    }
#elif SPEC_A0 == 57
    return tJulia3( uv, gCw, 2.0, gT );
#elif SPEC_A0 == 30
    return tJacobiWall( uv, gCw, 2.0 + 2.0 * v, v < 0.5 ? 0 : 1, gT );
#elif SPEC_A0 == 31
    return tHypFlow( uv, gCw, v * 3.0, gT * 0.8 );
#elif SPEC_A0 == 32
    return tPoles( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
#elif SPEC_A0 == 33
    return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gT * 0.5 );
#elif SPEC_A0 == 34
    return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gT * 2.0 );
#elif SPEC_A0 == 35
    return tZeta( uv, gCw, 4.0 + floor( v * 3.99 ), gT * 2.0 );
#elif SPEC_A0 == 36
    return tMandel( uv, gCw, 4.0, gT );
#elif SPEC_A0 == 37
    return tShip( uv, gCw, 4.0, gT );
#elif SPEC_A0 == 38
    return tPhoenix( uv, gCw, 3.0, gT );
#elif SPEC_A0 == 39
    return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gT * 1.5 );
#elif SPEC_A0 == 40
    return tCardioid( uv, gCw, 2.5 + v, gT );
#elif SPEC_A0 == 41
    return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gT * 0.6 );
#elif SPEC_A0 == 42
    return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gT );
#elif SPEC_A0 == 26
    return tFrieze( uv, gCw, 0.35 + 0.3 * v, gT * 1.5 );
#elif SPEC_A0 == 27
    return tEllipticWall( uv, gCw, 2.0 + 2.0 * v, gT );
#elif SPEC_A0 == 28
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHalfPlane( uv, gCt, pq.x, pq.y, 3.0 + 2.0 * v, gT * 0.8 );
    }
#elif SPEC_A0 == 29
    return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gT * 2.0 );
#elif SPEC_A0 == 18
    return tBlaschke( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
#elif SPEC_A0 == 19
    return tParabolic( uv, gCw, 0.8 + 0.6 * v, gT * 0.8 );
#elif SPEC_A0 == 20
    return tElliptic( uv, gCt, 0.15 + 0.1 * v, gT * 1.5 );
#elif SPEC_A0 == 21
    return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
#elif SPEC_A0 == 22
    return tNewtonN( uv, gCw, 2.0 + floor( fract( v * 2.0 ) * 1.99 ), 3.0 + floor( v * 2.99 ), gT );
#elif SPEC_A0 == 23
    return tJulia( uv, gCw, 3.0, gT );
#elif SPEC_A0 == 24
    return tSphereKaleido( uv, gCw, 3.0 + floor( v * 2.99 ), 0.4 * sin( gT * 0.3 ), gT * 0.4 + gRot );
#elif SPEC_A0 == 25
    return tQuasi( uv, gCw, v < 0.5 ? 5.0 : 7.0, 2.0 + 1.5 * fract( v * 2.0 ), gT * 1.5 );
#elif SPEC_A0 == 17
    return tQuincunx( uv, gCw, 3.0 + 2.0 * v, 0.5 * sin( gT * 0.37 ) + v * 2.0, gT * 0.5 + gRot );
#elif SPEC_A0 == 14
    return tFarris( uv, gCw, int( floor( v * 13.99 ) ), 1.5 + gSpread, gT * 1.5 );
#elif SPEC_A0 == 15
    {
        int  j = int( floor( v * 3.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                          : j == 2   ? vec2( 4.0, 5.0 )
                                                     : vec2( 6.0, 4.0 );
        return tHyperBand( uv, gCt, pq.x, pq.y, 0.8 + 0.4 * v, gT * 1.2 );
    }
#elif SPEC_A0 == 16
    return tDrosteSpiral( uv, gCt, 2.5 + 3.5 * v, gT * 0.6 );
#elif SPEC_A0 == 13
    {
        vec2 pa = gCw + 0.25 * vec2( cos( gT * 0.3 ), sin( gT * 0.3 ) ),
             pb = gCw - 0.25 * vec2( cos( gT * 0.3 ), sin( gT * 0.3 ) );
        return tLoxo( uv, pa, pb, 1.0 + floor( v * 2.99 ), gT * 2.0 );
    }
#elif SPEC_A0 == 11
    return uv;
#elif SPEC_A0 == 12
    return tRiemann( uv, gCw, 2.0 + 1.5 * v, 0.7 * sin( gT * 0.4 ) + v * 3.0, gT * 0.8 + gRot );
#elif SPEC_A0 == 0
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_A0 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 0.8 + 0.4 * v, gT * 2.0 );
#elif SPEC_A0 == 2
    return tTunnel( uv, gCt, 0.2 + 0.1 * v, gT * 3.0 );
#elif SPEC_A0 == 3
    {
        vec2 pa = vec2( 0.5 ) + 0.3 * vec2( sin( gT ), cos( gT * 0.7 ) ),
             pb = vec2( 0.5 ) - 0.3 * vec2( sin( gT * 0.8 ), cos( gT ) );
        return tMobius( uv, pa, pb, 0.25 + 0.2 * gSpread );
    }
#elif SPEC_A0 == 4
    return tDroste( uv, gCt, 2.0 + floor( v * 2.99 ), gT * 1.5 );
#elif SPEC_A0 == 5
    return tPolar( uv, gCt, 1.2 + 0.8 * v );
#elif SPEC_A0 == 6
    return tExp( uv, gCw, 3.0 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A0 == 7
    return tSin( uv, gCw, 3.5 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A0 == 8
    return tInvert( uv, gCw, 0.22 + 0.08 * v + 0.1 * gSpread );
#elif SPEC_A0 == 9
    {
        // {p,q} from the sub-variant: (5,4) (4,5) (6,4) (7,3) (8,3) (4,6)
        int  j = int( floor( v * 5.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 4.0, 5.0 )
                                          : j == 2   ? vec2( 6.0, 4.0 )
                                          : j == 3   ? vec2( 7.0, 3.0 )
                                          : j == 4   ? vec2( 8.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tPoincare( uv, vec2( 0.5 ), pq.x, pq.y, 2.2, 0.45 * vec2( sin( gT * 0.7 ), sin( gT * 0.53 + 1.0 ) ) );
    }
#else
    return tBipolar( uv, gCt, 0.15 + 0.1 * v, 1.0 + floor( v * 2.99 ), gT * 2.0 );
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

#if SPEC_A1 == 58
    return tTinkerbell( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_A1 == 59
    return tLozi( uv, gCw, 3.0, gT );
#elif SPEC_A1 == 60
    return tHopalong( uv, gCw, 0.6 + 0.8 * v, gT );
#elif SPEC_A1 == 61
    return tGingerbread( uv, gCw, 0.8 + 0.4 * v, gT );
#elif SPEC_A1 == 62
    return tBogdanov( uv, gCw, 0.9 + 0.5 * v, gT );
#elif SPEC_A1 == 63
    return tLemniscate( uv, gCw, 0.35 + 0.25 * v, gT );
#elif SPEC_A1 == 64
    return tScHexagon( uv, gCw, 1.6 + 0.8 * v, gT );
#elif SPEC_A1 == 65
    return tRoseFold( uv, gCw, 3.0 + floor( v * 5.99 ), gT );
#elif SPEC_A1 == 66
    return tEpitrochoid( uv, gCw, 2.0 + floor( v * 3.99 ), gT );
#elif SPEC_A1 == 67
    return tLambda( uv, gCw, 1.6 + 1.2 * v, gT );
#elif SPEC_A1 == 68
    return tFord( uv, gCw, floor( v * 3.99 ), gT );
#elif SPEC_A1 == 69
    return tSqrtSheet( uv, gCw, 2.0 + 2.0 * v, gT );
#elif SPEC_A1 == 70
    return tGammaPoles( uv, gCw, v * 2.0, gT );
#elif SPEC_A1 == 71
    return tHarmonicFault( uv, gCw, floor( v * 5.99 ), gT );
#elif SPEC_A1 == 43
    return tLittlePlanet( uv, gCw, 2.0 + 1.5 * v, 0.6 * sin( gT * 0.3 ), gT * 0.4 + gRot );
#elif SPEC_A1 == 44
    return tMercator( uv, gCw, 1.2 + 0.8 * v, 0.5 * sin( gT * 0.3 ) + 0.8, gT * 0.4 + gRot );
#elif SPEC_A1 == 45
    return tWeierstrass( uv, gCw, 2.0 + 2.0 * v, gT );
#elif SPEC_A1 == 46
    return tMagnet( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_A1 == 47
    return tThetaWave( uv, gCw, 3.0 + 3.0 * v, gT );
#elif SPEC_A1 == 48
    return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gT * 0.2 ) );
#elif SPEC_A1 == 49
    return tHenon( uv, gCw, 3.0, gT );
#elif SPEC_A1 == 50
    return tIkeda( uv, gCw, 3.0, gT );
#elif SPEC_A1 == 51
    return tChirikov( uv, gCw, 1.3 + 0.7 * v + 0.3 * sin( gT * 0.2 ), 4.0 );
#elif SPEC_A1 == 52
    return tCassini( uv, gCt, 0.6 + 0.4 * sin( gT * 0.25 ), gT * 1.2 );
#elif SPEC_A1 == 53
    return tKleinInv( uv, gCw, v < 0.5 ? 0.0 : 1.0, 0.6 * sin( gT * 0.3 ), gT * 0.3 + gRot );
#elif SPEC_A1 == 54
    return tGumowski( uv, gCw, -0.4 + 0.3 * sin( gT * 0.15 ) + 0.2 * v, 3.0 );
#elif SPEC_A1 == 55
    return tZaslavsky( uv, gCw, 4.0 + floor( v * 3.99 ), 1.0 + 0.4 * sin( gT * 0.2 ), 4.0 );
#elif SPEC_A1 == 56
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHypDroste( uv, gCt, 2.5 + 2.0 * fract( v * 3.0 ), gT * 0.5, pq.x, pq.y );
    }
#elif SPEC_A1 == 57
    return tJulia3( uv, gCw, 2.0, gT );
#elif SPEC_A1 == 30
    return tJacobiWall( uv, gCw, 2.0 + 2.0 * v, v < 0.5 ? 0 : 1, gT );
#elif SPEC_A1 == 31
    return tHypFlow( uv, gCw, v * 3.0, gT * 0.8 );
#elif SPEC_A1 == 32
    return tPoles( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
#elif SPEC_A1 == 33
    return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gT * 0.5 );
#elif SPEC_A1 == 34
    return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gT * 2.0 );
#elif SPEC_A1 == 35
    return tZeta( uv, gCw, 4.0 + floor( v * 3.99 ), gT * 2.0 );
#elif SPEC_A1 == 36
    return tMandel( uv, gCw, 4.0, gT );
#elif SPEC_A1 == 37
    return tShip( uv, gCw, 4.0, gT );
#elif SPEC_A1 == 38
    return tPhoenix( uv, gCw, 3.0, gT );
#elif SPEC_A1 == 39
    return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gT * 1.5 );
#elif SPEC_A1 == 40
    return tCardioid( uv, gCw, 2.5 + v, gT );
#elif SPEC_A1 == 41
    return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gT * 0.6 );
#elif SPEC_A1 == 42
    return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gT );
#elif SPEC_A1 == 26
    return tFrieze( uv, gCw, 0.35 + 0.3 * v, gT * 1.5 );
#elif SPEC_A1 == 27
    return tEllipticWall( uv, gCw, 2.0 + 2.0 * v, gT );
#elif SPEC_A1 == 28
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHalfPlane( uv, gCt, pq.x, pq.y, 3.0 + 2.0 * v, gT * 0.8 );
    }
#elif SPEC_A1 == 29
    return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gT * 2.0 );
#elif SPEC_A1 == 18
    return tBlaschke( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
#elif SPEC_A1 == 19
    return tParabolic( uv, gCw, 0.8 + 0.6 * v, gT * 0.8 );
#elif SPEC_A1 == 20
    return tElliptic( uv, gCt, 0.15 + 0.1 * v, gT * 1.5 );
#elif SPEC_A1 == 21
    return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
#elif SPEC_A1 == 22
    return tNewtonN( uv, gCw, 2.0 + floor( fract( v * 2.0 ) * 1.99 ), 3.0 + floor( v * 2.99 ), gT );
#elif SPEC_A1 == 23
    return tJulia( uv, gCw, 3.0, gT );
#elif SPEC_A1 == 24
    return tSphereKaleido( uv, gCw, 3.0 + floor( v * 2.99 ), 0.4 * sin( gT * 0.3 ), gT * 0.4 + gRot );
#elif SPEC_A1 == 25
    return tQuasi( uv, gCw, v < 0.5 ? 5.0 : 7.0, 2.0 + 1.5 * fract( v * 2.0 ), gT * 1.5 );
#elif SPEC_A1 == 17
    return tQuincunx( uv, gCw, 3.0 + 2.0 * v, 0.5 * sin( gT * 0.37 ) + v * 2.0, gT * 0.5 + gRot );
#elif SPEC_A1 == 14
    return tFarris( uv, gCw, int( floor( v * 13.99 ) ), 1.5 + gSpread, gT * 1.5 );
#elif SPEC_A1 == 15
    {
        int  j = int( floor( v * 3.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                          : j == 2   ? vec2( 4.0, 5.0 )
                                                     : vec2( 6.0, 4.0 );
        return tHyperBand( uv, gCt, pq.x, pq.y, 0.8 + 0.4 * v, gT * 1.2 );
    }
#elif SPEC_A1 == 16
    return tDrosteSpiral( uv, gCt, 2.5 + 3.5 * v, gT * 0.6 );
#elif SPEC_A1 == 13
    {
        vec2 pa = gCw + 0.25 * vec2( cos( gT * 0.3 ), sin( gT * 0.3 ) ),
             pb = gCw - 0.25 * vec2( cos( gT * 0.3 ), sin( gT * 0.3 ) );
        return tLoxo( uv, pa, pb, 1.0 + floor( v * 2.99 ), gT * 2.0 );
    }
#elif SPEC_A1 == 11
    return uv;
#elif SPEC_A1 == 12
    return tRiemann( uv, gCw, 2.0 + 1.5 * v, 0.7 * sin( gT * 0.4 ) + v * 3.0, gT * 0.8 + gRot );
#elif SPEC_A1 == 0
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_A1 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 0.8 + 0.4 * v, gT * 2.0 );
#elif SPEC_A1 == 2
    return tTunnel( uv, gCt, 0.2 + 0.1 * v, gT * 3.0 );
#elif SPEC_A1 == 3
    {
        vec2 pa = vec2( 0.5 ) + 0.3 * vec2( sin( gT ), cos( gT * 0.7 ) ),
             pb = vec2( 0.5 ) - 0.3 * vec2( sin( gT * 0.8 ), cos( gT ) );
        return tMobius( uv, pa, pb, 0.25 + 0.2 * gSpread );
    }
#elif SPEC_A1 == 4
    return tDroste( uv, gCt, 2.0 + floor( v * 2.99 ), gT * 1.5 );
#elif SPEC_A1 == 5
    return tPolar( uv, gCt, 1.2 + 0.8 * v );
#elif SPEC_A1 == 6
    return tExp( uv, gCw, 3.0 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A1 == 7
    return tSin( uv, gCw, 3.5 + 1.5 * v + 1.5 * gSpread );
#elif SPEC_A1 == 8
    return tInvert( uv, gCw, 0.22 + 0.08 * v + 0.1 * gSpread );
#elif SPEC_A1 == 9
    {
        // {p,q} from the sub-variant: (5,4) (4,5) (6,4) (7,3) (8,3) (4,6)
        int  j = int( floor( v * 5.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 4.0, 5.0 )
                                          : j == 2   ? vec2( 6.0, 4.0 )
                                          : j == 3   ? vec2( 7.0, 3.0 )
                                          : j == 4   ? vec2( 8.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tPoincare( uv, vec2( 0.5 ), pq.x, pq.y, 2.2, 0.45 * vec2( sin( gT * 0.7 ), sin( gT * 0.53 + 1.0 ) ) );
    }
#else
    return tBipolar( uv, gCt, 0.15 + 0.1 * v, 1.0 + floor( v * 2.99 ), gT * 2.0 );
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
    if ( k == 23 )
        return tDragonFold( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.3 ) );
    if ( k == 24 )
        return tGosperFold( uv, gCw, 2.0 + floor( v * 1.99 ), 0.2 * sin( gT * 0.3 ) );
    if ( k == 25 )
        return tFibonacciMirror( uv, gCw, 3.0 + 2.0 * v, gRot + 0.3 + 0.2 * sin( gT * 0.2 ) );
    if ( k == 26 )
        return tThueMorseMirror( uv, gCw, 3.0 + 2.0 * v, gT );
    if ( k == 27 )
        return tCantorMirror( uv, gCw, 1.4 + 0.8 * v, gT );
    if ( k == 28 )
        return tTentFold( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
    if ( k == 29 )
        return tCatFold( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
    if ( k == 30 )
        return tKifsTriangle( uv, gCw, 3.0 + floor( v * 1.99 ), gT );
    if ( k == 31 )
        return tWhitneyCusp( uv, gCw, 1.0 + 1.5 * v, gT );
    if ( k == 32 )
        return tPolarTent( uv, gCw, 1.0 + floor( v * 2.99 ), gT );
    if ( k == 16 )
        return tModular( uv, gCw, 2.0 + 1.5 * v, gT * 0.5 );
    if ( k == 17 )
        return tSchottky( uv, gCw, 0.62 + 0.08 * v, gRot );
    if ( k == 18 )
        return tTriMirror( uv, gCw, 2.0 + 1.5 * v, gRot );
    if ( k == 19 )
        return tPappus( uv, gCw, 0.25 + 0.2 * v, gT * 0.5 );
    if ( k == 20 )
        return tOrigami( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
    if ( k == 21 )
        return tSteiner( uv, gCw, sides( v ), gRot );
    if ( k == 22 )
        return tSpiralKaleido( uv, gCw, sides( v ), 1.0 + 1.5 * sin( gT * 0.2 ), gRot );
    if ( k == 10 )
        return tCurvedKaleido( uv, gCw, sides( v ), gRot, 0.4 * vec2( sin( gT * 0.3 ), cos( gT * 0.23 ) ) );
    if ( k == 11 )
        return tLevy( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.3 ) );
    if ( k == 12 )
        return tPythagoras( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.4 ) );
    if ( k == 13 )
        return tVicsek( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.3 ) );
    if ( k == 14 )
        return tQuasiMirror( uv, gCw, 4.0, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ) );
    if ( k == 15 )
        return tQuasiMirror( uv, gCw, 6.0, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ) );
    if ( k == 9 )
        return tKoch( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.3 ) );
    if ( k == 8 )
        return tPenrose( uv, gCw, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ), vec4( 0.13, 0.27, -0.21, 0.36 ) );
    if ( k == 7 )
        return tSierpinski( uv, gCw, 3.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.4 ) );
    if ( k == 6 )
        return tApollo( uv, gCw, 1.04 + 0.08 * v + 0.04 * sin( gT * 0.3 ), 3.0 ); // more rounds or a larger s turn to
                                                                                  // sub-pixel lace
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tKaleido( uv, gCw, sides( v ), gRot );
    if ( k == 2 )
        return tHex( uv, 2.0 + 1.5 * v );
    if ( k == 3 )
        return tP4m( uv, 2.0 + 1.5 * v );
    if ( k == 4 )
        return tFold( uv, 0.4 + 0.3 * sin( gT ), 1.2 + 0.1 * v, 3.0 );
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

#if SPEC_B0 == 23
    return tDragonFold( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.3 ) );
#elif SPEC_B0 == 24
    return tGosperFold( uv, gCw, 2.0 + floor( v * 1.99 ), 0.2 * sin( gT * 0.3 ) );
#elif SPEC_B0 == 25
    return tFibonacciMirror( uv, gCw, 3.0 + 2.0 * v, gRot + 0.3 + 0.2 * sin( gT * 0.2 ) );
#elif SPEC_B0 == 26
    return tThueMorseMirror( uv, gCw, 3.0 + 2.0 * v, gT );
#elif SPEC_B0 == 27
    return tCantorMirror( uv, gCw, 1.4 + 0.8 * v, gT );
#elif SPEC_B0 == 28
    return tTentFold( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_B0 == 29
    return tCatFold( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_B0 == 30
    return tKifsTriangle( uv, gCw, 3.0 + floor( v * 1.99 ), gT );
#elif SPEC_B0 == 31
    return tWhitneyCusp( uv, gCw, 1.0 + 1.5 * v, gT );
#elif SPEC_B0 == 32
    return tPolarTent( uv, gCw, 1.0 + floor( v * 2.99 ), gT );
#elif SPEC_B0 == 16
    return tModular( uv, gCw, 2.0 + 1.5 * v, gT * 0.5 );
#elif SPEC_B0 == 17
    return tSchottky( uv, gCw, 0.62 + 0.08 * v, gRot );
#elif SPEC_B0 == 18
    return tTriMirror( uv, gCw, 2.0 + 1.5 * v, gRot );
#elif SPEC_B0 == 19
    return tPappus( uv, gCw, 0.25 + 0.2 * v, gT * 0.5 );
#elif SPEC_B0 == 20
    return tOrigami( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
#elif SPEC_B0 == 21
    return tSteiner( uv, gCw, sides( v ), gRot );
#elif SPEC_B0 == 22
    return tSpiralKaleido( uv, gCw, sides( v ), 1.0 + 1.5 * sin( gT * 0.2 ), gRot );
#elif SPEC_B0 == 10
    return tCurvedKaleido( uv, gCw, sides( v ), gRot, 0.4 * vec2( sin( gT * 0.3 ), cos( gT * 0.23 ) ) );
#elif SPEC_B0 == 11
    return tLevy( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.3 ) );
#elif SPEC_B0 == 12
    return tPythagoras( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.4 ) );
#elif SPEC_B0 == 13
    return tVicsek( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.3 ) );
#elif SPEC_B0 == 14
    return tQuasiMirror( uv, gCw, 4.0, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ) );
#elif SPEC_B0 == 15
    return tQuasiMirror( uv, gCw, 6.0, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ) );
#elif SPEC_B0 == 9
    return tKoch( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.3 ) );
#elif SPEC_B0 == 8
    return tPenrose( uv, gCw, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ), vec4( 0.13, 0.27, -0.21, 0.36 ) );
#elif SPEC_B0 == 7
    return tSierpinski( uv, gCw, 3.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.4 ) );
#elif SPEC_B0 == 6
    return tApollo( uv, gCw, 1.04 + 0.08 * v + 0.04 * sin( gT * 0.3 ), 3.0 );
#elif SPEC_B0 == 0
    return uv;
#elif SPEC_B0 == 1
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_B0 == 2
    return tHex( uv, 2.0 + 1.5 * v );
#elif SPEC_B0 == 3
    return tP4m( uv, 2.0 + 1.5 * v );
#elif SPEC_B0 == 4
    return tFold( uv, 0.4 + 0.3 * sin( gT ), 1.2 + 0.1 * v, 3.0 );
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

#if SPEC_B1 == 23
    return tDragonFold( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.3 ) );
#elif SPEC_B1 == 24
    return tGosperFold( uv, gCw, 2.0 + floor( v * 1.99 ), 0.2 * sin( gT * 0.3 ) );
#elif SPEC_B1 == 25
    return tFibonacciMirror( uv, gCw, 3.0 + 2.0 * v, gRot + 0.3 + 0.2 * sin( gT * 0.2 ) );
#elif SPEC_B1 == 26
    return tThueMorseMirror( uv, gCw, 3.0 + 2.0 * v, gT );
#elif SPEC_B1 == 27
    return tCantorMirror( uv, gCw, 1.4 + 0.8 * v, gT );
#elif SPEC_B1 == 28
    return tTentFold( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_B1 == 29
    return tCatFold( uv, gCw, 2.0 + floor( v * 1.99 ), gT );
#elif SPEC_B1 == 30
    return tKifsTriangle( uv, gCw, 3.0 + floor( v * 1.99 ), gT );
#elif SPEC_B1 == 31
    return tWhitneyCusp( uv, gCw, 1.0 + 1.5 * v, gT );
#elif SPEC_B1 == 32
    return tPolarTent( uv, gCw, 1.0 + floor( v * 2.99 ), gT );
#elif SPEC_B1 == 16
    return tModular( uv, gCw, 2.0 + 1.5 * v, gT * 0.5 );
#elif SPEC_B1 == 17
    return tSchottky( uv, gCw, 0.62 + 0.08 * v, gRot );
#elif SPEC_B1 == 18
    return tTriMirror( uv, gCw, 2.0 + 1.5 * v, gRot );
#elif SPEC_B1 == 19
    return tPappus( uv, gCw, 0.25 + 0.2 * v, gT * 0.5 );
#elif SPEC_B1 == 20
    return tOrigami( uv, gCw, 2.0 + floor( v * 2.99 ), gT );
#elif SPEC_B1 == 21
    return tSteiner( uv, gCw, sides( v ), gRot );
#elif SPEC_B1 == 22
    return tSpiralKaleido( uv, gCw, sides( v ), 1.0 + 1.5 * sin( gT * 0.2 ), gRot );
#elif SPEC_B1 == 10
    return tCurvedKaleido( uv, gCw, sides( v ), gRot, 0.4 * vec2( sin( gT * 0.3 ), cos( gT * 0.23 ) ) );
#elif SPEC_B1 == 11
    return tLevy( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.3 ) );
#elif SPEC_B1 == 12
    return tPythagoras( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gT * 0.4 ) );
#elif SPEC_B1 == 13
    return tVicsek( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.3 ) );
#elif SPEC_B1 == 14
    return tQuasiMirror( uv, gCw, 4.0, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ) );
#elif SPEC_B1 == 15
    return tQuasiMirror( uv, gCw, 6.0, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ) );
#elif SPEC_B1 == 9
    return tKoch( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.3 ) );
#elif SPEC_B1 == 8
    return tPenrose( uv, gCw, 3.0 + 2.0 * v, vec2( gT * 0.7, gT * 0.3 ), vec4( 0.13, 0.27, -0.21, 0.36 ) );
#elif SPEC_B1 == 7
    return tSierpinski( uv, gCw, 3.0 + floor( v * 1.99 ), 0.3 * sin( gT * 0.4 ) );
#elif SPEC_B1 == 6
    return tApollo( uv, gCw, 1.04 + 0.08 * v + 0.04 * sin( gT * 0.3 ), 3.0 );
#elif SPEC_B1 == 0
    return uv;
#elif SPEC_B1 == 1
    return tKaleido( uv, gCw, sides( v ), gRot );
#elif SPEC_B1 == 2
    return tHex( uv, 2.0 + 1.5 * v );
#elif SPEC_B1 == 3
    return tP4m( uv, 2.0 + 1.5 * v );
#elif SPEC_B1 == 4
    return tFold( uv, 0.4 + 0.3 * sin( gT ), 1.2 + 0.1 * v, 3.0 );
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
    if ( k == 18 )
        return tCylinderLens( uv, gCw, 0.4 + 0.8 * v, gRot + 0.3 * sin( gT * 0.3 ) );
    if ( k == 19 )
        return tAxicon( uv, gCw, 0.15 + 0.15 * v, gT );
    if ( k == 20 )
        return tFresnelStep( uv, gCw, 6.0 + 6.0 * v, gT );
    if ( k == 21 )
        return tCompoundEye( uv, gCw, 5.0 + 5.0 * v, gT );
    if ( k == 22 )
        return tLuneburg( uv, gCw, 0.3 + 0.15 * v, gT );
    if ( k == 23 )
        return tMaxwell( uv, gCw, 0.3 + 0.15 * v, gT );
    if ( k == 24 )
        return tVeselago( uv, gCw, 0.12 + 0.1 * v, gT );
    if ( k == 25 )
        return tMirage( uv, gCw, 0.6 + 0.8 * gSpread, gT );
    if ( k == 13 )
        return tGravLens( uv, gCw, 0.12 + 0.06 * v, 0.2 * vec2( sin( gT * 0.4 ), cos( gT * 0.31 ) ) );
    if ( k == 14 )
        return tBinaryLens( uv, gCw, 0.1 + 0.05 * v, gT * 0.5 );
    if ( k == 15 )
        return tBoost( uv, gCw, 0.6 * sin( gT * 0.3 + v * 6.28 ) );
    if ( k == 16 )
        return tLogVortex( uv, gCw, 0.5 + 1.0 * sin( gT * 0.2 ) );
    if ( k == 17 )
        return tZoneLens( uv, gCw, 0.15 + 0.1 * v, 30.0 + 20.0 * v );
    if ( k == 11 )
        return tCayley( uv, gCw, 2.0 + 2.0 * v );
    if ( k == 12 )
        return tFisheye( uv, gCw, 0.6 + 0.8 * v + 0.2 * sin( gT * 0.3 ) );
    if ( k == 10 )
        return tPowerMirror( uv, gCw, 0.5 + 2.3 * v + 0.3 * sin( gT * 0.3 ) ) /* 0.5: the square-root fold */;
    if ( k == 9 )
        return tRosette( uv, gCw, 3.0 + floor( v * 5.99 ), fract( v * 6.0 ) < 0.5 ? 0.0 : 1.0, gT * 1.5 );
    if ( k == 8 )
        return tPetal( uv, gCw, 3.0 + floor( v * 5.99 ), 0.15 + 0.2 * gSpread, gT * 2.0 );
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 1.0, gT * 1.5 );
    if ( k == 2 )
        return tTunnel( uv, gCt, 0.25, gT * 2.5 );
    if ( k == 3 )
        return tInvert( uv, gCw, 0.28 + 0.1 * gSpread );
    if ( k == 4 )
        return tSquare( uv, gCw, 1.4 + 0.4 * v + 0.6 * gSpread );
    if ( k == 5 )
        return tLens( uv, gCw, 0.35 + 0.15 * v, 0.4 + 0.4 * sin( gT ) );
    if ( k == 6 )
        return tKaleido( uv, vec2( 0.5 ), sides( v ), -gRot );
    return tJoukowski( uv, gCw, 0.5 + 0.2 * sin( gT * 0.4 ) + 0.1 * v, 2.0 );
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

#if SPEC_C0 == 18
    return tCylinderLens( uv, gCw, 0.4 + 0.8 * v, gRot + 0.3 * sin( gT * 0.3 ) );
#elif SPEC_C0 == 19
    return tAxicon( uv, gCw, 0.15 + 0.15 * v, gT );
#elif SPEC_C0 == 20
    return tFresnelStep( uv, gCw, 6.0 + 6.0 * v, gT );
#elif SPEC_C0 == 21
    return tCompoundEye( uv, gCw, 5.0 + 5.0 * v, gT );
#elif SPEC_C0 == 22
    return tLuneburg( uv, gCw, 0.3 + 0.15 * v, gT );
#elif SPEC_C0 == 23
    return tMaxwell( uv, gCw, 0.3 + 0.15 * v, gT );
#elif SPEC_C0 == 24
    return tVeselago( uv, gCw, 0.12 + 0.1 * v, gT );
#elif SPEC_C0 == 25
    return tMirage( uv, gCw, 0.6 + 0.8 * gSpread, gT );
#elif SPEC_C0 == 13
    return tGravLens( uv, gCw, 0.12 + 0.06 * v, 0.2 * vec2( sin( gT * 0.4 ), cos( gT * 0.31 ) ) );
#elif SPEC_C0 == 14
    return tBinaryLens( uv, gCw, 0.1 + 0.05 * v, gT * 0.5 );
#elif SPEC_C0 == 15
    return tBoost( uv, gCw, 0.6 * sin( gT * 0.3 + v * 6.28 ) );
#elif SPEC_C0 == 16
    return tLogVortex( uv, gCw, 0.5 + 1.0 * sin( gT * 0.2 ) );
#elif SPEC_C0 == 17
    return tZoneLens( uv, gCw, 0.15 + 0.1 * v, 30.0 + 20.0 * v );
#elif SPEC_C0 == 11
    return tCayley( uv, gCw, 2.0 + 2.0 * v );
#elif SPEC_C0 == 12
    return tFisheye( uv, gCw, 0.6 + 0.8 * v + 0.2 * sin( gT * 0.3 ) );
#elif SPEC_C0 == 10
    return tPowerMirror( uv, gCw, 0.5 + 2.3 * v + 0.3 * sin( gT * 0.3 ) ) /* 0.5: the square-root fold */;
#elif SPEC_C0 == 9
    return tRosette( uv, gCw, 3.0 + floor( v * 5.99 ), fract( v * 6.0 ) < 0.5 ? 0.0 : 1.0, gT * 1.5 );
#elif SPEC_C0 == 8
    return tPetal( uv, gCw, 3.0 + floor( v * 5.99 ), 0.15 + 0.2 * gSpread, gT * 2.0 );
#elif SPEC_C0 == 0
    return uv;
#elif SPEC_C0 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 1.0, gT * 1.5 );
#elif SPEC_C0 == 2
    return tTunnel( uv, gCt, 0.25, gT * 2.5 );
#elif SPEC_C0 == 3
    return tInvert( uv, gCw, 0.28 + 0.1 * gSpread );
#elif SPEC_C0 == 4
    return tSquare( uv, gCw, 1.4 + 0.4 * v + 0.6 * gSpread );
#elif SPEC_C0 == 5
    return tLens( uv, gCw, 0.35 + 0.15 * v, 0.4 + 0.4 * sin( gT ) );
#elif SPEC_C0 == 6
    return tKaleido( uv, vec2( 0.5 ), sides( v ), -gRot );
#else
    return tJoukowski( uv, gCw, 0.5 + 0.2 * sin( gT * 0.4 ) + 0.1 * v, 2.0 );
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

#if SPEC_C1 == 18
    return tCylinderLens( uv, gCw, 0.4 + 0.8 * v, gRot + 0.3 * sin( gT * 0.3 ) );
#elif SPEC_C1 == 19
    return tAxicon( uv, gCw, 0.15 + 0.15 * v, gT );
#elif SPEC_C1 == 20
    return tFresnelStep( uv, gCw, 6.0 + 6.0 * v, gT );
#elif SPEC_C1 == 21
    return tCompoundEye( uv, gCw, 5.0 + 5.0 * v, gT );
#elif SPEC_C1 == 22
    return tLuneburg( uv, gCw, 0.3 + 0.15 * v, gT );
#elif SPEC_C1 == 23
    return tMaxwell( uv, gCw, 0.3 + 0.15 * v, gT );
#elif SPEC_C1 == 24
    return tVeselago( uv, gCw, 0.12 + 0.1 * v, gT );
#elif SPEC_C1 == 25
    return tMirage( uv, gCw, 0.6 + 0.8 * gSpread, gT );
#elif SPEC_C1 == 13
    return tGravLens( uv, gCw, 0.12 + 0.06 * v, 0.2 * vec2( sin( gT * 0.4 ), cos( gT * 0.31 ) ) );
#elif SPEC_C1 == 14
    return tBinaryLens( uv, gCw, 0.1 + 0.05 * v, gT * 0.5 );
#elif SPEC_C1 == 15
    return tBoost( uv, gCw, 0.6 * sin( gT * 0.3 + v * 6.28 ) );
#elif SPEC_C1 == 16
    return tLogVortex( uv, gCw, 0.5 + 1.0 * sin( gT * 0.2 ) );
#elif SPEC_C1 == 17
    return tZoneLens( uv, gCw, 0.15 + 0.1 * v, 30.0 + 20.0 * v );
#elif SPEC_C1 == 11
    return tCayley( uv, gCw, 2.0 + 2.0 * v );
#elif SPEC_C1 == 12
    return tFisheye( uv, gCw, 0.6 + 0.8 * v + 0.2 * sin( gT * 0.3 ) );
#elif SPEC_C1 == 10
    return tPowerMirror( uv, gCw, 0.5 + 2.3 * v + 0.3 * sin( gT * 0.3 ) ) /* 0.5: the square-root fold */;
#elif SPEC_C1 == 9
    return tRosette( uv, gCw, 3.0 + floor( v * 5.99 ), fract( v * 6.0 ) < 0.5 ? 0.0 : 1.0, gT * 1.5 );
#elif SPEC_C1 == 8
    return tPetal( uv, gCw, 3.0 + floor( v * 5.99 ), 0.15 + 0.2 * gSpread, gT * 2.0 );
#elif SPEC_C1 == 0
    return uv;
#elif SPEC_C1 == 1
    return tSpiral( uv, vec2( 0.5 ), evenArms( v ), 1.0, gT * 1.5 );
#elif SPEC_C1 == 2
    return tTunnel( uv, gCt, 0.25, gT * 2.5 );
#elif SPEC_C1 == 3
    return tInvert( uv, gCw, 0.28 + 0.1 * gSpread );
#elif SPEC_C1 == 4
    return tSquare( uv, gCw, 1.4 + 0.4 * v + 0.6 * gSpread );
#elif SPEC_C1 == 5
    return tLens( uv, gCw, 0.35 + 0.15 * v, 0.4 + 0.4 * sin( gT ) );
#elif SPEC_C1 == 6
    return tKaleido( uv, vec2( 0.5 ), sides( v ), -gRot );
#else
    return tJoukowski( uv, gCw, 0.5 + 0.2 * sin( gT * 0.4 ) + 0.1 * v, 2.0 );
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
    if ( k == 20 )
        return tLangmuir( uv, 3.0 + floor( v * 3.99 ), 1.0 + gSpread, gT );
    if ( k == 21 )
        return tEkman( uv, 1.0 + 2.0 * v, 1.0 + gSpread, gT );
    if ( k == 22 )
        return tCapillary( uv, 3.0 + floor( v * 2.99 ), 1.0 + gSpread, gT );
    if ( k == 23 )
        return tSolitons( uv, 1.0 + gSpread, gT );
    if ( k == 24 )
        return tAiryPacket( uv, gCw, 1.0 + gSpread, gT );
    if ( k == 25 )
        return tKida( uv, gCw, 1.3 + 0.8 * v, gT );
    if ( k == 26 )
        return tLambOseenRow( uv, gCw, 0.28 + 0.12 * v, gT );
    if ( k == 27 )
        return tFaraday( uv, floor( v * 1.99 ), 1.0 + gSpread, gT );
    if ( k == 15 )
        return tGravWave( uv, gCw, 0.4 + 0.6 * gSpread, gT * 2.0 );
    if ( k == 16 )
        return tDoubleGyre( uv, 0.5 + 0.5 * gSpread, gT * 2.0 );
    if ( k == 17 )
        return tTaylorGreen( uv, 1.0 + gSpread, gT * 2.0 );
    if ( k == 18 )
        return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gT * 2.0 );
    if ( k == 19 )
        return tGerstner( uv, 1.0 + gSpread, gT * 3.0 );
    if ( k == 9 )
        return tKarman( uv, 2.0 + 2.0 * gSpread, gT * 2.0 );
    if ( k == 10 )
        return tCylinderFlow( uv, gCw, 1.0 + gSpread, 0.5 * sin( gT * 0.3 ) );
    if ( k == 11 )
        return tDipole( uv, gCw, 1.0 + gSpread, gT );
    if ( k == 12 )
        return tVortexPair( uv, gCw, 2.0 + 2.0 * gSpread, gT );
    if ( k == 13 )
        return tInterference( uv, 40.0 + 20.0 * v, 1.0 + gSpread, gT * 2.0 );
    if ( k == 14 )
        return tKelvinHelmholtz( uv, 1.0 + gSpread, gT );
    if ( k == 8 )
        return tBend( uv, 1.8 * sin( gT * 0.4 + v * 6.28 ) );
    if ( k == 6 )
        return tVortexStreet( uv, 1.5 + 2.0 * gSpread, gT * 2.0 );
    if ( k == 7 )
        return tCurl( uv, 0.4 + 0.8 * gSpread, gT );
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tTwirl( uv, gCw, 2.5 * sin( gT * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
    if ( k == 2 )
        return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gT * 4.0 );
    if ( k == 3 )
        return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gT * 8.0 );
    if ( k == 4 )
        return tWarp( uv, 0.05 + 0.15 * gSpread, gT );
    return tRot( uv, vec2( 0.5 ), 0.5 * sin( gT * 0.3 + v * 6.28 ) );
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

#if SPEC_D0 == 20
    return tLangmuir( uv, 3.0 + floor( v * 3.99 ), 1.0 + gSpread, gT );
#elif SPEC_D0 == 21
    return tEkman( uv, 1.0 + 2.0 * v, 1.0 + gSpread, gT );
#elif SPEC_D0 == 22
    return tCapillary( uv, 3.0 + floor( v * 2.99 ), 1.0 + gSpread, gT );
#elif SPEC_D0 == 23
    return tSolitons( uv, 1.0 + gSpread, gT );
#elif SPEC_D0 == 24
    return tAiryPacket( uv, gCw, 1.0 + gSpread, gT );
#elif SPEC_D0 == 25
    return tKida( uv, gCw, 1.3 + 0.8 * v, gT );
#elif SPEC_D0 == 26
    return tLambOseenRow( uv, gCw, 0.28 + 0.12 * v, gT );
#elif SPEC_D0 == 27
    return tFaraday( uv, floor( v * 1.99 ), 1.0 + gSpread, gT );
#elif SPEC_D0 == 15
    return tGravWave( uv, gCw, 0.4 + 0.6 * gSpread, gT * 2.0 );
#elif SPEC_D0 == 16
    return tDoubleGyre( uv, 0.5 + 0.5 * gSpread, gT * 2.0 );
#elif SPEC_D0 == 17
    return tTaylorGreen( uv, 1.0 + gSpread, gT * 2.0 );
#elif SPEC_D0 == 18
    return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gT * 2.0 );
#elif SPEC_D0 == 19
    return tGerstner( uv, 1.0 + gSpread, gT * 3.0 );
#elif SPEC_D0 == 9
    return tKarman( uv, 2.0 + 2.0 * gSpread, gT * 2.0 );
#elif SPEC_D0 == 10
    return tCylinderFlow( uv, gCw, 1.0 + gSpread, 0.5 * sin( gT * 0.3 ) );
#elif SPEC_D0 == 11
    return tDipole( uv, gCw, 1.0 + gSpread, gT );
#elif SPEC_D0 == 12
    return tVortexPair( uv, gCw, 2.0 + 2.0 * gSpread, gT );
#elif SPEC_D0 == 13
    return tInterference( uv, 40.0 + 20.0 * v, 1.0 + gSpread, gT * 2.0 );
#elif SPEC_D0 == 14
    return tKelvinHelmholtz( uv, 1.0 + gSpread, gT );
#elif SPEC_D0 == 8
    return tBend( uv, 1.8 * sin( gT * 0.4 + v * 6.28 ) );
#elif SPEC_D0 == 6
    return tVortexStreet( uv, 1.5 + 2.0 * gSpread, gT * 2.0 );
#elif SPEC_D0 == 7
    return tCurl( uv, 0.4 + 0.8 * gSpread, gT );
#elif SPEC_D0 == 0
    return uv;
#elif SPEC_D0 == 1
    return tTwirl( uv, gCw, 2.5 * sin( gT * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
#elif SPEC_D0 == 2
    return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gT * 4.0 );
#elif SPEC_D0 == 3
    return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gT * 8.0 );
#elif SPEC_D0 == 4
    return tWarp( uv, 0.05 + 0.15 * gSpread, gT );
#else
    return tRot( uv, vec2( 0.5 ), 0.5 * sin( gT * 0.3 + v * 6.28 ) );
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

#if SPEC_D1 == 20
    return tLangmuir( uv, 3.0 + floor( v * 3.99 ), 1.0 + gSpread, gT );
#elif SPEC_D1 == 21
    return tEkman( uv, 1.0 + 2.0 * v, 1.0 + gSpread, gT );
#elif SPEC_D1 == 22
    return tCapillary( uv, 3.0 + floor( v * 2.99 ), 1.0 + gSpread, gT );
#elif SPEC_D1 == 23
    return tSolitons( uv, 1.0 + gSpread, gT );
#elif SPEC_D1 == 24
    return tAiryPacket( uv, gCw, 1.0 + gSpread, gT );
#elif SPEC_D1 == 25
    return tKida( uv, gCw, 1.3 + 0.8 * v, gT );
#elif SPEC_D1 == 26
    return tLambOseenRow( uv, gCw, 0.28 + 0.12 * v, gT );
#elif SPEC_D1 == 27
    return tFaraday( uv, floor( v * 1.99 ), 1.0 + gSpread, gT );
#elif SPEC_D1 == 15
    return tGravWave( uv, gCw, 0.4 + 0.6 * gSpread, gT * 2.0 );
#elif SPEC_D1 == 16
    return tDoubleGyre( uv, 0.5 + 0.5 * gSpread, gT * 2.0 );
#elif SPEC_D1 == 17
    return tTaylorGreen( uv, 1.0 + gSpread, gT * 2.0 );
#elif SPEC_D1 == 18
    return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gT * 2.0 );
#elif SPEC_D1 == 19
    return tGerstner( uv, 1.0 + gSpread, gT * 3.0 );
#elif SPEC_D1 == 9
    return tKarman( uv, 2.0 + 2.0 * gSpread, gT * 2.0 );
#elif SPEC_D1 == 10
    return tCylinderFlow( uv, gCw, 1.0 + gSpread, 0.5 * sin( gT * 0.3 ) );
#elif SPEC_D1 == 11
    return tDipole( uv, gCw, 1.0 + gSpread, gT );
#elif SPEC_D1 == 12
    return tVortexPair( uv, gCw, 2.0 + 2.0 * gSpread, gT );
#elif SPEC_D1 == 13
    return tInterference( uv, 40.0 + 20.0 * v, 1.0 + gSpread, gT * 2.0 );
#elif SPEC_D1 == 14
    return tKelvinHelmholtz( uv, 1.0 + gSpread, gT );
#elif SPEC_D1 == 8
    return tBend( uv, 1.8 * sin( gT * 0.4 + v * 6.28 ) );
#elif SPEC_D1 == 6
    return tVortexStreet( uv, 1.5 + 2.0 * gSpread, gT * 2.0 );
#elif SPEC_D1 == 7
    return tCurl( uv, 0.4 + 0.8 * gSpread, gT );
#elif SPEC_D1 == 0
    return uv;
#elif SPEC_D1 == 1
    return tTwirl( uv, gCw, 2.5 * sin( gT * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
#elif SPEC_D1 == 2
    return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gT * 4.0 );
#elif SPEC_D1 == 3
    return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gT * 8.0 );
#elif SPEC_D1 == 4
    return tWarp( uv, 0.05 + 0.15 * gSpread, gT );
#else
    return tRot( uv, vec2( 0.5 ), 0.5 * sin( gT * 0.3 + v * 6.28 ) );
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
    int   k0 = pickStage( chainAP, 72 );
    float v0 = subVar( chainAP, 72 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 1 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkA.z );
            ka = pickStage( walkA.x, 72 );
            va = subVar( walkA.x, 72 );
            kb = pickStage( walkA.y, 72 );
            vb = subVar( walkA.y, 72 );
        }
        else
        {
            float kf = walkPos( 1 ), c = floor( kf );
            walkPick( c, k0, v0, 72, 1.3, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 72, 1.3, kb, vb );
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
    int   k0 = pickStage( chainBP, 33 );
    float v0 = subVar( chainBP, 33 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 2 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkB.z );
            ka = pickStage( walkB.x, 33 );
            va = subVar( walkB.x, 33 );
            kb = pickStage( walkB.y, 33 );
            vb = subVar( walkB.y, 33 );
        }
        else
        {
            float kf = walkPos( 2 ), c = floor( kf );
            walkPick( c, k0, v0, 33, 2.9, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 33, 2.9, kb, vb );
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
    int   k0 = pickStage( chainCP, 26 );
    float v0 = subVar( chainCP, 26 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 3 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkC.z );
            ka = pickStage( walkC.x, 26 );
            va = subVar( walkC.x, 26 );
            kb = pickStage( walkC.y, 26 );
            vb = subVar( walkC.y, 26 );
        }
        else
        {
            float kf = walkPos( 3 ), c = floor( kf );
            walkPick( c, k0, v0, 26, 4.7, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 26, 4.7, kb, vb );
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
    return mix( uv, r, 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) ); // (not mirrored first: that put a crease where
                                                                      // the warp leaves the photo)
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
    int   k0 = pickStage( chainDP, 28 );
    float v0 = subVar( chainDP, 28 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 4 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkD.z );
            ka = pickStage( walkD.x, 28 );
            va = subVar( walkD.x, 28 );
            kb = pickStage( walkD.y, 28 );
            vb = subVar( walkD.y, 28 );
        }
        else
        {
            float kf = walkPos( 4 ), c = floor( kf );
            walkPick( c, k0, v0, 28, 6.1, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 28, 6.1, kb, vb );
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
/**  Stage order: the four stages are not commutative (a spiral seen through a kaleidoscope is not a kaleidoscope
 * wound into a spiral).
 *
 * @param i  The order, 0..23. (in)
 *
 * @return
 *   The order as four 2-bit stage indices (the first stage in the lowest bits).
 *
 * orderP picks one of the 24 orders (0 = A, B, C, D); the app may walk it too: then two whole chains of different order
 * are cross-faded (walkO: shown, target, fade).
 **/
int permCode( int i )
{
    if ( i == 0 )
        return 228;
    if ( i == 1 )
        return 180;
    if ( i == 2 )
        return 216;
    if ( i == 3 )
        return 120;
    if ( i == 4 )
        return 156;
    if ( i == 5 )
        return 108;
    if ( i == 6 )
        return 225;
    if ( i == 7 )
        return 177;
    if ( i == 8 )
        return 201;
    if ( i == 9 )
        return 57;
    if ( i == 10 )
        return 141;
    if ( i == 11 )
        return 45;
    if ( i == 12 )
        return 210;
    if ( i == 13 )
        return 114;
    if ( i == 14 )
        return 198;
    if ( i == 15 )
        return 54;
    if ( i == 16 )
        return 78;
    if ( i == 17 )
        return 30;
    if ( i == 18 )
        return 147;
    if ( i == 19 )
        return 99;
    if ( i == 20 )
        return 135;
    if ( i == 21 )
        return 39;
    if ( i == 22 )
        return 75;
    return 27;
} // base-4 digits: the stage at each position
uniform vec3 walkO; ///< The stage order of the app's walk: (shown order, target order, fade).
/**  Applies stage k (0 = A .. 3 = D) to a coordinate.
 *
 * @param k   The stage, 0..3. (in)
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 applyStage( int k, vec2 uv )
{
    return k == 0 ? stageA( uv ) : k == 1 ? stageB( uv )
                               : k == 2   ? stageC( uv )
                                          : stageD( uv );
}
float gPiece = 0.0; ///< 1: the picture is made of pieces
/**  Runs the four stages in the order a permutation code gives, mirroring between them.
 *
 * @param uv    The coordinate. (in)
 * @param code  The order (see permCode()). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 runOrder( vec2 uv, int code )
{
    for ( int pos = 0; pos < 4; ++pos )
    {
        uv = applyStage( ( code >> ( 2 * pos ) ) & 3, uv );
        if ( pos < 3 )
            uv = mirrorUV( uv );
    }
    return uv;
}
/**  The whole chain: the four stages in the rolled order, cross-faded to a second order while it walks.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 runChain( vec2 uv )
{
    int   o0 = pickStage( orderP, 24 ), o1 = o0;
    float f = 0.0;
    if ( walkHost > 0.5 && walkAll() )
    {
        o0 = pickStage( walkO.x, 24 );
        o1 = pickStage( walkO.y, 24 );
        f = smoothstep( 0.0, 1.0, walkO.z );
    }
    gIdW = 1.0;
    vec2 a = runOrder( uv, permCode( o0 ) );
    if ( f > 0.0 && o1 != o0 )
    {
        float gi = gIdW;
        gIdW = 1.0;
        vec2 b = runOrder( uv, permCode( o1 ) );
        gIdW = mix( gi, gIdW, f );
        a = morphMix( a, b, f );
    }
    // Never an empty chain: as the stages together approach 'none' -- or only
    // weak classes that leave the photo nearly bare (gIdW) -- a calm six-fold
    // mirror lattice fades in (a lattice, not a kaleidoscope: no centre) -- the bare photo is never shown.  Pieces are
    // a picture of their own and need none.
    if ( gIdW > 0.0 && gPiece < 0.5 )
        a = morphMix( a, tHex( tRot( mirrorUV( a ), gCw, 0.5 * gRot ), 2.5 ), gIdW ); // a flat six-fold lattice: no
                                                                                      // centre
    return a;
}
// The time tilt (tiltP): the chain's own time t0 + a x + b y across the
// picture -- a cut through its space-time volume (x, y, t), so every place
// shows another moment of the chain.  Its direction: while the app walks the
// lab, one per music section (a returning section returns to its own, eased
// over seconds: tiltA); otherwise turning slowly with the clock.  Its strength
// follows the slow swell.  0 below tiltP 0.15.  The uniforms live here (not in
// the labs' knob lists) so every lab built on these stages compiles.
uniform float tiltP;   ///< Tilt knob, 0..1.
uniform float mirrorP; ///< For the app alone: how many worlds are real kaleidoscopes: 0 one kind of ten .. 1 all.
uniform float tiltA;   ///< The tilt's direction (radians) while the app walks the lab (walkHost).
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
// ---- stage P (23.12.2026): the photo taken apart before the chain ----
// ---- pieces: the photo cut into parts, every part under a matrix of its own (stage P of the 2D chain lab) ----
// No class of this stage mirrors anything.  Each takes a place on the screen (y -0.5 .. 0.5) and returns the photo
// coordinate shown there; gPcD is the distance to the nearest joint (in screen heights), gPcS the light on the piece
// and gPcB how far the piece shows the second photo instead of the first.
uniform vec4 pieceW; ///< the world's cut (seed), the view of the pieces shown (seed), the next view (seed), the change
                     ///< to it 0..1
uniform vec4 pieceBeat[16]; ///< what the music does to the parts of each sixteenth of the bar: the low, the middle, the
                            ///< high hit that falls there (it arrives
                            // with the hit and lets go after it), and in calm music how loud the layer of the sound is
                            // that these parts belong to
/** @{ */
float gPcD = 9.0, gPcS = 1.0, gPcB = 0.0; ///< gPcD: Distance to the nearest joint between the pieces, in picture
                                          ///< heights; gPcS: The light on the piece, a factor; gPcB: Share of the
                                          ///< second photo in this piece.
/** @} */
/**  The pieces' own clock (follows the chain's time gT, integrated).
 *
 * @return
 *   The clock, in the pieces' seconds.
 **/
float pcT()
{
    return 9.0 * gT;
}
/**  Width of the picture in heights.
 *
 * @return
 *   The aspect ratio.
 **/
float pcAsp()
{
    return resolution.x / resolution.y;
}
/**  A number 0..1 of part c, salt s, that never changes while the world stands (the cut).
 *
 * @param c  The part's number (its cell). (in)
 * @param s  The salt. (in)
 *
 * @return
 *   The number, 0..1.
 **/
float pcK( vec2 c, float s )
{
    return hash21( c * 1.37 + s * 7.31 + pieceW.x * 3.17 );
}
/**  Two such numbers.
 *
 * @param c  The part's number (its cell). (in)
 * @param s  The salt. (in)
 *
 * @return
 *   The two numbers, 0..1.
 **/
vec2 pcK2( vec2 c, float s )
{
    return hash22( c * 1.13 + s * 5.17 + pieceW.x * 2.71 );
}
/**  How far part c has come on its way to the next view: the parts change one after another, each on its own smooth
 * fade.
 *
 * @param c  The part's number (its cell). (in)
 *
 * @return
 *   The progress, 0..1.
 **/
float pcGo( vec2 c )
{
    return pieceW.w <= 0.0 ? 0.0
                           : smoothstep( 0.0, 1.0, clamp( pieceW.w * 1.7 - 0.7 * hash21( c * 2.11 + 5.5 ), 0.0, 1.0 ) );
}
/**  A number 0..1 of part c, salt s, that glides to another one when the pieces take their next view.
 *
 * @param c  The part's number (its cell). (in)
 * @param s  The salt. (in)
 *
 * @return
 *   The number, 0..1.
 **/
float pcH( vec2 c, float s )
{
    return mix( hash21( c * 1.37 + s * 7.31 + pieceW.y * 3.17 ), hash21( c * 1.37 + s * 7.31 + pieceW.z * 3.17 ),
                pcGo( c ) );
}
/**  Two such numbers.
 *
 * @param c  The part's number (its cell). (in)
 * @param s  The salt. (in)
 *
 * @return
 *   The two numbers, 0..1.
 **/
vec2 pcH2( vec2 c, float s )
{
    return mix( hash22( c * 1.13 + s * 5.17 + pieceW.y * 2.71 ), hash22( c * 1.13 + s * 5.17 + pieceW.z * 2.71 ),
                pcGo( c ) );
}
/**  What the music does to part id: every part has a place of its own in the bar, for as long as the world stands, so
 * the pattern of the drums wanders through the parts instead of moving them all at once.
 *
 * @param id  The part's number (its cell). (in)
 *
 * @return
 *   x the low, y the middle, z the high hit, w the layer of the sound, each 0..1.
 **/
vec4 pcBeat( vec2 id )
{
    return pieceBeat[int( 15.99 * pcK( id, 61.0 ) )];
}
/**  Its turn: the middle hit tilts the part one way or the other.
 *
 * @param id  The part's number (its cell). (in)
 * @param b   What the music does to it (pcBeat()). (in)
 *
 * @return
 *   The angle, in radians.
 **/
float pcTilt( vec2 id, vec4 b )
{
    return 0.11 * b.y * ( pcK( id, 62.0 ) < 0.5 ? -1.0 : 1.0 );
}
/**  Its closeness: the low hit and the layer bring the picture in the part nearer.
 *
 * @param b  What the music does to it (pcBeat()). (in)
 *
 * @return
 *   A factor for the size of what it shows, below 1: nearer.
 **/
float pcNear( vec4 b )
{
    return 1.0 - 0.08 * b.x - 0.06 * b.w;
}
/**  Its light: the high hit and the layer.
 *
 * @param b  What the music does to it (pcBeat()). (in)
 *
 * @return
 *   A factor for its light.
 **/
float pcLit( vec4 b )
{
    return 1.0 + 0.28 * b.z + 0.26 * b.w;
}
/**  How far the picture is taken apart, 0.3 (nearly whole) .. 1: a slow breath, so a broken photo finds together
 * again.
 *
 * @return
 *   The share, 0.3..1.
 **/
float pcBr()
{
    return 0.65 - 0.35 * cos( 0.05 * pcT() + 2.0 + 6.2832 * pcK( vec2( 9.0, 4.0 ), 90.0 ) );
}
/**  Which photo part id shows: in every second world some of the parts take the second one (gPcB).
 *
 * @param id  The part's number (its cell). (in)
 **/
void pcPhoto( vec2 id )
{
    float w = pcK( vec2( 5.0, 8.0 ), 92.0 ), s = w < 0.45 ? 0.0 : w < 0.8 ? 0.34
                                                                          : 0.5;
    if ( s <= 0.0 )
        return;
    float a = hash21( id * 1.37 + 340.0 + pieceW.y * 3.17 ) < s ? 1.0 : 0.0,
          b = hash21( id * 1.37 + 340.0 + pieceW.z * 3.17 ) < s ? 1.0 : 0.0;
    gPcB = mix( a, b, pcGo( id ) );
}
/**  The whole photo on the whole screen.
 *
 * @param p  The pixel (screenP()). (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcWhole( vec2 p )
{
    return 0.5 + p * vec2( 1.0 / pcAsp(), 1.0 ) * 0.92;
}
/**  A window of its own somewhere in the photo for part id: s the place inside the part, r the part's radius.
 *
 * @param id  The part's number (its cell). (in)
 * @param s   The place inside the part, from its middle. (in)
 * @param r   The part's radius. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcCrop( vec2 id, vec2 s, float r )
{
    pcPhoto( id );
    vec2  a = vec2( 1.0 / pcAsp(), 1.0 );
    float z = mix( 0.45, 1.2, pcH( id, 35.0 ) ), T = pcT();
    vec2  e = min( r * z * a, vec2( 0.5 ) );
    vec4  b = pcBeat( id );
    gPcS *= pcLit( b );
    vec2 at = 0.06 + 0.88 * pcH2( id, 36.0 )
              + 0.05 * vec2( sin( 0.09 * T + 6.2832 * pcK( id, 38.0 ) ), cos( 0.08 * T + 6.2832 * pcK( id, 39.0 ) ) );
    return mix( e, 1.0 - e, at )
           + rot2( 2.4 * ( pcH( id, 37.0 ) - 0.5 ) + 0.10 * sin( 0.11 * T + 6.2832 * pcK( id, 31.0 ) )
                   + pcTilt( id, b ) )
                 * s * z * pcNear( b ) * a;
}
/**  The photo seen through part id: either a window of its own (pcCrop), or the part's share of the one photo, moved
 * and turned about the part's own middle -- the world's cut decides which.
 *
 * @param id  The part's number (its cell). (in)
 * @param p   The pixel (screenP()). (in)
 * @param s   The place inside the part, from its middle. (in)
 * @param r   The part's radius. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcView( vec2 id, vec2 p, vec2 s, float r )
{
    gPcS *= 0.80 + 0.36 * pcH( id, 45.0 );
    if ( pcK( vec2( 7.0, 3.0 ), 91.0 ) < 0.6 )
        return pcCrop( id, s, r );
    pcPhoto( id );
    float br = pcBr();
    vec4  b = pcBeat( id );
    gPcS *= pcLit( b );
    float an = br * ( 2.2 * ( pcH( id, 33.0 ) - 0.5 ) + 0.12 * sin( 0.11 * pcT() + 6.2832 * pcK( id, 31.0 ) ) )
               + pcTilt( id, b );
    vec2  q = p - s + br * 0.34 * ( pcH2( id, 32.0 ) - 0.5 )
              + rot2( an ) * s * mix( 1.0, mix( 0.6, 1.15, pcH( id, 34.0 ) ), br ) * pcNear( b );
    return pcWhole( q * 0.94 );
}
/**  A whole picture under a matrix of its own: view id of the full screen, slightly turned, a close or a wide look.
 *
 * @param id  The picture's number. (in)
 * @param p   The pixel (screenP()). (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcSheet( vec2 id, vec2 p )
{
    pcPhoto( id );
    float z = mix( 0.42, 0.84, pcH( id, 41.0 ) ), T = pcT();
    vec4  b = pcBeat( id );
    gPcS *= pcLit( b );
    vec2 at = mix( vec2( 0.5 * z + 0.04 ), vec2( 0.96 - 0.5 * z ), pcH2( id, 42.0 ) );
    return at
           + rot2( 0.7 * ( pcH( id, 43.0 ) - 0.5 ) + 0.05 * sin( 0.07 * T + 6.2832 * pcK( id, 44.0 ) ) ) * p * z
                 * pcNear( b ) * vec2( 1.0 / pcAsp(), 1.0 );
}
/**  The nearest centre of a hexagonal lattice (distance 1 between centres): the centre (xy) and the place in the cell
 * (zw).
 *
 * @param q  The point in cells. (in)
 *
 * @return
 *   The point inside its hexagon and the hexagon's number.
 **/
vec4 pcHex( vec2 q )
{
    vec2 r = vec2( 1.0, 1.7320508 ), h = 0.5 * r, a = mod( q, r ) - h, b = mod( q - h, r ) - h;
    vec2 g = dot( a, a ) < dot( b, b ) ? a : b;
    return vec4( q - g, g );
}
/**  An axis cut at uneven places: the part's number, its middle and the distance to the nearer cut; m > 0: the
 * numbers repeat after m parts (a circle).
 *
 * @param x     The place along the line. (in)
 * @param salt  The salt of the cut. (in)
 * @param m     Shortest piece, 0..1. (in)
 *
 * @return
 *   The piece's number, the place in it and its length.
 **/
vec3 pcCut( float x, float salt, float m )
{
    float k = floor( x ), w = m > 0.0 ? m : 65536.0;
    if ( x < k + 0.6 * ( pcK( vec2( mod( k, w ), salt ), 8.0 ) - 0.5 ) )
        k -= 1.0;
    float hi = k + 1.0 + 0.6 * ( pcK( vec2( mod( k + 1.0, w ), salt ), 8.0 ) - 0.5 );
    if ( x > hi )
    {
        k += 1.0;
        hi = k + 1.0 + 0.6 * ( pcK( vec2( mod( k + 1.0, w ), salt ), 8.0 ) - 0.5 );
    }
    float lo = k + 0.6 * ( pcK( vec2( mod( k, w ), salt ), 8.0 ) - 0.5 );
    return vec3( mod( k, w ), 0.5 * ( lo + hi ), min( x - lo, hi - x ) );
}
/**  The smaller of two components.
 *
 * @param e  The two. (in)
 *
 * @return
 *   The smaller one.
 **/
float pcMin( vec2 e )
{
    return min( e.x, e.y );
}

/**  -- cut: the picture taken apart -- Collage: uneven scraps lying side by side, slowly shouldering each other.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcCollage( vec2 p, float v )
{
    float n = mix( 1.9, 5.0, v ), T = pcT(), d1 = 9.0, d2 = 9.0;
    vec2  q = p * n, ip = floor( q ), id = vec2( 0.0 ), cc = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = ip + vec2( i, j ),
                  o = c + 0.5 + 0.36 * sin( 6.2832 * pcK2( c, 1.0 ) + 0.13 * T * ( 0.6 + pcK( c, 2.0 ) ) );
            float d = length( q - o );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                id = c;
                cc = o;
            }
            else
                d2 = min( d2, d );
        }
    gPcD = 0.5 * ( d2 - d1 ) / n;
    return pcView( id, p, ( q - cc ) / n, 0.8 / n );
}
/**  Strips: the photo cut into slanting strips, straight or wavy, each sliding along its neighbour.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcStrips( vec2 p, float v )
{
    float an = 3.1416 * pcK( vec2( 1.0 ), 1.0 ), n = mix( 4.0, 14.0, v ), T = pcT(), br = pcBr();
    vec2  q = rot2( -an ) * p;
    if ( pcK( vec2( 2.0 ), 1.0 ) > 0.5 )
        q.x += 0.06 * sin( 5.0 * q.y + 0.05 * T );
    float k = floor( q.x * n ), f = q.x * n - k;
    gPcD = min( f, 1.0 - f ) / n;
    float sh = 0.6 * br * ( pcH( vec2( k, 1.0 ), 2.0 ) - 0.5 )
               + 0.12 * sin( T * ( 0.06 + 0.06 * pcK( vec2( k, 2.0 ), 1.0 ) ) + 6.2832 * pcK( vec2( k, 3.0 ), 1.0 ) );
    float z = mix( 1.0, mix( 0.7, 1.15, pcH( vec2( k, 4.0 ), 1.0 ) ), br );
    vec4  b = pcBeat( vec2( k, 6.0 ) );
    gPcS *= pcLit( b );
    z *= pcNear( b );
    sh += 0.4 * pcTilt( vec2( k, 6.0 ), b );
    vec2 l = vec2( ( k + 0.5 + ( f - 0.5 ) * z ) / n + 0.3 * br * ( pcH( vec2( k, 5.0 ), 1.0 ) - 0.5 ), q.y * z + sh );
    return pcWhole( rot2( an ) * l * 0.86 );
}
/**  Patchwork: squares cut into smaller squares, some once, some three times.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPatch( vec2 p, float v )
{
    float b = mix( 1.0, 2.2, v ), s = 1.0;
    vec2  q = p * b + vec2( 0.012 * pcT(), 0.5 + 0.1 * sin( 0.03 * pcT() ) ), c = floor( q );
    for ( int i = 0; i < 3; ++i )
    {
        if ( pcK( c + float( i ) * 17.0, 9.0 ) < 0.42 )
            break;
        s *= 2.0;
        c = floor( q * s ) / s;
    }
    vec2 f = ( q - c ) * s;
    gPcD = pcMin( min( f, 1.0 - f ) ) / ( s * b );
    return pcView( c + 0.31 * s, p, ( f - 0.5 ) / ( s * b ), 0.72 / ( s * b ) );
}
/**  Courses of bricks, every course sliding at its own pace.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcBricks( vec2 p, float v )
{
    float h = 1.0 / mix( 3.5, 9.0, v ), L = h * mix( 1.5, 2.6, pcK( vec2( 1.0 ), 3.0 ) ), T = pcT();
    float row = floor( p.y / h ),
          x = p.x / L + 0.5 * mod( row, 2.0 ) + 0.045 * T * ( pcK( vec2( row, 1.0 ), 3.0 ) - 0.5 );
    vec2  f = vec2( fract( x ), fract( p.y / h ) );
    gPcD = pcMin( min( f, 1.0 - f ) * vec2( L, h ) );
    return pcView( vec2( floor( x ), row ), p, ( f - 0.5 ) * vec2( L, h ), 0.5 * length( vec2( L, h ) ) );
}
/**  Hexagons, or round wheels turning in a photo that stands still.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcWheels( vec2 p, float v )
{
    float n = mix( 2.0, 6.0, v ), T = pcT();
    vec4  h = pcHex( p * n + 0.013 * T * vec2( 0.6, 1.0 ) );
    vec2  id = floor( h.xy * vec2( 2.0, 1.1547 ) + 0.5 ), s = h.zw / n;
    if ( pcK( vec2( 3.0 ), 5.0 ) < 0.5 )
    {
        float r = length( h.zw );
        gPcD = abs( 0.455 - r ) / n;
        if ( r > 0.455 )
        {
            gPcS = 0.72;
            return pcWhole( p );
        }
        vec4 b = pcBeat( id );
        gPcS *= pcLit( b );
        return pcWhole(
            p - s
            + rot2( 0.22 * T * ( pcK( id, 6.0 ) - 0.5 ) + 5.0 * pcBr() * ( pcH( id, 7.0 ) - 0.5 ) + pcTilt( id, b ) )
                  * s * pcNear( b ) );
    }
    gPcD = ( 0.5 - max( abs( h.z ), dot( abs( h.zw ), vec2( 0.5, 0.8660254 ) ) ) ) / n;
    return pcView( id, p, s, 0.58 / n );
}
/**  Triangles.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcTriangles( vec2 p, float v )
{
    float n = mix( 1.7, 5.0, v );
    vec2  q = p * n + 0.02 * pcT() * vec2( 1.0, 0.3 ), u = vec2( q.x - 0.5773503 * q.y, 1.1547005 * q.y ),
          c = floor( u ), f = u - c;
    bool  lo = f.x + f.y < 1.0;
    vec3  b = lo ? vec3( f, 1.0 - f.x - f.y ) : vec3( 1.0 - f, f.x + f.y - 1.0 );
    gPcD = 0.866 * min( b.x, min( b.y, b.z ) ) / n;
    vec2 g = f - ( lo ? vec2( 0.3333333 ) : vec2( 0.6666667 ) );
    return pcView( c + ( lo ? 0.0 : 0.37 ), p, vec2( g.x + 0.5 * g.y, 0.8660254 * g.y ) / n, 0.58 / n );
}
/**  Rings: the picture cut into rings like the dial of a safe, each turned; now and then they all line up.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcRings( vec2 p, float v )
{
    float w = 0.9 / mix( 5.0, 14.0, v ), T = pcT(), br = pcBr();
    vec2  c = 0.22 * vec2( sin( 0.021 * T + 6.2832 * pcK( vec2( 1.0 ), 4.0 ) ), 0.7 * cos( 0.017 * T ) ), q = p - c;
    float r = length( q ) / w, k = floor( r ), f = r - k;
    gPcD = min( f, 1.0 - f ) * w;
    vec4 b = pcBeat( vec2( k, 6.0 ) );
    gPcS *= pcLit( b );
    float an = 2.4 * br * ( pcH( vec2( k, 1.0 ), 5.0 ) - 0.5 ) + 0.16 * sin( 0.09 * T + 2.4 * k )
               + pcTilt( vec2( k, 6.0 ), b ) + 0.05 * b.x;
    return pcWhole( ( c + rot2( an ) * q ) * 0.78 );
}
/**  Broken glass: shards around the place of the blow, pushed outward and tilted.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcShards( vec2 p, float v )
{
    float ns = floor( mix( 7.0, 16.0, v ) ), br = pcBr();
    vec2  c0 = vec2( 0.5, 0.3 ) * ( pcK2( vec2( 1.0 ), 6.0 ) - 0.5 ), q = p - c0;
    float r = max( length( q ), 1e-4 );
    vec3  a = pcCut( atan( q.y, q.x ) * ns / 6.2831853, 1.0, ns ),
          b = pcCut( 1.5 * log2( 1.0 + r / 0.16 ), 2.0 + a.x, 0.0 );
    float am = a.y * 6.2831853 / ns, rm = 0.16 * ( exp2( b.y / 1.5 ) - 1.0 );
    vec2  cm = rm * vec2( cos( am ), sin( am ) ), id = vec2( a.x, b.x ), s = q - cm;
    gPcD = min( a.z * 6.2831853 / ns * r, b.z * ( r + 0.16 ) * 0.6931 / 1.5 );
    vec2 o = br * ( 0.10 + 0.14 * pcH( id, 1.0 ) ) * cm / max( rm, 0.05 ) * 0.8;
    vec4 hit = pcBeat( id );
    gPcS = ( 0.86 + 0.28 * pcH( id, 2.0 ) ) * pcLit( hit );
    o += 0.035 * hit.x * cm / max( rm, 0.05 );
    return pcWhole( ( c0 + cm - o
                      + rot2( pcTilt( id, hit ) + br * 1.3 * ( pcH( id, 3.0 ) - 0.5 )
                              + 0.05 * sin( 0.1 * pcT() + 9.0 * pcK( id, 4.0 ) ) )
                            * s * mix( 1.0, 0.75, br ) )
                    * 0.96 );
}
/**  Basketwork: bands of the photo passing over and under each other.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcWeave( vec2 p, float v )
{
    float n = mix( 2.6, 7.0, v ), T = pcT(), w = 0.42;
    vec2 q = rot2( 1.5708 * pcK( vec2( 1.0 ), 7.0 ) + 0.06 * sin( 0.03 * T ) ) * p * n, c = floor( q ), f = q - c - 0.5;
    bool  over = mod( c.x + c.y, 2.0 ) < 1.0, inv = abs( f.x ) < w, inh = abs( f.y ) < w, up = inv && ( over || !inh );
    if ( !inv && !inh )
    {
        gPcD = 0.0;
        gPcS = 0.1;
        return pcWhole( p );
    }
    float across = up ? f.x : f.y, along = up ? f.y : f.x;
    gPcD = ( w - abs( across ) ) / n;
    gPcS = up == over ? 0.86 + 0.26 * cos( 3.1416 * along ) : 0.42 + 0.95 * abs( along );
    vec2  id = up ? vec2( c.x, 1.0 ) : vec2( c.y, 40.0 );
    float sl = 0.22 * sin( 0.05 * T * ( 0.5 + pcK( id, 1.0 ) ) + 6.2832 * pcK( id, 2.0 ) )
               + 0.5 * ( pcH( id, 5.0 ) - 0.5 );
    vec2  g = up ? vec2( across, q.y ) / n : vec2( q.x, across ) / n;
    vec2  at = 0.5 + ( 0.9 * pcH2( id, 3.0 ) - 0.45 ) * ( up ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) );
    return at + ( g + ( up ? vec2( 0.0, sl ) : vec2( sl, 0.0 ) ) ) * vec2( 1.0 / pcAsp(), 1.0 ) * 0.8;
}
/**  Bubbles: round windows of every size over the photo, each another turn and another closeness.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcBubbles( vec2 p, float v )
{
    float T = pcT(), n = mix( 1.1, 2.0, v );
    gPcS = 0.6;
    float dn = 9.0;
    for ( int l = 0; l < 3; ++l )
    {
        vec2 q = p * n + 0.05 * vec2( sin( 0.05 * T + float( l ) ), cos( 0.043 * T + 2.0 * float( l ) ) ),
             ip = floor( q );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2  c = ip + vec2( i, j ), id = c + float( l ) * 31.0;
                float R = mix( 0.20, 0.46, pcK( id, 1.0 ) );
                vec2  o = c + 0.5
                          + ( 0.48 - R ) * sin( 6.2832 * pcK2( id, 2.0 ) + 0.16 * T * ( 0.5 + pcK2( id, 3.0 ) ) ),
                      s = q - o;
                float d = length( s );
                if ( d < R )
                {
                    gPcD = min( dn, ( R - d ) / n );
                    gPcS = 1.12 - 0.34 * d * d / ( R * R );
                    return pcCrop( id, s / n * ( 0.8 + 0.35 * d * d / ( R * R ) ), R / n );
                }
                dn = min( dn, ( d - R ) / n );
            }
        n *= 1.9;
    }
    gPcD = dn;
    return pcWhole( p );
}
/**  Sliding puzzle: whole rows, then whole columns move by whole tiles, four times, and back again.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcSlide( vec2 p, float v )
{
    float n = floor( mix( 3.0, 7.99, v ) ),
          u = 4.0 * abs( 2.0 * fract( 0.011 * pcT() + pcK( vec2( 1.0 ), 9.0 ) ) - 1.0 );
    vec2  q = p * n, e = q;
    bool  first = true;
    for ( int j = 3; j >= 0; --j )
    {
        float g = smoothstep( 0.0, 1.0, u - float( j ) );
        if ( g <= 0.0 )
            continue;
        bool  row = ( j & 1 ) == 0;
        float sh = floor( pcK( vec2( floor( row ? q.y : q.x ), float( j ) ), 4.0 ) * 5.0 ) - 2.0;
        if ( row )
            q.x -= g * sh;
        else
            q.y -= g * sh;
        if ( first )
            e = q;
        first = false;
    }
    e = fract( e );
    gPcD = pcMin( min( e, 1.0 - e ) ) / n;
    return pcWhole( q / n * 0.94 );
}
/**  Paper cut: sheets of paper on top of each other, cut along the heights of a landscape, every sheet another view.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPaper( vec2 p, float v )
{
    float n = mix( 5.0, 11.0, v ), T = pcT();
    vec3  h;
    for ( int i = 0; i < 3; ++i )
    {
        vec2  q = p + ( i == 1 ? vec2( 0.004, 0.0 ) : i == 2 ? vec2( 0.0, 0.004 )
                                                             : vec2( 0.0 ) )
                  + 40.0 * pcK2( vec2( 1.0 ), 1.0 );
        float w = valueNoise2( q * 1.7 + vec2( 0.014 * T, 0.0 ) )
                  + 0.4 * valueNoise2( q * 4.1 - vec2( 0.0, 0.011 * T ) );
        if ( i == 0 )
            h.x = w;
        else if ( i == 1 )
            h.y = w;
        else
            h.z = w;
    }
    float g = max( length( h.yz - h.x ) / 0.004 * n, 0.6 ), l = h.x * n, k = floor( l ), f = l - k;
    gPcD = min( f, 1.0 - f ) / g;
    gPcS = mix( 0.45, 1.0, smoothstep( 0.0, 0.05, ( 1.0 - f ) / g ) ) * ( 0.8 + 0.3 * k / n ); // the sheet above throws
                                                                                               // its shadow
    return pcSheet( vec2( k, 3.0 ), p );
}
/**  Corners: an L of four small Ls, each again of four -- every step a quarter turn.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcCorners( vec2 p, float v )
{
    float sc = 1.0, z = 0.94 / pcAsp() * 2.0;
    vec2  q = vec2( 1.0, 0.5 ) + p * z * 0.98 * vec2( 1.0, min( 1.0, 1.0 / z ) ), id = vec2( 1.0 );
    int   lv = 2 + int( v * 2.99 );
    for ( int i = 0; i < lv; ++i )
    {
        vec2  c = q - 0.5;
        float w = 0.0;
        if ( c.x > 0.0 && c.y > 0.0 && c.x < 1.0 && c.y < 1.0 && !( q.x > 1.0 && q.y > 1.0 ) )
        {
            q = c * 2.0;
            w = 1.0;
        }
        else if ( q.x < 1.0 && q.y < 1.0 )
            q *= 2.0;
        else if ( q.x >= 1.0 )
        {
            q = vec2( q.x - 1.0, q.y ) * 2.0;
            q = vec2( q.y, 2.0 - q.x );
            w = 2.0;
        }
        else
        {
            q = vec2( q.x, q.y - 1.0 ) * 2.0;
            q = vec2( 2.0 - q.y, q.x );
            w = 3.0;
        }
        sc *= 2.0;
        id = id * 4.0 + w;
    }
    float d = min( pcMin( q ), pcMin( 2.0 - q ) );
    d = min( d, length( max( 1.0 - q, 0.0 ) ) );
    gPcD = d / ( sc * z );
    return pcView( mod( id, 977.0 ), p, ( q - 0.9 ) / ( sc * z ), 1.2 / ( sc * z ) );
}
/**  Sunflower: the seeds of a flower head, every seed a window; new ones are born in the middle and drift outward.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcSunflower( vec2 p, float v )
{
    float cs = mix( 0.10, 0.045, v ), t = 0.10 * pcT(), tb = floor( t ), fr = t - tb;
    vec2  q = p - vec2( 0.45, 0.2 ) * ( pcK2( vec2( 1.0 ), 2.0 ) - 0.5 );
    float n = max( dot( q, q ) / ( cs * cs ) - fr, 0.2 ), th = atan( q.y, q.x ) + 2.3999632 * tb;
    float k = max( 2.0, floor( log( 4.0 * n * 3.14159265 * 2.236068 ) / 0.9624237 ) ); // the pair of Fibonacci spirals
                                                                                       // seen at this radius
    float f0 = floor( exp( 0.4812118 * k ) / 2.236068 + 0.5 ),
          f1 = floor( exp( 0.4812118 * ( k + 1.0 ) ) / 2.236068 + 0.5 );
    float a0 = 6.2831853 * ( f0 * 0.38196601 - floor( f0 * 0.38196601 + 0.5 ) ),
          a1 = 6.2831853 * ( f1 * 0.38196601 - floor( f1 * 0.38196601 + 0.5 ) );
    th -= 6.2831853 * floor( th / 6.2831853 );
    float de = a0 * f1 - a1 * f0;
    vec2  u = floor( vec2( f1 * th - a1 * n, -f0 * th + a0 * n ) / de ), cc = vec2( 0.0 );
    float d1 = 9.0, d2 = 9.0, id = 0.0;
    for ( int j = -1; j <= 2; ++j )
        for ( int i = -1; i <= 2; ++i )
        {
            float m = floor( ( u.x + float( i ) ) * f0 + ( u.y + float( j ) ) * f1 + 0.5 );
            if ( m < 0.0 )
                continue;
            float an = 2.3999632 * ( m - tb ), r = cs * sqrt( m + fr );
            vec2  o = r * vec2( cos( an ), sin( an ) );
            // a newborn seed starts behind the others and takes its place without a jump
            float d = length( q - o ) + 1.15 * cs * ( 1.0 - smoothstep( 0.0, 1.0, m + fr ) );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                id = m - tb;
                cc = o;
            }
            else if ( d > d1 + 1e-5 )
                d2 = min( d2, d );
        }
    gPcD = 0.5 * ( d2 - d1 );
    gPcS = 1.08 - 0.3 * smoothstep( 0.0, 1.0, d1 / cs );
    return pcView( vec2( id, 5.0 ), p, q - cc, cs );
}
/**  Jigsaw puzzle.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcJigsaw( vec2 p, float v )
{
    float n = mix( 2.6, 6.5, v ), T = pcT();
    vec2  q = p * n + 0.5, c = floor( q ), f = q - c - 0.5, id = c;
    float d = 9.0;
    for ( int e = 0; e < 4; ++e )
    {
        vec2  ax = e < 2 ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 );
        float sd = ( e & 1 ) == 0 ? -0.5 : 0.5, side = sd > 0.0 ? 1.0 : 0.0;
        vec2  ed = ( c + ax * side ) * 2.0 + ax;
        float o = pcK( ed, 3.0 ) < 0.5 ? -1.0 : 1.0; // the knob points along +ax or -ax
        vec2  m = ax * ( sd + 0.085 * o ) + ax.yx * 0.16 * ( pcK( ed, 4.0 ) - 0.5 );
        float l = length( f - m ) - 0.13;
        if ( sd * o < 0.0 )
        { // the neighbour's knob reaches in here
            if ( l < 0.0 )
            {
                id = c + ax * ( sd > 0.0 ? 1.0 : -1.0 );
                d = -l;
                break;
            }
            d = min( d, min( l, 0.5 - sign( sd ) * dot( f, ax ) ) );
        }
        else if ( l > 0.0 )
            d = min( d, 0.5 - sign( sd ) * dot( f, ax ) ); // its own knob: no joint across the neck
    }
    gPcD = d / n;
    vec2 s = ( q - id - 0.5 ) / n;
    return pcView( id, p, s, 0.8 / n );
}
/**  Rectangles of every size, their borders slowly moving.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcMondrian( vec2 p, float v )
{
    float a = pcAsp(), T = pcT(), id = 1.0;
    vec2  lo = vec2( -0.5 * a, -0.5 ), hi = -lo, sz = vec2( a, 1.0 );
    int   lv = 4 + int( v * 3.99 );
    for ( int i = 0; i < lv; ++i )
    {
        float h = pcK( vec2( id, 1.0 ), 9.0 ), t = mix( 0.3, 0.7, pcK( vec2( id, 2.0 ), 9.0 ) );
        if ( i > 2 && h < 0.18 )
            break;
        bool  ver = sz.x > 1.25 * sz.y || ( sz.y < 1.25 * sz.x && h > 0.55 );
        float tm = t + 0.13 * sin( 0.08 * T * ( 0.6 + h ) + 6.2832 * pcK( vec2( id, 3.0 ), 9.0 ) );
        float x = ver ? mix( lo.x, hi.x, tm ) : mix( lo.y, hi.y, tm );
        bool  up = ( ver ? p.x : p.y ) > x;
        if ( ver )
        {
            if ( up )
                lo.x = x;
            else
                hi.x = x;
            sz.x *= up ? 1.0 - t : t;
        }
        else
        {
            if ( up )
                lo.y = x;
            else
                hi.y = x;
            sz.y *= up ? 1.0 - t : t;
        }
        id = 2.0 * id + ( up ? 1.0 : 0.0 );
    }
    gPcD = pcMin( min( p - lo, hi - p ) );
    return pcView( vec2( id, 6.0 ), p, p - 0.5 * ( lo + hi ), 0.5 * length( hi - lo ) );
}
/**  Turning lamellae: a billboard of square prisms, each turning to its next picture a moment after its neighbour.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcLamellae( vec2 p, float v )
{
    float n = mix( 3.5, 11.0, v ), T = pcT();
    bool  fl = pcK( vec2( 1.0 ), 2.0 ) < 0.4;
    vec2  q = fl ? p.yx : p;
    float x = q.x * n, k = floor( x ), t = 0.055 * T - 0.07 * k + 40.0, j = floor( t ),
          ph = 1.5707963 * smoothstep( 0.35, 1.0, t - j );
    float c = cos( ph ), s = sin( ph ), w = c + s, y = ( x - k ) * w, u;
    bool  nx = y > c;
    u = nx ? ( y - c ) / max( s, 1e-3 ) : y / max( c, 1e-3 );
    gPcD = min( min( x - k, k + 1.0 - x ), max( abs( y - c ), ( 1.0 - s ) * 0.2 ) ) / n;
    gPcS = mix( 0.35, 1.0, nx ? s : c );
    q.x = ( k + u ) / n;
    return pcSheet( vec2( nx ? float( int( j ) + 1 ) : j, 7.0 ), fl ? q.yx : q );
}
/**  Shingles: rows of round scales lying over each other like on a roof or a fish.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcShingles( vec2 p, float v )
{
    float n = mix( 2.4, 6.5, v ), R = 0.57;
    vec2  q = rot2( 0.5 * ( pcK( vec2( 1.0 ), 3.0 ) - 0.5 ) ) * p * n + vec2( 0.0, 0.03 * pcT() ), c = vec2( 0.0 );
    float r0 = floor( q.y / 0.5 ) - 1.0;
    for ( int j = 0; j < 4; ++j )
    {
        float r = r0 + float( j ), o = 0.5 * mod( r, 2.0 );
        c = vec2( floor( q.x - o + 0.5 ) + o, 0.5 * r );
        if ( length( q - c ) < R )
            break;
    }
    vec2 s = q - c;
    gPcD = max( R - length( s ), 0.0 ) / n;
    gPcS = mix( 1.12, 0.5, smoothstep( -0.35, 0.5, s.y / R ) );
    return pcView( c * 2.0, p, s / n, R / n );
}

/**  -- space: matrices with depth -- The photo as a dim background behind things in space.
 *
 * @param p   The pixel (screenP()). (in)
 * @param sh  The light on it. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcBack( vec2 p, float sh )
{
    gPcS = sh;
    return pcWhole( p * 0.9 );
}
/**  Sheets floating in space, each turned its own way.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcSheets( vec2 p, float v )
{
    vec3  rd = vec3( p, 0.9 );
    float T = pcT(), tb = 1e9, ds = 9.0;
    int   n = 6 + int( v * 7.99 );
    vec2  uv = pcBack( p, 0.32 );
    for ( int k = 0; k < n; ++k )
    {
        float fk = float( k ), z = 0.8 + 1.9 * fk / float( n );
        vec2  id = vec2( fk, 1.0 );
        vec3  c = vec3( ( pcK2( id, 1.0 ) - 0.5 ) * vec2( 1.9, 1.05 ) * z
                            + 0.09 * vec2( sin( 0.08 * T + fk ), cos( 0.07 * T + 2.0 * fk ) ),
                        z );
        float ay = 1.7 * ( pcK( id, 2.0 ) - 0.5 ) + 0.4 * sin( 0.07 * T + 1.3 * fk ),
              ax = 1.1 * ( pcK( id, 3.0 ) - 0.5 ) + 0.3 * sin( 0.06 * T + fk );
        vec3  ex = vec3( cos( ay ), 0.0, sin( ay ) ),
              ey = vec3( -sin( ax ) * sin( ay ), cos( ax ), sin( ax ) * cos( ay ) ), nn = cross( ex, ey );
        float dn = dot( rd, nn ), t = dot( c, nn ) / ( abs( dn ) < 1e-4 ? 1e-4 : dn );
        if ( t <= 0.0 || t >= tb )
            continue;
        vec3 h = rd * t - c;
        vec2 l = vec2( dot( h, ex ), dot( h, ey ) ), e = vec2( 0.34, 0.24 ) - abs( l );
        if ( pcMin( e ) <= 0.0 )
            continue;
        tb = t;
        ds = pcMin( e ) * 0.9 / t * abs( nn.z );
        gPcS = 0.42 + 0.72 * abs( nn.z ) - 0.15 * fk / float( n );
        uv = pcCrop( id, l, 0.42 );
    }
    gPcD = ds;
    return uv;
}
/**  Folding screen: panels to and fro in perspective, the picture running over the folds.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcScreen( vec2 p, float v )
{
    float n = mix( 2.2, 6.0, v ), T = pcT(), s = p.x * n + 0.03 * T, k = floor( s ), f = s - k;
    float am = 0.34 + 0.16 * sin( 0.09 * T ),
          z0 = 1.0 + am * ( 1.0 - 2.0 * mod( k, 2.0 ) ) * ( 0.6 + 0.6 * pcK( vec2( k, 1.0 ), 1.0 ) );
    float z1 = 1.0
               - am * ( 1.0 - 2.0 * mod( k, 2.0 ) ) * ( 0.6 + 0.6 * pcK( vec2( float( int( k ) + 1 ), 1.0 ), 1.0 ) );
    float t = f * z0 / ( f * z0 + ( 1.0 - f ) * z1 ), z = 1.0 / ( ( 1.0 - f ) / z0 + f / z1 );
    gPcD = min( f, 1.0 - f ) / n;
    gPcS = 0.84 + 0.36 * ( z0 - z1 );
    if ( pcK( vec2( 2.0 ), 1.0 ) < 0.5 )
        return pcCrop( vec2( k, 2.0 ), vec2( ( t - 0.5 ) / n, p.y * z * 0.8 ), 0.6 );
    return pcWhole( vec2( ( k + t - 0.03 * T ) / n, p.y * z ) * 0.72 );
}
/**  Building blocks: a wall of cubes, every side of every cube another view.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcBlocks( vec2 p, float v )
{
    float n = mix( 1.3, 3.6, v );
    vec4  h = pcHex( p * n + 0.02 * pcT() * vec2( 0.3, 1.0 ) );
    vec2  id = floor( h.xy * vec2( 2.0, 1.1547 ) + 0.5 ), g = h.zw, a = vec2( 0.5, 0.28867513 ),
          b = vec2( -0.5, 0.28867513 ), c = vec2( 0.0, -0.57735027 );
    float an = atan( g.y, g.x );
    int   w = an > 0.5235988 && an < 2.6179939 ? 0 : ( an >= 2.6179939 || an < -1.5707963 ? 1 : 2 );
    vec2  e1 = w == 0 ? a : w == 1 ? b
                                   : c,
          e2 = w == 0 ? b : w == 1 ? c
                                   : a;
    vec2  l = vec2( g.x * e2.y - g.y * e2.x, g.y * e1.x - g.x * e1.y ) / ( e1.x * e2.y - e1.y * e2.x );
    gPcD = pcMin( min( l, 1.0 - l ) ) * 0.5 / n;
    gPcS = w == 0 ? 1.12 : w == 1 ? 0.78
                                  : 0.5;
    return pcCrop( id + float( w ) * 53.0, ( l - 0.5 ) * 0.7 / n, 0.5 / n );
}
/**  A corridor hung with pictures on all four walls, walked through.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcCorridor( vec2 p, float v )
{
    float T = pcT();
    vec3  rd = vec3( rot2( 0.25 * sin( 0.031 * T ) ) * p - 0.06 * vec2( sin( 0.05 * T ), cos( 0.04 * T ) ), 0.62 );
    vec2  w = vec2( 0.72, 0.5 ), c = vec2( 0.22 * sin( 0.047 * T ), 0.12 * cos( 0.039 * T ) );
    vec2  tt = ( sign( rd.xy ) * w - c ) / ( abs( rd.xy ) + 1e-5 )
               * vec2( rd.x < 0.0 ? -1.0 : 1.0, rd.y < 0.0 ? -1.0 : 1.0 );
    bool  sw = tt.x < tt.y;
    float t = sw ? tt.x : tt.y, L = mix( 0.5, 1.2, v ), z = ( t * rd.z + 0.10 * T ) / L, k = floor( z ), f = z - k;
    float la = sw ? c.y + t * rd.y : c.x + t * rd.x, hw = sw ? w.y : w.x;
    vec2  id = vec2( k, sw ? ( rd.x > 0.0 ? 1.0 : 2.0 ) : ( rd.y > 0.0 ? 3.0 : 4.0 ) );
    gPcD = min( min( f, 1.0 - f ) * L * 0.6, hw - abs( la ) ) * 0.62 / ( t + 0.2 );
    gPcS = ( sw ? 1.0 : rd.y > 0.0 ? 0.66
                                   : 0.82 )
           * 1.15 / ( 1.0 + 0.22 * t * t );
    return pcCrop( id, sw ? vec2( ( f - 0.5 ) * L, la ) : vec2( la, ( f - 0.5 ) * L ), 0.7 );
}
/**  Panorama: standing inside a ring of pictures that turns slowly around the viewer.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPanorama( vec2 p, float v )
{
    float n = floor( mix( 5.0, 11.99, v ) ), T = pcT(), st = 6.2831853 / n, hl = sqrt( p.x * p.x + 0.49 );
    float th = atan( p.x, 0.7 ) + 0.045 * T, k = floor( th / st + 0.5 ), ph = th - k * st;
    float t = 1.0 / ( cos( ph ) * hl ), hw = tan( 0.5 * st ), u = tan( ph ), H = min( hw * 1.3, 0.8 );
    float y = p.y * t / H + 0.5 + 0.16 * sin( 0.06 * T + 2.4 * mod( k, n ) ), r = floor( y ), f = y - r;
    gPcD = min( hw - abs( u ), min( f, 1.0 - f ) * H ) * 0.8 / t * 0.8;
    gPcS = 0.35 + 0.7 * cos( ph ) * cos( ph );
    return pcCrop( vec2( mod( k, n ), r + 8.0 ), vec2( u, ( f - 0.5 ) * H ) * 0.6,
                   0.5 * length( vec2( hw, 0.5 * H ) ) );
}
/**  Floor and sky: two endless planes laid with pictures, meeting at a dark horizon.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPlanes( vec2 p, float v )
{
    float T = pcT();
    vec2  q = rot2( 0.18 * sin( 0.04 * T ) ) * p + vec2( 0.0, 0.10 * sin( 0.03 * T ) );
    float up = q.y > 0.0 ? 1.0 : 0.0, t = 0.3 / max( abs( q.y ), 0.004 ), n = mix( 0.8, 1.7, v );
    vec2 w = vec2( q.x * t / 0.55 + 0.03 * T * ( up > 0.5 ? 1.0 : -0.6 ), t + 0.09 * T ) * n, c = floor( w ), f = w - c;
    gPcD = min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) * 0.8 ) / n * 0.55 / t;
    gPcS = ( up > 0.5 ? 0.92 : 1.08 ) * smoothstep( 0.004, 0.12, abs( q.y ) );
    return pcCrop( c + up * 71.0, ( f - 0.5 ) * 0.7 / n, 0.5 / n );
}
/**  Drums: lying cylinders one above the other, the photo rolled around them.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcDrums( vec2 p, float v )
{
    float n = mix( 2.6, 7.5, v ), T = pcT();
    vec2  q = pcK( vec2( 1.0 ), 4.0 ) < 0.35 ? p.yx : p;
    float s = q.y * n + 0.5, k = floor( s ), y = 2.0 * ( s - k ) - 1.0, an = asin( clamp( y * 0.985, -1.0, 1.0 ) );
    float ro = 0.24 * sin( 0.07 * T * ( 0.6 + pcK( vec2( k, 1.0 ), 1.0 ) ) + 6.2832 * pcK( vec2( k, 2.0 ), 1.0 ) )
               + 0.5 * pcBr() * ( pcH( vec2( k, 3.0 ), 1.0 ) - 0.5 );
    gPcD = 0.5 * ( 1.0 - abs( y ) ) / n;
    gPcS = 0.16 + 0.98 * cos( an ) - 0.12 * y;
    vec2 r = vec2( q.x + 0.25 * pcBr() * ( pcH( vec2( k, 4.0 ), 1.0 ) - 0.5 ), ( k + 0.5 * an ) / n + ro );
    return pcWhole( ( q.x == p.x && q.y == p.y ? r : r.yx ) * 0.75 );
}
/**  Marbles: glass balls with the photo inside, each rolling about an axis of its own.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcMarbles( vec2 p, float v )
{
    float n = mix( 1.6, 5.0, v ), T = pcT();
    vec4  h = pcHex( p * n + 0.02 * T * vec2( 1.0, 0.4 ) );
    vec2  id = floor( h.xy * vec2( 2.0, 1.1547 ) + 0.5 ), g = h.zw / 0.475;
    float r = length( g );
    if ( r > 1.0 )
    {
        gPcD = ( r - 1.0 ) * 0.475 / n;
        return pcBack( p, 0.3 );
    }
    vec3  m = vec3( g, sqrt( max( 1.0 - r * r, 0.0 ) ) );
    float li = dot( m, normalize( vec3( -0.45, 0.6, 0.7 ) ) );
    float a = 6.2832 * pcH( id, 1.0 ) + 0.14 * T * ( pcK( id, 2.0 ) - 0.5 ),
          b = 3.0 * ( pcH( id, 3.0 ) - 0.5 ) + 0.3 * sin( 0.08 * T + 6.2832 * pcK( id, 4.0 ) );
    m.yz = rot2( b ) * m.yz;
    m.xz = rot2( a ) * m.xz;
    gPcD = ( 1.0 - r ) * 0.475 / n;
    gPcS = 0.30 + 0.62 * max( li, 0.0 ) + 0.5 * pow( max( li, 0.0 ), 24.0 ) + 0.16 * r * r;
    pcPhoto( id );
    return 0.5 + 0.48 * m.xy / ( 1.0 + abs( m.z ) );
}
/**  Flap board: a wall of cards, each turning about its axis to the next picture, the turning running over the wall.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcFlaps( vec2 p, float v )
{
    float n = mix( 2.5, 7.0, v ), T = pcT();
    vec2  sz = vec2( 1.35, 1.0 ) / n, c = floor( p / sz ), f = p / sz - c - 0.5;
    bool  ve = pcK( vec2( 1.0 ), 5.0 ) < 0.5, own = pcK( vec2( 2.0 ), 5.0 ) < 0.4;
    float t = 0.045 * T + 0.30 * pcK( c, 1.0 ) - 0.05 * ( c.x + 0.6 * c.y ) + 40.0, j = floor( t ),
          ph = 3.14159265 * smoothstep( 0.55, 1.0, t - j ), co = cos( ph );
    float w = max( abs( co ), 1e-3 );
    vec2  l = ve ? vec2( f.x / w, f.y ) : vec2( f.x, f.y / w ), e = 0.475 - abs( l );
    if ( pcMin( e ) < 0.0 )
    {
        gPcD = -pcMin( e * ( ve ? vec2( w, 1.0 ) : vec2( 1.0, w ) ) * sz );
        return pcBack( p, 0.22 );
    }
    gPcD = pcMin( e * ( ve ? vec2( w, 1.0 ) : vec2( 1.0, w ) ) * sz );
    gPcS = 0.35 + 0.65 * w;
    float jn = co < 0.0 ? float( int( j ) + 1 ) : j;
    if ( own )
        return pcCrop( c + 17.0 * jn, l * sz, 0.5 * length( sz ) );
    return pcSheet( vec2( jn, 9.0 ), ( c + 0.5 + l ) * sz );
}
/**  Cut glass: small pyramids, every facet looking at a place beside its own.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcFacets( vec2 p, float v )
{
    float n = mix( 1.8, 5.0, v ), T = pcT(), am = ( 0.10 + 0.42 * pcBr() ) / sqrt( n );
    bool  six = pcK( vec2( 1.0 ), 6.0 ) < 0.5;
    vec2  q = rot2( 0.785 * pcK( vec2( 2.0 ), 6.0 ) ) * p * n + 0.02 * T, g = fract( q ) - 0.5;
    if ( six )
        g = pcHex( q ).zw;
    float m = six ? 6.0 : 4.0, st = 6.2831853 / m, an = atan( g.y, g.x ), k = floor( an / st + 0.5 ), f = an - k * st,
          r = length( g );
    float in_ = 0.5 - r * cos( f );
    gPcD = min( in_, r * sin( max( 0.5 * st - abs( f ), 0.0 ) ) ) / n;
    float a = k * st + 0.12 * sin( 0.05 * T );
    gPcS = 0.86 + 0.34 * cos( k * st - 2.2 );
    return pcWhole( ( p + am * vec2( cos( a ), sin( a ) ) ) * 0.84 );
}
/**  A hand of cards, fanned out.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcFan( vec2 p, float v )
{
    float T = pcT(), n = floor( mix( 5.0, 11.99, v ) ), ds = 9.0;
    vec2  q = rot2( 0.5 * ( pcK( vec2( 1.0 ), 7.0 ) - 0.5 ) + 0.12 * sin( 0.05 * T ) ) * p - vec2( 0.0, -0.95 );
    for ( int i = 0; i < 12; ++i )
    {
        float k = float( i );
        if ( k >= n )
            break;
        float a = ( k - 0.5 * ( n - 1.0 ) ) * ( 2.1 + 0.35 * sin( 0.06 * T ) ) / n + 0.03 * sin( 0.17 * T + 1.7 * k );
        vec2  l = rot2( a ) * q - vec2( 0.0, 1.02 + 0.05 * sin( 0.09 * T + 2.3 * k ) ),
              e = vec2( 0.24, 0.40 ) - abs( l );
        float d = pcMin( e );
        if ( d > 0.0 )
        {
            gPcD = min( d, ds );
            gPcS = mix( 0.5, 1.05, smoothstep( 0.0, 0.07, ds ) );
            return pcCrop( vec2( k, 8.0 ), l, 0.46 );
        }
        ds = min( ds, length( max( -e, 0.0 ) ) );
    }
    gPcD = ds;
    return pcBack( p, 0.30 * mix( 0.5, 1.0, smoothstep( 0.0, 0.08, ds ) ) );
}
/**  Boxes tumbling in space, a picture on every side.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcBoxes( vec2 p, float v )
{
    float T = pcT(), tb = 1e9;
    vec3  rd = vec3( p, 1.1 );
    int   n = v < 0.3 ? 1 : 3 + int( ( v - 0.3 ) * 8.0 );
    vec2  uv = pcBack( p, 0.45 );
    gPcD = 9.0;
    for ( int k = 0; k < n; ++k )
    {
        float fk = float( k ), hs = n == 1 ? 0.33 : mix( 0.17, 0.30, pcK( vec2( fk, 1.0 ), 2.0 ) );
        vec3  c = n == 1 ? vec3( 0.12 * sin( 0.05 * T ), 0.05 * cos( 0.04 * T ), 1.35 )
                         : vec3( ( pcK2( vec2( fk, 3.0 ), 2.0 ) - 0.5 ) * vec2( 2.0, 1.0 )
                                     + 0.1 * vec2( sin( 0.06 * T + fk ), cos( 0.05 * T + 2.0 * fk ) ),
                                 1.3 + 0.25 * fk );
        vec3  w = vec3( 0.09, 0.12, 0.05 ) * T * ( 0.6 + 0.6 * pcK( vec2( fk, 4.0 ), 2.0 ) )
                  + 6.2832 * vec3( pcK2( vec2( fk, 5.0 ), 2.0 ), pcK( vec2( fk, 6.0 ), 2.0 ) );
        mat2  a = rot2( w.x ), b = rot2( w.y );
        vec3  o = -c, d = rd;
        o.xz = b * o.xz;
        d.xz = b * d.xz;
        o.yz = a * o.yz;
        d.yz = a * d.yz;
        vec3  iv = 1.0 / ( d + vec3( 1e-5 ) ), t0 = ( -hs * sign( iv ) - o ) * iv, t1 = ( hs * sign( iv ) - o ) * iv;
        float tn = max( t0.x, max( t0.y, t0.z ) ), tf = min( t1.x, min( t1.y, t1.z ) );
        if ( tn > tf || tn <= 0.0 || tn > tb )
            continue;
        tb = tn;
        vec3  h = o + d * tn;
        int   ax = tn == t0.x ? 0 : tn == t0.y ? 1
                                               : 2;
        vec2  l = ax == 0 ? h.zy : ax == 1 ? h.xz
                                           : h.xy;
        float sd = ax == 0 ? sign( d.x ) : ax == 1 ? sign( d.y )
                                                   : sign( d.z ),
              dn = abs( ax == 0 ? d.x : ax == 1 ? d.y
                                                : d.z )
                   / length( d );
        gPcD = pcMin( hs - abs( l ) ) * 1.1 / tn * ( 0.3 + 0.7 * dn );
        gPcS = 0.34 + 0.76 * dn;
        uv = pcCrop( vec2( fk * 7.0 + float( ax ) + 3.5 * sd, 9.0 ), l, hs * 1.42 );
    }
    return uv;
}

/**  -- nested: the picture inside the picture, spirals and tilings without a mirror -- The photo in the photo: five
 * small copies on every copy, over and over.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcCopies( vec2 p, float v )
{
    float T = pcT(), sc = 1.0, m = 4.0 + floor( v * 3.99 ), s = mix( 0.33, 0.24, v );
    vec2  a = vec2( pcAsp(), 1.0 ), q = p * 0.98;
    gPcD = 9.0;
    for ( int lv = 0; lv < 5; ++lv )
    {
        bool hit = false;
        for ( int k = 0; k < 7; ++k )
        {
            float fk = float( k );
            if ( fk >= m )
                break;
            float an = 6.2831853 * fk / m + 0.05 * T * ( pcK( vec2( 1.0 ), 1.0 ) < 0.5 ? 1.0 : -1.0 )
                       + 0.5 * float( lv );
            vec2  l = rot2( 0.5 * sin( 1.7 * fk + 0.07 * T ) ) * ( q - 0.31 * a * vec2( cos( an ), sin( an ) ) ) / s,
                  e = 0.5 * a - abs( l );
            if ( pcMin( e ) > 0.0 )
            {
                q = l;
                sc *= s;
                hit = true;
                gPcD = min( gPcD, pcMin( e ) * sc );
                break;
            }
        }
        if ( !hit )
            break;
    }
    return 0.5 + q / a * 0.98;
}
/**  The cat map's lattice: one shear and one squeeze that keep every cell's area while they breathe.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcLattice( vec2 p, float v )
{
    float T = pcT(), t = 0.55 + 0.5 * sin( 0.05 * T ), a = 0.8 * sin( 0.031 * T ), n = mix( 1.1, 3.4, v );
    mat2  S = rot2( a ) * mat2( exp( 0.55 * t ), 0.0, 0.0, exp( -0.55 * t ) ) * rot2( 0.6 - a )
              * mat2( 1.0, 0.0, 0.7 * t, 1.0 );
    vec2  u = S * p * n + 0.02 * T * vec2( 1.0, 0.5 ), c = floor( u ), f = u - c, e = min( f, 1.0 - f );
    gPcD = min( e.x / length( vec2( S[0][0], S[1][0] ) ), e.y / length( vec2( S[0][1], S[1][1] ) ) ) / n;
    if ( pcK( vec2( 3.0 ), 2.0 ) < 0.5 )
        c = mod( c, 2.0 );
    return pcCrop( c, ( f - 0.5 ) * 0.8 / n * vec2( 1.3, 1.0 ), 0.7 / n );
}
/**  Spiral wall: bricks or discs on a logarithmic spiral, growing without end.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcSpiral( vec2 p, float v )
{
    float n = floor( mix( 6.0, 13.99, v ) ), m = pcK( vec2( 1.0 ), 3.0 ) < 0.5 ? 2.0 : 3.0, T = pcT(),
          r = max( length( p ), 1e-3 );
    vec2  q = vec2( log( r ), atan( p.y, p.x ) + ( pcK( vec2( 3.0 ), 3.0 ) < 0.5 ? 0.9 : -0.7 ) * log( r ) ) * n
              / 6.2831853;
    q = vec2( q.x + q.y * m / n - 0.055 * T, q.y );
    q.x += 0.5 * mod( floor( q.y ), 2.0 ) * ( mod( n, 2.0 ) < 0.5 ? 1.0 : 0.0 );
    vec2  c = floor( q ), f = q - c - 0.5;
    float w = floor( c.y / n );
    c -= w * vec2( m, n );
    float px = r * 6.2831853 / n;
    if ( pcK( vec2( 2.0 ), 3.0 ) < 0.35 )
    {
        gPcD = abs( 0.46 - length( f ) ) * px;
        if ( length( f ) > 0.46 )
        {
            gPcS = 0.35;
            return pcWhole( p );
        }
        gPcS = 1.1 - 0.7 * dot( f, f ) * 2.0;
    }
    else
        gPcD = pcMin( 0.5 - abs( f ) ) * px;
    return pcCrop( c, f * 0.42, 0.3 );
}
/**  Frames: the picture hanging in its own middle, smaller and a little turned, and so on without end.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcFrames( vec2 p, float v )
{
    float T = pcT(), s = mix( 0.60, 0.80, pcK( vec2( 1.0 ), 4.0 ) ), a = 0.5 * ( v - 0.35 ), t = 0.035 * T + 40.0,
          tb = floor( t ), f = t - tb, sc = exp( -log( s ) * f ), lv = 0.0;
    vec2  A = vec2( pcAsp(), 1.0 ) * 0.5, q = rot2( -a * f ) * p / sc;
    gPcD = abs( pcMin( A - abs( q ) ) ) * sc; // the frame that has just left the picture
    float w = 1.0 / sc;
    for ( int i = 0; i < 16; ++i )
    {
        vec2  l = rot2( a ) * q / s, e = A - abs( l );
        float d = pcMin( e ) * s / w;
        gPcD = min( gPcD, abs( d ) );
        if ( d < 0.0 )
        {
            gPcS = mix( 0.62, 1.0, smoothstep( 0.0, 0.05, -d ) );
            break;
        }
        q = l;
        w /= s;
        lv += 1.0;
    }
    return pcSheet( vec2( lv + tb, 11.0 ), q );
}
/**  Pinwheel: curved blades around a turning middle, every blade the same picture a step further round, or its own.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPinwheel( vec2 p, float v )
{
    float n = floor( mix( 3.0, 9.99, v ) ), T = pcT(), sw = 3.4 * ( pcK( vec2( 1.0 ), 5.0 ) - 0.5 ), st = 6.2831853 / n;
    vec2  q = p - 0.16 * vec2( sin( 0.043 * T ), cos( 0.037 * T ) );
    float r = length( q ), an = atan( q.y, q.x ) + sw * r + 0.05 * T, k = floor( an / st ), f = an / st - k;
    gPcD = min( f, 1.0 - f ) * st * r / sqrt( 1.0 + sw * sw * r * r );
    gPcS = 0.80 + 0.28 * f;
    vec2 l = rot2( k * st - 0.05 * T ) * q, id = vec2( pcK( vec2( 2.0 ), 5.0 ) < 0.5 ? 1.0 : mod( k, n ), 12.0 );
    return pcCrop( id, ( l - rot2( -0.5 * st ) * vec2( 0.45, 0.0 ) ) * 0.8, 0.6 );
}
/**  Windmills: small pinwheels side by side, turning against each other.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcMills( vec2 p, float v )
{
    float n = mix( 1.5, 4.5, v ), T = pcT(), m = pcK( vec2( 1.0 ), 6.0 ) < 0.5 ? 4.0 : 6.0, st = 6.2831853 / m;
    vec2  q = p * n + 0.02 * T, c = floor( q ), g = q - c - 0.5;
    float e = 0.5 - max( abs( g.x ), abs( g.y ) );
    if ( m > 5.0 )
    {
        vec4 h = pcHex( q );
        c = floor( h.xy * vec2( 2.0, 1.1547 ) + 0.5 );
        g = h.zw;
        e = 0.5 - max( abs( g.x ), dot( abs( g ), vec2( 0.5, 0.8660254 ) ) );
    }
    float di = mod( c.x + c.y, 2.0 ) < 1.0 ? 1.0 : -1.0, r = length( g ),
          an = atan( g.y, g.x ) + di * ( 0.07 * T + 1.6 * r * ( 0.4 + pcBr() ) ), k = floor( an / st ), f = an / st - k;
    gPcD = min( e, min( f, 1.0 - f ) * st * r * 0.8 ) / n;
    gPcS = 0.78 + 0.30 * ( di > 0.0 ? f : 1.0 - f );
    vec2 l = rot2( k * st - di * 0.07 * T ) * g;
    return pcCrop( vec2( mod( k, 2.0 ), 13.0 ) + c * ( pcK( vec2( 2.0 ), 6.0 ) < 0.5 ? 0.0 : 3.0 ),
                   ( l - vec2( 0.2, 0.15 ) ) / n, 0.5 / n );
}
/**  Pythagoras' floor: large and small squares in turn.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPythagoras( vec2 p, float v )
{
    float n = mix( 1.6, 4.6, v ), b = mix( 0.35, 0.7, pcK( vec2( 1.0 ), 7.0 ) ) + 0.08 * sin( 0.06 * pcT() );
    vec2  q = p * n + 0.02 * pcT(), w = vec2( q.x + b * q.y, q.y - b * q.x ) / ( 1.0 + b * b ), c = floor( w ), id = c,
          s = vec2( 0.0 );
    float d = -9.0, sz = 1.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  k = c + vec2( i, j ), l = q - vec2( k.x - b * k.y, b * k.x + k.y );
            float e1 = 0.5 - max( abs( l.x - 0.5 ), abs( l.y - 0.5 ) ),
                  e2 = 0.5 * b - max( abs( l.x - 1.0 - 0.5 * b ), abs( l.y - 0.5 * b ) );
            if ( e1 > d )
            {
                d = e1;
                id = k;
                s = l - 0.5;
                sz = 1.0;
            }
            if ( e2 > d )
            {
                d = e2;
                id = k + 0.4;
                s = l - vec2( 1.0 + 0.5 * b, 0.5 * b );
                sz = b;
            }
        }
    gPcD = max( d, 0.0 ) / n;
    return pcView( id, p, s / n, 0.71 * sz / n );
}
/**  Two poles: bricks streaming out of one point and into another along double spirals.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcPoles( vec2 p, float v )
{
    float n = floor( mix( 7.0, 14.99, v ) ), m = 2.0 + floor( 3.0 * pcK( vec2( 1.0 ), 8.0 ) ), T = pcT(),
          w = 0.03 * T + 6.2832 * pcK( vec2( 2.0 ), 8.0 );
    vec2  a = vec2( 0.48, 0.20 ) * vec2( cos( w ), sin( w ) ) * vec2( 1.0, 1.4 ), z = p - a, y = p + a;
    vec2  lg = vec2( log( max( length( z ), 1e-3 ) / max( length( y ), 1e-3 ) ), atan( z.y, z.x ) - atan( y.y, y.x ) )
               * n / 6.2831853;
    vec2  q = vec2( lg.x + lg.y * m / n - 0.05 * T, lg.y ), c = floor( q ), f = q - c - 0.5;
    c -= floor( c.y / n ) * vec2( m, n );
    float px = length( z ) * length( y ) / max( 2.0 * length( a ), 1e-3 ) * 6.2831853 / n;
    gPcD = pcMin( 0.5 - abs( f ) ) * px;
    return pcCrop( c, f * 0.42, 0.3 );
}
/**  Golden section: square after square, each a quarter turn and a golden step smaller, without end.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcGolden( vec2 p, float v )
{
    const float G = 1.6180340;
    float       T = pcT(), t = 0.045 * T + 40.0, tb = floor( t ), f = t - tb,
                sc = 0.0557281 * exp( -0.4812118 * f ) * mix( 1.4, 0.7, v ), lv = 0.0;
    vec2        q = vec2( 1.1708204, 0.2763932 ) + rot2( 1.5707963 * f ) * p * sc;
    for ( int i = 0; i < 18; ++i )
    {
        if ( q.x < 1.0 )
            break;
        q = G * vec2( 1.0 - q.y, q.x - 1.0 );
        sc *= G;
        lv += 1.0;
    }
    gPcD = max( pcMin( min( q, 1.0 - q ) ), 0.0 ) / sc;
    return pcCrop( vec2( lv + tb, 14.0 ), ( q - 0.5 ) * min( 1.0 / sc, 0.9 ), min( 0.71 / sc, 0.6 ) );
}

/**  -- whole: the one photo in motion, bent but never folded -- Their clock: quicker than the pieces', or an act
 * would end before a slow sway had come round once.
 *
 * @return
 *   The clock of the whole photo's motions, in the pieces' seconds.
 **/
float pcTw()
{
    return 1.8 * pcT();
}
/**  Flight over the photo, tilted this way and that.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcFlight( vec2 p, float v )
{
    float T = pcTw(), ax = mix( 0.25, 0.62, v ) * sin( 0.075 * T + 6.2832 * pcK( vec2( 1.0 ), 1.0 ) ),
          ay = mix( 0.25, 0.62, v ) * cos( 0.062 * T + 6.2832 * pcK( vec2( 2.0 ), 1.0 ) );
    float z = 1.0 / max( 1.0 + ax * p.y * 0.9 + ay * p.x * 0.7, 0.25 );
    gPcS = clamp( 1.25 - 0.25 * z, 0.5, 1.1 );
    vec2 q = rot2( 0.35 * sin( 0.049 * T ) ) * p * z;
    return 0.5 + 0.18 * vec2( sin( 0.068 * T ), cos( 0.055 * T ) ) + q * vec2( 1.0 / pcAsp(), 1.0 ) * 0.52;
}
/**  Brush: at every place the photo turned another way, so it runs like wet paint.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcBrush( vec2 p, float v )
{
    float T = pcTw(), st = mix( 0.010, 0.026, v ), k = mix( 1.6, 3.0, pcK( vec2( 1.0 ), 2.0 ) );
    vec2  q = p, o = 20.0 * pcK2( vec2( 2.0 ), 2.0 );
    for ( int i = 0; i < 14; ++i )
    {
        float a = 6.2832
                  * ( valueNoise2( q * k + o + vec2( 0.0, 0.020 * T ) )
                      + 0.5 * valueNoise2( q * k * 2.3 - o - 0.015 * T ) );
        q += st * vec2( cos( a ), sin( a ) );
    }
    return pcWhole( q * 0.8 );
}
/**  Cloth: the photo on a cloth in the wind, lit from the side.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcCloth( vec2 p, float v )
{
    float T = pcTw(), am = mix( 0.5, 1.2, v ), an = 6.2832 * pcK( vec2( 1.0 ), 3.0 );
    vec2  g = vec2( 0.0 );
    for ( int i = 0; i < 5; ++i )
    {
        float k = 3.5 + 2.3 * float( i );
        vec2  d = vec2( cos( an + 1.1 * float( i ) * float( i ) ), sin( an + 1.1 * float( i ) * float( i ) ) );
        g += d
             * cos( dot( d, p ) * k + 0.8 * sin( 1.7 * dot( d.yx, p ) ) + T * ( 0.16 + 0.035 * float( i ) )
                    + 2.0 * float( i ) )
             * ( 1.0 - 0.13 * float( i ) );
    }
    g *= 0.5 * am;
    gPcS = clamp( 0.98 + 0.75 * dot( g, vec2( -0.7, 0.7 ) ) - 0.10 * dot( g, g ), 0.22, 1.5 );
    return pcWhole( ( p + 0.095 * g ) * 0.80 );
}
/**  Folded map: the photo creased into zigzag facets that open and close.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcMap( vec2 p, float v )
{
    float n = mix( 2.2, 6.0, v ), T = pcTw(), am = 0.62 + 0.36 * sin( 0.07 * T );
    vec2 q = rot2( 0.4 * ( pcK( vec2( 1.0 ), 4.0 ) - 0.5 ) ) * p, u = q * vec2( n, n * 0.8 ) + 0.02 * T, k = floor( u ),
         f = u - k;
    vec2  tr = abs( mod( u, 2.0 ) - 1.0 ), sg = 1.0 - 2.0 * mod( k, 2.0 );
    q += am * vec2( 0.28 * ( tr.y - 0.5 ), 0.38 * ( tr.x - 0.5 ) ) * 2.0 / n;
    gPcS = 1.0 + am * ( 0.40 * sg.x + 0.22 * sg.y ) - 0.12 * am;
    gPcS *= mix( 0.82, 1.0, smoothstep( 0.0, 0.03, pcMin( min( f, 1.0 - f ) ) / n ) );
    return pcWhole( q * 0.82 );
}
/**  Shear and squeeze: a matrix that wanders, never changing the area.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcSqueeze( vec2 p, float v )
{
    float T = pcTw(), s = mix( 0.7, 1.3, v ) * ( 0.7 + 0.3 * sin( 0.08 * T ) ),
          a = 0.035 * T + 6.2832 * pcK( vec2( 1.0 ), 5.0 );
    vec2  c = 0.25 * vec2( sin( 0.043 * T ), 0.7 * cos( 0.051 * T ) ), q = rot2( a ) * ( p - c );
    float r = exp( -1.6 * dot( q, q ) ); // strongest in the middle, the edge stays at rest
    q = rot2( -a + 1.2 * r * sin( 0.05 * T ) ) * ( q * vec2( exp( -s * r ), exp( s * r ) ) );
    return pcWhole( ( c + q ) * 0.78 );
}
/**  Swaying: every height of the picture sways at its own pace, like grass or water.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcSway( vec2 p, float v )
{
    float T = pcTw(), am = mix( 0.05, 0.13, v ),
          an = 1.5707963 * floor( 2.0 * pcK( vec2( 1.0 ), 6.0 ) ) + 0.5 * ( pcK( vec2( 2.0 ), 6.0 ) - 0.5 );
    vec2  q = rot2( -an ) * p;
    q.x += am
           * ( sin( 4.0 * q.y + 0.11 * T ) + 0.6 * sin( 9.0 * q.y - 0.17 * T + 1.3 )
               + 0.35 * sin( 17.0 * q.y + 0.23 * T ) );
    q.y += 0.6 * am * ( sin( 3.0 * q.x - 0.09 * T ) + 0.5 * sin( 7.0 * q.x + 0.13 * T + 2.0 ) );
    return pcWhole( rot2( an ) * q * 0.76 );
}
/**  Eddies: loose lenses and whirls wandering over the photo, each a smooth matrix of its own.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 **/
vec2 pcEddies( vec2 p, float v )
{
    float T = pcTw();
    int   n = 4 + int( v * 5.99 );
    vec2  q = p;
    for ( int k = 0; k < n; ++k )
    {
        float fk = float( k );
        vec2  id = vec2( fk, 7.0 ),
              c = vec2( 0.5 * pcAsp(), 0.45 ) * sin( 6.2832 * pcK2( id, 1.0 ) + T * ( 0.03 + 0.05 * pcK2( id, 2.0 ) ) ),
              s = q - c;
        float R = mix( 0.12, 0.34, pcK( id, 3.0 ) ), w = exp( -dot( s, s ) / ( R * R ) );
        q = c
            + rot2( w * 4.6 * ( pcK( id, 4.0 ) - 0.5 ) * ( 0.8 + 0.3 * sin( 0.07 * T + fk ) ) ) * s
                  * ( 1.0 - w * 0.75 * ( pcK( id, 5.0 ) - 0.25 ) );
    }
    return pcWhole( q * 0.84 );
}
// ---- the photo cut along its own outlines (group motif) ----
// Which part of the photo a place belongs to cannot be told here: the app works it out once per photo
// (Source/PhotoParts.h) and hands it over as a texture: each part's middle, its number and the distance to the nearest
// outline.
uniform sampler2D texParts0; ///< the parts of the photo in tex0
uniform sampler2D texParts1; ///< the parts of the photo in tex1
uniform vec3 partsW; ///< 1 where the photo in tex0 (x) and tex1 (y) has such parts, and the first photo's share (z)
/** @{ */
float gPtR = 0.3, gPtZ = 0.5; ///< of the part pcPart() found last: its radius, its depth (1 near)
/** @} */
/**  The part of photo k (0: tex0, 1: tex1) at the place p: its middle (xy), its number (z), the distance to its
 * outline (w).
 *
 * @param k  The photo: 0 the one in tex0, 1 the one in tex1. (in)
 * @param p  The pixel (screenP()). (in)
 *
 * @return
 *   The part's middle (xy), its number (z), the distance to its outline (w); gPtR and gPtZ hold its radius and
 *   depth.
 **/
vec4 pcPart( int k, vec2 p )
{
    if ( ( k == 0 ? partsW.x : partsW.y ) < 0.5 )
    { // none known (a live picture): the cells of a honeycomb
        vec4 h = pcHex( p * 3.2 + pieceW.x );
        vec2 q = abs( h.zw );
        gPtR = 0.18;
        gPtZ = pcK( h.xy, 60.0 );
        return vec4( ( h.xy - pieceW.x ) / 3.2, floor( 40.0 * pcK( h.xy, 61.0 ) ),
                     ( 0.5 - max( q.x, dot( q, vec2( 0.5, 0.8660254 ) ) ) ) / 3.2 );
    }
    ivec2 z = k == 0 ? textureSize( texParts0, 0 ) : textureSize( texParts1, 0 );
    vec2  u = clamp( pcWhole( p ), 1.5 / vec2( z ), 1.0 - 1.5 / vec2( z ) );
    ivec2 i = ivec2( u * vec2( z ) );
    vec4  t = k == 0 ? texelFetch( texParts0, i, 0 ) : texelFetch( texParts1, i, 0 );
    ivec2 id = ivec2( int( t.z * 255.0 + 0.5 ), 0 ); // the bottom row holds what is true of the whole part
    vec4  m = k == 0 ? texelFetch( texParts0, id, 0 ) : texelFetch( texParts1, id, 0 );
    gPtR = 1.25 * m.x;
    gPtZ = m.y;
    float d = k == 0 ? textureLod( texParts0, u, 0.0 ).w : textureLod( texParts1, u, 0.0 ).w;
    return vec4( ( t.xy - 0.5 ) * vec2( pcAsp(), 1.0 ) / 0.92, float( id.x ), max( d * 0.25 / 0.92 - 0.001, 0.0 ) );
}
/**  What part t shows at p, by the class: 0 turned about its own middle, 1 turning half round now and then, 2 moved
 * as far as it is near, 3 the near and some other parts stay as they are and the rest shows another place; k how
 * strongly.
 *
 * @param how  The class: 0 turned, 1 turning half round now and then, 2 floating at its depth, 3 the motif stays.
 *             (in)
 * @param t    The part (pcPart()). (in)
 * @param p    The pixel (screenP()). (in)
 * @param k    How strongly. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcMotifView( int how, vec4 t, vec2 p, float k )
{
    vec2  id = vec2( t.z, 3.0 ), s = p - t.xy;
    float T = pcT(), br = k * pcBr();
    gPcS = 0.86 + 0.26 * pcH( id, 45.0 );
    if ( how == 0 )
    {
        float an = br * ( 2.4 * ( pcH( id, 33.0 ) - 0.5 ) + 0.14 * sin( 0.11 * T + 6.2832 * pcK( id, 31.0 ) ) );
        return pcWhole( t.xy + 0.2 * br * ( pcH2( id, 32.0 ) - 0.5 )
                        + rot2( an ) * s * mix( 1.0, mix( 0.62, 1.1, pcH( id, 34.0 ) ), min( br, 1.0 ) ) );
    }
    if ( how == 1 )
    {
        float x = 0.022 * T + pcK( id, 47.0 ), f = fract( x ); // half a turn, then a rest, each part at its own time
        float an = 3.14159265 * ( floor( x ) + smoothstep( 0.3, 0.7, f ) ) * ( pcK( id, 46.0 ) < 0.5 ? -1.0 : 1.0 );
        gPcS *= 1.0 + 0.18 * sin( an ); // the light on it turns along
        return pcWhole( t.xy
                        + rot2( an + 0.05 * sin( 0.09 * T + 6.2832 * pcK( id, 31.0 ) ) ) * s
                              * ( 1.0 - 0.12 * smoothstep( 0.2, 0.5, f ) * smoothstep( 0.8, 0.5, f ) ) );
    }
    float z = gPtZ - 0.5;
    if ( how == 2 )
    {
        vec2 way = vec2( sin( 0.10 * T + 6.2832 * pcK( vec2( 1.0 ), 48.0 ) ), 0.6 * cos( 0.083 * T ) );
        gPcS = 0.72 + 0.4 * gPtZ;
        return pcWhole( t.xy + ( s + 0.42 * k * z * way ) * ( 1.0 - 0.45 * k * z * ( 0.6 + 0.4 * sin( 0.07 * T ) ) ) );
    }
    float go = smoothstep( 0.42, 0.58, 0.45 * gPtZ + 0.55 * pcH( id, 49.0 ) );
    gPcS = mix( 0.78, 1.0, go );
    vec2 other = pcCrop( id + 11.0, s, gPtR );
    gPcB *= 1.0 - go;
    return mix( other, pcWhole( p ), go );
}
/**  A class of the group motif.
 *
 * @param p    The pixel (screenP()). (in)
 * @param v    The sub-variant, 0..1. (in)
 * @param how  The class (pcMotifView()). (in)
 *
 * @return
 *   The photo coordinate; gPcD, gPcS and gPcB hold the joint's distance, the light and the photo.
 *
 * While one photo fades into the next, both photos' parts are seen, each as far as its photo.
 **/
vec2 pcMotif( vec2 p, float v, int how )
{
    vec2 o = vec2( 0.0 );
    vec3 i = vec3( 0.0 );
    for ( int k = 0; k < 2; ++k )
    {
        float w = k == 0 ? partsW.z : 1.0 - partsW.z;
        if ( w <= 0.0 )
            continue;
        vec4 t = pcPart( k, p );
        gPcB = 0.0;
        o += w * pcMotifView( how, t, p, mix( 0.7, 1.25, v ) );
        i += w * vec3( t.w, gPcS, gPcB );
    }
    gPcD = i.x;
    gPcS = i.y;
    gPcB = i.z;
    return o;
}
/**  The motif's parts, each turned and moved about its own middle.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcMotifTurn( vec2 p, float v )
{
    return pcMotif( p, v, 0 );
}
/**  The motif's parts turning half round one after another.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcMotifHalf( vec2 p, float v )
{
    return pcMotif( p, v, 1 );
}
/**  The motif's parts floating in front of each other, the near ones farther out.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcMotifDepth( vec2 p, float v )
{
    return pcMotif( p, v, 2 );
}
/**  The near parts stay where they are; what surrounds them shows other places, or the second photo.
 *
 * @param p  The pixel (screenP()). (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 pcMotifStay( vec2 p, float v )
{
    return pcMotif( p, v, 3 );
}
/**  The dark joint around a piece and the light on its bevel: d the distance to the joint and g its slope, in screen
 * heights; the light comes from the upper left.
 *
 * @param d  Distance to the joint, in picture heights. (in)
 * @param g  Its slope. (in)
 *
 * @return
 *   The light, a factor.
 **/
float pieceJoint( float d, vec2 g )
{
    g /= max( 1.0, length( g ) );
    return mix( 0.18, 1.0, smoothstep( 0.0, max( 0.006, 1.6 / resolution.y ), d ) )
           * mix( 0.8, 1.0, smoothstep( 0.0, 0.03, d ) )
           * ( 1.0 + 0.5 * dot( g, vec2( 0.6, -0.8 ) ) * ( 1.0 - smoothstep( 0.004, 0.022, d ) ) );
}
/**  Stage P: the photo taken apart by class k (chain_classes.PIECES), v the class's sub-variant.
 *
 * @param p  The pixel (screenP()). (in)
 * @param k  The class, 1 to 50. (in)
 * @param v  The sub-variant, 0..1. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 stagePk( vec2 p, int k, float v )
{
    if ( k == 1 )
        return pcCollage( p, v );
    if ( k == 2 )
        return pcStrips( p, v );
    if ( k == 3 )
        return pcPatch( p, v );
    if ( k == 4 )
        return pcBricks( p, v );
    if ( k == 5 )
        return pcWheels( p, v );
    if ( k == 6 )
        return pcTriangles( p, v );
    if ( k == 7 )
        return pcRings( p, v );
    if ( k == 8 )
        return pcShards( p, v );
    if ( k == 9 )
        return pcWeave( p, v );
    if ( k == 10 )
        return pcBubbles( p, v );
    if ( k == 11 )
        return pcSlide( p, v );
    if ( k == 12 )
        return pcPaper( p, v );
    if ( k == 13 )
        return pcCorners( p, v );
    if ( k == 14 )
        return pcSunflower( p, v );
    if ( k == 15 )
        return pcJigsaw( p, v );
    if ( k == 16 )
        return pcMondrian( p, v );
    if ( k == 17 )
        return pcLamellae( p, v );
    if ( k == 18 )
        return pcShingles( p, v );
    if ( k == 19 )
        return pcSheets( p, v );
    if ( k == 20 )
        return pcScreen( p, v );
    if ( k == 21 )
        return pcBlocks( p, v );
    if ( k == 22 )
        return pcCorridor( p, v );
    if ( k == 23 )
        return pcPanorama( p, v );
    if ( k == 24 )
        return pcPlanes( p, v );
    if ( k == 25 )
        return pcDrums( p, v );
    if ( k == 26 )
        return pcMarbles( p, v );
    if ( k == 27 )
        return pcFlaps( p, v );
    if ( k == 28 )
        return pcFacets( p, v );
    if ( k == 29 )
        return pcFan( p, v );
    if ( k == 30 )
        return pcBoxes( p, v );
    if ( k == 31 )
        return pcCopies( p, v );
    if ( k == 32 )
        return pcLattice( p, v );
    if ( k == 33 )
        return pcSpiral( p, v );
    if ( k == 34 )
        return pcFrames( p, v );
    if ( k == 35 )
        return pcPinwheel( p, v );
    if ( k == 36 )
        return pcMills( p, v );
    if ( k == 37 )
        return pcPythagoras( p, v );
    if ( k == 38 )
        return pcPoles( p, v );
    if ( k == 39 )
        return pcGolden( p, v );
    if ( k == 40 )
        return pcFlight( p, v );
    if ( k == 41 )
        return pcBrush( p, v );
    if ( k == 42 )
        return pcCloth( p, v );
    if ( k == 43 )
        return pcMap( p, v );
    if ( k == 44 )
        return pcSqueeze( p, v );
    if ( k == 45 )
        return pcSway( p, v );
    if ( k == 46 )
        return pcEddies( p, v );
    if ( k == 47 )
        return pcMotifTurn( p, v );
    if ( k == 48 )
        return pcMotifHalf( p, v );
    if ( k == 49 )
        return pcMotifDepth( p, v );
    if ( k == 50 )
        return pcMotifStay( p, v );
    return p * 0.5 + 0.5;
}

uniform vec3 walkPiece; ///< the app's walk of stage P: the class shown (it changes with the world, never by a fade)
/**  Where the chain starts at p: the screen itself, or the photo coordinate of the piece that lies there.
 *
 * @param p  The pixel (screenP()). (in)
 *
 * @return
 *   The coordinate the chain starts from.
 *
 * The app draws the pieces in passes of their own (Engine/ChainPass/P1.frag ...).  In this one shader all stages
 * together would be 76000 instructions, and the driver takes 65536: the preset editor shows the lab without its pieces.
 **/
vec2 pieceStart( vec2 p )
{
    gPiece = 0.0;
#ifdef CHAIN_PIECES
    float x = walkHost > 0.5 && walkAll() ? walkPiece.x : pieceP;
    int   k = pickStage( x, 47 );
    if ( k > 0 )
    {
        gPiece = 1.0;
        gPcD = 9.0;
        gPcS = 1.0;
        gPcB = 0.0;
        return mirrorUV( stagePk( p, k, subVar( x, 47 ) ) );
    }
#endif
    return p * 0.5 + 0.5;
}
/**  The scene's chain of transforms: a coordinate in, the transformed coordinate out.
 *
 * @param p  The coordinate. (in)
 *
 * @return
 *   The coordinate after the chain.
 **/
vec2 chain( vec2 p )
{
    vec2  q = pieceStart( p );
    float tz = chainTiltZ( p );
    float t0 = gT, r0 = gRot;
    gT += tz;
    gRot += 0.5 * tz;
    vec2 c = runChain( q );
    gT = t0;
    gRot = r0;
    return c;
}

// ---- depth looks (26.11.2026, plan T4, M2, M3): switched by depthLook, 0 = the old look, bit for bit ----
uniform float depthLook;  ///< 0 off; 1 parallax before the fold, 2 depth cut, 3 depth wave, 4 subject anchor, 5 subject
                          ///< stays whole, 6 frequency by depth
uniform float depthVar;   ///< the look's variant 0..99: its constants; variant 0 = the middle of every range
uniform vec2  photoWhole; ///< 1 where the photo's left or right edge does not cut its subject: tex0 (x) / tex1 (y)
uniform vec2  photoMask; ///< how well depth >= threshold outlines the subject of the photo in tex0 (x) / tex1 (y), 0..1

/**  A constant of a depth look, set by its variant inside a range (variant 0: the middle), as lv() in the labs.
 *
 * @param vi  The look's variant, 0..99. (in)
 * @param j   The stream: another number for every constant. (in)
 * @param lo  The lower end. (in)
 * @param hi  The upper end; variant 0 gives the middle. (in)
 *
 * @return
 *   The constant.
 **/
float dv( int vi, float j, float lo, float hi )
{
    return vi == 0 ? 0.5 * ( lo + hi )
                   : mix( lo, hi, fract( sin( float( vi ) * 12.9898 + j * 78.233 + 3.7 ) * 43758.5453 ) );
}

/**  A depth look: the colour at the chain's end point c (ph there, its depth pd, mip lod) as the look shows it, and
 * the depth it writes (pd).
 *
 * @param look  The look, 1..6. (in)
 * @param vi    Its variant, 0..99. (in)
 * @param p     The pixel's centred coordinate. (in)
 * @param c     The chain's end point in the photo. (in)
 * @param ph    The photo's colour there. (in)
 * @param lod   The mip level of that lookup. (in)
 * @param pd    The photo's depth there; the depth the look writes. (in,out)
 *
 * @return
 *   The colour (RGB).
 *
 * Every motion runs on the scene's own clocks (sceneTime, sceneAdvance), never on a beat.
 **/
vec3 depthLookCol( int look, int vi, vec2 p, vec2 c, vec3 ph, float lod, inout float pd )
{
    float sw = clamp( audioSwell, 0.0, 1.0 );
    vec2  o0 = anchorOff( photoFocus.xy, photoSubject.y, photoDepthAmt.x );
    vec2  o1 = anchorOff( photoFocus.zw, photoSubject.w, photoDepthAmt.y );
    if ( look == 1 )
    { // parallax before the fold: near and far glide against each other
        float amp = dv( vi, 1.0, 0.02, 0.06 ), rate = dv( vi, 2.0, 0.05, 0.11 );
        vec2  drift = amp * vec2( sin( rate * sceneTime ), cos( 0.73 * rate * sceneTime + 1.1 ) );
        vec4  r = imgDepthOff( c + ( pd - 0.5 ) * drift, vec2( 0.0 ), vec2( 0.0 ), lod );
        pd = r.w;
        return r.rgb;
    }
    if ( look == 2 )
    { // depth cut: the far layer folded once more, with its own mirror count
        float thr = dv( vi, 3.0, 0.35, 0.65 ), w = dv( vi, 4.0, 0.06, 0.18 );
        float seg = 6.2831853 / floor( dv( vi, 5.0, 3.0, 8.99 ) );
        vec2  q = mirrorUV( c ) - 0.5;
        float an = atan( q.y, q.x ) + 0.004 * sceneTime;
        an = 0.5 * seg - abs( mod( an, seg ) - 0.5 * seg ); // the wedge itself (a - abs(...)), not its turned copy
        vec4  far = imgDepthOff( 0.5 + length( q ) * vec2( cos( an ), sin( an ) ), vec2( 0.0 ), vec2( 0.0 ), lod );
        float m = smoothstep( thr - w, thr + w, pd ); // 1 near: the chain as it is
        pd = mix( far.w, pd, m );
        return mix( far.rgb, ph, m );
    }
    if ( look == 3 )
    { // depth wave: brightness bands running from near to far
        float k = dv( vi, 6.0, 1.0, 2.0 ), rate = dv( vi, 7.0, 0.08, 0.18 ), amp = dv( vi, 8.0, 0.10, 0.22 );
        float wv = 0.5 + 0.5 * cos( 6.2831853 * ( k * ( 1.0 - pd ) - rate * sceneTime - 0.3 * sceneAdvance ) );
        return ph * ( 1.0 - 0.5 * amp + amp * wv );
    }
    if ( look == 4 )
    { // subject anchor (M2): every photo folds around its own subject
        float s = dv( vi, 9.0, 0.7, 1.0 );
        vec4  r = imgDepthOff( c, s * o0, s * o1, lod );
        pd = r.w;
        return r.rgb;
    }
    if ( look == 6 )
    { // frequency by depth (plan P3, 27.11.2026): the music spread over the depth
        // The depth splits the photo softly into near, middle and far around the photo's mean depth (fdLayers());
        // the bass brightens the near layer, the mids raise the middle layer's colour, the highs set fine round glints
        // into the far layer (freqDepth()).  A photo without a map keeps its colour (have = 0), and a cross-fade to or
        // from one fades the look.  Light and colour only, on the photo's own colours: the frame never moves.
        float have = interpolation * photoDepthAmt.x + ( 1.0 - interpolation ) * photoDepthAmt.y;
        vec3  t = fdLayers( vi );
        // near, a slight size: the photo pulled toward its subject (or the centre) swells the near layer over what
        // lies behind it -- with the slow swell and a fifth of the bass, at most 0.8..2.5 % (the rule for spatial
        // scales: the swell, at most 0.2 of the bass); at rest the very colour of the chain
        float sz = dv( vi, 15.0, 0.008, 0.025 ) * have * ( 0.8 * sw + 0.2 * clamp( audioBass, 0.0, 1.0 ) );
        vec2  m = mirrorUV( c );
        vec4  r = imgDepthOff( c, ( 0.5 + o0 - m ) * sz, ( 0.5 + o1 - m ) * sz, lod );
        float w_s = smoothstep( t.y - t.z, t.y + t.z, r.w ) * have;
        pd = mix( pd, r.w, w_s );
        return freqDepth( mix( ph, r.rgb, w_s ), pd, p, imgLod( c, 5.0 ), vi ); // the glints shine in the photo's broad
                                                                                // colour
    }
    // look 5, subject stays whole (M3): inside the subject's soft mask the photo unfolded, around it the chain
    // folding around the subject; the mask's edge breathes with the swell.
    vec4  r = imgDepthOff( c, o0, o1, lod );
    float size = dv( vi, 10.0, 0.75, 0.95 );
    vec2  u = p * size + 0.5;
    // the frame never leaves the photo at the top or bottom, and at the sides the photo stays in the frame
    vec2 room = vec2( max( 0.5 * size * resolution.x / resolution.y - 0.5, 0.0 ), 0.5 - 0.5 * size );
    o0 = clamp( o0, -room, room );
    o1 = clamp( o1, -room, room );
    vec4 s0 = imgDepthOff( u, o0, o1, 1.0 );
    u += ( s0.w - 0.5 ) * 0.012 * vec2( sin( 0.07 * sceneTime ), cos( 0.05 * sceneTime ) ); // a slight parallax
    vec4  s = imgDepthOff( u, o0, o1, 0.0 );
    float thr = interpolation * photoSubject.x + ( 1.0 - interpolation ) * photoSubject.z;
    // only where depth >= threshold really outlines the subject (photoMask, the maps' IoU, from about 0.6; a receding
    // photo's near foreground would pass the threshold too)
    // and only inside the photo, whose edge must not cut it: beyond the edge it would stand there a second time
    vec2  inside = smoothstep( 0.0, 0.02, 0.5 - abs( u.x + vec2( o0.x, o1.x ) - 0.5 ) );
    float sure = interpolation * smoothstep( 0.55, 0.65, photoMask.x ) * photoDepthAmt.x * photoWhole.x * inside.x
                 + ( 1.0 - interpolation ) * smoothstep( 0.55, 0.65, photoMask.y ) * photoDepthAmt.y * photoWhole.y
                       * inside.y;
    float e = dv( vi, 11.0, 0.05, 0.12 ) * ( 0.7 + 0.6 * sw );
    float m = smoothstep( thr - e, thr + e, s.w ) * sure;
    pd = mix( r.w, s.w, m );
    return mix( r.rgb, s.rgb, m );
}

/**  What the lab shows at p: the photo where the chain ends, pd its depth and lit the light on the pieces (1 without
 * any).
 *
 * @param p     The pixel (screenP()). (in)
 * @param bias  Added to the mip level. (in)
 * @param grad  The slope of the picture's light. (out)
 * @param pd    The photo's depth there. (out)
 * @param lit   The light on the pieces. (out)
 *
 * @return
 *   The colour (RGB).
 *
 * The app's last pass has its own version, which sets two worlds against each other (Tools/scenegen/act_lib.glsl).
 **/
vec3 worldCol( vec2 p, float bias, out vec2 grad, out float pd, out float lit )
{
    vec3 ph = imgChain( p, bias, grad );
    // The photo's depth where the chain ends, at the colour's mip level (imgChain's footprint): the depth effects, the
    // parallax and the stereo read it (26.11.2026); the colour does not change.
    float d_lod = clamp( log2( max( max( length( gChainDx ), length( gChainDy ) ) * 1024.0, 1.0 ) ) + bias, 0.0, 9.0 );
    pd = photoDepthLod( gChainM, d_lod );
    if ( depthLook > 0.5 ) // a depth look (plan T4, M2, M3); without one the colour stays bit for bit
        ph = depthLookCol( int( depthLook + 0.5 ), int( depthVar + 0.5 ), p, gChainM, ph, d_lod, pd );
    lit = 1.0;
    vec2 g = resolution.y * vec2( dFdx( gPcD ), dFdy( gPcD ) );
    if ( gPiece > 0.5 )
    {
        lit = gPcS * pieceJoint( gPcD, g );
        ph = mix( ph, imgB( gChainM, d_lod ), gPcB );
        pd *= 1.0 - gPcB;
    }
    return ph;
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
    gRot = 0.02 * sceneTime + 0.2 * audioPhase;
    gMw = 0.012 * sceneTime + 0.15 * sceneAdvance; // morph position (integrated, never jumps)
    gCw = vec2( 0.5 ) + 0.15 * vec2( sin( 0.017 * sceneTime ), cos( 0.013 * sceneTime ) );
    gCt = vec2( 0.5 )
          + vec2( 0.22 * sin( 0.023 * sceneTime + 0.3 * sin( 0.011 * sceneTime ) ), 0.16 * cos( 0.019 * sceneTime ) );
    vec2  grad;
    float pd, lit;
    vec3  ph = worldCol( p, 1.0 - 1.2 * clamp( detailP, 0.0, 1.0 ), grad, pd, lit );
    photoDepthOut( pd );
    float m = luma( ph );
    // Colour field: follows the chain's own (mirrored, hence seamless) coordinates
    // and wanders with the music; the photo's luma keeps the detail.
    vec2 cm = gChainM; // the one chain evaluation (imgChain)
    // Calm colours (17.10.2026): the hue ran through 0.9 + 0.6 turns per unit of the chain's coordinates, plus a
    // quarter turn with the photo's luma, at 0.6 .. 0.95 saturation -- in a kaleidoscope or a tiling every cell the
    // whole rainbow, and the edges and contour lines took it on as neon.  Measured against the catalogue: 95 % of
    // the pixels coloured (catalogue median 47 %), the hue changing 2 .. 5 times as fast across the picture.  Now one
    // base hue that wanders with the music, a soft swing of +-0.13 turns over the chain (smooth: sines of the
    // mirrored coordinates), a moderate saturation, and the glow colours drawn from it.
    float h0 = hueP * 0.159 + 0.06 * audioPhase + 0.004 * sceneTime + 0.3 * mode;
    // (cosines: at the photo's edge they are level, so the colour has no edge there, mirrored or not)
    float h = h0 + 0.13 * ( 0.6 * cos( 6.2831853 * cm.x ) + 0.4 * cos( 6.2831853 * cm.y ) ) + 0.03 * m;
    float fsat = 0.55 + 0.25 * swell; // 0.55 .. 0.8: the calm palette looked washed out at 0.38 .. 0.6
    vec3  field = hsv2rgb( vec3( fract( h ), fsat, 1.0 ) ) * ( 0.35 + 1.3 * m );
    // The photo's colours raised 1.35 and its tones spread (darks a little darker, lights brighter): the photo and
    // relief looks measured a luma contrast of 0.04 .. 0.08 against the catalogue's 0.12 (17.10.2026).
    // With ChainPhotoOnly the photo keeps its own colours (17.10.2026); only its tones are spread.
    vec3 photo = max( ( ph - m ) * ( ChainPhotoOnly ? 1.0 : 1.35 ) + m, 0.0 )
                 * ( 0.45 + 1.1 * smoothstep( 0.05, 0.7, m ) );
    photo *= lit; // the joints and the light on the pieces
    if ( !ChainPhotoOnly )
        photo = mix( photo, field, 0.15 + 0.45 * clamp( paletteP, 0.0, 1.0 ) );
    // Relief: the chain's photo lit from a slowly circling light.
    float la = 0.1 * sceneTime;
    float relief = clamp( 0.5 + dot( grad, vec2( cos( la ), sin( la ) ) ) * 5.0, 0.0, 1.0 );
    vec3  relief_c = photo * ( 0.15 + 1.5 * relief )
                     + vec3( 1.0 ) * pow( relief, 6.0 ) * ( 0.1 + 0.3 * swell + 0.35 * kick ); // the kick catches the
                                                                                               // highlights
    // Glowing edges: gradient magnitude as neon.
    // The glow takes the photo's own colour: its broad colour where the line runs (a coarse mip -- the colour of the
    // region, not of every grain), at the photo's own saturation, brought up to full brightness, so the lines carry
    // the colours the photo has (17.10.2026).  The chroma is measured over a brightness floor: brought up to full
    // brightness, the noise of a dark patch would turn into strong random hues.  The old glow cubed the photo's
    // colour into neon or took the rainbow field; the first calm version gave every line one hue.  Where the photo
    // is grey the field's hue (the base hue with its soft swing) tints the glow; the palette knob leans it there.
    vec3  phc = imgLod( cm, 5.0 );
    float pmx = max( phc.r, max( phc.g, phc.b ) );
    float psat = ( pmx - min( phc.r, min( phc.g, phc.b ) ) ) / max( pmx, 0.25 );
    vec3  own = pow( mix( vec3( 1.0 ), phc / max( pmx, 1e-3 ), clamp( psat * 2.0, 0.0, 1.0 ) ), vec3( 1.5 ) ); // a
                                                                                                               // little
                                                                                                               // purer
    vec3  gbase = hsv2rgb( vec3( fract( h ), 0.6 + 0.2 * swell, 1.0 ) );
    float own_w = ( 0.5 + 0.4 * smoothstep( 0.06, 0.3, psat ) ) * ( 1.0 - 0.5 * clamp( paletteP, 0.0, 1.0 ) );
    vec3  gc = mix( gbase, own, own_w );
    float edge = smoothstep( 0.01, 0.14, length( grad ) ); // lab audit: 0.02..0.25 left smooth chains nearly black
    vec3 neon = gc * edge * ( 1.6 + 0.64 * kick ) + photo * 0.22; // (the kick at 40 % since 04.12.2026: 1.6 + 1.6, V7d)
    // Isolines of the chain's luma: glowing contour lines.
    float xi = m * 12.0 - gT * 6.0; // the contour lines flow uphill (integrated, jump-free)
    float pxi = fwidth( xi ) + 1e-4;
    float iso = smoothstep( pxi * 1.5, 0.0, abs( fract( xi ) - 0.5 ) - 0.5 + pxi * 1.5 );
    vec3  iso_c = gc * iso * ( 1.3 + kick ) + photo * 0.12;
    // The look: the rolled one (a pure look -- blends between neighbouring looks
    // are muddy); in the all-stages walk the look walks too, slowly, each look
    // computed on its own and cross-faded.  s0/s1/sf depend on knobs and time
    // only, so every pixel takes the same branches.
    // With ChainPhotoOnly the look is the photo (17.10.2026): nothing is selected, so the look's walk uniform drops
    // out of the program and the app does not walk the look.
    int   s0 = 0, s1 = 0;
    float sf = 0.0, dummy;
    if ( !ChainPhotoOnly )
    {
        s0 = pickStage( styleP, 5 );
        s1 = s0;
        if ( walkHost > 0.5 && walkAll() )
        {
            s0 = pickStage( walkS.x, 5 );
            s1 = pickStage( walkS.y, 5 );
            sf = smoothstep( 0.0, 1.0, walkS.z );
        }
        else if ( walkAll() )
        {
            float kf = 0.2 * gMw + 0.6, c = floor( kf );
            walkPick( c, s0, 0.0, 5, 23.0, s0, dummy );
            walkPick( float( int( c ) + 1 ), pickStage( styleP, 5 ), 0.0, 5, 23.0, s1, dummy );
            sf = smoothstep( 0.7, 1.0, fract( kf ) );
        }
    }
    // Flow: noise living in the chain's own space, smeared along the chain's
    // contour direction (line integral convolution) with a travelling phase --
    // silky stream lines that follow the chain.  Only paid for while shown.
    vec3 flow_c = photo * 0.25;
    if ( ords( s0 ) == 4 || ( ords( s1 ) == 4 && sf > 0.0 ) )
    {
        vec2  fd = vec2( -grad.y, grad.x );
        float gl = length( fd );
        fd /= max( gl, 1e-5 );
        float hpx = 3.0 / resolution.y;
        float ph = gT * 25.0;
        float acc = 0.0, wsum = 0.0;
        for ( int k = -6; k <= 6; ++k )
        {
            float fk = float( k );
            float nz = valueNoise2( ( gChainM + ( gChainDx * fd.x + gChainDy * fd.y ) * fk * 3.0 )
                                    * 70.0 ); // the
                                              // chain
                                              // linearised
                                              // along
                                              // the flow
            float w = 1.0 + 0.8 * sin( fk * 0.7 - ph );
            acc += nz * w;
            wsum += w;
        }
        float lic = smoothstep( 0.38, 0.72, acc / wsum ) * smoothstep( 0.004, 0.04, gl );
        flow_c = gc * lic * ( 1.3 + kick ) + photo * 0.25;
    }
    vec3 looks[5] = vec3[5]( photo, relief_c, neon, iso_c, flow_c );
    s0 = ords( s0 );
    s1 = ords( s1 ); // position on the calm..energetic scale -> look
    vec3 col = mix( looks[s0], looks[s1], sf );
    if ( !ChainPhotoOnly )
        col *= mix( vec3( 0.9, 0.97, 1.08 ), vec3( 1.08, 0.98, 0.9 ), mode ); // cool .. warm with the mode
    if ( !ChainPhotoOnly ) // kick glints on photo/relief: glowing edges
        col += gc * edge * kick * 0.55 * ( ( s0 <= 1 ? 1.0 - sf : 0.0 ) + ( s1 <= 1 ? sf : 0.0 ) );
    finish( voiceRoles( chainAfterglow( col ), screenP() ) );
}
