#version 330 core
/*****************************************************************************\
 *                              ChainSlice3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAIN SLICE 3D: the 3D chain laboratory without raymarching -- the screen is a plane through a rolled 3D world
 *  (a space, a fold core and an end body, the 3D lab's classes), every pixel one point sent once through the chain
 *  of space transforms.
 *
 *  Up to eight planes behind each other (layerP): the first that cuts matter is shown, the deeper ones through its
 *  holes, a stack of cut plates.  Matter is coloured by a rolled 2D chain projected on three planes of the folded
 *  point, air stays dim, the cut edges glow.  The plane drifts through the world with the flight and turns between
 *  orientations (across, along, diagonal, slowly turning) every few minutes.
 *
 *  (The space-time cut of the 2D chain itself lives in the 2D chain labs as tiltP.)
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drift through the world and the flow through the colour chain (integrated, jump-free)
 *    audioPhase      -> the folds turn, the colours wander (integrated)
 *    audioSwell      -> the bodies thicken, the colour chain distorts more (slow; the spread until 04.12.2026)
 *    audioKick       -> the rims flare (light)
 *    audioMode       -> the light and the palette: cool in minor, warm in major
 *    audioSwell      -> the fog glow and the colour saturation (slow)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: spaceP / coreP / bodyP (the 3D chain), layerP (1..8 planes), hyperP (the plane
 *  at rest, the world's own time running: a cut through 4D),
 *  solidP (the colour chain on three planes, or as a solid texture), reliefP
 *  (the surfaces bulge with the colour chain's brightness), chainAP..chainDP
 *  (the 2D colour chain), orderP, morphP, styleP (lit / glowing rims), speedP
 *  (drift speed), detailP, paletteP, camP (the first plane orientation), hueP,
 *  isoP (contour lines of the distance field: the air around the bodies drawn
 *  like a map's height lines, running slowly outward; none below ~0.35).
 *  ChainPhotoOnly (chain_classes.PHOTO_ONLY, set since 17.10.2026): only the photo -- styleP, paletteP, reliefP and
 *  isoP have no effect.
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
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float spaceP;   ///< Space class knob of the 3D chain, 0..1.
uniform float coreP;    ///< Fold core class knob of the 3D chain, 0..1.
uniform float bodyP;    ///< Body class knob of the 3D chain, 0..1.
uniform float layerP;   ///< Layer knob, 0..1.
uniform float hyperP;   ///< Hyper knob: the plane at rest, the world's own time running: a cut through 4D, -0.4..1.
uniform float isoP;     ///< Iso knob, 0..1.
uniform float solidP;   ///< Solid-texture knob, 0..1.
uniform float reliefP;  ///< Relief knob, 0..1.
uniform float chainAP;  ///< Stage A class knob of the chain (global map), 0..1.
uniform float chainBP;  ///< Stage B class knob (symmetry), 0..1.
uniform float chainCP;  ///< Stage C class knob (second map), 0..1.
uniform float chainDP;  ///< Stage D class knob (warp), 0..1.
uniform float orderP;   ///< Order of the chain's four stages (one of 24), 0..1.
uniform float morphP;   ///< Morph knob: how the scene changes over time, 0..1.
uniform float styleP;   ///< Look knob, 0..1.
uniform float speedP;   ///< Speed knob, 0..1.
uniform float detailP;  ///< Detail knob, 0..1.
uniform float paletteP; ///< Palette knob: photo colours .. colour field, 0..1.
uniform float camP;     ///< Camera knob, 0..1.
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

// ---- composable continuous 3D space transforms (for raymarched fields) ----
// Each stage is continuous; stages that scale space multiply gDR so the
// distance estimate stays conservative.  gP keeps the final folded point
// (used to texture the surface with the kaleidoscoped photo).
float gDR = 1.0;        ///< Running scale factor of the folds (divides the distance estimate).
vec3  gP = vec3( 0.0 ); ///< The point the distance field was last evaluated at (scaled; textures the surface).
/**  Rotation of p about an axis.
 *
 * @param p     The point. (in)
 * @param axis  The axis (normalised here). (in)
 * @param a     The angle in radians. (in)
 *
 * @return
 *   The rotated point.
 **/
vec3 fRot( vec3 p, vec3 axis, float a )
{
    axis = normalize( axis );
    float c = cos( a ), s = sin( a );
    return p * c + cross( axis, p ) * s + axis * dot( axis, p ) * ( 1.0 - c );
}
/**  Mirror fold in all three axes.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fAbs( vec3 p )
{
    return abs( p );
}
/**  Reflect onto the positive side of the plane n.p = d.
 *
 * @param p  The point. (in)
 * @param n  Normal of the plane (unit length). (in)
 * @param d  Distance of the plane from the origin. (in)
 *
 * @return
 *   The point on the positive side.
 **/
vec3 fPlane( vec3 p, vec3 n, float d )
{
    float s = dot( p, n ) - d;
    return p - 2.0 * n * min( s, 0.0 );
}
/**  Octahedral mirror symmetry (48-fold): abs plus sorting (swaps are continuous).
 *
 * @param p  The point. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fOcta( vec3 p )
{
    p = abs( p );
    if ( p.x < p.y )
        p.xy = p.yx;
    if ( p.x < p.z )
        p.xz = p.zx;
    if ( p.y < p.z )
        p.yz = p.zy;
    return p;
}
/**  Tetrahedral mirror symmetry.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fTetra( vec3 p )
{
    if ( p.x + p.y < 0.0 )
        p.xy = -p.yx;
    if ( p.x + p.z < 0.0 )
        p.xz = -p.zx;
    if ( p.y + p.z < 0.0 )
        p.zy = -p.yz;
    return p;
}
/**  Mandelbox folds.
 *
 * @param p  The point. (in)
 * @param l  Folding limit per axis. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fBox( vec3 p, float l )
{
    return clamp( p, -l, l ) * 2.0 - p;
}
/**  Sphere-inversion fold (Mandelbox style).
 *
 * @param p     The point. (in)
 * @param rMin  Inner radius (fixed scaling inside). (in)
 * @param rFix  Radius of the inversion. (in)
 *
 * @return
 *   The folded point (gDR scaled along).
 **/
vec3 fSphere( vec3 p, float rMin, float rFix )
{
    float r2 = dot( p, p );
    float k = r2 < rMin * rMin ? ( rFix * rFix ) / ( rMin * rMin ) : ( r2 < rFix * rFix ? ( rFix * rFix ) / r2 : 1.0 );
    gDR *= k;
    return p * k;
}
/**  Scale and offset step of a fold (tracks the distance derivative gDR).
 *
 * @param p       The point. (in)
 * @param s       Scale factor. (in)
 * @param offset  Offset subtracted after scaling. (in)
 *
 * @return
 *   The scaled point (gDR scaled along).
 **/
vec3 fScale( vec3 p, float s, vec3 offset )
{
    gDR *= abs( s );
    return p * s - offset;
}
/**  Mirrored repetition (triangle wave: continuous), period 4c per axis.
 *
 * @param p  The point. (in)
 * @param c  Half the period per axis. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fRepeat( vec3 p, vec3 c )
{
    return c * ( abs( mod( p / c - 1.0, 4.0 ) - 2.0 ) - 1.0 );
}
/**  Mirrored polar repetition around the z axis (n wedges, n whole).
 *
 * @param p  The point. (in)
 * @param n  Number of wedges (whole). (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fPolarZ( vec3 p, float n )
{
    float sec = 6.2831853 / n;
    float a = abs( mod( atan( p.y, p.x ), sec ) - 0.5 * sec );
    return vec3( length( p.xy ) * vec2( cos( a ), sin( a ) ), p.z );
}
/**  Knighty's polyhedral fold: symmetric under the polyhedral group of type n (3 tetrahedral, 4 octahedral, 5
 * icosahedral) -- abs of x and y and one oblique mirror, repeated n times; every fold is a reflection (continuous).
 *
 * @param p  The point. (in)
 * @param n  Symmetry: 3 tetrahedral, 4 octahedral, 5 icosahedral. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fPoly( vec3 p, float n )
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
/**  A lattice folded in FOUR dimensions and sliced by our space: the point is lifted to 4D (w from time), turned in
 * the xw and yw planes, mirror-repeated in 4D and dropped back to 3D.
 *
 * @param p   The point. (in)
 * @param c   Cell size of the 4D lattice. (in)
 * @param a1  Turn in the xw plane (radians). (in)
 * @param a2  Turn in the yw plane (radians). (in)
 * @param w   The fourth coordinate (from time). (in)
 *
 * @return
 *   The folded point (a projection: distances never grow).
 *
 * Every step is a rotation, a reflection or a projection (distances never grow), and as the 4D turn runs the lattice
 * morphs continuously through shapes no 3D motion makes.
 **/
vec3 f4DLattice( vec3 p, float c, float a1, float a2, float w )
{
    vec4 q = vec4( p, w );
    q.xw = rot2( a1 ) * q.xw;
    q.yw = rot2( a2 ) * q.yw;
    q = c * ( abs( mod( q / c - 1.0, 4.0 ) - 2.0 ) - 1.0 );
    return q.xyz; // a projection: distances never grow
}
/**  Log-spherical Droste in 3D: around a centre the radius is folded in log scale (mirrored triangle wave), so the
 * world repeats inward and outward in shells at every scale; gDR carries the local scale.
 *
 * @param p     The point. (in)
 * @param c     Centre of the shells. (in)
 * @param K     Scale ratio between two shells. (in)
 * @param zoom  Zoom phase (integrated time). (in)
 *
 * @return
 *   The folded point (gDR carries the local scale).
 **/
vec3 fLogSphere( vec3 p, vec3 c, float K, float zoom )
{
    vec3  d = p - c;
    float r = max( length( d ), 1e-4 ), lk = log( K );
    float u = log( r ) / lk - zoom;
    float tri = abs( fract( u * 0.5 ) * 2.0 - 1.0 );
    float rn = exp( tri * lk ) * 0.6;
    gDR *= rn / r;
    return d / r * rn;
}
/**  Hyperbolic honeycomb in the Poincare ball: the octahedral mirrors plus the sphere orthogonal to the unit ball
 * (centre k(1,1,1), R^2 = |c|^2 - 1), repeated -- cells shrinking without end toward the ball's rim.
 *
 * @param p  The point. (in)
 * @param k  Centre offset of the orthogonal sphere: k (1, 1, 1). (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fHyperBall( vec3 p, float k )
{
    vec3  c = vec3( k );
    float R2 = dot( c, c ) - 1.0;
    for ( int i = 0; i < 7; ++i )
    {
        p = abs( p );
        if ( p.x < p.y )
            p.xy = p.yx;
        if ( p.x < p.z )
            p.xz = p.zx;
        if ( p.y < p.z )
            p.yz = p.zy;
        vec3  d = p - c;
        float dd = dot( d, d );
        if ( dd < R2 )
        {
            float f = R2 / dd;
            p = c + d * f;
            gDR *= f;
        }
    }
    return p;
}
/**  The world wrapped round a great ring (radius R, in the xz plane): the distance to the ring, the height and the
 * arc length become the new axes.
 *
 * @param p     The point. (in)
 * @param R     Radius of the ring. (in)
 * @param cell  Size of the repeated cell. (in)
 *
 * @return
 *   The wrapped point.
 *
 * The arc repeat divides 2 pi R into whole periods (no seam where the angle wraps); gDR corrects the stretch inside the
 * ring.
 **/
vec3 fTorusWrap( vec3 p, float R, float cell )
{
    // The flight axis folded (mirror repeat, period 8R) into the reach of one ring: the camera starts anywhere on
    // z 0..500, and far from a single ring round the origin the wrapped world was stretched into streaks.
    p.z = 2.0 * R * ( abs( mod( p.z / ( 2.0 * R ) - 1.0, 4.0 ) - 2.0 ) - 1.0 );
    float rho = length( p.xz );
    float arc = atan( p.z, p.x ) * R;
    float per = 6.2831853 * R / max( floor( 6.2831853 * R / ( 4.0 * cell ) + 0.5 ), 1.0 ) / 4.0; // whole periods round
                                                                                                 // the ring
    gDR *= max( R / max( rho, 0.5 ), 1.0 );
    vec3 q = vec3( rho - R, p.y, arc );
    return per * ( abs( mod( q / per - 1.0, 4.0 ) - 2.0 ) - 1.0 ) * vec3( 1.0, 1.0, 1.0 );
}
/**  Gyroid-warped space: every point shifted along a gyroid-like field (smooth; the shift's slope is bounded, gDR
 * takes it).
 *
 * @param p  The point. (in)
 * @param s  Strength of the shift. (in)
 * @param t  Phase of the field. (in)
 *
 * @return
 *   The shifted point (gDR takes the slope).
 **/
vec3 fGyroidWarp( vec3 p, float s, float t )
{
    gDR *= 1.0 + 1.3 * s;
    return p + s * sin( p.yzx * 1.3 + vec3( t, 1.7 * t, 2.3 + t ) );
}
/**  Signed distance bound to an octahedron of size s.
 *
 * @param p  The point. (in)
 * @param s  Size of the octahedron. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdOcta3( vec3 p, float s )
{
    p = abs( p );
    return ( p.x + p.y + p.z - s ) * 0.57735027;
}
// ---- round 5 (3D) ----
/**  Upper half-space model of hyperbolic space (height = |y|): the lattice shrinks without end toward the floor
 * plane, its scale falling as 1/h.
 *
 * @param p  The point. (in)
 * @param c  Cell size of the lattice. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fHalfSpace( vec3 p, float c )
{
    float h = abs( p.y + 4.0 ) + 0.35; // the floor plane lies well below the flight (near it the metric explodes)
    gDR *= 1.0 / h;
    return vec3( p.x / h, log( h ) * 1.6, p.z / h );
}
/**  Log-cylindrical Droste: the distance to the flight axis folded in log scale.
 *
 * @param p  The point. (in)
 * @param K  Scale ratio between two repeats. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fLogCyl( vec3 p, float K )
{
    float rho = max( length( p.xy ), 1e-3 ), lk = log( K );
    float tri = abs( fract( log( rho ) / lk * 0.5 ) * 2.0 - 1.0 );
    float rn = exp( tri * lk ) * 0.8;
    gDR *= max( rn / rho, 1e-3 );
    return vec3( p.xy / rho * rn, p.z * rn / rho );
}
/**  Distance bound to a superquadric (exponent e).
 *
 * @param p  The point. (in)
 * @param r  Radius. (in)
 * @param e  Exponent (2 = sphere, large = box). (in)
 *
 * @return
 *   The distance bound.
 **/
float sdSuperquad( vec3 p, float r, float e )
{
    vec3 a = pow( abs( p ) / r, vec3( e ) );
    return ( pow( a.x + a.y + a.z, 1.0 / e ) - 1.0 ) * r * 0.7;
}
/**  Distance bound to a Neovius minimal surface sheet.
 *
 * @param p   The point. (in)
 * @param th  Thickness of the sheet. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdNeovius( vec3 p, float th )
{
    vec3 c = cos( p );
    return ( abs( 3.0 * ( c.x + c.y + c.z ) + 4.0 * c.x * c.y * c.z ) - th ) / 9.0;
}
/**  Distance bound to a Lidinoid minimal surface sheet.
 *
 * @param p   The point. (in)
 * @param th  Thickness of the sheet. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdLidinoid( vec3 p, float th )
{
    vec3  s2 = sin( 2.0 * p ), c = cos( p ), s = sin( p ), c2 = cos( 2.0 * p );
    float f = 0.5 * ( s2.x * c.y * s.z + s2.y * c.z * s.x + s2.z * c.x * s.y )
              - 0.5 * ( c2.x * c2.y + c2.y * c2.z + c2.z * c2.x ) + 0.15;
    return ( abs( f ) - th ) / 3.0;
}
// ---- round 6 (3D) ----
/**  The world rolled round the z axis.
 *
 * @param p     The point. (in)
 * @param R     Radius of the roll. (in)
 * @param cell  Size of the repeated cell. (in)
 *
 * @return
 *   The rolled point.
 **/
vec3 fRollZ( vec3 p, float R, float cell )
{
    float rho = length( p.xy ), arc = atan( p.y, p.x ) * R;
    float per = 6.2831853 * R / max( floor( 6.2831853 * R / ( 4.0 * cell ) + 0.5 ), 1.0 ) / 4.0;
    gDR *= max( R / max( rho, 0.5 ), 1.0 );
    vec3 q = vec3( rho - R, arc, p.z );
    return per * ( abs( mod( q / per - 1.0, 4.0 ) - 2.0 ) - 1.0 );
}
/**  Signed distance bound to a tetrahedron of size s.
 *
 * @param p  The point. (in)
 * @param s  Size of the tetrahedron. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdTetra3( vec3 p, float s )
{
    return ( max( abs( p.x + p.y ) - p.z, abs( p.x - p.y ) + p.z ) - s ) * 0.57735027;
}
/**  Signed distance bound to an icosahedron of size s.
 *
 * @param p  The point. (in)
 * @param s  Size of the icosahedron. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdIcosa3( vec3 p, float s )
{
    p = abs( p );
    const float g = 1.618034, ig = 0.618034;
    float       d = dot( p, vec3( 1.0 ) );
    d = max( d, dot( p, vec3( 0.0, ig, g ) ) );
    d = max( d, dot( p, vec3( ig, g, 0.0 ) ) );
    d = max( d, dot( p, vec3( g, 0.0, ig ) ) );
    return ( d * 0.57735027 - s );
}
/**  Twist around z (keep k small: it stretches space).
 *
 * @param p  The point. (in)
 * @param k  Twist per unit of z (radians); keep small. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fTwistZ( vec3 p, float k )
{
    vec2 q = rot2( k * p.z ) * p.xy;
    return vec3( q, p.z );
}
/**  Sphere inversion (radius R): the outside comes inside, endlessly nested.
 *
 * @param p  The point. (in)
 * @param R  Radius of the inversion sphere. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fInvert( vec3 p, float R )
{
    float r2 = max( dot( p, p ), 1e-4 );
    gDR *= R * R / r2;
    return p * R * R / r2;
}
/**  Smooth 3D noise warp (small strength).
 *
 * @param p  The point. (in)
 * @param s  Strength of the warp. (in)
 * @param t  Phase of the noise. (in)
 *
 * @return
 *   The warped point (gDR takes the slope).
 **/
vec3 fWarp( vec3 p, float s, float t )
{
    // One octave at a low frequency: three fbm3 calls per evaluation, and the
    // steep slope they forced on the ray march (gDR * 2.25), halved the frame
    // rate (46 fps).  The value noise's slope is at most 1.5 * 0.8 per axis.
    gDR *= 1.0 + 1.3 * s;
    return p
           + s
                 * ( vec3( valueNoise2( p.yz * 0.8 + t ), valueNoise2( p.zx * 0.8 + 3.1 - t ),
                           valueNoise2( p.xy * 0.8 + 5.7 + t ) )
                     - 0.5 )
                 * 1.6;
}
/**  End bodies.
 *
 * @param p  The point. (in)
 * @param r  Radius. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdSphere3( vec3 p, float r )
{
    return length( p ) - r;
}
/**  Signed distance to a box of half size b.
 *
 * @param p  The point. (in)
 * @param b  Half size of the box. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdBox3( vec3 p, vec3 b )
{
    vec3 q = abs( p ) - b;
    return length( max( q, 0.0 ) ) + min( max( q.x, max( q.y, q.z ) ), 0.0 );
}
/**  Signed distance to a torus (ring radius R, tube radius r).
 *
 * @param p  The point. (in)
 * @param R  Radius of the ring. (in)
 * @param r  Radius of the tube. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdTorus3( vec3 p, float R, float r )
{
    return length( vec2( length( p.xz ) - R, p.y ) ) - r;
}
/**  Distance bound to a gyroid sheet of the given thickness.
 *
 * @param p      The point. (in)
 * @param thick  Thickness of the sheet. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdGyroid3( vec3 p, float thick )
{
    return ( abs( dot( sin( p ), cos( p.yzx ) ) ) - thick ) / 1.8;
}

/// @cond
float field3( vec3 p );
/// @endcond
vec3 gCam = vec3( 0.0 ); ///< The camera position this frame.
// Collision-free flight: the camera follows a winding path through the field, and a
// tube around that path is carved out of every body (soft edges, so the cut faces
// read as sculpted walls).  The path depends only on z, so the carve is stateless.
float gPathAmp = 1.0; ///< how far the path winds (a scene may shrink it)
float gTube = 0.45;   ///< tube radius
float gSide = 0.0;    ///< how far the gaze looks out of a side window (0 ahead .. 1): see gazeDir
float gWorldK = 1.0;  ///< the world's scale: the field's structures 1/gWorldK as large around the same camera
float gThin = 0.0;    ///< how far the matter is thinned on the flight path (fading out over 1.4 units)
/**  The camera path's x/y offset at depth z.
 *
 * @param z  Depth along the flight. (in)
 *
 * @return
 *   The path's x/y offset.
 **/
vec2 camPathXY( float z )
{
    return gPathAmp
           * vec2( 1.1 * sin( z * 0.11 ) + 0.4 * sin( z * 0.23 + 1.3 ),
                   0.8 * sin( z * 0.083 + 0.7 ) + 0.3 * cos( z * 0.19 ) );
}
/**  Smooth maximum of two distances (blend width k).
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth maximum.
 **/
float smaxK( float a, float b, float k )
{
    float h = clamp( 0.5 - 0.5 * ( b - a ) / k, 0.0, 1.0 );
    return mix( b, a, h ) + k * h * ( 1.0 - h );
}
/**  The world's distance field with the flight tube carved out.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float fieldD( vec3 p )
{
    gDR = 1.0;
    // The field at gWorldK times the position: its structures 1/gWorldK as large while the camera's tube, near
    // carve and flight keep their size -- the camera keeps its distance to more, smaller structures.
    float d = field3( p * gWorldK ) / gWorldK;
    float r = length( p.xy - camPathXY( p.z ) );
    // Thinning: toward the flight path the matter is eroded (its surface moved inward by up to gThin), so bodies
    // near the camera become slender and open the view into the depth instead of being cut into broad, alike faces
    // by the tube (17.10.2026).  Slope at most 1.5 * gThin / 1.4: with gThin 0.25 the distance stays conservative
    // enough under the march's 0.8.  It ends within 1.4: the worlds round the flight axis (helix, polar ring, roll)
    // keep their rings.  Looking out of a side window it fades along the flight like the tube.
    float thin = gThin * ( 1.0 - smoothstep( 0.0, 1.4, r ) );
    if ( gSide > 0.0 )
        thin *= 1.0 - gSide * smoothstep( 3.0, 6.0, abs( p.z - gCam.z ) );
    d += thin;
    float tube = max( gTube - r, -1.0 );
    // Looking out of a side window the tube is carved only around the camera
    // (it fades out 3..6 along the flight): carved along the whole path it
    // showed from the side as a dark channel winding off.  The fade is gentle
    // (slope below 0.5, tube clamped at -1), so the distance stays conservative.
    if ( gSide > 0.0 )
        tube = mix( tube, -1.0, gSide * smoothstep( 3.0, 6.0, abs( p.z - gCam.z ) ) );
    return max( smaxK( d, 0.8 * tube, 0.15 ), 0.3 - length( p - gCam ) );
}
/**  The camera frame at depth z: on the path, looking at the path ahead.
 *
 * @param z   Depth along the flight. (in)
 * @param ro  Receives the camera position. (out)
 *
 * @return
 *   The camera frame (right, up, forward), banked into the curves.
 **/
mat3 camFrame( float z, out vec3 ro )
{
    ro = vec3( camPathXY( z ), z );
    vec3 ta = vec3( camPathXY( z + 2.0 ), z + 2.0 );
    vec3 fw = normalize( ta - ro );
    // Bank into the curves: the roll follows the path's sideways curvature at
    // this depth -- a function of position only, like a road, never of loudness.
    vec2  curv = camPathXY( z + 1.5 ) - 2.0 * camPathXY( z ) + camPathXY( z - 1.5 );
    float roll = clamp( -curv.x * 1.6, -0.3, 0.3 );
    vec3  up = vec3( sin( roll ), cos( roll ), 0.0 );
    vec3  rt = normalize( cross( up, fw ) );
    return mat3( rt, cross( fw, rt ), fw );
}
// The gaze: where the camera looks relative to its flight.  Straight ahead
// shows the vanishing point -- a dark opening the eye keeps flying into -- so
// that is only one of seven; the others look diagonally, the vanishing point
// just outside the picture, so the depth of the flight stays in view:
//   0 ahead, 1 ahead-right (the world slides past with parallax),
//   2 slanted down ahead, 3 ahead-left, 4 slanted up, 5 floating (the
//   flight nearly stops, the gaze sways slowly from side to side),
//   6 ahead-right and up.
// The side windows looked across the flight (77 degrees), the slants 45
// degrees down or up, and gaze 6 was orthographic (a cross-section sliding
// past): each filled the picture with one wall of the world (17.10.2026).
// In the app the camera host (camHost) picks the gazes and integrates the
// flight (camZ, slower in some gazes -- EffectShader::stepChainCam keeps the
// speed table); elsewhere (editor renders) the knob picks the first gaze and
// the scene pans on to the next every ~4 minutes.  Time only, never the music:
// the camera does not follow the audio.
uniform float camHost; ///< 1: the app drives the camera (camZ, camGaze)
uniform float camZ;    ///< the flight position along the path
uniform vec3  camGaze; ///< (gaze shown, gaze panned to, pan 0..1)
/**  (yaw, pitch, carve the tube only near the camera)
 *
 * @param k     Gaze variant (taken modulo 7). (in)
 * @param time  The scene's time. (in)
 *
 * @return
 *   Yaw, pitch, orthographic share, and whether to carve the tube only near the camera.
 **/
vec3 gazeAngles( float k, float time )
{
    float i = mod( k, 7.0 );
    // Never along a lattice axis: rays grazing whole rows of bodies take the most march steps.
    if ( i > 5.5 )
        return vec3( 0.6, 0.32, 1.0 );
    if ( i > 4.5 )
        return vec3( 1.0 * sin( 0.017 * time ), 0.25 + 0.15 * sin( 0.019 * time ), 1.0 );
    if ( i > 3.5 )
        return vec3( -0.3, 0.5, 0.0 );
    if ( i > 2.5 )
        return vec3( -0.8, 0.06, 1.0 );
    if ( i > 1.5 )
        return vec3( 0.3, -0.5, 0.0 );
    if ( i > 0.5 )
        return vec3( 0.8, -0.06, 1.0 );
    return vec3( 0.0 );
}
/**  Turns a direction by the gaze angles (yaw, pitch).
 *
 * @param v  The direction. (in)
 * @param a  The gaze angles (yaw, pitch) in radians. (in)
 *
 * @return
 *   The turned direction.
 **/
vec3 gazeTurn( vec3 v, vec2 a )
{
    v.yz = rot2( a.y ) * v.yz;
    v.xz = rot2( -a.x ) * v.xz;
    return v;
}
/**  The camera's flight position (the app's integrated one, or gT).
 *
 * @param gt  The scene's own time (used without a host camera). (in)
 *
 * @return
 *   The camera's position along the flight.
 **/
float camFlight( float gt )
{
    return camHost > 0.5 ? camZ : gt;
}
/**  The ray direction of pixel p.
 *
 * @param p     The pixel's centred coordinate. (in)
 * @param cam   The gaze knob, 0..1 (without a host camera). (in)
 * @param time  The scene's time. (in)
 * @param cf    The camera frame. (in)
 *
 * @return
 *   The ray direction (unit length).
 **/
vec3 gazeDir( vec2 p, float cam, float time, mat3 cf )
{
    float k0, k1, f;
    if ( camHost > 0.5 )
    {
        k0 = camGaze.x;
        k1 = camGaze.y;
        f = smoothstep( 0.0, 1.0, camGaze.z );
    }
    else
    {
        float g = floor( clamp( cam, 0.0, 0.999 ) * 7.0 ) + 0.004 * time;
        k0 = floor( g );
        k1 = k0 + 1.0;
        f = smoothstep( 0.75, 1.0, fract( g ) );
    }
    vec3 a0 = gazeAngles( k0, time ), a1 = gazeAngles( k1, time );
    a1.x += 6.2831853 * floor( ( a0.x - a1.x ) / 6.2831853 + 0.5 ); // pan the shorter way round
    vec3 a = mix( a0, a1, f );
    a.xy += vec2( 0.12 * sin( 0.031 * time ), 0.08 * sin( 0.023 * time + 1.0 ) );
    gSide = a.z;
    return cf * gazeTurn( normalize( vec3( p, 1.1 ) ), a.xy );
}
/**  Surface normal of the world by a tetrahedron of differences.
 *
 * @param p  The surface point. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 normal3( vec3 p )
{
    const vec2 e = vec2( 0.0015, -0.0015 );
    return normalize( e.xyy * fieldD( p + e.xyy ) + e.yyx * fieldD( p + e.yyx ) + e.yxy * fieldD( p + e.yxy )
                      + e.xxx * fieldD( p + e.xxx ) );
}
/**  The kaleidoscoped photo projected triplanarly onto the surface.
 *
 * @param q    The point on the surface. (in)
 * @param n    Its normal (weights the three planes). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The surface colour (RGB).
 **/
vec3 photo3( vec3 q, vec3 n, float lod )
{
    vec3 w = pow( abs( n ), vec3( 4.0 ) );
    w /= ( w.x + w.y + w.z );
    return imgK( q.yz * 0.35 + 0.5, lod ) * w.x + imgK( q.zx * 0.35 + 0.5, lod ) * w.y
           + imgK( q.xy * 0.35 + 0.5, lod ) * w.z;
}

// @chainclasses spaceP mirrored lattice|log-spherical Droste|twisted 3D Droste|icosahedral lattice|log-cylindrical Droste|polar ring tunnel|noise-warped lattice|4D-rotated lattice|bent cells|gyroid-warped lattice|octahedral lattice|turning lattice|torus-wrapped world|hyperbolic half-space|rolled world|hexagonal lattice|twisted lattice|double helix|helix|inverted lattice
// @chainclasses coreP no fold core|octahedral KIFS|Sierpinski octahedron|twisted octahedral KIFS|polyhedral kaleidoscope|Mandelbulb|tetrahedral KIFS|icosahedral KIFS|plane folds|dodecahedral KIFS|Mandalay box|sphere-inversion box fold|Apollonian sphere packing|pseudo-Kleinian|Menger sponge|kaliset|cross-Menger|amazing surface|spherical KIFS|hyperbolic honeycomb|mixed Sierpinski|Kleinian fold
// @chainclasses bodyP pills|gears|twisted pillars|Steinmetz solids|balls|chain links|superquadrics|octahedra|blocks|Neovius surface|linked rings|icosahedra|hollow spheres|rhombic dodecahedra|Schwarz P surface|stellated octahedra|Schwarz D surface|tori|Lidinoid|crosses|gyroid membrane|rod lattice
// @chainclasses chainAP none|Farris frieze|burning ship|Chirikov map|cubic Julia|Weierstrass p|Jacobi sn/dn wallpaper|wandering poles|Zaslavsky web|Henon map|Ikeda map|circle inversion|Farris wallpaper|kaleidoscope|complex sine|tan lattice|Mandelbrot map|Jacobi cn wallpaper|Gumowski-Mira|bipolar Droste|Phoenix Julia|breathing sphere|Klein invariants|polar unwrap|Blaschke product|hyperbolic Droste|quasicrystal|Chebyshev fold|hyperbolic band|hyperbolic half-plane|Newton map|magnet map|complex exponential|Julia map|Moebius stream|sunflower spirals|cardioid coordinates|zeta partial sum|Cassini ovals|Peirce quincuncial sphere|rotating Mercator|hyperbolic spiral|Escher spiral Droste|loxodromic stream|Archimedean spiral|hyperbolic Moebius flow|elliptic coordinates|theta wave|parabolic stream|little planet|Droste zoom|parabolic coordinates|rotating Riemann sphere|log-polar spiral|sphere kaleidoscope|tunnel|bipolar stream|hyperbolic Poincare tiling
// @chainclasses chainBP none|mirror line|origami folds|curved kaleidoscope|p4m lattice|p6m lattice|Sierpinski fold|Pythagoras-tree fold|Pappus chain|Steiner kaleidoscope|Vicsek fold|Levy C fold|kaleidoscope|spiral kaleidoscope|Schottky mirror|modular group mirror|Koch fold|iterated fold|Apollonian inversion fold|p3m1 triangle mirror
// @chainclasses chainCP none|lens|zone lens|Farris rosette|fisheye|gravitational lens|binary lens|Lorentz boost|blossom|inversion|Joukowski map|kaleidoscope|log vortex|Cayley transform|mirrored power|complex square|spiral|tunnel
// @chainclasses chainDP none|turning|bend|convection cells|cylinder flow|curl flow|dipole field|twirl|Kelvin-Helmholtz rolls|vortex pair|Taylor-Green vortices|domain warp|wave interference|double gyre|ripple|Gerstner waves|vortex street|Karman street|gravitational wave|shear wave
// @chainclasses styleP photo
// @chainclasses orderP A → B → C → D|A → B → D → C|A → C → B → D|A → C → D → B|A → D → B → C|A → D → C → B|B → A → C → D|B → A → D → C|B → C → A → D|B → C → D → A|B → D → A → C|B → D → C → A|C → A → B → D|C → A → D → B|C → B → A → D|C → B → D → A|C → D → A → B|C → D → B → A|D → A → B → C|D → A → C → B|D → B → A → C|D → B → C → A|D → C → A → B|D → C → B → A
// @chainclasses pieceP none|collage|sliding strips|patchwork|brick courses|turning wheels|triangles|turning rings|broken pane|woven bands|round windows|sliding puzzle|paper cut|stepped corners|sunflower cells|jigsaw|uneven panes|lamellae|shingles|floating sheets|folding screen|stacked blocks|corridor|ring of screens|floor and sky|turning drums|marbles|turning flaps|facets|fan of cards|tumbling boxes|copies in copies|turned lattice|spiral cells|frames in frames|rosette tiles|windmills|Pythagoras tiles|two-pole cells|golden squares|flight over the photo|brush strokes|waving cloth|folded map|squeezed glass|swaying|eddies|parts of the motif, turned|parts of the motif, turning half round one by one|parts of the motif, floating at their depth|the motif stays, its surroundings change
// @chainord chainAP 11|26|37|51|57|45|30|32|55|49|50|8|14|0|7|21|36|27|54|33|38|42|53|5|18|56|25|48|15|28|22|46|6|23|3|41|40|35|52|17|44|34|16|13|29|31|20|47|19|43|4|39|12|1|24|2|10|9
// @chainord chainBP 0|5|20|10|3|2|7|12|19|21|13|11|1|22|17|16|9|4|6|18
// @chainord chainCP 0|5|17|9|12|13|14|15|8|3|7|6|16|11|10|4|1|2
// @chainord chainDP 0|5|8|18|10|7|11|1|14|12|17|4|13|16|3|19|6|9|15|2
// @chainord spaceP 0|9|17|15|14|1|18|7|16|11|3|4|10|12|19|6|2|13|5|8
// @chainord coreP 0|2|14|21|8|16|1|7|4|13|18|3|15|11|5|12|17|10|20|9|19|6
// @chainord bodyP 21|20|16|15|1|11|9|7|0|12|19|18|10|17|5|14|6|2|13|4|3|8
// @chainturn chainAP 22|23|35|38|41|43|44|45|49|53|55|56
// @chainturn chainCP 16|17
// @chainnear chainAP 2|4|7|9|11|14|15|16|19|20|24|27|28|31|32|33|34|37|40|42|47|48|50|52|56|57
// @chainnear chainBP 9
// @chainnear chainCP 2|3|9|13|15
// @chainord pieceP 0|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50
// @chaingroups pieceP 18|12|9|7|4
// @chainplain chainAP 4|5|6|9|10|22|47
// @chainplain chainBP 7|16
/** @{ */
float gT, gTC, gSpread, gRot, gMw; ///< gT: The chain's (or scene's) time this frame; gTC: The chain's time for this
                                   ///< pixel (gT plus the tilt across the picture); gSpread: The spectral spread this
                                   ///< frame, 0..1; gRot: The rotation phase this frame; gMw: The chain's morph
                                   ///< position this frame (integrated).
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
        return 37;
    if ( i == 3 )
        return 51;
    if ( i == 4 )
        return 57;
    if ( i == 5 )
        return 45;
    if ( i == 6 )
        return 30;
    if ( i == 7 )
        return 32;
    if ( i == 8 )
        return 55;
    if ( i == 9 )
        return 49;
    if ( i == 10 )
        return 50;
    if ( i == 11 )
        return 8;
    if ( i == 12 )
        return 14;
    if ( i == 13 )
        return 0;
    if ( i == 14 )
        return 7;
    if ( i == 15 )
        return 21;
    if ( i == 16 )
        return 36;
    if ( i == 17 )
        return 27;
    if ( i == 18 )
        return 54;
    if ( i == 19 )
        return 33;
    if ( i == 20 )
        return 38;
    if ( i == 21 )
        return 42;
    if ( i == 22 )
        return 53;
    if ( i == 23 )
        return 5;
    if ( i == 24 )
        return 18;
    if ( i == 25 )
        return 56;
    if ( i == 26 )
        return 25;
    if ( i == 27 )
        return 48;
    if ( i == 28 )
        return 15;
    if ( i == 29 )
        return 28;
    if ( i == 30 )
        return 22;
    if ( i == 31 )
        return 46;
    if ( i == 32 )
        return 6;
    if ( i == 33 )
        return 23;
    if ( i == 34 )
        return 3;
    if ( i == 35 )
        return 41;
    if ( i == 36 )
        return 40;
    if ( i == 37 )
        return 35;
    if ( i == 38 )
        return 52;
    if ( i == 39 )
        return 17;
    if ( i == 40 )
        return 44;
    if ( i == 41 )
        return 34;
    if ( i == 42 )
        return 16;
    if ( i == 43 )
        return 13;
    if ( i == 44 )
        return 29;
    if ( i == 45 )
        return 31;
    if ( i == 46 )
        return 20;
    if ( i == 47 )
        return 47;
    if ( i == 48 )
        return 19;
    if ( i == 49 )
        return 43;
    if ( i == 50 )
        return 4;
    if ( i == 51 )
        return 39;
    if ( i == 52 )
        return 12;
    if ( i == 53 )
        return 1;
    if ( i == 54 )
        return 24;
    if ( i == 55 )
        return 2;
    if ( i == 56 )
        return 10;
    return 9;
} // energy order, 58 classes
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
        return 7;
    if ( i == 7 )
        return 12;
    if ( i == 8 )
        return 19;
    if ( i == 9 )
        return 21;
    if ( i == 10 )
        return 13;
    if ( i == 11 )
        return 11;
    if ( i == 12 )
        return 1;
    if ( i == 13 )
        return 22;
    if ( i == 14 )
        return 17;
    if ( i == 15 )
        return 16;
    if ( i == 16 )
        return 9;
    if ( i == 17 )
        return 4;
    if ( i == 18 )
        return 6;
    return 18;
} // 3D lab subset, 20 classes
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
        return 7;
    if ( i == 6 )
        return 11;
    if ( i == 7 )
        return 1;
    if ( i == 8 )
        return 14;
    if ( i == 9 )
        return 12;
    if ( i == 10 )
        return 17;
    if ( i == 11 )
        return 4;
    if ( i == 12 )
        return 13;
    if ( i == 13 )
        return 16;
    if ( i == 14 )
        return 3;
    if ( i == 15 )
        return 19;
    if ( i == 16 )
        return 6;
    if ( i == 17 )
        return 9;
    if ( i == 18 )
        return 15;
    return 2;
} // energy order, 20 classes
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
/** 1 while the app has no geometry program for the world yet (all fog), falling to 0 over a second once it has one
 * (EffectShader::runChain3D): the world fades in instead of appearing in one frame.  0 in the editor. */
uniform float geomHide;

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
    if ( k == 45 )
        return tWeierstrass( uv, gCw, 2.0 + 2.0 * v, gTC );
    if ( k == 46 )
        return tMagnet( uv, gCw, 2.0 + floor( v * 1.99 ), gTC );
    if ( k == 47 )
        return tThetaWave( uv, gCw, 3.0 + 3.0 * v, gTC );
    if ( k == 48 )
        return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gTC * 0.2 ) );
    if ( k == 49 )
        return tHenon( uv, gCw, 3.0, gTC );
    if ( k == 50 )
        return tIkeda( uv, gCw, 3.0, gTC );
    if ( k == 51 )
        return tChirikov( uv, gCw, 1.3 + 0.7 * v + 0.3 * sin( gTC * 0.2 ), 4.0 );
    if ( k == 52 )
        return tCassini( uv, gCt, 0.6 + 0.4 * sin( gTC * 0.25 ), gTC * 1.2 );
    if ( k == 53 )
        return tKleinInv( uv, gCw, v < 0.5 ? 0.0 : 1.0, 0.6 * sin( gTC * 0.3 ), gTC * 0.3 + gRot );
    if ( k == 54 )
        return tGumowski( uv, gCw, -0.4 + 0.3 * sin( gTC * 0.15 ) + 0.2 * v, 3.0 );
    if ( k == 55 )
        return tZaslavsky( uv, gCw, 4.0 + floor( v * 3.99 ), 1.0 + 0.4 * sin( gTC * 0.2 ), 4.0 );
    if ( k == 56 )
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHypDroste( uv, gCt, 2.5 + 2.0 * fract( v * 3.0 ), gTC * 0.5, pq.x, pq.y );
    }
    if ( k == 57 )
        return tJulia3( uv, gCw, 2.0, gTC );
    if ( k == 30 )
        return tJacobiWall( uv, gCw, 2.0 + 2.0 * v, v < 0.5 ? 0 : 1, gTC );
    if ( k == 31 )
        return tHypFlow( uv, gCw, v * 3.0, gTC * 0.8 );
    if ( k == 32 )
        return tPoles( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
    if ( k == 33 )
        return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gTC * 0.5 );
    if ( k == 34 )
        return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
    if ( k == 35 )
        return tZeta( uv, gCw, 4.0 + floor( v * 3.99 ), gTC * 2.0 );
    if ( k == 36 )
        return tMandel( uv, gCw, 4.0, gTC );
    if ( k == 37 )
        return tShip( uv, gCw, 4.0, gTC );
    if ( k == 38 )
        return tPhoenix( uv, gCw, 3.0, gTC );
    if ( k == 39 )
        return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gTC * 1.5 );
    if ( k == 40 )
        return tCardioid( uv, gCw, 2.5 + v, gTC );
    if ( k == 41 )
        return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gTC * 0.6 );
    if ( k == 42 )
        return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gTC );
    if ( k == 26 )
        return tFrieze( uv, gCw, 0.35 + 0.3 * v, gTC * 1.5 );
    if ( k == 27 )
        return tEllipticWall( uv, gCw, 2.0 + 2.0 * v, gTC );
    if ( k == 28 )
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHalfPlane( uv, gCt, pq.x, pq.y, 3.0 + 2.0 * v, gTC * 0.8 );
    }
    if ( k == 29 )
        return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gTC * 2.0 );
    if ( k == 18 )
        return tBlaschke( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
    if ( k == 19 )
        return tParabolic( uv, gCw, 0.8 + 0.6 * v, gTC * 0.8 );
    if ( k == 20 )
        return tElliptic( uv, gCt, 0.15 + 0.1 * v, gTC * 1.5 );
    if ( k == 21 )
        return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
    if ( k == 22 )
        return tNewtonN( uv, gCw, 2.0 + floor( fract( v * 2.0 ) * 1.99 ), 3.0 + floor( v * 2.99 ), gTC );
    if ( k == 23 )
        return tJulia( uv, gCw, 3.0, gTC );
    if ( k == 24 )
        return tSphereKaleido( uv, gCw, 3.0 + floor( v * 2.99 ), 0.4 * sin( gTC * 0.3 ), gTC * 0.4 + gRot );
    if ( k == 25 )
        return tQuasi( uv, gCw, v < 0.5 ? 5.0 : 7.0, 2.0 + 1.5 * fract( v * 2.0 ), gTC * 1.5 );
    if ( k == 17 )
        return tQuincunx( uv, gCw, 3.0 + 2.0 * v, 0.5 * sin( gTC * 0.37 ) + v * 2.0, gTC * 0.5 + gRot );
    if ( k == 14 )
        return tFarris( uv, gCw, int( floor( v * 13.99 ) ), 1.5 + gSpread, gTC * 1.5 );
    if ( k == 15 )
    {
        int  j = int( floor( v * 3.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                          : j == 2   ? vec2( 4.0, 5.0 )
                                                     : vec2( 6.0, 4.0 );
        return tHyperBand( uv, gCt, pq.x, pq.y, 0.8 + 0.4 * v, gTC * 1.2 );
    }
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
    if ( k == 9 )
    {
        // {p,q} from the sub-variant: (5,4) (4,5) (6,4) (7,3) (8,3) (4,6)
        int  j = int( floor( v * 5.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 4.0, 5.0 )
                                          : j == 2   ? vec2( 6.0, 4.0 )
                                          : j == 3   ? vec2( 7.0, 3.0 )
                                          : j == 4   ? vec2( 8.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tPoincare( uv, vec2( 0.5 ), pq.x, pq.y, 2.2, 0.45 * vec2( sin( gTC * 0.7 ), sin( gTC * 0.53 + 1.0 ) ) );
    }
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
#elif SPEC_A0 == 45
    return tWeierstrass( uv, gCw, 2.0 + 2.0 * v, gTC );
#elif SPEC_A0 == 46
    return tMagnet( uv, gCw, 2.0 + floor( v * 1.99 ), gTC );
#elif SPEC_A0 == 47
    return tThetaWave( uv, gCw, 3.0 + 3.0 * v, gTC );
#elif SPEC_A0 == 48
    return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gTC * 0.2 ) );
#elif SPEC_A0 == 49
    return tHenon( uv, gCw, 3.0, gTC );
#elif SPEC_A0 == 50
    return tIkeda( uv, gCw, 3.0, gTC );
#elif SPEC_A0 == 51
    return tChirikov( uv, gCw, 1.3 + 0.7 * v + 0.3 * sin( gTC * 0.2 ), 4.0 );
#elif SPEC_A0 == 52
    return tCassini( uv, gCt, 0.6 + 0.4 * sin( gTC * 0.25 ), gTC * 1.2 );
#elif SPEC_A0 == 53
    return tKleinInv( uv, gCw, v < 0.5 ? 0.0 : 1.0, 0.6 * sin( gTC * 0.3 ), gTC * 0.3 + gRot );
#elif SPEC_A0 == 54
    return tGumowski( uv, gCw, -0.4 + 0.3 * sin( gTC * 0.15 ) + 0.2 * v, 3.0 );
#elif SPEC_A0 == 55
    return tZaslavsky( uv, gCw, 4.0 + floor( v * 3.99 ), 1.0 + 0.4 * sin( gTC * 0.2 ), 4.0 );
#elif SPEC_A0 == 56
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHypDroste( uv, gCt, 2.5 + 2.0 * fract( v * 3.0 ), gTC * 0.5, pq.x, pq.y );
    }
#elif SPEC_A0 == 57
    return tJulia3( uv, gCw, 2.0, gTC );
#elif SPEC_A0 == 30
    return tJacobiWall( uv, gCw, 2.0 + 2.0 * v, v < 0.5 ? 0 : 1, gTC );
#elif SPEC_A0 == 31
    return tHypFlow( uv, gCw, v * 3.0, gTC * 0.8 );
#elif SPEC_A0 == 32
    return tPoles( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
#elif SPEC_A0 == 33
    return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gTC * 0.5 );
#elif SPEC_A0 == 34
    return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
#elif SPEC_A0 == 35
    return tZeta( uv, gCw, 4.0 + floor( v * 3.99 ), gTC * 2.0 );
#elif SPEC_A0 == 36
    return tMandel( uv, gCw, 4.0, gTC );
#elif SPEC_A0 == 37
    return tShip( uv, gCw, 4.0, gTC );
#elif SPEC_A0 == 38
    return tPhoenix( uv, gCw, 3.0, gTC );
#elif SPEC_A0 == 39
    return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gTC * 1.5 );
#elif SPEC_A0 == 40
    return tCardioid( uv, gCw, 2.5 + v, gTC );
#elif SPEC_A0 == 41
    return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gTC * 0.6 );
#elif SPEC_A0 == 42
    return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gTC );
#elif SPEC_A0 == 26
    return tFrieze( uv, gCw, 0.35 + 0.3 * v, gTC * 1.5 );
#elif SPEC_A0 == 27
    return tEllipticWall( uv, gCw, 2.0 + 2.0 * v, gTC );
#elif SPEC_A0 == 28
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHalfPlane( uv, gCt, pq.x, pq.y, 3.0 + 2.0 * v, gTC * 0.8 );
    }
#elif SPEC_A0 == 29
    return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gTC * 2.0 );
#elif SPEC_A0 == 18
    return tBlaschke( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
#elif SPEC_A0 == 19
    return tParabolic( uv, gCw, 0.8 + 0.6 * v, gTC * 0.8 );
#elif SPEC_A0 == 20
    return tElliptic( uv, gCt, 0.15 + 0.1 * v, gTC * 1.5 );
#elif SPEC_A0 == 21
    return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
#elif SPEC_A0 == 22
    return tNewtonN( uv, gCw, 2.0 + floor( fract( v * 2.0 ) * 1.99 ), 3.0 + floor( v * 2.99 ), gTC );
#elif SPEC_A0 == 23
    return tJulia( uv, gCw, 3.0, gTC );
#elif SPEC_A0 == 24
    return tSphereKaleido( uv, gCw, 3.0 + floor( v * 2.99 ), 0.4 * sin( gTC * 0.3 ), gTC * 0.4 + gRot );
#elif SPEC_A0 == 25
    return tQuasi( uv, gCw, v < 0.5 ? 5.0 : 7.0, 2.0 + 1.5 * fract( v * 2.0 ), gTC * 1.5 );
#elif SPEC_A0 == 17
    return tQuincunx( uv, gCw, 3.0 + 2.0 * v, 0.5 * sin( gTC * 0.37 ) + v * 2.0, gTC * 0.5 + gRot );
#elif SPEC_A0 == 14
    return tFarris( uv, gCw, int( floor( v * 13.99 ) ), 1.5 + gSpread, gTC * 1.5 );
#elif SPEC_A0 == 15
    {
        int  j = int( floor( v * 3.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                          : j == 2   ? vec2( 4.0, 5.0 )
                                                     : vec2( 6.0, 4.0 );
        return tHyperBand( uv, gCt, pq.x, pq.y, 0.8 + 0.4 * v, gTC * 1.2 );
    }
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
#elif SPEC_A0 == 9
    {
        // {p,q} from the sub-variant: (5,4) (4,5) (6,4) (7,3) (8,3) (4,6)
        int  j = int( floor( v * 5.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 4.0, 5.0 )
                                          : j == 2   ? vec2( 6.0, 4.0 )
                                          : j == 3   ? vec2( 7.0, 3.0 )
                                          : j == 4   ? vec2( 8.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tPoincare( uv, vec2( 0.5 ), pq.x, pq.y, 2.2, 0.45 * vec2( sin( gTC * 0.7 ), sin( gTC * 0.53 + 1.0 ) ) );
    }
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
#elif SPEC_A1 == 45
    return tWeierstrass( uv, gCw, 2.0 + 2.0 * v, gTC );
#elif SPEC_A1 == 46
    return tMagnet( uv, gCw, 2.0 + floor( v * 1.99 ), gTC );
#elif SPEC_A1 == 47
    return tThetaWave( uv, gCw, 3.0 + 3.0 * v, gTC );
#elif SPEC_A1 == 48
    return tChebyshev( uv, gCw, 3.0 + floor( v * 3.99 ), 1.4 + 0.6 * sin( gTC * 0.2 ) );
#elif SPEC_A1 == 49
    return tHenon( uv, gCw, 3.0, gTC );
#elif SPEC_A1 == 50
    return tIkeda( uv, gCw, 3.0, gTC );
#elif SPEC_A1 == 51
    return tChirikov( uv, gCw, 1.3 + 0.7 * v + 0.3 * sin( gTC * 0.2 ), 4.0 );
#elif SPEC_A1 == 52
    return tCassini( uv, gCt, 0.6 + 0.4 * sin( gTC * 0.25 ), gTC * 1.2 );
#elif SPEC_A1 == 53
    return tKleinInv( uv, gCw, v < 0.5 ? 0.0 : 1.0, 0.6 * sin( gTC * 0.3 ), gTC * 0.3 + gRot );
#elif SPEC_A1 == 54
    return tGumowski( uv, gCw, -0.4 + 0.3 * sin( gTC * 0.15 ) + 0.2 * v, 3.0 );
#elif SPEC_A1 == 55
    return tZaslavsky( uv, gCw, 4.0 + floor( v * 3.99 ), 1.0 + 0.4 * sin( gTC * 0.2 ), 4.0 );
#elif SPEC_A1 == 56
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHypDroste( uv, gCt, 2.5 + 2.0 * fract( v * 3.0 ), gTC * 0.5, pq.x, pq.y );
    }
#elif SPEC_A1 == 57
    return tJulia3( uv, gCw, 2.0, gTC );
#elif SPEC_A1 == 30
    return tJacobiWall( uv, gCw, 2.0 + 2.0 * v, v < 0.5 ? 0 : 1, gTC );
#elif SPEC_A1 == 31
    return tHypFlow( uv, gCw, v * 3.0, gTC * 0.8 );
#elif SPEC_A1 == 32
    return tPoles( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
#elif SPEC_A1 == 33
    return tBiDroste( uv, gCt, 0.2 + 0.1 * v, 2.5 + 2.0 * v, gTC * 0.5 );
#elif SPEC_A1 == 34
    return tHypSpiral( uv, gCt, 0.08 + 0.06 * v, 1.0 + floor( v * 2.99 ), gTC * 2.0 );
#elif SPEC_A1 == 35
    return tZeta( uv, gCw, 4.0 + floor( v * 3.99 ), gTC * 2.0 );
#elif SPEC_A1 == 36
    return tMandel( uv, gCw, 4.0, gTC );
#elif SPEC_A1 == 37
    return tShip( uv, gCw, 4.0, gTC );
#elif SPEC_A1 == 38
    return tPhoenix( uv, gCw, 3.0, gTC );
#elif SPEC_A1 == 39
    return tParabCoords( uv, gCt, 6.0 + 6.0 * v, gTC * 1.5 );
#elif SPEC_A1 == 40
    return tCardioid( uv, gCw, 2.5 + v, gTC );
#elif SPEC_A1 == 41
    return tSunflower( uv, gCt, 1.0 + floor( v * 3.99 ), 2.0 + floor( fract( v * 4.0 ) * 2.99 ), gTC * 0.6 );
#elif SPEC_A1 == 42
    return tBreathSphere( uv, gCw, 2.0 + floor( v * 3.99 ), gTC );
#elif SPEC_A1 == 26
    return tFrieze( uv, gCw, 0.35 + 0.3 * v, gTC * 1.5 );
#elif SPEC_A1 == 27
    return tEllipticWall( uv, gCw, 2.0 + 2.0 * v, gTC );
#elif SPEC_A1 == 28
    {
        int  j = int( floor( v * 2.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tHalfPlane( uv, gCt, pq.x, pq.y, 3.0 + 2.0 * v, gTC * 0.8 );
    }
#elif SPEC_A1 == 29
    return tArchimedes( uv, gCt, 4.0 + 6.0 * v, gTC * 2.0 );
#elif SPEC_A1 == 18
    return tBlaschke( uv, gCw, 2.0 + floor( v * 2.99 ), gTC );
#elif SPEC_A1 == 19
    return tParabolic( uv, gCw, 0.8 + 0.6 * v, gTC * 0.8 );
#elif SPEC_A1 == 20
    return tElliptic( uv, gCt, 0.15 + 0.1 * v, gTC * 1.5 );
#elif SPEC_A1 == 21
    return tTanLattice( uv, gCw, 2.5 + 2.0 * v );
#elif SPEC_A1 == 22
    return tNewtonN( uv, gCw, 2.0 + floor( fract( v * 2.0 ) * 1.99 ), 3.0 + floor( v * 2.99 ), gTC );
#elif SPEC_A1 == 23
    return tJulia( uv, gCw, 3.0, gTC );
#elif SPEC_A1 == 24
    return tSphereKaleido( uv, gCw, 3.0 + floor( v * 2.99 ), 0.4 * sin( gTC * 0.3 ), gTC * 0.4 + gRot );
#elif SPEC_A1 == 25
    return tQuasi( uv, gCw, v < 0.5 ? 5.0 : 7.0, 2.0 + 1.5 * fract( v * 2.0 ), gTC * 1.5 );
#elif SPEC_A1 == 17
    return tQuincunx( uv, gCw, 3.0 + 2.0 * v, 0.5 * sin( gTC * 0.37 ) + v * 2.0, gTC * 0.5 + gRot );
#elif SPEC_A1 == 14
    return tFarris( uv, gCw, int( floor( v * 13.99 ) ), 1.5 + gSpread, gTC * 1.5 );
#elif SPEC_A1 == 15
    {
        int  j = int( floor( v * 3.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 7.0, 3.0 )
                                          : j == 2   ? vec2( 4.0, 5.0 )
                                                     : vec2( 6.0, 4.0 );
        return tHyperBand( uv, gCt, pq.x, pq.y, 0.8 + 0.4 * v, gTC * 1.2 );
    }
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
#elif SPEC_A1 == 9
    {
        // {p,q} from the sub-variant: (5,4) (4,5) (6,4) (7,3) (8,3) (4,6)
        int  j = int( floor( v * 5.99 ) );
        vec2 pq = j == 0 ? vec2( 5.0, 4.0 ) : j == 1 ? vec2( 4.0, 5.0 )
                                          : j == 2   ? vec2( 6.0, 4.0 )
                                          : j == 3   ? vec2( 7.0, 3.0 )
                                          : j == 4   ? vec2( 8.0, 3.0 )
                                                     : vec2( 4.0, 6.0 );
        return tPoincare( uv, vec2( 0.5 ), pq.x, pq.y, 2.2, 0.45 * vec2( sin( gTC * 0.7 ), sin( gTC * 0.53 + 1.0 ) ) );
    }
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
    if ( k == 16 )
        return tModular( uv, gCw, 2.0 + 1.5 * v, gTC * 0.5 );
    if ( k == 17 )
        return tSchottky( uv, gCw, 0.62 + 0.08 * v, gRot );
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
    if ( k == 11 )
        return tLevy( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gTC * 0.3 ) );
    if ( k == 12 )
        return tPythagoras( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gTC * 0.4 ) );
    if ( k == 13 )
        return tVicsek( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.3 ) );
    if ( k == 9 )
        return tKoch( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.3 ) );
    if ( k == 7 )
        return tSierpinski( uv, gCw, 3.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.4 ) );
    if ( k == 6 )
        return tApollo( uv, gCw, 1.04 + 0.08 * v + 0.04 * sin( gTC * 0.3 ), 3.0 ); // more rounds or a larger s turn to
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

#if SPEC_B0 == 16
    return tModular( uv, gCw, 2.0 + 1.5 * v, gTC * 0.5 );
#elif SPEC_B0 == 17
    return tSchottky( uv, gCw, 0.62 + 0.08 * v, gRot );
#elif SPEC_B0 == 18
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
#elif SPEC_B0 == 11
    return tLevy( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gTC * 0.3 ) );
#elif SPEC_B0 == 12
    return tPythagoras( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gTC * 0.4 ) );
#elif SPEC_B0 == 13
    return tVicsek( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.3 ) );
#elif SPEC_B0 == 9
    return tKoch( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.3 ) );
#elif SPEC_B0 == 7
    return tSierpinski( uv, gCw, 3.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.4 ) );
#elif SPEC_B0 == 6
    return tApollo( uv, gCw, 1.04 + 0.08 * v + 0.04 * sin( gTC * 0.3 ), 3.0 );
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

#if SPEC_B1 == 16
    return tModular( uv, gCw, 2.0 + 1.5 * v, gTC * 0.5 );
#elif SPEC_B1 == 17
    return tSchottky( uv, gCw, 0.62 + 0.08 * v, gRot );
#elif SPEC_B1 == 18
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
#elif SPEC_B1 == 11
    return tLevy( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gTC * 0.3 ) );
#elif SPEC_B1 == 12
    return tPythagoras( uv, gCw, 4.0 + floor( v * 2.99 ), 0.2 * sin( gTC * 0.4 ) );
#elif SPEC_B1 == 13
    return tVicsek( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.3 ) );
#elif SPEC_B1 == 9
    return tKoch( uv, gCw, 2.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.3 ) );
#elif SPEC_B1 == 7
    return tSierpinski( uv, gCw, 3.0 + floor( v * 1.99 ), 0.3 * sin( gTC * 0.4 ) );
#elif SPEC_B1 == 6
    return tApollo( uv, gCw, 1.04 + 0.08 * v + 0.04 * sin( gTC * 0.3 ), 3.0 );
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
    if ( k == 16 )
        return tDoubleGyre( uv, 0.5 + 0.5 * gSpread, gTC * 2.0 );
    if ( k == 17 )
        return tTaylorGreen( uv, 1.0 + gSpread, gTC * 2.0 );
    if ( k == 18 )
        return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gTC * 2.0 );
    if ( k == 19 )
        return tGerstner( uv, 1.0 + gSpread, gTC * 3.0 );
    if ( k == 9 )
        return tKarman( uv, 2.0 + 2.0 * gSpread, gTC * 2.0 );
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
    if ( k == 6 )
        return tVortexStreet( uv, 1.5 + 2.0 * gSpread, gTC * 2.0 );
    if ( k == 7 )
        return tCurl( uv, 0.4 + 0.8 * gSpread, gTC );
    if ( k == 0 )
        return uv;
    if ( k == 1 )
        return tTwirl( uv, gCw, 2.5 * sin( gTC * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
    if ( k == 2 )
        return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gTC * 4.0 );
    if ( k == 3 )
        return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gTC * 8.0 );
    if ( k == 4 )
        return tWarp( uv, 0.05 + 0.15 * gSpread, gTC );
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
#elif SPEC_D0 == 16
    return tDoubleGyre( uv, 0.5 + 0.5 * gSpread, gTC * 2.0 );
#elif SPEC_D0 == 17
    return tTaylorGreen( uv, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D0 == 18
    return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D0 == 19
    return tGerstner( uv, 1.0 + gSpread, gTC * 3.0 );
#elif SPEC_D0 == 9
    return tKarman( uv, 2.0 + 2.0 * gSpread, gTC * 2.0 );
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
#elif SPEC_D0 == 6
    return tVortexStreet( uv, 1.5 + 2.0 * gSpread, gTC * 2.0 );
#elif SPEC_D0 == 7
    return tCurl( uv, 0.4 + 0.8 * gSpread, gTC );
#elif SPEC_D0 == 0
    return uv;
#elif SPEC_D0 == 1
    return tTwirl( uv, gCw, 2.5 * sin( gTC * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
#elif SPEC_D0 == 2
    return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gTC * 4.0 );
#elif SPEC_D0 == 3
    return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gTC * 8.0 );
#elif SPEC_D0 == 4
    return tWarp( uv, 0.05 + 0.15 * gSpread, gTC );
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
#elif SPEC_D1 == 16
    return tDoubleGyre( uv, 0.5 + 0.5 * gSpread, gTC * 2.0 );
#elif SPEC_D1 == 17
    return tTaylorGreen( uv, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D1 == 18
    return tConvection( uv, 20.0 + 10.0 * v, 1.0 + gSpread, gTC * 2.0 );
#elif SPEC_D1 == 19
    return tGerstner( uv, 1.0 + gSpread, gTC * 3.0 );
#elif SPEC_D1 == 9
    return tKarman( uv, 2.0 + 2.0 * gSpread, gTC * 2.0 );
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
#elif SPEC_D1 == 6
    return tVortexStreet( uv, 1.5 + 2.0 * gSpread, gTC * 2.0 );
#elif SPEC_D1 == 7
    return tCurl( uv, 0.4 + 0.8 * gSpread, gTC );
#elif SPEC_D1 == 0
    return uv;
#elif SPEC_D1 == 1
    return tTwirl( uv, gCw, 2.5 * sin( gTC * 0.6 ), 0.3 + 0.1 * v + 0.2 * gSpread );
#elif SPEC_D1 == 2
    return tWave( uv, 6.0 + 4.0 * v, 0.02 + 0.04 * gSpread, gTC * 4.0 );
#elif SPEC_D1 == 3
    return tRipple( uv, gCt, 25.0 + 15.0 * v, 0.01 + 0.03 * gSpread, gTC * 8.0 );
#elif SPEC_D1 == 4
    return tWarp( uv, 0.05 + 0.15 * gSpread, gTC );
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
    int   k0 = pickStage( chainAP, 58 );
    float v0 = subVar( chainAP, 58 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 1 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkA.z );
            ka = pickStage( walkA.x, 58 );
            va = subVar( walkA.x, 58 );
            kb = pickStage( walkA.y, 58 );
            vb = subVar( walkA.y, 58 );
        }
        else
        {
            float kf = walkPos( 1 ), c = floor( kf );
            walkPick( c, k0, v0, 58, 1.3, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 58, 1.3, kb, vb );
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
    int   k0 = pickStage( chainBP, 20 );
    float v0 = subVar( chainBP, 20 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 2 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkB.z );
            ka = pickStage( walkB.x, 20 );
            va = subVar( walkB.x, 20 );
            kb = pickStage( walkB.y, 20 );
            vb = subVar( walkB.y, 20 );
        }
        else
        {
            float kf = walkPos( 2 ), c = floor( kf );
            walkPick( c, k0, v0, 20, 2.9, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 20, 2.9, kb, vb );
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
    int   k0 = pickStage( chainDP, 20 );
    float v0 = subVar( chainDP, 20 );
    int   ka = k0, kb = k0;
    float va = v0, vb = v0, f = 0.0;
    if ( walks( 4 ) )
    {
        if ( walkHost > 0.5 && walkAll() )
        {
            f = smoothstep( 0.0, 1.0, walkD.z );
            ka = pickStage( walkD.x, 20 );
            va = subVar( walkD.x, 20 );
            kb = pickStage( walkD.y, 20 );
            vb = subVar( walkD.y, 20 );
        }
        else
        {
            float kf = walkPos( 4 ), c = floor( kf );
            walkPick( c, k0, v0, 20, 6.1, ka, va );
            walkPick( float( int( c ) + 1 ), k0, v0, 20, 6.1, kb, vb );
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
    // mirror lattice fades in (a lattice, not a kaleidoscope: no centre) -- the bare photo is never shown.
    if ( gIdW > 0.0 )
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

/**  Mirrored repetition along z (triangle wave: continuous), period 4c.
 *
 * @param q  The point. (in)
 * @param c  Half the period. (in)
 *
 * @return
 *   The repeated point.
 **/
vec3 zRepeat( vec3 q, float c )
{
    q.z = c * ( abs( mod( q.z / c - 1.0, 4.0 ) - 2.0 ) - 1.0 );
    return q;
}
/**  Six-fold mirror lattice across the tube (p6m in xy): nearest hexagon centre, then the angle folded into a
 * 30-degree wedge -- mirror symmetric, so the pieces meet without seams.
 *
 * @param p     The point. (in)
 * @param cell  Size of a hexagonal cell. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fHexXY( vec3 p, float cell )
{
    vec2       q = p.xy / cell;
    const vec2 s = vec2( 1.0, 1.7320508 );
    vec2       a = mod( q, s ) - s * 0.5, b = mod( q - s * 0.5, s ) - s * 0.5;
    vec2       h = dot( a, a ) < dot( b, b ) ? a : b;
    float      an = abs( mod( atan( h.y, h.x ), 1.0471976 ) - 0.5235988 );
    return vec3( length( h ) * vec2( cos( an ), sin( an ) ) * cell, p.z );
}
/**  The structure classes in order of energy (calm .. energetic), as the chain's (if-chains, not const arrays: NVIDIA
 * returned entry 0 for three arrays indexed in one function -- the body never changed): the music's energy picks
 * the region of the world too.
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The structure class at that position.
 **/
int ordsp( int i )
{
    if ( i == 0 )
        return 0;
    if ( i == 1 )
        return 9;
    if ( i == 2 )
        return 17;
    if ( i == 3 )
        return 15;
    if ( i == 4 )
        return 14;
    if ( i == 5 )
        return 1;
    if ( i == 6 )
        return 18;
    if ( i == 7 )
        return 7;
    if ( i == 8 )
        return 16;
    if ( i == 9 )
        return 11;
    if ( i == 10 )
        return 3;
    if ( i == 11 )
        return 4;
    if ( i == 12 )
        return 10;
    if ( i == 13 )
        return 12;
    if ( i == 14 )
        return 19;
    if ( i == 15 )
        return 6;
    if ( i == 16 )
        return 2;
    if ( i == 17 )
        return 13;
    if ( i == 18 )
        return 5;
    return 8;
} // energy order, 20 classes
/**  The colour classes of the 3D lab in order of energy (calm .. energetic).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The colour class at that position.
 **/
int ordco( int i )
{
    if ( i == 0 )
        return 0;
    if ( i == 1 )
        return 2;
    if ( i == 2 )
        return 14;
    if ( i == 3 )
        return 21;
    if ( i == 4 )
        return 8;
    if ( i == 5 )
        return 16;
    if ( i == 6 )
        return 1;
    if ( i == 7 )
        return 7;
    if ( i == 8 )
        return 4;
    if ( i == 9 )
        return 13;
    if ( i == 10 )
        return 18;
    if ( i == 11 )
        return 3;
    if ( i == 12 )
        return 15;
    if ( i == 13 )
        return 11;
    if ( i == 14 )
        return 5;
    if ( i == 15 )
        return 12;
    if ( i == 16 )
        return 17;
    if ( i == 17 )
        return 10;
    if ( i == 18 )
        return 20;
    if ( i == 19 )
        return 9;
    if ( i == 20 )
        return 19;
    return 6;
} // energy order, 22 classes
/**  The body classes of the 3D lab in order of energy (calm .. energetic).
 *
 * @param i  Position on the energy scale. (in)
 *
 * @return
 *   The body class at that position.
 **/
int ordbo( int i )
{
    if ( i == 0 )
        return 21;
    if ( i == 1 )
        return 20;
    if ( i == 2 )
        return 16;
    if ( i == 3 )
        return 15;
    if ( i == 4 )
        return 1;
    if ( i == 5 )
        return 11;
    if ( i == 6 )
        return 9;
    if ( i == 7 )
        return 7;
    if ( i == 8 )
        return 0;
    if ( i == 9 )
        return 12;
    if ( i == 10 )
        return 19;
    if ( i == 11 )
        return 18;
    if ( i == 12 )
        return 10;
    if ( i == 13 )
        return 17;
    if ( i == 14 )
        return 5;
    if ( i == 15 )
        return 14;
    if ( i == 16 )
        return 6;
    if ( i == 17 )
        return 2;
    if ( i == 18 )
        return 13;
    if ( i == 19 )
        return 4;
    if ( i == 20 )
        return 3;
    return 8;
} // energy order, 22 classes
// The app walks the structure too (EffectShader::stepChainWalk): (shown, target, fade).
/** @{ */
uniform vec3 walkSpace, walkCore, walkBody; ///< walkSpace: The 3D lab's space as the app walks it: (shown, target,
                                            ///< fade); walkCore: The 3D lab's core as the app walks it: (shown, target,
                                            ///< fade); walkBody: The 3D lab's body as the app walks it: (shown, target,
                                            ///< fade).
/** @} */
uniform vec3 walkPiece; ///< the app's walk of stage P, the photo in pieces on the bodies (pieceP; not in the preset
                        ///< editor)

/**  The turn of a fold core: it swings about the middle of the arc in which the folds leave a body in the cell, at
 * the pace it had when it went all the way round.
 *
 * @param mid   The middle of the arc, in radians. (in)
 * @param amp   How far it swings, in radians. (in)
 * @param rate  Its pace, a factor of the clock. (in)
 * @param v     The sub-variant, 0..1. (in)
 *
 * @return
 *   The angle, in radians.
 *
 * Until 24.12.2026 it did: five cores threw every body out of the cells for 40 to 70 per cent of a turn, and the lab
 * showed nothing but haze for a minute and more (Tools/chain3d_world_probe.py had measured one angle only).
 **/
float coreTurn( float mid, float amp, float rate, float v )
{
    return mid + amp * sin( gRot * rate / amp + 6.2831853 * v );
}

// One world: a space, a fold core and a body, each a knob value on its energy scale.
#ifndef SPEC_SP0
/**  The 3D lab's world: structure, colour fold and body chosen by their knobs.
 *
 * @param p      The point. (in)
 * @param xs     Structure knob, 0..1. (in)
 * @param xc     Colour-fold knob, 0..1. (in)
 * @param xb     Body knob, 0..1. (in)
 * @param world  Which world (the shown or the target one of a fade). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float fieldK( vec3 p, float xs, float xc, float xb, int world )
{
    gDR = 1.0;
    int   ks = ordsp( pickStage( xs, 20 ) );
    float vs = subVar( xs, 20 );
    int   kc = ordco( pickStage( xc, 22 ) );
    float vc = subVar( xc, 22 );
    int   kb = ordbo( pickStage( xb, 22 ) );
    float vb = subVar( xb, 22 );
#ifdef SPEC_SP0
    // the app's specialised variant: world 0 / 1 are constants (each call site folds to its branches)
    ks = ordsp( world == 0 ? SPEC_SP0 : SPEC_SP1 );
    kc = ordco( world == 0 ? SPEC_CO0 : SPEC_CO1 );
    kb = ordbo( world == 0 ? SPEC_BO0 : SPEC_BO1 );
#endif
    vec3 q;
    if ( ks == 0 )
        q = fRepeat( p, vec3( 1.2 + 0.4 * vs ) );
    else if ( ks == 1 )
    {
        q = fPolarZ( p, 6.0 + 2.0 * floor( vs * 2.99 ) );
        q.x -= 2.2;
        q = zRepeat( q, 0.8 );
    }
    else if ( ks == 2 )
        q = fRepeat( fTwistZ( p, 0.25 * sin( gT * 0.05 ) ), vec3( 1.4 ) );
    else if ( ks == 3 )
        q = fOcta( fRepeat( p, vec3( 1.5 ) ) );
    else if ( ks == 4 )
        q = fRepeat( fRot( p, vec3( 0.0, 0.0, 1.0 ), 0.3 * sin( gRot ) ), vec3( 1.2, 1.2, 1.8 ) );
    else if ( ks == 5 )
    { // helix: a ring of blocks wound along the flight (a spiral staircase)
        q = fPolarZ( fTwistZ( p, 0.3 + 0.2 * vs ), 5.0 + 2.0 * floor( vs * 2.99 ) );
        q.x -= 2.0;
        q = zRepeat( q, 0.7 );
    }
    else if ( ks == 6 )
        q = zRepeat( fHexXY( p, 2.2 + 0.6 * vs ), 1.2 );
    else if ( ks == 8 )
    { // inverted lattice: lattice, inversion per cell, lattice again
        q = fRepeat( p, vec3( 1.7 + 0.3 * vs ) );
        q = fInvert( q + vec3( 0.3, 0.2, 0.0 ), 1.4 );             // in every cell a sphere inversion
        q = fRepeat( fScale( q, 1.6, vec3( 0.0 ) ), vec3( 1.3 ) ); // ... of a lattice: a bubble world per cell
    }
    else if ( ks == 9 )
        q = fRepeat(
            fScale( fLogSphere( p, gCam * gWorldK + vec3( 0.0, 0.0, 6.0 ), 2.5 + vs, gT * 0.05 ), 2.5, vec3( 0.0 ) ),
            vec3( 1.4 ) ); // 3D Droste shells
    else if ( ks == 12 )
        q = fRepeat( fHalfSpace( p, 1.0 ), vec3( 1.3 ) ); // hyperbolic half-space
    else if ( ks == 13 )
    {
        q = fPolarZ( fTwistZ( p, 0.6 + 0.3 * vs ), 2.0 );
        q.x -= 1.4;
        q = zRepeat( q, 0.6 );
    } // double helix
    else if ( ks == 14 )
        q = fRepeat( fLogCyl( p, 2.5 + vs ), vec3( 1.2 ) ); // log-cylindrical Droste
    else if ( ks == 15 )
        q = fPoly( fRepeat( p, vec3( 1.6 ) ), 5.0 ); // icosahedral lattice
    else if ( ks == 16 )
    {
        q = fRepeat( p, vec3( 1.5 ) );
        float kb2 = 0.35 + 0.25 * vs;
        q.xy = rot2( kb2 * q.x ) * q.xy;
        gDR *= 1.0 + 1.5 * kb2;
    } // bent cells
    else if ( ks == 17 )
    {
        vec3  cc = gCam * gWorldK + vec3( 0.0, 0.0, 6.0 );
        float lr = log( max( length( p - cc ), 1e-3 ) );
        q = fLogSphere( p, cc, 2.5 + vs, gT * 0.05 );
        q.xy = rot2( 0.9 * lr ) * q.xy;
        gDR *= 1.9;
        q = fRepeat( fScale( q, 2.5, vec3( 0.0 ) ), vec3( 1.4 ) );
    } // twisted 3D Droste
    else if ( ks == 18 )
    {
        float ws = 0.3 + 0.2 * vs;
        q = fRepeat( fWarp( p, ws, gT * 0.05 ), vec3( 1.4 ) );
    } // noise-warped lattice
    else if ( ks == 19 )
        q = fRollZ( p, 3.2 + vs, 1.2 ); // the world rolled round the flight axis
    else if ( ks == 10 )
        q = fTorusWrap( p, 7.0 + 3.0 * vs, 1.3 ); // the world wrapped round a great ring
    else if ( ks == 11 )
        q = fRepeat( fGyroidWarp( p, 0.25 + 0.15 * vs, gT * 0.05 ), vec3( 1.4 ) ); // gyroid-warped lattice
    else if ( ks == 7 )
        q = f4DLattice( p, 1.3 + 0.3 * vs, 0.35 * sin( gT * 0.04 ) + gRot * 0.3, 0.25 * sin( gT * 0.031 + 1.0 ),
                        0.6 * sin( gT * 0.023 ) ); // 4D-rotated lattice        // hexagonal lattice: a honeycomb of
                                                   // pillars
    float bs = 1.0;                                // body size in the core's space
    if ( kc == 1 )
    {
        for ( int i = 0; i < 3; ++i )
        {
            q = fTetra( q );
            q = fRot( q, vec3( 1.0, 1.0, 0.0 ), coreTurn( -0.2, 0.35, 0.5, vc ) );
            q = fScale( q, 1.7, vec3( 0.45 ) );
        }
        bs = 1.4;
    }
    else if ( kc == 2 )
    {
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 0.0, 1.0, 1.0 ), coreTurn( -0.1, 0.5, 0.5, vc ) );
            q = fScale( q, 1.6, vec3( 0.6, 0.3, 0.2 ) );
        }
        bs = 1.4;
    }
    else if ( kc == 3 )
    {
        q = fSphere( q, 0.45 + 0.1 * vc, 1.0 );
        q = fBox( q, 0.6 );
        q = fRot( q, vec3( 1.0, 1.0, 1.0 ), gRot * 0.5 );
        bs = 1.0;
    }
    else if ( kc == 4 )
    {
        q = fAbs( q );
        q = fRot( q, vec3( 0.0, 0.0, 1.0 ), 0.4 * sin( gRot ) + vc );
        q = fAbs( q ) - vec3( 0.25 + 0.1 * vc );
        q = fRot( q, vec3( 1.0, 0.0, 0.0 ), 0.3 * sin( gT * 0.07 ) );
        bs = 0.8;
    }
    else if ( kc == 5 )
    {
        // Menger sponge: the octahedral fold (abs + sort), scale 3 about the
        // corner, the classic z shift; a slowly swaying axis between rounds.
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), 0.12 * sin( gRot ) + 0.15 * vc );
            q = fScale( q, 3.0, vec3( 2.0 ) );
            if ( q.z < -1.0 )
                q.z += 2.0;
        }
        bs = 2.6;
    }
    else if ( kc == 6 )
    {
        // Kleinian (pseudo-Kleinian) fold: box folds and sphere inversions,
        // endlessly nested grottoes; max() keeps the inversion continuous.
        q = fScale( q, 1.8, vec3( 0.0 ) ); // the cells are small: grow them into the folds' reach
        for ( int i = 0; i < 4; ++i )
        {
            q = 2.0 * clamp( q, -vec3( 0.8, 0.8, 1.0 ), vec3( 0.8, 0.8, 1.0 ) ) - q;
            float k = max( ( 1.05 + 0.3 * vc ) / max( dot( q, q ), 1e-4 ), 1.0 );
            q *= k;
            gDR *= k;
        }
        bs = 0.7;
    }
    else if ( kc == 7 )
    {
        // icosahedral KIFS (Knighty): the icosahedral fold, a turn, scale 2
        for ( int i = 0; i < 3; ++i )
        {
            q = fPoly( q, 5.0 );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), coreTurn( 0.45, 0.55, 0.4, vc ) );
            q = fScale( q, 1.9, vec3( 0.55, 0.3, 0.9 ) );
        }
        bs = 1.2;
    }
    else if ( kc == 8 )
    {
        // polyhedral kaleidoscope: one polyhedral fold (tetra / octa / icosa by the
        // sub-variant) around each lattice cell, the body pushed off the axis
        q = fPoly( q, 3.0 + floor( vc * 2.99 ) );
        q.z -= 0.35;
        bs = 0.7;
    }
    else if ( kc == 9 )
    {
        // hyperbolic honeycomb: the cell mapped into the Poincare ball, folded
        q = fHyperBall( q * 0.8, 0.85 + 0.1 * vc ) / 0.8;
        bs = 0.45;
    }
    else if ( kc == 10 )
    {
        // 'amazing surface' (Kali): box folds in xy only, sphere fold, turn, scale --
        // layered, sheet-like fractal terraces
        for ( int i = 0; i < 3; ++i )
        {
            q.xy = clamp( q.xy, -1.0, 1.0 ) * 2.0 - q.xy;
            float r2 = max( dot( q, q ), 1e-4 );
            float k = r2 < 0.25 ? 4.0 : ( r2 < 1.0 ? 1.0 / r2 : 1.0 );
            q *= k;
            gDR *= k;
            q = fRot( q, vec3( 0.0, 0.0, 1.0 ), 0.3 + 0.4 * vc + 0.2 * sin( gRot ) );
            q = fScale( q, 1.25, vec3( 0.0 ) );
        }
        bs = 3.0; /* spot check: 4 rounds x 1.5 turned to noise; bodies must be large after the folds */
    }
    else if ( kc == 11 )
    { // pseudo-Kleinian (Knighty's constants)
        const vec3 CS = vec3( 0.92436, 0.90756, 0.92436 );
        for ( int i = 0; i < 5; ++i )
        {
            q = 2.0 * clamp( q, -CS, CS ) - q;
            float k = max( ( 1.0 + 0.15 * vc ) / max( dot( q, q ), 1e-4 ), 1.0 );
            q *= k;
            gDR *= k;
        }
        bs = 0.6;
    }
    else if ( kc == 12 )
    { // kaliset: abs(p)/|p|^2 - c
        for ( int i = 0; i < 4; ++i )
        {
            float r2 = max( dot( q, q ), 0.08 );
            q = abs( q ) / r2 - vec3( 0.5 + 0.3 * vc, 0.4, 0.6 );
            gDR /= r2;
        }
        bs = 0.9;
    }
    else if ( kc == 13 )
    { // dodecahedral KIFS
        for ( int i = 0; i < 3; ++i )
        {
            q = fPoly( q, 5.0 );
            q = fRot( q, vec3( 0.0, 0.0, 1.0 ), coreTurn( 1.0, 0.9, 0.3, vc ) );
            q = fScale( q, 2.0, vec3( 0.0, 0.53, 0.85 ) );
        }
        bs = 1.2;
    }
    else if ( kc == 14 )
    { // Sierpinski octahedron
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), coreTurn( -0.2, 0.45, 0.3, vc ) );
            q = fScale( q, 2.0, vec3( 1.0, 0.0, 0.0 ) );
        }
        bs = 1.8;
    }
    else if ( kc == 15 )
    { // Apollonian sphere packing
        for ( int i = 0; i < 3; ++i )
        {
            q = abs( fract( q * 0.25 + 0.25 ) * 4.0 - 2.0 ) - 1.0; // mirrored repeat (continuous)
            float k = ( 1.1 + 0.2 * vc ) / max( dot( q, q ), 1e-3 );
            q *= k;
            gDR *= k;
        }
        bs = 1.6;
    }
    else if ( kc == 16 )
    { // Mandelbulb (power 8): its own distance estimate
        vec3  z = q * 1.3, c0 = z;
        float dr = 1.0, r = length( z );
        for ( int i = 0; i < 3; ++i )
        {
            r = length( z );
            if ( r > 2.0 )
                break;
            float th0 = acos( clamp( z.z / max( r, 1e-4 ), -1.0, 1.0 ) ) * 8.0 + gRot * 0.3,
                  ph0 = atan( z.y, z.x ) * 8.0;
            dr = pow( r, 7.0 ) * 8.0 * dr + 1.0;
            z = pow( r, 8.0 ) * vec3( sin( th0 ) * cos( ph0 ), sin( th0 ) * sin( ph0 ), cos( th0 ) ) + c0;
        }
        r = length( z );
        gP = c0;
        return 0.5 * log( max( r, 1e-4 ) ) * r / dr / 1.3 / gDR * 0.8;
    }
    else if ( kc == 17 )
    { // cross-Menger: Menger folds, scale 2.4 about the arm
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fScale( q, 2.4, vec3( 1.4, 1.4, 0.0 ) );
            if ( q.z < -0.7 )
                q.z += 1.4;
        }
        bs = 2.2;
    }
    else if ( kc == 18 )
    { // Mandalay box: octahedral fold, box fold, sphere fold
        for ( int i = 0; i < 2; ++i )
        {
            q = fOcta( q );
            q = fBox( q, 0.8 );
            q = fSphere( q, 0.4, 1.0 );
            q = fScale( q, 1.6, vec3( 0.4, 0.2, 0.1 ) * ( 1.0 + vc ) );
        }
        bs = 2.4; /* spot check: 3 rounds turned to dust */
    }
    else if ( kc == 19 )
    { // mixed Sierpinski: tetra and octa folds alternating
        for ( int i = 0; i < 4; ++i )
        {
            if ( i == 1 || i == 3 )
                q = fOcta( q );
            else
                q = fTetra( q );
            q = fScale( q, 1.8, vec3( 0.8 + 0.3 * vc ) );
        }
        bs = 1.6;
    }
    else if ( kc == 20 )
    { // spherical KIFS: abs, sphere fold, turn, scale 2
        for ( int i = 0; i < 3; ++i )
        {
            q = abs( q );
            q = fSphere( q, 0.4, 0.9 );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), gRot * 0.3 + 0.3 * vc );
            q = fScale( q, 2.0, vec3( 0.9 ) );
        }
        bs = 1.3;
    }
    else if ( kc == 21 )
    { // twisted octahedral KIFS: the turn grows per round
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 0.2, 1.0, 0.5 ), coreTurn( -0.55, 1.0, 0.4, vc ) + 0.35 * float( i + 1 ) );
            q = fScale( q, 1.6, vec3( 0.45, 0.22, 0.08 ) );
        }
        bs = 2.6; /* spot check: the bodies had been pushed out of the cells */
    }
    gP = q;
    float th = 1.0 + 0.3 * gSpread;
    float d;
    if ( kb == 0 )
        d = sdBox3( q, vec3( 0.35 + 0.1 * vb, 0.3, 0.35 ) * bs * th );
    else if ( kb == 1 )
        d = sdSphere3( q, 0.45 * bs * th );
    else if ( kb == 2 )
        d = sdTorus3( q.xzy, 0.5 * bs, 0.12 * bs * th ); // the ring lies in xy: z is the smallest axis after a sort
    else if ( kb == 3 )
        d = sdGyroid3( q * ( 3.0 / bs ), 0.25 + 0.2 * gSpread ) * bs / 3.0;
    else if ( kb == 5 )
    {
        vec3 w = q * ( 3.0 / bs );
        d = ( abs( cos( w.x ) + cos( w.y ) + cos( w.z ) ) - 0.35 - 0.3 * gSpread ) / 2.2 * bs / 3.0;
    } // Schwarz P
    else if ( kb == 6 )
    {
        vec3 w = q * ( 3.0 / bs );
        vec3 sn = sin( w ), cs = cos( w ); // Schwarz D
        d = ( abs( sn.x * sn.y * sn.z + sn.x * cs.y * cs.z + cs.x * sn.y * cs.z + cs.x * cs.y * sn.z ) - 0.25
              - 0.2 * gSpread )
            / 2.2 * bs / 3.0;
    }
    else if ( kb == 7 )
        d = sdOcta3( q, 0.6 * bs * th );
    else if ( kb == 9 )
        d = sdSuperquad( q, 0.5 * bs * th, 2.5 + 6.0 * vb ); // superquadric
    else if ( kb == 10 )
        d = max( abs( length( q ) - 0.5 * bs * th ) - 0.05 * bs, -sdOcta3( q, 0.75 * bs ) ); // hollow sphere
    else if ( kb == 11 )
    {
        vec3 w = q;
        w.x -= clamp( w.x, -0.25 * bs, 0.25 * bs );
        d = sdTorus3( w.xzy, 0.3 * bs, 0.07 * bs * th );
    } // chain link
    else if ( kb == 12 )
        d = sdNeovius( q * ( 3.0 / bs ), 0.4 + 0.8 * gSpread ) * bs / 3.0; // Neovius surface
    else if ( kb == 13 )
        d = sdLidinoid( q * ( 3.0 / bs ), 0.05 + 0.05 * gSpread ) * bs / 3.0; // Lidinoid // octahedron
    else if ( kb == 8 )
        d = min( min( length( q.xy ), length( q.yz ) ), length( q.zx ) ) - 0.1 * bs * th; // rod lattice
    else if ( kb == 14 )
        d = min( sdTetra3( q, 0.4 * bs * th ), sdTetra3( -q, 0.4 * bs * th ) ); // stellated octahedron
    else if ( kb == 15 )
        d = max( max( length( q.xy ), length( q.yz ) ), length( q.zx ) ) - 0.4 * bs * th; // Steinmetz tricylinder
    else if ( kb == 16 )
    {
        vec3 w = q;
        w.xz = rot2( q.y * 2.5 ) * w.xz;
        d = sdBox3( w, vec3( 0.16, 0.6, 0.16 ) * bs * th ) * 0.6;
    } // twisted pillar
    else if ( kb == 17 )
        d = ( max( max( abs( q.x ) + abs( q.y ), abs( q.y ) + abs( q.z ) ), abs( q.z ) + abs( q.x ) ) - 0.6 * bs * th )
            * 0.7071; // rhombic dodecahedron
    else if ( kb == 18 )
        d = sdIcosa3( q, 0.45 * bs * th ); // icosahedron
    else if ( kb == 19 )
    {
        float R = 0.38 * bs, r0 = 0.07 * bs * th;
        vec3  a = q + vec3( 0.2 * bs, 0.0, 0.0 ), b = q - vec3( 0.2 * bs, 0.0, 0.0 );
        d = min( length( vec2( length( a.xy ) - R, a.z ) ) - r0, length( vec2( length( b.xz ) - R, b.y ) ) - r0 );
    } // linked rings
    else if ( kb == 20 )
    {
        float rho = length( q.xy ),
              Rr = 0.45 * bs + 0.06 * bs * smoothstep( -0.3, 0.3, sin( 12.0 * atan( q.y, q.x ) ) );
        d = max( max( rho - Rr, 0.2 * bs - rho ), abs( q.z ) - 0.08 * bs * th ) * 0.7;
    } // gear
    else if ( kb == 21 )
    {
        vec3 w = q;
        w.x -= clamp( w.x, -0.3 * bs, 0.3 * bs );
        d = length( w ) - 0.15 * bs * th;
    } // pill
    else
        d = min( min( sdBox3( q, vec3( 0.6, 0.08, 0.08 ) * bs * th ), sdBox3( q, vec3( 0.08, 0.6, 0.08 ) * bs * th ) ),
                 sdBox3( q, vec3( 0.08, 0.08, 0.6 ) * bs * th ) );
    // The worlds rolled or Droste-folded round the flight axis are singular on it (the fold's stretch grows
    // without bound): where the path came near the axis the march stood still and the picture sank into the
    // haze.  A core round the axis stays free (17.10.2026).  An expression, not an if-chain on ks: the
    // specialised variants turn those into #if selections and took the return for the last branch.
    float axis_core = ks == 19 ? 0.5 * ( 3.2 + vs ) - length( p.xy ) : ( ks == 14 ? 1.0 - length( p.xy ) : -1e9 );
    return max( d / gDR * 0.8, axis_core );
}
#else
/**  fieldK() with the world fixed at compile time (the shown end of a specialised pass).
 *
 * @param p      The point. (in)
 * @param xs     Structure knob, 0..1. (in)
 * @param xc     Colour-fold knob, 0..1. (in)
 * @param xb     Body knob, 0..1. (in)
 * @param world  Which world. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float fieldK0( vec3 p, float xs, float xc, float xb, int world )
{
    gDR = 1.0;
    int   ks = ordsp( pickStage( xs, 20 ) );
    float vs = subVar( xs, 20 );
    int   kc = ordco( pickStage( xc, 22 ) );
    float vc = subVar( xc, 22 );
    int   kb = ordbo( pickStage( xb, 22 ) );
    float vb = subVar( xb, 22 );
#ifdef SPEC_SP0
    // the app's specialised variant: world 0 / 1 are constants (each call site folds to its branches)
    ks = SPEC_SP0;
    kc = SPEC_CO0;
    kb = SPEC_BO0;
#endif
    vec3 q;

#if SPEC_SP0 == 0
    q = fRepeat( p, vec3( 1.2 + 0.4 * vs ) );
#elif SPEC_SP0 == 1
    {
        q = fPolarZ( p, 6.0 + 2.0 * floor( vs * 2.99 ) );
        q.x -= 2.2;
        q = zRepeat( q, 0.8 );
    }
#elif SPEC_SP0 == 2
    q = fRepeat( fTwistZ( p, 0.25 * sin( gT * 0.05 ) ), vec3( 1.4 ) );
#elif SPEC_SP0 == 3
    q = fOcta( fRepeat( p, vec3( 1.5 ) ) );
#elif SPEC_SP0 == 4
    q = fRepeat( fRot( p, vec3( 0.0, 0.0, 1.0 ), 0.3 * sin( gRot ) ), vec3( 1.2, 1.2, 1.8 ) );
#elif SPEC_SP0 == 5
    { // helix: a ring of blocks wound along the flight (a spiral staircase)
        q = fPolarZ( fTwistZ( p, 0.3 + 0.2 * vs ), 5.0 + 2.0 * floor( vs * 2.99 ) );
        q.x -= 2.0;
        q = zRepeat( q, 0.7 );
    }
#elif SPEC_SP0 == 6
    q = zRepeat( fHexXY( p, 2.2 + 0.6 * vs ), 1.2 );
#elif SPEC_SP0 == 8
    { // inverted lattice: lattice, inversion per cell, lattice again
        q = fRepeat( p, vec3( 1.7 + 0.3 * vs ) );
        q = fInvert( q + vec3( 0.3, 0.2, 0.0 ), 1.4 );             // in every cell a sphere inversion
        q = fRepeat( fScale( q, 1.6, vec3( 0.0 ) ), vec3( 1.3 ) ); // ... of a lattice: a bubble world per cell
    }
#elif SPEC_SP0 == 9
    q = fRepeat(
        fScale( fLogSphere( p, gCam * gWorldK + vec3( 0.0, 0.0, 6.0 ), 2.5 + vs, gT * 0.05 ), 2.5, vec3( 0.0 ) ),
        vec3( 1.4 ) );
#elif SPEC_SP0 == 12
    q = fRepeat( fHalfSpace( p, 1.0 ), vec3( 1.3 ) );
#elif SPEC_SP0 == 13
    {
        q = fPolarZ( fTwistZ( p, 0.6 + 0.3 * vs ), 2.0 );
        q.x -= 1.4;
        q = zRepeat( q, 0.6 );
    }
#elif SPEC_SP0 == 14
    q = fRepeat( fLogCyl( p, 2.5 + vs ), vec3( 1.2 ) );
#elif SPEC_SP0 == 15
    q = fPoly( fRepeat( p, vec3( 1.6 ) ), 5.0 );
#elif SPEC_SP0 == 16
    {
        q = fRepeat( p, vec3( 1.5 ) );
        float kb2 = 0.35 + 0.25 * vs;
        q.xy = rot2( kb2 * q.x ) * q.xy;
        gDR *= 1.0 + 1.5 * kb2;
    }
#elif SPEC_SP0 == 17
    {
        vec3  cc = gCam * gWorldK + vec3( 0.0, 0.0, 6.0 );
        float lr = log( max( length( p - cc ), 1e-3 ) );
        q = fLogSphere( p, cc, 2.5 + vs, gT * 0.05 );
        q.xy = rot2( 0.9 * lr ) * q.xy;
        gDR *= 1.9;
        q = fRepeat( fScale( q, 2.5, vec3( 0.0 ) ), vec3( 1.4 ) );
    }
#elif SPEC_SP0 == 18
    {
        float ws = 0.3 + 0.2 * vs;
        q = fRepeat( fWarp( p, ws, gT * 0.05 ), vec3( 1.4 ) );
    }
#elif SPEC_SP0 == 19
    q = fRollZ( p, 3.2 + vs, 1.2 );
#elif SPEC_SP0 == 10
    q = fTorusWrap( p, 7.0 + 3.0 * vs, 1.3 );
#elif SPEC_SP0 == 11
    q = fRepeat( fGyroidWarp( p, 0.25 + 0.15 * vs, gT * 0.05 ), vec3( 1.4 ) );
#elif SPEC_SP0 == 7
    q = f4DLattice( p, 1.3 + 0.3 * vs, 0.35 * sin( gT * 0.04 ) + gRot * 0.3, 0.25 * sin( gT * 0.031 + 1.0 ),
                    0.6 * sin( gT * 0.023 ) );
#endif
    // 4D-rotated lattice        // hexagonal lattice: a honeycomb of pillars
    float bs = 1.0; // body size in the core's space

#if SPEC_CO0 == 1
    {
        for ( int i = 0; i < 3; ++i )
        {
            q = fTetra( q );
            q = fRot( q, vec3( 1.0, 1.0, 0.0 ), coreTurn( -0.2, 0.35, 0.5, vc ) );
            q = fScale( q, 1.7, vec3( 0.45 ) );
        }
        bs = 1.4;
    }
#elif SPEC_CO0 == 2
    {
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 0.0, 1.0, 1.0 ), coreTurn( -0.1, 0.5, 0.5, vc ) );
            q = fScale( q, 1.6, vec3( 0.6, 0.3, 0.2 ) );
        }
        bs = 1.4;
    }
#elif SPEC_CO0 == 3
    {
        q = fSphere( q, 0.45 + 0.1 * vc, 1.0 );
        q = fBox( q, 0.6 );
        q = fRot( q, vec3( 1.0, 1.0, 1.0 ), gRot * 0.5 );
        bs = 1.0;
    }
#elif SPEC_CO0 == 4
    {
        q = fAbs( q );
        q = fRot( q, vec3( 0.0, 0.0, 1.0 ), 0.4 * sin( gRot ) + vc );
        q = fAbs( q ) - vec3( 0.25 + 0.1 * vc );
        q = fRot( q, vec3( 1.0, 0.0, 0.0 ), 0.3 * sin( gT * 0.07 ) );
        bs = 0.8;
    }
#elif SPEC_CO0 == 5
    {
        // Menger sponge: the octahedral fold (abs + sort), scale 3 about the
        // corner, the classic z shift; a slowly swaying axis between rounds.
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), 0.12 * sin( gRot ) + 0.15 * vc );
            q = fScale( q, 3.0, vec3( 2.0 ) );
            if ( q.z < -1.0 )
                q.z += 2.0;
        }
        bs = 2.6;
    }
#elif SPEC_CO0 == 6
    {
        // Kleinian (pseudo-Kleinian) fold: box folds and sphere inversions,
        // endlessly nested grottoes; max() keeps the inversion continuous.
        q = fScale( q, 1.8, vec3( 0.0 ) ); // the cells are small: grow them into the folds' reach
        for ( int i = 0; i < 4; ++i )
        {
            q = 2.0 * clamp( q, -vec3( 0.8, 0.8, 1.0 ), vec3( 0.8, 0.8, 1.0 ) ) - q;
            float k = max( ( 1.05 + 0.3 * vc ) / max( dot( q, q ), 1e-4 ), 1.0 );
            q *= k;
            gDR *= k;
        }
        bs = 0.7;
    }
#elif SPEC_CO0 == 7
    {
        // icosahedral KIFS (Knighty): the icosahedral fold, a turn, scale 2
        for ( int i = 0; i < 3; ++i )
        {
            q = fPoly( q, 5.0 );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), coreTurn( 0.45, 0.55, 0.4, vc ) );
            q = fScale( q, 1.9, vec3( 0.55, 0.3, 0.9 ) );
        }
        bs = 1.2;
    }
#elif SPEC_CO0 == 8
    {
        // polyhedral kaleidoscope: one polyhedral fold (tetra / octa / icosa by the
        // sub-variant) around each lattice cell, the body pushed off the axis
        q = fPoly( q, 3.0 + floor( vc * 2.99 ) );
        q.z -= 0.35;
        bs = 0.7;
    }
#elif SPEC_CO0 == 9
    {
        // hyperbolic honeycomb: the cell mapped into the Poincare ball, folded
        q = fHyperBall( q * 0.8, 0.85 + 0.1 * vc ) / 0.8;
        bs = 0.45;
    }
#elif SPEC_CO0 == 10
    {
        // 'amazing surface' (Kali): box folds in xy only, sphere fold, turn, scale --
        // layered, sheet-like fractal terraces
        for ( int i = 0; i < 3; ++i )
        {
            q.xy = clamp( q.xy, -1.0, 1.0 ) * 2.0 - q.xy;
            float r2 = max( dot( q, q ), 1e-4 );
            float k = r2 < 0.25 ? 4.0 : ( r2 < 1.0 ? 1.0 / r2 : 1.0 );
            q *= k;
            gDR *= k;
            q = fRot( q, vec3( 0.0, 0.0, 1.0 ), 0.3 + 0.4 * vc + 0.2 * sin( gRot ) );
            q = fScale( q, 1.25, vec3( 0.0 ) );
        }
        bs = 3.0; /* spot check: 4 rounds x 1.5 turned to noise; bodies must be large after the folds */
    }
#elif SPEC_CO0 == 11
    { // pseudo-Kleinian (Knighty's constants)
        const vec3 CS = vec3( 0.92436, 0.90756, 0.92436 );
        for ( int i = 0; i < 5; ++i )
        {
            q = 2.0 * clamp( q, -CS, CS ) - q;
            float k = max( ( 1.0 + 0.15 * vc ) / max( dot( q, q ), 1e-4 ), 1.0 );
            q *= k;
            gDR *= k;
        }
        bs = 0.6;
    }
#elif SPEC_CO0 == 12
    { // kaliset: abs(p)/|p|^2 - c
        for ( int i = 0; i < 4; ++i )
        {
            float r2 = max( dot( q, q ), 0.08 );
            q = abs( q ) / r2 - vec3( 0.5 + 0.3 * vc, 0.4, 0.6 );
            gDR /= r2;
        }
        bs = 0.9;
    }
#elif SPEC_CO0 == 13
    { // dodecahedral KIFS
        for ( int i = 0; i < 3; ++i )
        {
            q = fPoly( q, 5.0 );
            q = fRot( q, vec3( 0.0, 0.0, 1.0 ), coreTurn( 1.0, 0.9, 0.3, vc ) );
            q = fScale( q, 2.0, vec3( 0.0, 0.53, 0.85 ) );
        }
        bs = 1.2;
    }
#elif SPEC_CO0 == 14
    { // Sierpinski octahedron
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), coreTurn( -0.2, 0.45, 0.3, vc ) );
            q = fScale( q, 2.0, vec3( 1.0, 0.0, 0.0 ) );
        }
        bs = 1.8;
    }
#elif SPEC_CO0 == 15
    { // Apollonian sphere packing
        for ( int i = 0; i < 3; ++i )
        {
            q = abs( fract( q * 0.25 + 0.25 ) * 4.0 - 2.0 ) - 1.0; // mirrored repeat (continuous)
            float k = ( 1.1 + 0.2 * vc ) / max( dot( q, q ), 1e-3 );
            q *= k;
            gDR *= k;
        }
        bs = 1.6;
    }
#elif SPEC_CO0 == 16
    { // Mandelbulb (power 8): its own distance estimate
        vec3  z = q * 1.3, c0 = z;
        float dr = 1.0, r = length( z );
        for ( int i = 0; i < 3; ++i )
        {
            r = length( z );
            if ( r > 2.0 )
                break;
            float th0 = acos( clamp( z.z / max( r, 1e-4 ), -1.0, 1.0 ) ) * 8.0 + gRot * 0.3,
                  ph0 = atan( z.y, z.x ) * 8.0;
            dr = pow( r, 7.0 ) * 8.0 * dr + 1.0;
            z = pow( r, 8.0 ) * vec3( sin( th0 ) * cos( ph0 ), sin( th0 ) * sin( ph0 ), cos( th0 ) ) + c0;
        }
        r = length( z );
        gP = c0;
        return 0.5 * log( max( r, 1e-4 ) ) * r / dr / 1.3 / gDR * 0.8;
    }
#elif SPEC_CO0 == 17
    { // cross-Menger: Menger folds, scale 2.4 about the arm
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fScale( q, 2.4, vec3( 1.4, 1.4, 0.0 ) );
            if ( q.z < -0.7 )
                q.z += 1.4;
        }
        bs = 2.2;
    }
#elif SPEC_CO0 == 18
    { // Mandalay box: octahedral fold, box fold, sphere fold
        for ( int i = 0; i < 2; ++i )
        {
            q = fOcta( q );
            q = fBox( q, 0.8 );
            q = fSphere( q, 0.4, 1.0 );
            q = fScale( q, 1.6, vec3( 0.4, 0.2, 0.1 ) * ( 1.0 + vc ) );
        }
        bs = 2.4; /* spot check: 3 rounds turned to dust */
    }
#elif SPEC_CO0 == 19
    { // mixed Sierpinski: tetra and octa folds alternating
        for ( int i = 0; i < 4; ++i )
        {
            if ( i == 1 || i == 3 )
                q = fOcta( q );
            else
                q = fTetra( q );
            q = fScale( q, 1.8, vec3( 0.8 + 0.3 * vc ) );
        }
        bs = 1.6;
    }
#elif SPEC_CO0 == 20
    { // spherical KIFS: abs, sphere fold, turn, scale 2
        for ( int i = 0; i < 3; ++i )
        {
            q = abs( q );
            q = fSphere( q, 0.4, 0.9 );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), gRot * 0.3 + 0.3 * vc );
            q = fScale( q, 2.0, vec3( 0.9 ) );
        }
        bs = 1.3;
    }
#elif SPEC_CO0 == 21
    { // twisted octahedral KIFS: the turn grows per round
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 0.2, 1.0, 0.5 ), coreTurn( -0.55, 1.0, 0.4, vc ) + 0.35 * float( i + 1 ) );
            q = fScale( q, 1.6, vec3( 0.45, 0.22, 0.08 ) );
        }
        bs = 2.6; /* spot check: the bodies had been pushed out of the cells */
    }
#endif

    gP = q;
    float th = 1.0 + 0.3 * gSpread;
    float d;

#if SPEC_BO0 == 0
    d = sdBox3( q, vec3( 0.35 + 0.1 * vb, 0.3, 0.35 ) * bs * th );
#elif SPEC_BO0 == 1
    d = sdSphere3( q, 0.45 * bs * th );
#elif SPEC_BO0 == 2
    d = sdTorus3( q.xzy, 0.5 * bs, 0.12 * bs * th );
#elif SPEC_BO0 == 3
    d = sdGyroid3( q * ( 3.0 / bs ), 0.25 + 0.2 * gSpread ) * bs / 3.0;
#elif SPEC_BO0 == 5
    {
        vec3 w = q * ( 3.0 / bs );
        d = ( abs( cos( w.x ) + cos( w.y ) + cos( w.z ) ) - 0.35 - 0.3 * gSpread ) / 2.2 * bs / 3.0;
    }
#elif SPEC_BO0 == 6
    {
        vec3 w = q * ( 3.0 / bs );
        vec3 sn = sin( w ), cs = cos( w ); // Schwarz D
        d = ( abs( sn.x * sn.y * sn.z + sn.x * cs.y * cs.z + cs.x * sn.y * cs.z + cs.x * cs.y * sn.z ) - 0.25
              - 0.2 * gSpread )
            / 2.2 * bs / 3.0;
    }
#elif SPEC_BO0 == 7
    d = sdOcta3( q, 0.6 * bs * th );
#elif SPEC_BO0 == 9
    d = sdSuperquad( q, 0.5 * bs * th, 2.5 + 6.0 * vb );
#elif SPEC_BO0 == 10
    d = max( abs( length( q ) - 0.5 * bs * th ) - 0.05 * bs, -sdOcta3( q, 0.75 * bs ) );
#elif SPEC_BO0 == 11
    {
        vec3 w = q;
        w.x -= clamp( w.x, -0.25 * bs, 0.25 * bs );
        d = sdTorus3( w.xzy, 0.3 * bs, 0.07 * bs * th );
    }
#elif SPEC_BO0 == 12
    d = sdNeovius( q * ( 3.0 / bs ), 0.4 + 0.8 * gSpread ) * bs / 3.0;
#elif SPEC_BO0 == 13
    d = sdLidinoid( q * ( 3.0 / bs ), 0.05 + 0.05 * gSpread ) * bs / 3.0;
#elif SPEC_BO0 == 8
    d = min( min( length( q.xy ), length( q.yz ) ), length( q.zx ) ) - 0.1 * bs * th;
#elif SPEC_BO0 == 14
    d = min( sdTetra3( q, 0.4 * bs * th ), sdTetra3( -q, 0.4 * bs * th ) );
#elif SPEC_BO0 == 15
    d = max( max( length( q.xy ), length( q.yz ) ), length( q.zx ) ) - 0.4 * bs * th;
#elif SPEC_BO0 == 16
    {
        vec3 w = q;
        w.xz = rot2( q.y * 2.5 ) * w.xz;
        d = sdBox3( w, vec3( 0.16, 0.6, 0.16 ) * bs * th ) * 0.6;
    }
#elif SPEC_BO0 == 17
    d = ( max( max( abs( q.x ) + abs( q.y ), abs( q.y ) + abs( q.z ) ), abs( q.z ) + abs( q.x ) ) - 0.6 * bs * th )
        * 0.7071;
#elif SPEC_BO0 == 18
    d = sdIcosa3( q, 0.45 * bs * th );
#elif SPEC_BO0 == 19
    {
        float R = 0.38 * bs, r0 = 0.07 * bs * th;
        vec3  a = q + vec3( 0.2 * bs, 0.0, 0.0 ), b = q - vec3( 0.2 * bs, 0.0, 0.0 );
        d = min( length( vec2( length( a.xy ) - R, a.z ) ) - r0, length( vec2( length( b.xz ) - R, b.y ) ) - r0 );
    }
#elif SPEC_BO0 == 20
    {
        float rho = length( q.xy ),
              Rr = 0.45 * bs + 0.06 * bs * smoothstep( -0.3, 0.3, sin( 12.0 * atan( q.y, q.x ) ) );
        d = max( max( rho - Rr, 0.2 * bs - rho ), abs( q.z ) - 0.08 * bs * th ) * 0.7;
    }
#elif SPEC_BO0 == 21
    {
        vec3 w = q;
        w.x -= clamp( w.x, -0.3 * bs, 0.3 * bs );
        d = length( w ) - 0.15 * bs * th;
    }
#else
    d = min( min( sdBox3( q, vec3( 0.6, 0.08, 0.08 ) * bs * th ), sdBox3( q, vec3( 0.08, 0.6, 0.08 ) * bs * th ) ),
             sdBox3( q, vec3( 0.08, 0.08, 0.6 ) * bs * th ) );
#endif

    // The worlds rolled or Droste-folded round the flight axis are singular on it (the fold's stretch grows
    // without bound): where the path came near the axis the march stood still and the picture sank into the
    // haze.  A core round the axis stays free (17.10.2026).  An expression, not an if-chain on ks: the
    // specialised variants turn those into #if selections and took the return for the last branch.
    float axis_core = ks == 19 ? 0.5 * ( 3.2 + vs ) - length( p.xy ) : ( ks == 14 ? 1.0 - length( p.xy ) : -1e9 );
    return max( d / gDR * 0.8, axis_core );
}
/**  fieldK() with the world fixed at compile time (the target end of a specialised pass).
 *
 * @param p      The point. (in)
 * @param xs     Structure knob, 0..1. (in)
 * @param xc     Colour-fold knob, 0..1. (in)
 * @param xb     Body knob, 0..1. (in)
 * @param world  Which world. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float fieldK1( vec3 p, float xs, float xc, float xb, int world )
{
    gDR = 1.0;
    int   ks = ordsp( pickStage( xs, 20 ) );
    float vs = subVar( xs, 20 );
    int   kc = ordco( pickStage( xc, 22 ) );
    float vc = subVar( xc, 22 );
    int   kb = ordbo( pickStage( xb, 22 ) );
    float vb = subVar( xb, 22 );
#ifdef SPEC_SP0
    // the app's specialised variant: world 0 / 1 are constants (each call site folds to its branches)
    ks = SPEC_SP1;
    kc = SPEC_CO1;
    kb = SPEC_BO1;
#endif
    vec3 q;

#if SPEC_SP1 == 0
    q = fRepeat( p, vec3( 1.2 + 0.4 * vs ) );
#elif SPEC_SP1 == 1
    {
        q = fPolarZ( p, 6.0 + 2.0 * floor( vs * 2.99 ) );
        q.x -= 2.2;
        q = zRepeat( q, 0.8 );
    }
#elif SPEC_SP1 == 2
    q = fRepeat( fTwistZ( p, 0.25 * sin( gT * 0.05 ) ), vec3( 1.4 ) );
#elif SPEC_SP1 == 3
    q = fOcta( fRepeat( p, vec3( 1.5 ) ) );
#elif SPEC_SP1 == 4
    q = fRepeat( fRot( p, vec3( 0.0, 0.0, 1.0 ), 0.3 * sin( gRot ) ), vec3( 1.2, 1.2, 1.8 ) );
#elif SPEC_SP1 == 5
    { // helix: a ring of blocks wound along the flight (a spiral staircase)
        q = fPolarZ( fTwistZ( p, 0.3 + 0.2 * vs ), 5.0 + 2.0 * floor( vs * 2.99 ) );
        q.x -= 2.0;
        q = zRepeat( q, 0.7 );
    }
#elif SPEC_SP1 == 6
    q = zRepeat( fHexXY( p, 2.2 + 0.6 * vs ), 1.2 );
#elif SPEC_SP1 == 8
    { // inverted lattice: lattice, inversion per cell, lattice again
        q = fRepeat( p, vec3( 1.7 + 0.3 * vs ) );
        q = fInvert( q + vec3( 0.3, 0.2, 0.0 ), 1.4 );             // in every cell a sphere inversion
        q = fRepeat( fScale( q, 1.6, vec3( 0.0 ) ), vec3( 1.3 ) ); // ... of a lattice: a bubble world per cell
    }
#elif SPEC_SP1 == 9
    q = fRepeat(
        fScale( fLogSphere( p, gCam * gWorldK + vec3( 0.0, 0.0, 6.0 ), 2.5 + vs, gT * 0.05 ), 2.5, vec3( 0.0 ) ),
        vec3( 1.4 ) );
#elif SPEC_SP1 == 12
    q = fRepeat( fHalfSpace( p, 1.0 ), vec3( 1.3 ) );
#elif SPEC_SP1 == 13
    {
        q = fPolarZ( fTwistZ( p, 0.6 + 0.3 * vs ), 2.0 );
        q.x -= 1.4;
        q = zRepeat( q, 0.6 );
    }
#elif SPEC_SP1 == 14
    q = fRepeat( fLogCyl( p, 2.5 + vs ), vec3( 1.2 ) );
#elif SPEC_SP1 == 15
    q = fPoly( fRepeat( p, vec3( 1.6 ) ), 5.0 );
#elif SPEC_SP1 == 16
    {
        q = fRepeat( p, vec3( 1.5 ) );
        float kb2 = 0.35 + 0.25 * vs;
        q.xy = rot2( kb2 * q.x ) * q.xy;
        gDR *= 1.0 + 1.5 * kb2;
    }
#elif SPEC_SP1 == 17
    {
        vec3  cc = gCam * gWorldK + vec3( 0.0, 0.0, 6.0 );
        float lr = log( max( length( p - cc ), 1e-3 ) );
        q = fLogSphere( p, cc, 2.5 + vs, gT * 0.05 );
        q.xy = rot2( 0.9 * lr ) * q.xy;
        gDR *= 1.9;
        q = fRepeat( fScale( q, 2.5, vec3( 0.0 ) ), vec3( 1.4 ) );
    }
#elif SPEC_SP1 == 18
    {
        float ws = 0.3 + 0.2 * vs;
        q = fRepeat( fWarp( p, ws, gT * 0.05 ), vec3( 1.4 ) );
    }
#elif SPEC_SP1 == 19
    q = fRollZ( p, 3.2 + vs, 1.2 );
#elif SPEC_SP1 == 10
    q = fTorusWrap( p, 7.0 + 3.0 * vs, 1.3 );
#elif SPEC_SP1 == 11
    q = fRepeat( fGyroidWarp( p, 0.25 + 0.15 * vs, gT * 0.05 ), vec3( 1.4 ) );
#elif SPEC_SP1 == 7
    q = f4DLattice( p, 1.3 + 0.3 * vs, 0.35 * sin( gT * 0.04 ) + gRot * 0.3, 0.25 * sin( gT * 0.031 + 1.0 ),
                    0.6 * sin( gT * 0.023 ) );
#endif
    // 4D-rotated lattice        // hexagonal lattice: a honeycomb of pillars
    float bs = 1.0; // body size in the core's space

#if SPEC_CO1 == 1
    {
        for ( int i = 0; i < 3; ++i )
        {
            q = fTetra( q );
            q = fRot( q, vec3( 1.0, 1.0, 0.0 ), coreTurn( -0.2, 0.35, 0.5, vc ) );
            q = fScale( q, 1.7, vec3( 0.45 ) );
        }
        bs = 1.4;
    }
#elif SPEC_CO1 == 2
    {
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 0.0, 1.0, 1.0 ), coreTurn( -0.1, 0.5, 0.5, vc ) );
            q = fScale( q, 1.6, vec3( 0.6, 0.3, 0.2 ) );
        }
        bs = 1.4;
    }
#elif SPEC_CO1 == 3
    {
        q = fSphere( q, 0.45 + 0.1 * vc, 1.0 );
        q = fBox( q, 0.6 );
        q = fRot( q, vec3( 1.0, 1.0, 1.0 ), gRot * 0.5 );
        bs = 1.0;
    }
#elif SPEC_CO1 == 4
    {
        q = fAbs( q );
        q = fRot( q, vec3( 0.0, 0.0, 1.0 ), 0.4 * sin( gRot ) + vc );
        q = fAbs( q ) - vec3( 0.25 + 0.1 * vc );
        q = fRot( q, vec3( 1.0, 0.0, 0.0 ), 0.3 * sin( gT * 0.07 ) );
        bs = 0.8;
    }
#elif SPEC_CO1 == 5
    {
        // Menger sponge: the octahedral fold (abs + sort), scale 3 about the
        // corner, the classic z shift; a slowly swaying axis between rounds.
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), 0.12 * sin( gRot ) + 0.15 * vc );
            q = fScale( q, 3.0, vec3( 2.0 ) );
            if ( q.z < -1.0 )
                q.z += 2.0;
        }
        bs = 2.6;
    }
#elif SPEC_CO1 == 6
    {
        // Kleinian (pseudo-Kleinian) fold: box folds and sphere inversions,
        // endlessly nested grottoes; max() keeps the inversion continuous.
        q = fScale( q, 1.8, vec3( 0.0 ) ); // the cells are small: grow them into the folds' reach
        for ( int i = 0; i < 4; ++i )
        {
            q = 2.0 * clamp( q, -vec3( 0.8, 0.8, 1.0 ), vec3( 0.8, 0.8, 1.0 ) ) - q;
            float k = max( ( 1.05 + 0.3 * vc ) / max( dot( q, q ), 1e-4 ), 1.0 );
            q *= k;
            gDR *= k;
        }
        bs = 0.7;
    }
#elif SPEC_CO1 == 7
    {
        // icosahedral KIFS (Knighty): the icosahedral fold, a turn, scale 2
        for ( int i = 0; i < 3; ++i )
        {
            q = fPoly( q, 5.0 );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), coreTurn( 0.45, 0.55, 0.4, vc ) );
            q = fScale( q, 1.9, vec3( 0.55, 0.3, 0.9 ) );
        }
        bs = 1.2;
    }
#elif SPEC_CO1 == 8
    {
        // polyhedral kaleidoscope: one polyhedral fold (tetra / octa / icosa by the
        // sub-variant) around each lattice cell, the body pushed off the axis
        q = fPoly( q, 3.0 + floor( vc * 2.99 ) );
        q.z -= 0.35;
        bs = 0.7;
    }
#elif SPEC_CO1 == 9
    {
        // hyperbolic honeycomb: the cell mapped into the Poincare ball, folded
        q = fHyperBall( q * 0.8, 0.85 + 0.1 * vc ) / 0.8;
        bs = 0.45;
    }
#elif SPEC_CO1 == 10
    {
        // 'amazing surface' (Kali): box folds in xy only, sphere fold, turn, scale --
        // layered, sheet-like fractal terraces
        for ( int i = 0; i < 3; ++i )
        {
            q.xy = clamp( q.xy, -1.0, 1.0 ) * 2.0 - q.xy;
            float r2 = max( dot( q, q ), 1e-4 );
            float k = r2 < 0.25 ? 4.0 : ( r2 < 1.0 ? 1.0 / r2 : 1.0 );
            q *= k;
            gDR *= k;
            q = fRot( q, vec3( 0.0, 0.0, 1.0 ), 0.3 + 0.4 * vc + 0.2 * sin( gRot ) );
            q = fScale( q, 1.25, vec3( 0.0 ) );
        }
        bs = 3.0; /* spot check: 4 rounds x 1.5 turned to noise; bodies must be large after the folds */
    }
#elif SPEC_CO1 == 11
    { // pseudo-Kleinian (Knighty's constants)
        const vec3 CS = vec3( 0.92436, 0.90756, 0.92436 );
        for ( int i = 0; i < 5; ++i )
        {
            q = 2.0 * clamp( q, -CS, CS ) - q;
            float k = max( ( 1.0 + 0.15 * vc ) / max( dot( q, q ), 1e-4 ), 1.0 );
            q *= k;
            gDR *= k;
        }
        bs = 0.6;
    }
#elif SPEC_CO1 == 12
    { // kaliset: abs(p)/|p|^2 - c
        for ( int i = 0; i < 4; ++i )
        {
            float r2 = max( dot( q, q ), 0.08 );
            q = abs( q ) / r2 - vec3( 0.5 + 0.3 * vc, 0.4, 0.6 );
            gDR /= r2;
        }
        bs = 0.9;
    }
#elif SPEC_CO1 == 13
    { // dodecahedral KIFS
        for ( int i = 0; i < 3; ++i )
        {
            q = fPoly( q, 5.0 );
            q = fRot( q, vec3( 0.0, 0.0, 1.0 ), coreTurn( 1.0, 0.9, 0.3, vc ) );
            q = fScale( q, 2.0, vec3( 0.0, 0.53, 0.85 ) );
        }
        bs = 1.2;
    }
#elif SPEC_CO1 == 14
    { // Sierpinski octahedron
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), coreTurn( -0.2, 0.45, 0.3, vc ) );
            q = fScale( q, 2.0, vec3( 1.0, 0.0, 0.0 ) );
        }
        bs = 1.8;
    }
#elif SPEC_CO1 == 15
    { // Apollonian sphere packing
        for ( int i = 0; i < 3; ++i )
        {
            q = abs( fract( q * 0.25 + 0.25 ) * 4.0 - 2.0 ) - 1.0; // mirrored repeat (continuous)
            float k = ( 1.1 + 0.2 * vc ) / max( dot( q, q ), 1e-3 );
            q *= k;
            gDR *= k;
        }
        bs = 1.6;
    }
#elif SPEC_CO1 == 16
    { // Mandelbulb (power 8): its own distance estimate
        vec3  z = q * 1.3, c0 = z;
        float dr = 1.0, r = length( z );
        for ( int i = 0; i < 3; ++i )
        {
            r = length( z );
            if ( r > 2.0 )
                break;
            float th0 = acos( clamp( z.z / max( r, 1e-4 ), -1.0, 1.0 ) ) * 8.0 + gRot * 0.3,
                  ph0 = atan( z.y, z.x ) * 8.0;
            dr = pow( r, 7.0 ) * 8.0 * dr + 1.0;
            z = pow( r, 8.0 ) * vec3( sin( th0 ) * cos( ph0 ), sin( th0 ) * sin( ph0 ), cos( th0 ) ) + c0;
        }
        r = length( z );
        gP = c0;
        return 0.5 * log( max( r, 1e-4 ) ) * r / dr / 1.3 / gDR * 0.8;
    }
#elif SPEC_CO1 == 17
    { // cross-Menger: Menger folds, scale 2.4 about the arm
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fScale( q, 2.4, vec3( 1.4, 1.4, 0.0 ) );
            if ( q.z < -0.7 )
                q.z += 1.4;
        }
        bs = 2.2;
    }
#elif SPEC_CO1 == 18
    { // Mandalay box: octahedral fold, box fold, sphere fold
        for ( int i = 0; i < 2; ++i )
        {
            q = fOcta( q );
            q = fBox( q, 0.8 );
            q = fSphere( q, 0.4, 1.0 );
            q = fScale( q, 1.6, vec3( 0.4, 0.2, 0.1 ) * ( 1.0 + vc ) );
        }
        bs = 2.4; /* spot check: 3 rounds turned to dust */
    }
#elif SPEC_CO1 == 19
    { // mixed Sierpinski: tetra and octa folds alternating
        for ( int i = 0; i < 4; ++i )
        {
            if ( i == 1 || i == 3 )
                q = fOcta( q );
            else
                q = fTetra( q );
            q = fScale( q, 1.8, vec3( 0.8 + 0.3 * vc ) );
        }
        bs = 1.6;
    }
#elif SPEC_CO1 == 20
    { // spherical KIFS: abs, sphere fold, turn, scale 2
        for ( int i = 0; i < 3; ++i )
        {
            q = abs( q );
            q = fSphere( q, 0.4, 0.9 );
            q = fRot( q, vec3( 1.0, 1.0, 1.0 ), gRot * 0.3 + 0.3 * vc );
            q = fScale( q, 2.0, vec3( 0.9 ) );
        }
        bs = 1.3;
    }
#elif SPEC_CO1 == 21
    { // twisted octahedral KIFS: the turn grows per round
        for ( int i = 0; i < 3; ++i )
        {
            q = fOcta( q );
            q = fRot( q, vec3( 0.2, 1.0, 0.5 ), coreTurn( -0.55, 1.0, 0.4, vc ) + 0.35 * float( i + 1 ) );
            q = fScale( q, 1.6, vec3( 0.45, 0.22, 0.08 ) );
        }
        bs = 2.6; /* spot check: the bodies had been pushed out of the cells */
    }
#endif

    gP = q;
    float th = 1.0 + 0.3 * gSpread;
    float d;

#if SPEC_BO1 == 0
    d = sdBox3( q, vec3( 0.35 + 0.1 * vb, 0.3, 0.35 ) * bs * th );
#elif SPEC_BO1 == 1
    d = sdSphere3( q, 0.45 * bs * th );
#elif SPEC_BO1 == 2
    d = sdTorus3( q.xzy, 0.5 * bs, 0.12 * bs * th );
#elif SPEC_BO1 == 3
    d = sdGyroid3( q * ( 3.0 / bs ), 0.25 + 0.2 * gSpread ) * bs / 3.0;
#elif SPEC_BO1 == 5
    {
        vec3 w = q * ( 3.0 / bs );
        d = ( abs( cos( w.x ) + cos( w.y ) + cos( w.z ) ) - 0.35 - 0.3 * gSpread ) / 2.2 * bs / 3.0;
    }
#elif SPEC_BO1 == 6
    {
        vec3 w = q * ( 3.0 / bs );
        vec3 sn = sin( w ), cs = cos( w ); // Schwarz D
        d = ( abs( sn.x * sn.y * sn.z + sn.x * cs.y * cs.z + cs.x * sn.y * cs.z + cs.x * cs.y * sn.z ) - 0.25
              - 0.2 * gSpread )
            / 2.2 * bs / 3.0;
    }
#elif SPEC_BO1 == 7
    d = sdOcta3( q, 0.6 * bs * th );
#elif SPEC_BO1 == 9
    d = sdSuperquad( q, 0.5 * bs * th, 2.5 + 6.0 * vb );
#elif SPEC_BO1 == 10
    d = max( abs( length( q ) - 0.5 * bs * th ) - 0.05 * bs, -sdOcta3( q, 0.75 * bs ) );
#elif SPEC_BO1 == 11
    {
        vec3 w = q;
        w.x -= clamp( w.x, -0.25 * bs, 0.25 * bs );
        d = sdTorus3( w.xzy, 0.3 * bs, 0.07 * bs * th );
    }
#elif SPEC_BO1 == 12
    d = sdNeovius( q * ( 3.0 / bs ), 0.4 + 0.8 * gSpread ) * bs / 3.0;
#elif SPEC_BO1 == 13
    d = sdLidinoid( q * ( 3.0 / bs ), 0.05 + 0.05 * gSpread ) * bs / 3.0;
#elif SPEC_BO1 == 8
    d = min( min( length( q.xy ), length( q.yz ) ), length( q.zx ) ) - 0.1 * bs * th;
#elif SPEC_BO1 == 14
    d = min( sdTetra3( q, 0.4 * bs * th ), sdTetra3( -q, 0.4 * bs * th ) );
#elif SPEC_BO1 == 15
    d = max( max( length( q.xy ), length( q.yz ) ), length( q.zx ) ) - 0.4 * bs * th;
#elif SPEC_BO1 == 16
    {
        vec3 w = q;
        w.xz = rot2( q.y * 2.5 ) * w.xz;
        d = sdBox3( w, vec3( 0.16, 0.6, 0.16 ) * bs * th ) * 0.6;
    }
#elif SPEC_BO1 == 17
    d = ( max( max( abs( q.x ) + abs( q.y ), abs( q.y ) + abs( q.z ) ), abs( q.z ) + abs( q.x ) ) - 0.6 * bs * th )
        * 0.7071;
#elif SPEC_BO1 == 18
    d = sdIcosa3( q, 0.45 * bs * th );
#elif SPEC_BO1 == 19
    {
        float R = 0.38 * bs, r0 = 0.07 * bs * th;
        vec3  a = q + vec3( 0.2 * bs, 0.0, 0.0 ), b = q - vec3( 0.2 * bs, 0.0, 0.0 );
        d = min( length( vec2( length( a.xy ) - R, a.z ) ) - r0, length( vec2( length( b.xz ) - R, b.y ) ) - r0 );
    }
#elif SPEC_BO1 == 20
    {
        float rho = length( q.xy ),
              Rr = 0.45 * bs + 0.06 * bs * smoothstep( -0.3, 0.3, sin( 12.0 * atan( q.y, q.x ) ) );
        d = max( max( rho - Rr, 0.2 * bs - rho ), abs( q.z ) - 0.08 * bs * th ) * 0.7;
    }
#elif SPEC_BO1 == 21
    {
        vec3 w = q;
        w.x -= clamp( w.x, -0.3 * bs, 0.3 * bs );
        d = length( w ) - 0.15 * bs * th;
    }
#else
    d = min( min( sdBox3( q, vec3( 0.6, 0.08, 0.08 ) * bs * th ), sdBox3( q, vec3( 0.08, 0.6, 0.08 ) * bs * th ) ),
             sdBox3( q, vec3( 0.08, 0.08, 0.6 ) * bs * th ) );
#endif

    // The worlds rolled or Droste-folded round the flight axis are singular on it (the fold's stretch grows
    // without bound): where the path came near the axis the march stood still and the picture sank into the
    // haze.  A core round the axis stays free (17.10.2026).  An expression, not an if-chain on ks: the
    // specialised variants turn those into #if selections and took the return for the last branch.
    float axis_core = ks == 19 ? 0.5 * ( 3.2 + vs ) - length( p.xy ) : ( ks == 14 ? 1.0 - length( p.xy ) : -1e9 );
    return max( d / gDR * 0.8, axis_core );
}
#endif
/**  The world, walking: while the app fades one structure stage, the two worlds' distance fields are mixed --
 * continuous, the architecture melts into the next.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float field3( vec3 p )
{
    float xs = spaceP, xc = coreP, xb = bodyP, ys = xs, yc = xc, yb = xb, f = 0.0;
    if ( walkHost > 0.5 )
    {
        xs = walkSpace.x;
        xc = walkCore.x;
        xb = walkBody.x;
        ys = walkSpace.y;
        yc = walkCore.y;
        yb = walkBody.y;
        // one structure stage fades at a time -- as a soft wave through the world: where both fields are nearly
        // flat, a whole face changed from air to matter in one frame
        float late = 0.5 + 0.25 * ( sin( 1.7 * p.x + 0.9 * p.y ) + sin( 1.3 * p.y - 1.1 * p.z + 2.0 ) );
        f = max( walkSpace.z, max( walkCore.z, walkBody.z ) );
        f = smoothstep( 0.0, 1.0, clamp( 1.6 * f - 0.6 * late, 0.0, 1.0 ) );
    }
#ifdef SPEC_SP0
    float d0 = fieldK0( p, xs, xc, xb, 0 );
#else
    float d0 = fieldK( p, xs, xc, xb, 0 );
#endif
    if ( f <= 0.0 )
        return d0;
    vec3 p0 = gP;
#ifdef SPEC_SP0
    float d1 = fieldK1( p, ys, yc, yb, 1 );
#else
    float d1 = fieldK( p, ys, yc, yb, 1 );
#endif
    gP = mix( p0, gP, f );
    return mix( d0, d1, f );
}
// ---- the slice ------------------------------------------------------------
/**  The world without the flight tube: a plane cuts it, nothing has to be carved.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float fieldS( vec3 p )
{
    gDR = 1.0;
    return field3( p * gWorldK ) / gWorldK;
} // the world at 1/gWorldK, as in fieldD
/**  Surface normal of the world by a tetrahedron of differences.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 normalS( vec3 p )
{
    const vec2 e = vec2( 0.0015, -0.0015 );
    vec3       n = e.xyy * fieldS( p + e.xyy ) + e.yyx * fieldS( p + e.yyx ) + e.yxy * fieldS( p + e.yxy )
                   + e.xxx * fieldS( p + e.xxx );
    return normalize( n + vec3( 1e-7 ) ); // deep inside a body the field can be flat
}
/**  Matter lit, air dimmer: the cut through a body is the subject.
 *
 * @param d   Distance to the nearest surface (negative inside matter). (in)
 * @param px  Size of a pixel in the world. (in)
 *
 * @return
 *   The brightness factor.
 *
 * The edge one pixel wide (px: a pixel in the world) -- crisp, but not stair-stepped.  Air glows near matter (a halo
 * ~25 px wide): a world cut into thin splinters stays readable and does not fall dark.
 **/
float sliceShade( float d, float px )
{
    float halo = exp( -max( d, 0.0 ) / ( 25.0 * px ) );
    return mix( 0.8 + 0.45 * halo, 1.7, smoothstep( px, -px, d ) ); // a cut is lit flat-on: brighter than a surface
}
/**  How close the view comes per fold core: the finer it folds (its scale per round to the power of its rounds; the
 * inversion folds count as fine), the closer -- a Menger sponge (3^3) seen at a third of the plain lattice's view.
 *
 * @param kc  The fold core. (in)
 *
 * @return
 *   The zoom factor of the view.
 **/
float sliceZoom( int kc )
{
    if ( kc == 5 )
        return 0.35; // Menger sponge (27)
    if ( kc == 6 || kc == 11 || kc == 12 || kc == 15 )
        return 0.42; // Kleinian, pseudo-Kleinian, kaliset, Apollonian
    if ( kc == 17 || kc == 19 )
        return 0.48; // cross-Menger (14), mixed Sierpinski (10)
    if ( kc == 13 || kc == 14 || kc == 20 || kc == 7 || kc == 16 )
        return 0.58; // scale 2 KIFS (8), icosahedral (7), Mandelbulb
    if ( kc == 1 || kc == 2 || kc == 21 || kc == 9 )
        return 0.75; // tetra / octa KIFS (4-5), hyperbolic honeycomb
    if ( kc == 10 || kc == 18 )
        return 0.9; // amazing surface, Mandalay box (2-3)
    return 1.1;     // no core, plane folds, sphere-inversion box, polyhedral kaleidoscope
}
/**  The plane normal per gaze (the app pans between gazes, clock only).
 *
 * @param k     Gaze variant (taken modulo 7). (in)
 * @param time  The scene's clock. (in)
 *
 * @return
 *   The slice plane's normal (unit length).
 *
 * No gaze lies exactly in a lattice plane of the world: each is tilted by about a tenth of a radian off its axis or
 * diagonal.  Lying in one, the plane left a layer of the lattice everywhere at once -- every cut face of the frame gone
 * in one frame, the frame at half its light, every six seconds of the flight (ChainSlice3D on the lab bench with the
 * event piece, 04.12.2026: up to 17.9 times the neighbourhood).  Tilted, a layer's end runs across the frame as a
 * front.
 **/
vec3 sliceAxis( float k, float time )
{
    float i = mod( k, 7.0 );
    if ( i > 5.5 )
        return normalize( vec3( 1.0, 0.87, 1.14 ) ); // near the diagonal: three-fold symmetry
    if ( i > 4.5 )
        return normalize( vec3( sin( 0.013 * time ), cos( 0.013 * time ), 0.35 ) ); // slowly turning
    if ( i > 3.5 )
        return normalize( vec3( 0.12, 1.0, 0.86 ) );
    if ( i > 2.5 )
        return normalize( vec3( 1.0, 0.11, 0.16 ) ); // near the world's axis
    if ( i > 1.5 )
        return normalize( vec3( 1.0, 0.87, 0.13 ) );
    if ( i > 0.5 )
        return normalize( vec3( 0.3, 0.2, 1.0 ) );
    return normalize( vec3( 0.14, 0.09, 1.0 ) ); // nearly across the axis
}
/**  The slice plane's frame per gaze: its normal and two in-plane axes.
 *
 * @param cam   Camera knob. (in)
 * @param time  The scene's clock. (in)
 * @param N     Receives the plane's normal. (out)
 * @param X     Receives the plane's x axis. (out)
 * @param Y     Receives the plane's y axis. (out)
 **/
void sliceFrame( float cam, float time, out vec3 N, out vec3 X, out vec3 Y )
{
    float k0, k1, f;
    if ( camHost > 0.5 )
    {
        k0 = camGaze.x;
        k1 = camGaze.y;
        f = smoothstep( 0.0, 1.0, camGaze.z );
    }
    else
    {
        float g = floor( clamp( cam, 0.0, 0.999 ) * 7.0 ) + 0.004 * time;
        k0 = floor( g );
        k1 = k0 + 1.0;
        f = smoothstep( 0.75, 1.0, fract( g ) );
    }
    N = normalize( mix( sliceAxis( k0, time ), sliceAxis( k1, time ), f ) );
    vec3 x0 = normalize( cross( vec3( 0.31, 0.83, 0.47 ), N ) ), y0 = cross( N, x0 ); // never parallel to an axis above
    float a = 0.015 * time; // a slow turn in the plane (one turn in 7 min)
    X = cos( a ) * x0 + sin( a ) * y0;
    Y = cos( a ) * y0 - sin( a ) * x0;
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
    return runChain( uv );
}
/**  The palette's base hue: the knob, wandering with the music (integrated, jump-free), shifted by the mode.
 *
 * @return
 *   The base hue, in turns (unwrapped).
 **/
float chainHue0()
{
    return hueP * 0.159 + 0.06 * audioPhase + 0.004 * sceneTime + 0.3 * clamp( audioMode, 0.0, 1.0 );
}
/**  A glow colour for the rims and the fog: the surface's own colour (the photo's, at its own saturation) brought up
 * to full brightness, tinted by the base hue where the surface is grey.
 *
 * @param own  The surface's own colour, a little of which the glow keeps. (in)
 * @param dh   Offset from the base hue, in turns. (in)
 *
 * @return
 *   The glow colour (RGB).
 *
 * glowColour() ran an fbm hue field over the screen and cubed the photo's colour into neon; the first calm version
 * (17.10.2026) gave every rim one hue.
 **/
vec3 calmGlow( vec3 own, float dh )
{
    // The chroma over a brightness floor: brought up to full brightness, a dark patch's noise would be a strong hue.
    float mx = max( own.r, max( own.g, own.b ) );
    float s = ( mx - min( own.r, min( own.g, own.b ) ) ) / max( mx, 0.25 );
    vec3  o = mix( vec3( 1.0 ), own / max( mx, 1e-3 ), clamp( s * 2.0, 0.0, 1.0 ) );
    if ( ChainPhotoOnly )
        return o; // the surface's own colour only, grey where it is grey
    vec3 g = hsv2rgb( vec3( fract( chainHue0() + dh ), 0.5 + 0.2 * clamp( audioSwell, 0.0, 1.0 ), 1.0 ) );
    return mix( g, o, 0.5 + 0.4 * smoothstep( 0.06, 0.3, s ) );
}
/**  How much of the colour field the surfaces take (none with ChainPhotoOnly: the photos' own textures, 17.10.2026).
 *
 * @return
 *   The colour field's share, 0..0.9.
 **/
float chainPal()
{
    return ChainPhotoOnly ? 0.0 : 0.2 + 0.7 * clamp( paletteP, 0.0, 1.0 );
}
/**  A dark photo lifted (17.10.2026): with only the photo's own colours a dark photo left the whole world dark.
 *
 * @return
 *   The factor on the photo's colour, 1 and more (1 without ChainPhotoOnly).
 *
 * Its mean brightness (the last mip) is brought toward 0.32, at most 1.8 times.
 **/
float photoGain()
{
    return ChainPhotoOnly ? clamp( 0.32 / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ), 1.0, 1.8 ) : 1.0;
}
/**  One plane: the photo through the chain, plus a colour field that follows the chain's own coordinates (mirrorUV
 * keeps it seamless at the atan cuts).
 *
 * @param uv   The plane coordinate. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 * @param pal  Share of the colour field, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 chainPlane( vec2 uv, float lod, float pal )
{
    vec2 c = chain( uv );
    vec3 ph = imgLod( c, lod );
    vec2 m = mirrorUV( c );
    // The colours wander on their own (integrated music phase, jump-free), the
    // mode shifts the palette, the swell saturates it, the kick lights it.
    // Calm colours, as in the 2D lab (17.10.2026): one base hue and a soft swing of +-0.13 turns over the chain --
    // the hue ran through 0.9 + 0.6 turns per unit of the chain's coordinates plus a quarter turn with the photo's
    // luma, and every cell of a kaleidoscope on every face carried the whole rainbow.
    // (cosines: at the photo's edge they are level, so the colour has no edge there, mirrored or not)
    float h = chainHue0() + 0.13 * ( 0.6 * cos( 6.2831853 * m.x ) + 0.4 * cos( 6.2831853 * m.y ) ) + 0.03 * luma( ph );
    float sat = 0.38 + 0.22 * clamp( audioSwell, 0.0, 1.0 );
    vec3  fc = hsv2rgb( vec3( fract( h ), sat, 1.0 ) ) * ( 0.35 + 1.3 * luma( ph ) )
               * ( 1.0 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
    return mix( ph, fc, pal );
}
/**  The photo through the chain, projected on three planes (triplanar).
 *
 * @param q    The point on the surface. (in)
 * @param n    Its normal (weights the three planes). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 * @param pal  Share of the colour field, 0..1. (in)
 *
 * @return
 *   The surface colour (RGB).
 **/
vec3 photoChain3( vec3 q, vec3 n, float lod, float pal )
{
    vec3 w = pow( abs( n ), vec3( 4.0 ) );
    w /= ( w.x + w.y + w.z );
    return chainPlane( q.yz * 0.35 + 0.5, lod, pal ) * w.x + chainPlane( q.zx * 0.35 + 0.5, lod, pal ) * w.y
           + chainPlane( q.xy * 0.35 + 0.5, lod, pal ) * w.z;
}


/**  The solid chain texture: time as the third axis.
 *
 * @param uv     The plane coordinate. (in)
 * @param depth  Depth along the plane's normal (the chain's time offset). (in)
 * @param lod    Mip level of the photo (0 = full detail). (in)
 * @param pal    Share of the colour field, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 *
 * A 2D chain whose parameters run with time IS a volume (x, y, t).  One time axis alone is not isotropic (a face along
 * it cuts the volume in a line and smears it), so each of the three planes reads the chain with the coordinate ALONG
 * ITS NORMAL as its time, and the normal picks the plane that faces the surface: no streaks, and every depth shows its
 * own phase of the chain, like a carved block -- while the real time keeps the whole block changing.
 **/
vec3 chainSlice( vec2 uv, float depth, float lod, float pal )
{
    float tc = gTC, tr = gRot;
    gTC += 0.3 * depth;
    gRot += 0.15 * depth;
    vec3 c = chainPlane( uv, lod, pal );
    gTC = tc;
    gRot = tr;
    return c;
}
/**  The solid chain texture projected on three planes, each with its depth as the chain's time.
 *
 * @param q    The point on the surface. (in)
 * @param n    Its normal (weights the planes). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 * @param pal  Share of the colour field, 0..1. (in)
 *
 * @return
 *   The surface colour (RGB).
 **/
vec3 solidChain3( vec3 q, vec3 n, float lod, float pal )
{
    vec3 w = pow( abs( n ), vec3( 4.0 ) );
    w /= ( w.x + w.y + w.z );
    return chainSlice( q.yz * 0.35 + 0.5, q.x, lod, pal ) * w.x + chainSlice( q.zx * 0.35 + 0.5, q.y, lod, pal ) * w.y
           + chainSlice( q.xy * 0.35 + 0.5, q.z, lod, pal ) * w.z;
}
/**  The surface colour of the 3D lab: the photo through the chain, or the solid chain texture (solidP).
 *
 * @param q    The point on the surface. (in)
 * @param n    Its normal. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 * @param pal  Share of the colour field, 0..1. (in)
 *
 * @return
 *   The surface colour (RGB).
 **/
vec3 colour3( vec3 q, vec3 n, float lod, float pal )
{
    // One triplanar projection for both looks: the solid texture is the same
    // three planes with the depth along each normal as the chain's time (the
    // photo look has depth 0) -- three chain call sites instead of six.
    float sd = solidP >= 0.5 ? 1.0 : 0.0;
    // Planes with a small weight are skipped: the weights are shifted down so
    // they reach exactly zero (no seam), and most surface points then read one
    // or two planes instead of three (the chain has no derivatives, so the
    // branches are safe).
    vec3 w = max( pow( abs( n ), vec3( 4.0 ) ) - 0.03, 0.0 );
    w /= ( w.x + w.y + w.z );
    vec3 c = vec3( 0.0 );
    if ( w.x > 0.0 )
        c += chainSlice( q.yz * 0.35 + 0.5, q.x * sd, lod, pal ) * w.x;
    if ( w.y > 0.0 )
        c += chainSlice( q.zx * 0.35 + 0.5, q.y * sd, lod, pal ) * w.y;
    if ( w.z > 0.0 )
        c += chainSlice( q.xy * 0.35 + 0.5, q.z * sd, lod, pal ) * w.z;
    return c;
}


/**  Relief: the brightness of the colour chain as height -- the normal is tilted by its slope, sampled around the
 * folded surface point (no extra evaluation of the field -- each would inline it once more), so the light follows
 * the bumps.
 *
 * @param fq   The folded surface point. (in)
 * @param n    Its normal (picks the plane). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The relief height (luma of the colour chain).
 **/
float reliefH( vec3 fq, vec3 n, float lod )
{
    vec3 w = abs( n );
    vec2 uv = ( w.x > w.y && w.x > w.z ) ? fq.yz : ( w.y > w.z ? fq.zx : fq.xy );
    return luma( chainPlane( uv * 0.35 + 0.5, lod, 0.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    gT = ( 0.15 + 0.25 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 1.5 * audioAdvance;
    gRot = 0.02 * sceneTime + 0.2 * audioPhase;
    gSpread = clamp( audioSwell, 0.0, 1.0 ); // the swell (the spectral spread until 04.12.2026: a shape of the whole
                                             // frame on a fast value)
    gTC = ( 0.03 + 0.06 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 0.25 * audioAdvance;
    gMw = 0.012 * sceneTime + 0.15 * sceneAdvance; // colour-chain morph position (integrated)
    gCw = vec2( 0.5 ) + 0.15 * vec2( sin( 0.017 * sceneTime ), cos( 0.013 * sceneTime ) );
    gCt = vec2( 0.5 )
          + vec2( 0.22 * sin( 0.023 * sceneTime + 0.3 * sin( 0.011 * sceneTime ) ), 0.16 * cos( 0.019 * sceneTime ) );
    // The world at 1/2.0 of its size around the camera (17.10.2026): at full size the camera flew a hand's breadth
    // from walls and bodies as large as the view -- a few huge alike faces filled the picture.
    gWorldK = 2.0;
    gPathAmp = 1.0 / gWorldK; // the path winds round the world's axis as before
    gThin = 0.25;             // the matter thins toward the flight path
    vec3 ro;
    // The plane: its normal from the gaze, its depth the integrated flight along
    // the world's axis (the polar worlds stay in view), a little perspective so
    // the planes behind fan out.
    vec3 s_n, s_x, s_y;
    sliceFrame( camP, sceneTime, s_n, s_x, s_y );
    // hyperP: a cut through 4D -- the world is a function of time (its folds turn,
    // its classes breathe); with the plane nearly at rest and the world's time
    // running faster, the shapes grow, split and merge in place.
    float hyp = smoothstep( 0.3, 0.9, hyperP );
    vec3  sc0 = vec3( 0.0, 0.0, 0.25 * camFlight( gT ) * ( 1.0 - 0.85 * hyp ) );
    gT += hyp * 0.6 * sceneTime;
    gRot += hyp * 0.03 * sceneTime;
    // The view height follows the fold core (sliceZoom), gliding through a core fade.
    vec3  wcore = ( walkHost > 0.5 && walkAll() ) ? walkCore : vec3( coreP, coreP, 0.0 );
    float s_view = 3.0
                   * mix( sliceZoom( ordco( pickStage( wcore.x, 22 ) ) ),
                          sliceZoom( ordco( pickStage( wcore.y, 22 ) ) ), smoothstep( 0.0, 1.0, wcore.z ) );
    float s_dz = 0.4 * s_view;          // the planes' spacing goes with the view
    float s_px = s_view / resolution.y; // one pixel in the world
    gCam = sc0 - vec3( 0.0, 0.0, 6.0 ); // the Droste worlds centre on the plane
    vec3 rd = normalize( s_n + ( s_x * p.x + s_y * p.y ) * 0.25 );
    ro = sc0 + ( s_x * p.x + s_y * p.y ) * s_view - rd;
    vec3  s_l = normalize( s_x * 0.5 + s_y * 0.7 - s_n * 0.4 ); // the light from the viewer's side of the plane
    float t = 0.05;
    float d = 1.0;
    bool  hit = false;
    vec3  fp = vec3( 0.0 );
    float fdr = 1.0;
    float d_hit = 0.0;
    int   nl = 1 + int( clamp( layerP, 0.0, 1.0 ) * 7.99 ); // 1..8 planes, the last one always shown
    for ( int i = 0; i < 8; ++i )
    {
        t = 1.0 + s_dz * float( i );
        d = fieldS( ro + rd * t );
        if ( d < 0.0 || i >= nl - 1 )
        {
            hit = true;
            fp = gP;
            fdr = gDR;
            d_hit = d;
            break;
        }
    }
    vec3 lc = ChainPhotoOnly ? vec3( 1.0 ) : mix( vec3( 0.7, 0.85, 1.1 ), vec3( 1.15, 0.9, 0.7 ), mode ); // white: the
                                                                                                          // photo's own
                                                                                                          // colours
    // The fog takes the palette's hue (wandering with the music) rather than the photo's cast: a neighbour of the
    // surfaces' hue, not its complement (17.10.2026).
    vec3 fog_pal = hsv2rgb( vec3( fract( chainHue0() + 0.08 ), 0.4, 1.0 ) );
    // A little brighter and denser since the world is smaller (17.10.2026): the depth reads in layers fading into
    // the haze, and a sparse world's void is no longer black.
    vec3 fog_c = mix( calmGlow( imgK( vec2( 0.5 ) + 0.2 * p, 5.0 ), 0.04 ), fog_pal,
                      ChainPhotoOnly ? 0.0 : 0.8 * clamp( paletteP, 0.0, 1.0 ) )
                 * ( 0.08 + 0.1 * swell );
    vec3 col = fog_c;
    if ( hit )
    {
        vec3 q = ro + rd * t;
        vec3 n = normalS( q );
        // The photo is read in the folded space, which the folds stretch by fdr around the hit (the relief below
        // allows for it): its mip grows by log2(fdr) as well (since 04.12.2026 -- by the distance alone, a sharp
        // detailP rolled with a stretching fold read the photo many texels a pixel apart, and the surfaces sparkled
        // anew every frame: shimmer 1.06-1.09 in three runs of the lab bench, 1.4-1.6 in the same runs with other
        // rolled knobs).
        float lod = clamp( log2( t * gWorldK * 2.0 ) + log2( max( fdr, 1.0 ) )
                               + 1.5 * ( 1.0 - clamp( detailP, 0.0, 1.0 ) ),
                           0.0, 7.0 );
        vec3  n_geo = n; // texture on the geometric normal, light on the bumped one
        if ( !ChainPhotoOnly && reliefP > 0.3 )
        { // a knob: every pixel takes the same branch
            vec3  t1 = normalize( cross( n, abs( n.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) ),
                  t2 = cross( n, t1 );
            float e = 0.006 * max( t, 1.0 ), hl = lod + 1.5;
            // sampled in the folded space around fp (the fold stretches by fdr there)
            float ef = e * fdr, h0 = reliefH( fp, n, hl );
            vec3  g = t1 * ( reliefH( fp + t1 * ef, n, hl ) - h0 ) + t2 * ( reliefH( fp + t2 * ef, n, hl ) - h0 );
            n = normalize( n - g / e * 0.05 * smoothstep( 0.3, 1.0, reliefP ) );
        }
        vec3  tex = colour3( fp, n_geo, lod, chainPal() );
        float tm = luma( tex );
        // Brighter; with ChainPhotoOnly the photo's own colours, and a little more light since the glowing rims and the
        // colour field (which lifted dark photos) are gone: the 3D lab measured a third darker (17.10.2026).
        tex = max( ( tex - tm ) * ( ChainPhotoOnly ? 1.0 : 1.1 ) + tm, 0.0 ) * ( ChainPhotoOnly ? 1.9 : 1.5 )
              * photoGain();
        vec3  L = s_l;
        float diff = 0.5 + 0.5 * dot( n, L ); // wrapped: a cut shows normals of every direction
        float ao = 0.0;
        for ( int k = 1; k <= 2; ++k )
        {
            float h = 0.06 * float( k );
            ao += ( h - fieldS( q + n * h ) + d_hit ) / h;
        }
        ao = clamp( 1.0 - 0.4 * ao, 0.2, 1.0 ) * sliceShade( d_hit, s_px );
        float fres = pow( 1.0 - abs( dot( n, -rd ) ), 3.0 );
        // A lamp at the camera beside the key light, and broad light and shade drifting through the world (a slow
        // wave over its coordinates): near structures stand out against farther ones, and a wall of fine structure
        // is no longer one even tone (17.10.2026).
        float lamp = max( dot( n, -rd ), 0.0 ) / ( 1.0 + 0.15 * t * t );
        float drift = 0.8
                      + 0.4
                            * smoothstep( -0.6, 0.6,
                                          sin( 0.45 * q.x + 0.8 * sin( 0.21 * q.z ) )
                                              * sin( 0.38 * q.y + 0.17 * q.z + 1.3 ) );
        vec3  surf = tex * lc * ( 0.3 + 0.75 * diff + 0.45 * lamp ) * ao * drift;
        vec3  rim_c = calmGlow( tex, 0.05 * sin( fp.x + fp.y ) );
        vec3  rim = rim_c * fres * ( 0.7 + 1.5 * kick ) + surf * 0.4; // lab audit: the glow style was half as bright
        float st = ChainPhotoOnly ? 0.0 : clamp( styleP, 0.0, 1.0 );  // ChainPhotoOnly: no glowing rims
        vec3  sc = mix( surf + rim_c * fres * ( ChainPhotoOnly ? 0.0 : 0.15 + 0.6 * kick ),
                        rim * 1.3 + rim_c * 0.12 * ao, smoothstep( 0.5, 1.0, st ) );
        col = mix( fog_c, sc, exp( -t * ( 0.09 + 0.04 * swell ) ) );
        // isoP: the distance field's contour lines -- around every body its
        // height lines, like a map; every fourth stronger, all running slowly
        // outward (clock, never audio: the kick only brightens them).  Their
        // width is a pixel in the world (s_px), not fwidth: the cut loop
        // branches per pixel.  They fade with the distance from matter.
        float iso = ChainPhotoOnly ? 0.0 : smoothstep( 0.35, 0.75, isoP ); // ChainPhotoOnly: no contour lines
        if ( iso > 0.0 )
        {
            float iso_w = 0.05 * s_view;
            float iso_u = d_hit / iso_w - 0.12 * sceneTime;
            float iso_f = abs( fract( iso_u + 0.5 ) - 0.5 ) * iso_w;             // to the nearest line, in the world
            float iso_px = s_px * max( 1.0, resolution.y / 900.0 ); // a pixel at 900 lines: the same lines on a big
                                                                    // screen
            float iso_l = 1.0 - smoothstep( 0.4 * iso_px, 1.1 * iso_px, iso_f ); // thin: where the field is shallow
                                                                                 // they widen
            float iso_m = abs( mod( floor( iso_u + 0.5 ), 4.0 ) ) < 0.5 ? 1.0 : 0.3;
            float air = smoothstep( 0.0, 2.0 * s_px, d_hit );
            float fade = exp( -abs( d_hit ) / ( 0.9 * s_view ) ) * mix( 0.45, 1.0, air ); // on a cut face fainter
            col *= 1.0 - 0.3 * iso * air; // the air between the lines darker: the map reads
            col += iso * iso_l * iso_m * fade * rim_c * ( 0.9 + 0.8 * kick );
        }
    }
    col = mix( col, fog_c, clamp( geomHide, 0.0, 1.0 ) ); // the world fades in once its program is there
    // the voices on col itself: Engine/ChainPass/Final_ChainSlice3D.frag ends in a finish(col) of its own
    // (make_chainpass.py, write_3d), and a role applied only inside this call would not reach the app
    col = voiceRoles( col, screenP() );
    finish( chainAfterglow( col ) );
}
