#version 330 core
/*****************************************************************************\
 *                              TextureMurmurationShape.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE MURMURATION SHAPE: a starling murmuration at dusk -- tens of thousands of birds swirl as one living
 *  cloud against the evening sky, the flock thickening and thinning in waves that ripple through it, folding,
 *  splitting and rejoining; the flock's shape is drawn from the photograph's dark forms, which it keeps morphing
 *  toward; each bird is a tiny dark fleck.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flock wheels and ripples (integrated, jump-free)
 *    audioSpread     -> the flock spreads out
 *    audioKick       -> a wave of density ripples through (light: darker)
 *    audioMode       -> the sky: blue dusk in minor, orange sunset in major
 *    audioRoughness  -> the flock frays at its edges
 *    audioSwell      -> the sky glow (slow)
 *
 *  Knobs: birdP (bird density), waveP (ripple strength), shapeP (how much the photo shapes the flock), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float birdP;  ///< Bird knob: bird density, 0..1.
uniform float waveP;  ///< Wave knob.
uniform float shapeP; ///< Shape knob: how much the photo shapes the flock, 0..1.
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
    float kick = clamp( audioBassSlow, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    // Sky gradient.
    vec3  top = mix( vec3( 0.15, 0.25, 0.5 ), vec3( 0.35, 0.3, 0.55 ), mode );
    vec3  low = mix( vec3( 0.6, 0.65, 0.8 ), vec3( 1.0, 0.6, 0.35 ), mode );
    float sy = 0.5 + 0.5 * sin( p.y * 1.3 - 0.4 );
    vec3  col = mix( low, top, sy ) * ( 0.7 + 0.5 * swell );
    col = mix( col, col * glowColour( imgLod( p * 0.3 + 0.5, 6.0 ), p, hueP * 0.159 ) * 1.3, 0.1 );
    float T = 0.08 * sceneTime + 0.5 * audioAdvance;
    // Flock density: a warped blob field shaped by the photo's dark forms.
    vec2 w = p + 0.25 * vec2( sin( T + p.y * 1.5 ), cos( T * 0.8 + p.x * 1.3 ) );
    w += 0.15 * vec2( fbm3( p * 1.5 + T ), fbm3( p * 1.5 - T + 4.0 ) );
    vec2  uv = w * 0.5 + 0.5 + vec2( 0.02 * sin( T * 0.3 ), 0.0 );
    float shape_d = 1.0 - luma( imgLod( uv, 4.5 ) );
    float blob = fbm( w * 1.2 + vec2( T * 0.5, 0.0 ) );
    float spread = 0.2 * clamp( audioSpread, 0.0, 1.0 );
    // The photo shapes the flock by local contrast (every photo gives some shape).
    shape_d = 0.5 + ( shape_d - ( 1.0 - luma( imgLod( uv, 7.0 ) ) ) ) * 2.0;
    float field = mix( blob, shape_d, 0.5 * clamp( shapeP, 0.0, 1.0 ) )
                  + 0.1 * rough * ( valueNoise2( p * 10.0 + T ) - 0.5 );
    float dens = smoothstep( 0.42 + spread, 0.72, field )
                 * smoothstep( 0.9, 0.6, length( w * vec2( 0.6, 1.0 ) ) - 0.3 );
    // Ripples of density travelling through the flock.
    float rip = sin( dot( w, vec2( 6.0, 3.0 ) ) - T * 8.0 ) * ( 0.15 + 0.35 * clamp( waveP, 0.0, 1.0 ) );
    dens = clamp( dens * ( 1.0 + rip ) + kick * 0.2 * dens, 0.0, 1.0 );
    // Birds: tiny dark flecks, their density controlling how many show.
    float fleck = 0.0;
    for ( int L = 0; L < 2; ++L )
    {
        float fl = float( L );
        vec2  g = p * ( 160.0 + 90.0 * fl ) + fl * 7.0 + vec2( T * 30.0, T * 10.0 ) * ( 1.0 + 0.2 * fl );
        vec2  gi = floor( g );
        vec2  c = 0.25 + 0.5 * hash22( gi + fl );
        float d = length( fract( g ) - c );
        float on = step( hash21( gi + 3.0 + fl ), dens * ( 0.4 + 0.6 * clamp( birdP, 0.0, 1.0 ) ) );
        fleck = max( fleck, on * smoothstep( 0.35, 0.1, d ) );
    }
    // Where the flock is dense the flecks merge into a dark mass.
    float mass = smoothstep( 0.5, 1.0, dens ) * 0.6;
    col *= 1.0 - max( fleck * 0.85, mass );
    finish( col );
}
