#version 330 core
/*****************************************************************************\
 *                              EpoxyWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EPOXY WAVES: resin-art ocean -- the classic poured-epoxy seascape seen from above: bands of deep blue, teal and
 *  turquoise resin with white lacy "foam" cells along the wave fronts, the waves slowly washing in over a sandy
 *  shore made of the photograph, retreating and washing in again, the lacing reforming each time.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the waves wash in and out (integrated, jump-free)
 *    audioSpread     -> how far the waves reach
 *    audioKick       -> the foam brightens (light)
 *    audioMode       -> the sea: deep blue in minor, tropical turquoise in major
 *    audioRoughness  -> the lacing gets finer
 *    audioSwell      -> the glossy sheen (slow)
 *
 *  Knobs: bandP (wave bands), laceP (lacing density), shoreP (photo shore), hueP.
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

uniform float bandP;  ///< Band knob, 0..1.
uniform float laceP;  ///< Lace knob: lacing density, 0..1.
uniform float shoreP; ///< Shore knob: photo shore, 0..1.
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
    // The shore line runs diagonally, wavy; the sea on one side (repeating so the plane is endless).
    float s = dot( p, normalize( vec2( 0.8, 0.6 ) ) ) + 0.12 * fbm3( p * 2.0 );
    float T = 0.3 * sceneTime + 1.0 * audioAdvance; // 0.3 (17.10.2026): at 0.15 the resin stood still
    float wash = ( 0.12 + 0.12 * clamp( audioSpread, 0.0, 1.0 ) ) * sin( T );
    float x = mod( s + wash + 1.0, 2.0 ) - 1.0; // -1..1, the shore at 0
    vec2  uv = p * 0.5 + 0.5;
    vec3  sand = mix( vec3( 0.9, 0.82, 0.65 ), imgLod( uv, 1.5 ) * 1.1, clamp( shoreP, 0.0, 1.0 ) * 0.7 );
    vec3  deep = mix( vec3( 0.02, 0.1, 0.35 ), vec3( 0.0, 0.25, 0.4 ), mode );
    vec3  mid = mix( vec3( 0.05, 0.35, 0.6 ), vec3( 0.0, 0.55, 0.6 ), mode );
    vec3  shal = mix( vec3( 0.3, 0.7, 0.8 ), vec3( 0.4, 0.9, 0.85 ), mode );
    vec3  col;
    if ( x > 0.0 )
        col = sand;
    else
    {
        float dz = -x; // depth into the sea
        float nb = 2.0 + 3.0 * clamp( bandP, 0.0, 1.0 );
        float band = dz * nb + 0.2 * fbm3( p * 3.0 + T * 0.2 );
        col = mix( shal, mid, smoothstep( 0.2, 0.6, band ) );
        col = mix( col, deep, smoothstep( 0.8, 1.6, band ) );
        // Cells (lacing) at each band edge: resin cells as a Voronoi lace.
        vec2  lq = p * ( 35.0 + 30.0 * rough );
        vec2  li = floor( lq ), lf = fract( lq );
        float f1 = 9.0, f2 = 9.0;
        for ( int y = -1; y <= 1; ++y )
            for ( int xx = -1; xx <= 1; ++xx )
            {
                vec2  o = vec2( xx, y );
                vec2  c = o + 0.1 + 0.8 * hash22( li + o );
                float d = length( lf - c );
                if ( d < f1 )
                {
                    f2 = f1;
                    f1 = d;
                }
                else if ( d < f2 )
                    f2 = d;
            }
        float lace_line = smoothstep( 0.14, 0.04, f2 - f1 );
        float front = exp( -pow( ( fract( band ) - 0.1 ) * 5.0, 2.0 ) ) * step( band, 2.0 );
        float foam_edge = exp( -dz * 14.0 ); // the surf line at the shore
        float lace = lace_line * clamp( front * ( 0.4 + 0.6 * clamp( laceP, 0.0, 1.0 ) ) + foam_edge, 0.0, 1.0 );
        col = mix( col, vec3( 0.95, 0.97, 1.0 ) * ( 1.0 + 0.4 * kick ), lace );
        col = mix( col, vec3( 0.95, 0.97, 1.0 ), foam_edge * 0.6 );
    }
    // Wet sand darkens just above the waterline.
    col *= 1.0 - 0.3 * smoothstep( 0.15, 0.0, x ) * step( 0.0, x );
    // Glossy resin sheen.
    col += vec3( 1.0 ) * pow( max( 0.0, fbm3( p * 1.2 + 7.0 ) - 0.4 ), 3.0 ) * ( 0.2 + 0.5 * swell );
    col = mix( col, col * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.2, 0.05 );
    finish( col );
}
