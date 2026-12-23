#version 330 core
/*****************************************************************************\
 *                              LouisVeilPours.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LOUIS VEIL POURS: after Morris Louis's "Veils" -- translucent sheets of thinned acrylic poured over one another,
 *  each a flowing curtain of colour with soft, tide-marked edges, the layers glazing into deeper colours where they
 *  overlap; the pours keep coming, each veil flowing across and slowly fading as newer ones cover it.
 *
 *  The colours come from the photograph; the raw canvas shows where no paint reached.  Endless, mirrorable (the
 *  veils flow in several directions, no gravity edge).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the pours flow (integrated, jump-free)
 *    audioHarmAdvance -> the veils' clock steps on with every chord change
 *    audioSpread     -> veil width
 *    audioRoughness  -> the tide lines get more ragged
 *    audioMode       -> the palette warms in major
 *    audioSwell      -> saturation (slow)
 *
 *  Knobs: layersP (how many veils), glazeP (transparency), canvasP (raw canvas), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float layersP; ///< Layers knob: how many veils, 0..1.
uniform float glazeP;  ///< Glaze knob: transparency, 0..1.
uniform float canvasP; ///< Canvas knob: raw canvas, 0..1.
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.03 * sceneTime + 0.3 * audioAdvance + 0.05 * audioHarmAdvance;
    vec3  canvas = vec3( 0.9, 0.87, 0.8 ) * ( 0.95 + 0.05 * valueNoise2( p * 300.0 ) );
    vec3  col = canvas;
    int   n_v = 4 + int( clamp( layersP, 0.0, 1.0 ) * 3.99 );
    float glaze = 0.5 + 0.4 * clamp( glazeP, 0.0, 1.0 );
    for ( int k = 0; k < 8; ++k )
    {
        if ( k >= n_v )
            break;
        float fk = float( k );
        float life = fract( T + fk / float( n_v ) );
        float gen = floor( T + fk / float( n_v ) );
        float id = gen * 7.0 + fk;
        // A veil: a fan of many narrow bands of one colour, flowing out from
        // a source line and spreading, striated along the flow.
        float ang = hash11( id * 1.7 ) * 6.2831853;
        vec2  dir = vec2( cos( ang ), sin( ang ) );
        vec2  nrm = vec2( -dir.y, dir.x );
        vec2  src = ( hash22( vec2( id, 3.0 ) ) - 0.5 ) * 1.4 - dir * 0.6;
        vec2  d = p - src;
        float along = dot( d, dir );
        float across = dot( d, nrm ) / ( 0.35 + 0.35 * max( along, 0.0 ) ); // the fan spreads
        float width = 0.5 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
        float in_fan = smoothstep( width, width * 0.55, abs( across + 0.15 * fbm3( vec2( along * 2.0, id ) ) ) );
        // Striations: thin streams of thicker pigment inside the veil.
        float stri = 0.65
                     + 0.35
                           * fbm3(
                               vec2( across * 9.0 + id,
                                     along * 0.6 + rough * 2.0 * valueNoise2( vec2( along * 8.0, across * 8.0 ) ) ) );
        float reach = life * 3.2 + 0.2;
        float front = smoothstep( reach, reach - 0.25 - 0.1 * valueNoise2( vec2( across * 6.0, id ) ), along )
                      * smoothstep( -0.4, 0.1, along + 0.2 * fbm3( vec2( across * 3.0, id + 9.0 ) ) );
        float a = in_fan * front * smoothstep( 0.0, 0.05, life ) * smoothstep( 1.0, 0.6, life );
        float tide = smoothstep( width * 0.85, width, abs( across ) ) * in_fan;
        vec3  ph = imgLod( vec2( id * 0.137, id * 0.091 ) + 0.5, 5.0 );
        // The photo's hue where the photo has one, the knob's where it is grey -- mixed as colours over a band of
        // the saturation.  Chosen by `satOf( ph ) > 0.2` the colour flipped in one frame when a photo's cross-fade
        // carried the sample across the threshold (the calm bench, 03.12.2026; TextureSpillBloom had the same).
        float ho = 0.14 * fk + 0.05 * clamp( audioMode, 0.0, 1.0 );
        vec2  sv = vec2( 0.5 + 0.35 * swell, 1.0 );
        vec3  dye = mix( hsv2rgb( vec3( fract( hueP * 0.159 + ho ), sv ) ),
                         hsv2rgb( vec3( fract( hueOf( ph ) + ho ), sv ) ), smoothstep( 0.12, 0.28, satOf( ph ) ) );
        dye = mix( vec3( 1.0 ), dye, stri ) * ( 1.0 - 0.2 * tide );
        col = mix( col, col * mix( vec3( 1.0 ), dye, glaze + 0.25 ), a );
    }
    col = mix( col, canvas, 0.12 * clamp( canvasP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
