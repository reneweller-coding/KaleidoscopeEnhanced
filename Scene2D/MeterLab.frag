#version 330 core
/*****************************************************************************\
 *                              MeterLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  METER LAB: the bar as geometry -- the picture divided by the counts of a metre into cells, one column to a beat
 *  and one row to a bar of the eight-bar phrase, and each cell showing the photo in a mapping of its own: its
 *  accented beats larger, its counts turned a step further, its windows moved.
 *
 *  The vocabulary of metres is 4/4, 3/4, 6/8, 5/4 (three and two), 7/8 (two, two and three), a three-against-four
 *  polyrhythm, the tresillo 3-3-2 and the Euclidean rhythm E(5,8).  A second stage chooses the cell mapping, a
 *  third how the counting shows (a glow on the playing beat, accent contrast, a sweep that carries half a bar of
 *  filled cells, a fading trail), a fourth the layout (a grid, rings, a slanted grid, a spiral).  The counting
 *  itself comes from the music's beat, bar and phrase phases, which are continuous, so every glow rises and falls
 *  without a jump; the cells keep their place.  The walk changes one stage at a time and cross-fades; a new section
 *  changes all four.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase, audioBarPhase, audioPhrasePos -> the counting: which beat, bar and phrase position glows
 *    audioSwell      -> the contrast of the glow and the mapping's spread
 *    audioPhase      -> the windows' slow drift (integrated)
 *    audioSectionId/Age -> a new section re-rolls every stage (a new metre, a new mapping)
 *
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *    depthLook 4     -> the subject anchor (plan M2, 26.11.2026): each photo is sampled shifted by its own
 *                       subject's offset from the centre (photoFocus; none without a sure subject), so the
 *                       lab's centre shows the subject; 0 = the old look
 *    depthLook 6     -> the anchor and frequency by depth (freqDepth(), plan P3, 27.11.2026): the bass brightens
 *                       the photo's near layer, the mids raise the colour of its middle layer, the highs set
 *                       fine round glints into its far layer; light and colour only; depthVar = its variant
 *  Knobs: seedP (the walk's seed), rowsP (how many bars show), spreadP (how far the cells' windows differ), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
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
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioMid;         ///< Mid band level, 0..1.
uniform float audioHigh;        ///< High band level, 0..1.

uniform float seedP;   ///< Seed knob: the walk's seed, 0..1.
uniform float rowsP;   ///< Rows knob: how many bars show, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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
float noise2( vec2 p )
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
        v += a * noise2( p );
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
        v += a * noise2( p );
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
    return pow( n, vec3( k ) );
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
    return vec4( ( interpolation * a + ( 1.0 - interpolation ) * b ).rgb,
                 w0 * a.a + w1 * b.a ); // (the plain sum: see photoDepthLod())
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

uniform float depthLook;  ///< 4: the subject anchor (plan M2) -- each photo is sampled around its own subject; 6: the
                          ///< anchor and frequency by depth (plan P3); 0: the old look
uniform float depthVar;   ///< the variant of look 6, 0..99: freqDepth()'s constants; 0 = the middle of every range
float         gPhD = 0.0; ///< the photo's depth at the look's photo lookup, 0 far .. 1 near (photoDepthLod)
/**  The metre's beats per bar.
 *
 * @param m  The metre, 0..7. (in)
 *
 * @return
 *   The number of columns.
 **/
float meterBeats( int m )
{
    return m == 0 ? 4.0
                  : ( m == 1 ? 3.0 : ( m == 2 ? 6.0 : ( m == 3 ? 5.0 : ( m == 4 ? 7.0 : ( m == 5 ? 12.0 : 8.0 ) ) ) ) );
}

/**  The accent of a beat in a metre.
 *
 * @param m   The metre, 0..7. (in)
 * @param vi  The metre's variant 0..99: where the bar starts and how hard the accents are. (in)
 * @param j0  The beat, 0-based. (in)
 *
 * @return
 *   The accent, 0..1.
 **/
float meterAccent( int m, int vi, float j0 )
{
    float j = mod( j0 + float( lk( vi, 2.0, 3 ) ), meterBeats( m ) );
    float r = j;
    float a;
    if ( m == 0 )
        a = j < 0.5 ? 1.0 : ( j > 1.5 && j < 2.5 ? 0.7 : 0.35 );
    else if ( m == 1 )
        a = j < 0.5 ? 1.0 : 0.35;
    else if ( m == 2 )
        a = j < 0.5 ? 1.0 : ( j > 2.5 && j < 3.5 ? 0.7 : 0.3 );
    else if ( m == 3 )
        a = j < 0.5 ? 1.0 : ( j > 2.5 && j < 3.5 ? 0.7 : 0.3 );
    else if ( m == 4 )
        a = j < 0.5 ? 1.0 : ( ( j > 1.5 && j < 2.5 ) || ( j > 3.5 && j < 4.5 ) ? 0.65 : 0.3 );
    else if ( m == 5 )
        a = mod( r, 4.0 ) < 0.5 ? 1.0 : ( mod( r, 3.0 ) < 0.5 ? 0.8 : 0.25 );
    else if ( m == 6 )
        a = ( j < 0.5 || ( j > 2.5 && j < 3.5 ) || ( j > 5.5 && j < 6.5 ) ) ? 1.0 : 0.25;
    else
        a = ( j < 0.5 || ( j > 1.5 && j < 3.5 ) || ( j > 4.5 && j < 6.5 ) ) ? 1.0 : 0.25;
    return pow( a, lv( vi, 1.0, 0.5, 1.5 ) );
}

/**  One look of the lab.
 *
 * @param k   The classes: x the metre, y the cell mapping, z the way the counting shows, w the layout. (in)
 * @param kv  The variants of those classes (the constants of each). (in)
 * @param p   The place. (in)
 * @param t   The clock. (in)
 * @param nr  The number of bars shown (rows), a whole number. (in)
 * @param sp  How far the cells' windows differ, 0..1. (in)
 * @param sw  The swell. (in)
 *
 * @return
 *   The colour.
 **/
vec3 meterLook( ivec4 k, ivec4 kv, vec2 p, float t, float nr, float sp, float sw )
{
    float nb = meterBeats( k.x );
    float X = p.x / 1.7778 + 0.5;
    float Y = p.y + 0.5;
    float bx, by;
    float rad = lv( kv.w, 1.0, 1.0, 2.0 );
    if ( k.w == 0 )
    {
        bx = X * nb;
        by = Y * nr;
    }
    else if ( k.w == 1 )
    {
        bx = ( atan( p.y, p.x ) / 6.2831853 + 0.5 ) * nb;
        by = length( p ) * nr * rad;
    }
    else if ( k.w == 2 )
    {
        bx = ( X + lv( kv.w, 2.0, 0.15, 0.55 ) * Y ) * nb;
        by = ( Y - lv( kv.w, 3.0, 0.1, 0.3 ) * X ) * nr + 0.5;
    }
    else
    {
        float r = length( p );
        bx = ( atan( p.y, p.x ) / 6.2831853 + 0.5 ) * nb + r * lv( kv.w, 4.0, 0.8, 2.2 ) * nb;
        by = r * nr * rad;
    }
    float j = floor( bx );
    float i = floor( by );
    vec2  f = vec2( fract( bx ), fract( by ) ) - 0.5;
    vec2  cs = vec2( 1.7778 / nb, 1.0 / nr );
    f *= cs / max( cs.x, cs.y ); // a window that keeps the photo's proportions
    float jj = j - nb * floor( j / nb );
    float ii = i - nr * floor( i / nr );
    float acc = meterAccent( k.x, kv.x, jj );
    float h = hash21( vec2( jj + 3.0, ii + 7.0 ) );
    // the counting
    float pb = audioBarPhase * nb;
    float dj = abs( jj + 0.5 - pb );
    dj = min( dj, nb - dj );
    float glow_b = exp( -dj * dj / lv( kv.z, 1.0, 0.25, 0.65 ) );
    float pr = audioPhrasePos * nr;
    float di = abs( ii + 0.5 - pr );
    di = min( di, nr - di );
    float glow_r = exp( -di * di / lv( kv.z, 2.0, 0.7, 1.7 ) );
    // the cell's window
    vec2  uvc = vec2( X, Y ) * 0.8 + 0.1;
    float sz = lv( kv.y, 12.0, 0.3, 0.6 );
    float ang = 0.0;
    vec2  off = vec2( 0.0 );
    float par = ( jj - 2.0 * floor( jj * 0.5 ) ) > 0.5 ? -1.0 : 1.0;
    if ( k.y == 0 )
        sz = ( lv( kv.y, 1.0, 0.15, 0.45 ) + lv( kv.y, 2.0, 0.5, 1.1 ) * ( 1.0 - acc ) )
             * ( lv( kv.y, 3.0, 0.4, 0.8 ) + lv( kv.y, 4.0, 0.3, 0.7 ) * sp );
    else if ( k.y == 1 )
        ang = sp * ( ( jj + 1.0 ) * lv( kv.y, 5.0, 0.2, 0.56 ) + ii * lv( kv.y, 6.0, 0.05, 0.15 ) )
              + lv( kv.y, 7.0, 0.0, 0.08 ) * t;
    else if ( k.y == 2 )
        off = sp * ( hash22( vec2( jj, ii ) + 5.0 ) - 0.5 ) * lv( kv.y, 8.0, 0.3, 0.9 );
    else if ( k.y == 3 )
        f.x *= mix( 1.0, par, sp );
    else if ( k.y == 4 )
        off = lv( kv.y, 9.0, 0.1, 0.3 ) * sp
              * vec2( sin( lv( kv.y, 10.0, 0.1, 0.3 ) * t + 0.9 * jj ),
                      cos( lv( kv.y, 13.0, 0.08, 0.26 ) * t + 0.6 * ii ) );
    else
    {
        uvc = vec2( 0.5 );
        sz = lv( kv.y, 11.0, 0.6, 1.2 );
    }
    vec2  uv = uvc + off + rot2( ang ) * ( f * sz );
    vec2  puv = uv;
    float plod = 0.4;
    vec3  col;
    if ( depthLook > 3.5 )
    { // the subject anchor (plan M2); without it the colour stays bit for bit
        vec4 aq = imgDepthOff( puv, anchorOff( photoFocus.xy, photoSubject.y, photoDepthAmt.x ),
                               anchorOff( photoFocus.zw, photoSubject.w, photoDepthAmt.y ), plod );
        gPhD = aq.w;
        col = aq.rgb;
    }
    else
    {
        gPhD = photoDepthLod( puv, plod ); // the depth where the colour is taken (26.11.2026)
        col = imgLod( puv, plod );
    }
    float m = 1.0;
    float st = 0.6 + 0.5 * sw;
    if ( k.z == 0 )
        m = lv( kv.z, 3.0, 0.25, 0.65 ) + lv( kv.z, 4.0, 0.65, 1.25 ) * st * glow_b * ( 0.6 + 0.4 * glow_r );
    else if ( k.z == 1 )
    {
        col = mix( vec3( luma( col ) ), col, lv( kv.z, 5.0, 0.1, 0.5 ) + lv( kv.z, 6.0, 0.5, 1.3 ) * acc );
        m = lv( kv.z, 7.0, 0.4, 0.8 ) + lv( kv.z, 8.0, 0.3, 0.7 ) * acc * st;
    }
    // the beats since the count passed the cell's middle, 0 .. nb: both looks below are 0 at both ends, so a cell
    // never switches -- the sweep filled to the bar line and emptied every cell at the downbeat, the trail lit a cell
    // in one frame (MeterLab, the jump screening of the labs, 02.12.2026)
    float dc = mod( pb - ( jj + 0.5 ) + nb, nb );
    if ( k.z == 2 )
    { // a sweep: the half bar behind the count is filled
        float fill = smoothstep( 0.0, 1.0, dc ) * ( 1.0 - smoothstep( 0.5 * nb - 1.0, 0.5 * nb + 1.0, dc ) );
        m = lv( kv.z, 9.0, 0.2, 0.6 ) + lv( kv.z, 10.0, 0.5, 1.3 ) * fill * ( 0.7 + 0.3 * glow_r );
    }
    else if ( k.z == 3 )
    { // a trail: lit over one count, faded to nothing when the count comes round (lit over a
        // third of a count, a spiral arm -- a fifth of the picture -- flashed with every beat)
        float c = lv( kv.z, 11.0, 1.5, 3.5 ) / max( nb * 0.5, 1.0 );
        float tr = smoothstep( 0.0, 1.0, dc ) * max( exp( -c * dc ) - exp( -c * nb ), 0.0 )
                   / max( 1.0 - exp( -c * nb ), 1e-3 );
        m = lv( kv.z, 9.0, 0.2, 0.6 ) + lv( kv.z, 4.0, 0.65, 1.25 ) * st * tr * ( 0.7 + 0.3 * glow_r );
    }
    return col * m;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labWalk( seedP * 83.0, ivec4( 8, 6, 4, 4 ), 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float nr = floor( 4.0 + 4.99 * clamp( rowsP, 0.0, 1.0 ) );
    float sp = clamp( 0.25 + 0.55 * clamp( spreadP, 0.0, 1.0 ) + 0.3 * sw, 0.0, 1.0 );
    float t = sceneTime * 0.6 + 4.0 * audioPhase;
    vec3  col = vec3( 0.0 );
    float ws = 0.0;
    float dsum = 0.0; // the looks' photo depth, weighted like their colours
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            col += gLabW[i] * meterLook( gLabK[i], gLabV[i], p, t, nr, sp, sw );
            dsum += gLabW[i] * gPhD;
            ws += gLabW[i];
        }
    }
    float ph_d = dsum / max( ws, 1e-3 );
    photoDepthOut( ph_d );
    col = max( col / max( ws, 1e-3 ), 0.0 );
    if ( depthLook > 5.5 ) // look 6: the subject anchor and frequency by depth (plan P3, 27.11.2026)
        col = freqDepth( col, ph_d, screenP(), imgLod( screenP() * 0.5 + 0.5, 6.0 ),
                         int( clamp( depthVar, 0.0, 99.0 ) + 0.5 ) );
    finish( voiceRoles( col, screenP() ) );
}
