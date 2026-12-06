#version 330 core
/*****************************************************************************\
 *                              TextureWaterSurfaceLookUp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE WATER SURFACE LOOK UP: lying on the bottom of a pool and looking straight up -- the whole sky (the
 *  photograph) is squeezed into a bright circle overhead, Snell's window, its rim fringed with rainbow colours; the
 *  waves on the surface ripple and bend the picture inside it, and outside the window the surface turns into a dark
 *  mirror reflecting the depths; dancing light nets and shafts hang in the water.
 *
 *  The circle is centred on the screen; the water continues beyond the frame; mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the waves travel (integrated, jump-free)
 *    audioSpread     -> wave height
 *    audioBass       -> the light nets brighten (light)
 *    audioMode       -> the water: deep blue in minor, green-turquoise in major
 *    audioRoughness  -> small ripples
 *    audioSwell      -> the window widens a little (slow)
 *
 *  Knobs: windowP (window size), waveP (wave scale), rimP (rainbow rim), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float windowP; ///< Window knob: window size, 0..1.
uniform float waveP;   ///< Wave knob.
uniform float rimP;    ///< Rim knob: rainbow rim, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.3 * sceneTime + 2.0 * audioAdvance;
    // Wave normal from two travelling noise fields.
    float ws = 1.5 + 2.5 * clamp( waveP, 0.0, 1.0 );
    vec2  q = p * ws;
    float e = 0.01;
    float h0 = fbm3( q + vec2( T * 0.3, T * 0.2 ) ) + 0.5 * fbm3( q * 2.3 - vec2( T * 0.4, -T * 0.25 ) )
               + rough * 0.2 * valueNoise2( q * 9.0 + T );
    float hx = fbm3( q + vec2( e, 0.0 ) + vec2( T * 0.3, T * 0.2 ) )
               + 0.5 * fbm3( ( q + vec2( e, 0.0 ) ) * 2.3 - vec2( T * 0.4, -T * 0.25 ) )
               + rough * 0.2 * valueNoise2( ( q + vec2( e, 0.0 ) ) * 9.0 + T );
    float hy = fbm3( q + vec2( 0.0, e ) + vec2( T * 0.3, T * 0.2 ) )
               + 0.5 * fbm3( ( q + vec2( 0.0, e ) ) * 2.3 - vec2( T * 0.4, -T * 0.25 ) )
               + rough * 0.2 * valueNoise2( ( q + vec2( 0.0, e ) ) * 9.0 + T );
    vec2  slope = vec2( hx - h0, hy - h0 ) / e * ( 0.03 + 0.05 * clamp( audioSpread, 0.0, 1.0 ) );
    // View angle from vertical: the screen radius maps to the angle.
    float W = ( 0.3 + 0.15 * clamp( windowP, 0.0, 1.0 ) ) * ( 1.0 + 0.1 * swell ); // window radius on screen
    vec2  pv = p + slope * 0.5;
    float r = length( pv );
    float th = r / W * 0.848; // 0.848 rad = the critical angle (48.6 deg)
    vec3  col;
    vec3  water = mix( vec3( 0.02, 0.08, 0.2 ), vec3( 0.03, 0.2, 0.2 ), mode );
    if ( th < 0.848 )
    {
        // Inside the window: refract to the air; the sky angle spans 0..90 deg.
        float ta = asin( clamp( 1.333 * sin( th ), 0.0, 1.0 ) );
        float rr = tan( min( ta, 1.45 ) ) * 0.18;
        vec2  dir = r > 1e-5 ? pv / r : vec2( 0.0 );
        vec2  uv = dir * rr + 0.5 + vec2( 0.003, 0.002 ) * sceneTime;
        float lod = clamp( log2( 1.0 + rr * 8.0 ), 0.0, 4.0 ); // the horizon squeezes: blur it
        vec3  sky = imgLod( uv, 0.5 + lod );
        // Rainbow rim: the red and blue windows differ slightly.
        float edge = smoothstep( 0.75, 0.848, th );
        vec3  rim = hsv2rgb( vec3( fract( th * 6.0 + hueP * 0.159 ), 0.8, 1.0 ) );
        col = sky * ( 1.0 - 0.6 * edge ) + rim * edge * 0.25 * clamp( rimP + 0.2, 0.0, 1.2 );
        col = mix( col, col * mix( vec3( 0.8, 0.95, 1.1 ), vec3( 0.9, 1.05, 1.0 ), mode ), 0.4 );
    }
    else
    {
        // Total internal reflection: the surface mirrors the depths.
        float d = th - 0.848;
        vec2  uv_r = p * 0.3 + 0.5 + slope * 2.0;
        vec3  deep = imgLod( uv_r, 4.0 ) * 0.12;
        col = water * ( 0.6 + 0.4 * exp( -d * 2.0 ) ) + deep * water * 3.0;
        col += vec3( 0.4, 0.6, 0.7 ) * exp( -d * 30.0 ) * 0.3; // bright just outside the rim
    }
    // Light nets (caustics) dancing in the water between us and the surface.
    float cz = fbm3( q * 1.7 + vec2( T * 0.5, 0.0 ) );
    float net = pow( 1.0 - abs( cz * 2.0 - 1.0 ), 6.0 );
    col += mix( vec3( 0.5, 0.8, 1.0 ), vec3( 0.6, 1.0, 0.8 ), mode ) * net * ( 0.05 + 0.2 * bass );
    finish( col );
}
