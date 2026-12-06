#version 330 core
/*****************************************************************************\
 *                              SumiEnsoField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUMI ENSO FIELD: Zen ink circles drawn again and again -- bold enso brush circles appear across a field of rice
 *  paper, each drawn in one sweep as we watch (the stroke growing around, dry-brush streaks where the ink ran out,
 *  a heavy start and a flicking tail), then slowly fading while new ones are drawn elsewhere; the paper carries the
 *  photograph as a faint wash.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drawing (integrated, jump-free)
 *    audioSpread     -> the circles' size
 *    audioRoughness  -> dry-brush streaks
 *    audioKick       -> the wet ink gleams (light)
 *    audioMode       -> ink: blue-black in minor, sepia/cinnabar accents in major (blend)
 *    audioSwell      -> the photo wash on the paper (slow)
 *
 *  Knobs: densityP (circles), brushP (brush width), gapP (the open gap of the circle), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float brushP;   ///< Brush knob: brush width, 0..1.
uniform float gapP;     ///< Gap knob: the open gap of the circle, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  uv = p * 0.6 + 0.5;
    vec3  paper = vec3( 0.94, 0.91, 0.84 ) * ( 0.96 + 0.04 * fbm3( p * 30.0 ) );
    paper = mix( paper, paper * ( 0.7 + 0.5 * imgLod( uv, 3.0 ) ), 0.15 + 0.3 * swell );
    vec3  col = paper;
    float S = 1.2 + 1.2 * clamp( densityP, 0.0, 1.0 );
    vec2  g = p * S;
    vec2  gi = floor( g );
    float T = 0.08 * sceneTime + 0.5 * audioAdvance;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            float cyc = T * ( 0.5 + 0.3 * h ) + h * 5.0;
            float t = fract( cyc );
            float gen = floor( cyc );
            vec2  c = id + 0.5 + 0.2 * ( hash22( id + gen * 1.7 ) - 0.5 );
            float R = ( 0.25 + 0.12 * clamp( audioSpread, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * hash21( id + gen ) );
            vec2  d = g - c;
            float r = length( d );
            float a0 = hash21( id + gen * 3.1 ) * 6.2831853; // start angle
            // Angle along the stroke from its start (0..2pi), continuous around the circle.
            float a = mod( atan( d.y, d.x ) - a0 + 6.2831853, 6.2831853 );
            float span = 6.2831853 * ( 0.8 - 0.15 * clamp( gapP, 0.0, 1.0 ) );
            float drawn = smoothstep( 0.0, 0.35, t ) * span; // how far the stroke has come
            float s = a / span;                              // 0 start .. 1 end of the stroke
            // Width: heavy start, thinning to a flicking tail.
            float w = ( 0.03 + 0.05 * clamp( brushP, 0.0, 1.0 ) ) * ( 1.2 - 0.9 * s * s )
                      * ( 0.9 + 0.2 * sin( s * 9.0 + h * 5.0 ) );
            float band = abs( r - R * ( 1.0 + 0.06 * sin( s * 4.0 + h * 6.0 ) ) );
            float px = fwidth( g.x ) * 1.2;
            float ink = smoothstep( w + px, w - px, band ) * step( a, drawn ) * step( a, span );
            // Soft end of the drawn part (the brush still moving).
            ink *= smoothstep( drawn + 0.001, drawn - 0.05, a );
            // Dry brush: streaks along the stroke where the ink runs out.
            float streak = fbm3( vec2( a * 4.0, ( r - R ) / w * 4.0 ) + h * 10.0 );
            float dry = smoothstep( 0.3, 0.9, s ) * ( 0.3 + 0.7 * rough );
            ink *= 1.0 - dry * smoothstep( 0.45, 0.65, streak );
            // Fade out late in life.
            float fade = smoothstep( 1.0, 0.7, t );
            vec3  ink_c = mix( vec3( 0.04, 0.05, 0.09 ), vec3( 0.18, 0.1, 0.06 ), mode );
            if ( hash21( id + gen * 5.0 ) > 0.85 )
                ink_c = mix( ink_c, vec3( 0.75, 0.15, 0.08 ), mode ); // a cinnabar seal colour now and then
            ink_c = mix( ink_c, glowColour( imgLod( uv, 5.0 ), id, hueP * 0.159 ) * 0.3, 0.12 );
            // Wet sheen near the fresh end.
            ink_c += vec3( 0.5 ) * exp( -( drawn - a ) * 3.0 ) * step( a, drawn ) * 0.2 * kick;
            col = mix( col, ink_c, ink * fade );
            // Ink bleeding into the paper around the stroke.
            col = mix( col, ink_c, 0.12 * smoothstep( w * 2.5, w, band ) * step( a, drawn ) * fade * ( 1.0 - ink ) );
        }
    finish( col );
}
