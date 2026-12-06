#version 330 core
/*****************************************************************************\
 *                              TextureFanFold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE FAN FOLD: the photograph printed on a huge sheet of paper folded like an accordion -- pleats run across
 *  the picture, each face tilted alternately toward and away from the light, the image squeezed on the faces that
 *  turn away; the pleats slowly fold tighter and open flat again in travelling waves, their direction turning, so
 *  the picture ripples in and out of legibility.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the fold waves travel (integrated, jump-free)
 *    audioPhase      -> the pleat direction turns (integrated)
 *    audioSpread     -> how deep the pleats fold
 *    audioKick       -> the ridge lines catch light (light)
 *    audioMode       -> light temperature: cool in minor, warm in major
 *    audioSwell      -> the shadow depth (slow)
 *
 *  Knobs: pleatP (pleat width), waveP (fold wave length), paperP (paper texture), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float pleatP; ///< Pleat knob: pleat width, 0..1.
uniform float waveP;  ///< Wave knob.
uniform float paperP; ///< Paper knob: paper texture, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float dir_a = 0.4 * sin( 0.013 * sceneTime ) + 0.25 * audioPhase;
    vec2  d = vec2( cos( dir_a ), sin( dir_a ) );
    vec2  t = vec2( -d.y, d.x );
    float u = dot( p, d ), v = dot( p, t );
    float W = 0.03 + 0.05 * clamp( pleatP, 0.0, 1.0 ); // pleat width (flat)
    float T = 0.2 * sceneTime + 1.5 * audioAdvance;
    // Fold angle: travelling waves of folding and opening.
    float wl = 1.0 + 2.0 * clamp( waveP, 0.0, 1.0 );
    float fold = ( 0.35 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) )
                 * ( 0.5 + 0.5 * sin( u * 6.2831853 / wl - T + 0.8 * sin( v * 2.0 + 0.3 * T ) ) );
    float ang = fold * 1.3; // up to ~75 degrees
    // Projected pleat widths: faces facing us (a) and turned away (b).
    float ca = cos( ang );
    float pw = 2.0 * W * ca; // one pleat pair on screen
    float k = floor( u / pw );
    float f = ( u - k * pw ) / pw; // 0..1 over the pair
    float face = step( 0.5, f );   // 0 = face A, 1 = face B
    // The paper coordinate (unfolded): the photo lies on the flat sheet.
    float flat_u = k * 2.0 * W + ( f < 0.5 ? f * 2.0 * W : W + ( f - 0.5 ) * 2.0 * W );
    vec2  uv = ( d * flat_u + t * v ) * 0.6 + 0.5 + vec2( 0.003, 0.002 ) * sceneTime;
    vec3  ph = imgK( uv, 0.8 );
    // Lighting: face A tilted toward the light, face B away.
    vec3  lc = mix( vec3( 0.85, 0.92, 1.1 ), vec3( 1.1, 0.95, 0.8 ), mode );
    float lit = face < 0.5 ? 0.75 + 0.35 * sin( ang ) : 0.75 - ( 0.45 + 0.3 * swell ) * sin( ang );
    vec3  col = ph * lit * lc;
    // Paper grain.
    col *= 1.0 - 0.06 * clamp( paperP, 0.0, 1.0 ) * valueNoise2( vec2( flat_u, v ) * 300.0 );
    // Ridges (the fold lines) catch light; valleys shade.
    float px = fwidth( f ) * 1.5 + 1e-4;
    float ridge = exp( -min( f, 1.0 - f ) / px );
    float valley = exp( -abs( f - 0.5 ) / px );
    vec3  gc = glowColour( imgK( uv, 5.0 ), p, hueP * 0.159 );
    col += mix( gc, vec3( 1.0 ), 0.5 ) * ridge * sin( ang ) * ( 0.2 + 0.8 * kick );
    col *= 1.0 - 0.5 * valley * sin( ang );
    finish( col );
}
