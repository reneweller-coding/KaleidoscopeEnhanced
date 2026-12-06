#version 330 core
/*****************************************************************************\
 *                              NoirSmokeBacklight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOIR SMOKE BACKLIGHT: a lamp behind drifting smoke -- the smoke stands black against the light, its thin edges
 *  burn silver, and where it opens the light breaks through in shafts that sweep across the frame as the smoke
 *  moves.
 *
 *  The smoke is made of the photograph's own masses, carried along and curled, so every photo gives another smoke.
 *  The lamp wanders slowly, now inside the frame, now just outside it.  Endless and mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the smoke drifts (integrated, jump-free)
 *    audioPhase      -> the lamp wanders (integrated)
 *    audioSpread     -> the shafts reach farther
 *    audioRoughness  -> the smoke's thin edges burn brighter (light)
 *    audioMode       -> the light's temperature: cold in minor, warm in major (slow blend)
 *    audioHarmChange -> the lamp swells (slow envelope)
 *    audioBass       -> the lamp's strength (light)
 *
 *  Knobs: densP (smoke density), shaftP (how much the shafts scatter), photoP (how
 *  much the photo shapes the smoke), sizeP (smoke scale), hueP (the light's tint).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;     ///< Spectral spread, 0..1.
uniform float audioRoughness;  ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;       ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.
uniform float audioBass;       ///< Bass band level, 0..1.

uniform float densP;  ///< Density knob, 0..1.
uniform float shaftP; ///< Shaft knob: how much the shafts scatter, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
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

/**  The smoke's density at a point: drifting, curled noise mixed with the photo's broad masses.
 *
 * @param p  The point (screen coordinates). (in)
 *
 * @return
 *   Density 0..1 (0 clear air, 1 opaque smoke).
 *
 * Until 02.12.2026 the roughness scaled the whole field ("tighter curls"): the roughness follows the music within
 * ~0.14 s, and the smoke zoomed about the frame's centre with it (the jump screening of that night).
 **/
float smokeAt( vec2 p )
{
    vec2  q = p * ( 2.0 + 1.6 * clamp( sizeP, 0.0, 1.0 ) )
              + vec2( 0.04 * sceneTime + 0.25 * audioAdvance, -0.021 * sceneTime );
    vec2  w = vec2( fbm3( q + 4.1 ), fbm3( q.yx + 1.3 ) ) - 0.5;
    float photo = luma( imgLod( p * 0.3 + 0.5 + 0.12 * w, 5.0 ) );
    float d = mix( fbm3( q + 1.6 * w ), photo, 0.5 * clamp( photoP, 0.0, 1.0 ) )
              + 0.35 * ( fbm3( q * 2.7 + 2.0 * w ) - 0.5 );
    return smoothstep( 0.34 - 0.14 * clamp( densP, 0.0, 1.0 ), 0.50, d );
}
/**  The lamp's own light at an offset from it: a compact core, a short halo and the wide glow of the lit haze (the
 * app render was black a frame away from the lamp without it: mean 3..6 of 255).
 *
 * @param d  The offset from the lamp. (in)
 *
 * @return
 *   The light's strength there.
 **/
float lampLight( vec2 d )
{
    float r = length( d );
    return 0.012 / ( dot( d, d ) + 0.004 ) + 0.9 * exp( -r * 3.2 ) + 0.45 * exp( -r * 1.1 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    // The lamp: wanders on a slow Lissajous path, sometimes just outside the frame.
    float wt = 0.012 * sceneTime + 0.08 * audioPhase;
    vec2  lamp = vec2( 0.75 * sin( wt * 1.3 + 0.4 ), 0.42 * sin( wt * 1.7 + 2.1 ) );
    float here = smokeAt( p );
    float swell = 1.0 + 0.5 * clamp( audioHarmChange, 0.0, 1.0 );
    // Shafts (screen-space light scattering): the light that comes through the gaps, gathered along the way to
    // the lamp with a falloff -- where the smoke opens, a shaft; where it closes, its shadow.
    vec2  to_l = lamp - p;
    float reach = 0.6 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float rays = 0.0, fall = 1.0;
    for ( int i = 1; i <= 16; ++i )
    {
        vec2 x = p + to_l * ( float( i ) / 16.0 ) * reach;
        vec2 dx = lamp - x;
        rays += fall * lampLight( dx ) * ( 1.0 - smokeAt( x ) );
        fall *= 0.92;
    }
    rays *= swell / 16.0;
    float dist2 = dot( to_l, to_l );
    float g0 = swell * lampLight( to_l );
    vec3  cold = vec3( 0.72, 0.82, 1.0 ), warm = vec3( 1.0, 0.82, 0.58 );
    vec3  light_c = mix( mix( cold, warm, clamp( audioMode, 0.0, 1.0 ) ), hsv2rgb( vec3( hueP, 0.4, 1.0 ) ), 0.12 );
    float direct = g0 * ( 1.0 - here );                                    // the lamp seen through a gap here
    float rim = here * ( 1.0 - here ) * 4.0 * g0 * ( 0.55 + 0.4 * rough ); // the smoke's thin edge burns
    // A faint backdrop of lit air everywhere: the smoke reads as a silhouette across the whole frame, not only near
    // the lamp.
    float back = 0.10 * ( 1.0 - here );
    vec3 col = light_c
               * ( 0.6 * direct + rays * ( 1.6 + 2.4 * clamp( shaftP, 0.0, 1.0 ) ) * ( 1.0 - 0.8 * here ) + rim + back )
               * ( 0.7 + 0.6 * bass );
    finish( col );
}
