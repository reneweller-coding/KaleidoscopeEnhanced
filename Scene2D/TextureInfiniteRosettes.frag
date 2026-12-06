#version 330 core
/*****************************************************************************\
 *                              TextureInfiniteRosettes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE INFINITE ROSETTES: kaleidoscope rosettes nested without end -- a large rosette of the photograph
 *  (mirrored into 2n petals) fills the view, and at its centre another rosette opens, turned and with a different
 *  petal count, and inside that another, forever; we sink slowly into them while each rosette turns its own way,
 *  the borders between them glowing rings.
 *
 *  Endless, mirrorable; the outermost rosette continues beyond the frame.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the descent into the rosettes (integrated, jump-free)
 *    audioPhase      -> the rosettes turn (integrated)
 *    audioKick       -> the border rings flash (light)
 *    audioSwell      -> the rosettes' centres glow, and the photo window inside the petals wanders further (slow)
 *
 *  Knobs: petalP (base petal count), ratioP (size ratio between rosettes), zoomP (photo scale), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float petalP; ///< Petal knob: base petal count, 0..1.
uniform float ratioP; ///< Ratio knob: size ratio between rosettes, 0..1.
uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float r = max( length( p ), 1e-5 );
    float a = atan( p.y, p.x );
    float K = 2.5 + 2.0 * clamp( ratioP, 0.0, 1.0 ); // size ratio between rosettes
    float lk = log( K );
    float flow = 0.05 * sceneTime + 0.35 * audioAdvance;
    float u = log( r ) / lk + flow; // rosette level coordinate
    float lev = floor( u );         // identity of this rosette (space; moves with the flow)
    float f = fract( u );           // 0 inner edge .. 1 outer edge
    float h = hash11( lev * 0.731 + 3.0 );
    // (the petal count no longer leans with the mode: a floor() of it, every rosette whose count lay near a step
    // changed its petals in one frame when the mode moved -- the catalogue bench with the event piece, 04.12.2026)
    float n = 2.0 * floor( 3.0 + 3.0 * clamp( petalP + ( h - 0.5 ) * 0.6, 0.0, 1.0 ) );
    float rot = ( 0.05 * sceneTime + 0.4 * audioPhase ) * ( mod( lev, 2.0 ) < 0.5 ? 1.0 : -1.0 ) + h * 6.28;
    // Mirror fold into one petal.
    float sec = 6.2831853 / n;
    float fa = mod( a + rot, sec );
    fa = abs( fa - sec * 0.5 );
    vec2  lp = f * vec2( cos( fa ), sin( fa ) ); // local petal coords, radius 0..1
    float z = 0.35 + 0.35 * clamp( zoomP, 0.0, 1.0 );
    // (the window's reach on the swell: on the spectrum's spread the photo in every petal shifted from frame to frame)
    vec2 win = vec2( 0.5 )
               + ( 0.2 + 0.15 * swell )
                     * vec2( sin( 0.013 * sceneTime + h * 6.28 ), cos( 0.011 * sceneTime + h * 4.0 ) );
    vec2 uv = win + lp * z;
    // Mip footprint without the atan spike.
    float fw_a = length( fwidth( vec2( cos( a ), sin( a ) ) ) );
    float fw = max( fwidth( u ), fw_a ) * z * 1024.0;
    vec3  ph = imgLod( uv, clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) );
    float m = luma( imgLod( win, 7.0 ) );
    vec3  col = max( ( ph - m ) * 1.4 + m, 0.0 );
    // Each rosette has a soft glowing centre and darkens toward its rim.
    vec3 gc = glowColour( imgLod( win, 5.0 ), vec2( lev, 0.0 ), hueP * 0.159 + h * 0.2 );
    col *= 0.6 + 0.5 * smoothstep( 1.0, 0.3, f );
    col += gc * exp( -f * 6.0 ) * ( 0.2 + 0.6 * swell );
    // Border rings.
    float px = fwidth( u ) + 1e-4;
    float ring = exp( -min( f, 1.0 - f ) / ( px * 2.0 ) );
    col += mix( gc, vec3( 1.0 ), 0.4 ) * ring * ( 0.6 + 0.24 * kick ); // (0.3 + 1.0 until 04.12.2026)
    // The infinitely small centre.
    col = mix( col, gc * 0.5, smoothstep( 0.35, 0.8, px ) );
    finish( col );
}
