#version 330 core
/*****************************************************************************\
 *                              KlineBlackStrokes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KLINE BLACK STROKES: Franz Kline's huge black brushstrokes on white, in motion -- massive beams of black paint
 *  slash across the canvas, crossing in girders and arches, their edges dry and ragged where the broad brush
 *  dragged, white paint cut back over them in places; the strokes slowly sweep, rotate and re-form, the photograph
 *  showing faintly as the ground's warm off-white and grey.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the strokes sweep (integrated, jump-free)
 *    audioSpread     -> stroke width
 *    audioRoughness  -> the dry-brush edges
 *    audioKick       -> the wet black gleams (light)
 *    audioMode       -> black on white in minor, deep blue-black on cream in major
 *    audioSwell      -> the photo in the ground (slow)
 *
 *  Knobs: strokeP (stroke count), curveP (arching), photoP, hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float strokeP; ///< Stroke knob: stroke count, 0..1.
uniform float curveP;  ///< Curve knob: arching, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5;
    vec3  ground = mix( vec3( 0.93, 0.92, 0.9 ), vec3( 0.95, 0.9, 0.8 ), mode );
    ground = mix( ground, ground * ( 0.8 + 0.3 * imgLod( uv, 3.0 ) ),
                  0.2 + 0.4 * swell * clamp( photoP + 0.3, 0.0, 1.3 ) );
    vec3  ink = mix( vec3( 0.03, 0.03, 0.035 ), vec3( 0.03, 0.04, 0.09 ), mode );
    vec3  col = ground;
    float T = 0.03 * sceneTime + 0.2 * audioAdvance;
    float n_s = 3.0 + 4.0 * clamp( strokeP, 0.0, 1.0 );
    float W = 0.05 + 0.06 * clamp( audioSpread, 0.0, 1.0 );
    float cover = 0.0;
    for ( int k = 0; k < 7; ++k )
    {
        float fk = float( k );
        float on = smoothstep( fk - 0.5, fk + 0.5, n_s - 0.5 );
        if ( on <= 0.0 )
            break;
        float h = hash11( fk * 2.3 + 1.0 );
        // A stroke: a line through a wandering point at a slowly turning angle, slightly arched.
        float ang = h * 3.14159 + 0.3 * sin( T * ( 0.8 + 0.4 * h ) + fk );
        vec2  dir = vec2( cos( ang ), sin( ang ) );
        vec2  nrm = vec2( -dir.y, dir.x );
        vec2  c = 0.6 * vec2( sin( T * ( 0.5 + 0.3 * h ) + fk * 2.1 ), cos( T * ( 0.4 + 0.3 * h ) + fk * 1.3 ) );
        vec2  d = p - c;
        float along = dot( d, dir );
        float arch = ( 0.3 * clamp( curveP, 0.0, 1.0 ) ) * along * along * ( h - 0.5 );
        float across = dot( d, nrm ) - arch;
        float w = W * ( 0.7 + 0.6 * hash11( fk * 5.0 ) );
        // Dry-brush edge: streaks along the stroke at its borders.
        float streak = valueNoise2( vec2( along * 20.0, across / w * 3.0 ) + fk * 11.0 );
        float edge = w * ( 1.0 - ( 0.15 + 0.35 * rough ) * smoothstep( 0.4, 0.8, streak ) );
        float len = 0.8 + 0.6 * h;
        float ends = smoothstep( len, len - 0.1, abs( along ) );
        float s = smoothstep( edge + 0.003, edge - 0.003, abs( across ) ) * ends;
        // Where the brush ran dry at the stroke's end: broken.
        s *= 1.0
             - smoothstep( len - 0.3, len, abs( along ) )
                   * smoothstep( 0.3, 0.7, valueNoise2( vec2( along * 30.0, across * 80.0 ) ) );
        cover = max( cover, s * on );
    }
    col = mix( col, ink, cover );
    // Wet gleam on the black.
    col += vec3( 1.0 ) * cover * pow( max( 0.0, valueNoise2( p * 8.0 + vec2( 0.1 * sceneTime, 0.0 ) ) ), 6.0 )
           * ( 0.05 + 0.3 * kick );
    // White cut back over the black in places.
    float cut = smoothstep( 0.72, 0.78, fbm3( p * 2.0 + vec2( 0.0, T ) ) ) * cover;
    col = mix( col, ground * 0.95, cut * 0.8 );
    col = mix( col, col * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.2, 0.04 );
    finish( col );
}
