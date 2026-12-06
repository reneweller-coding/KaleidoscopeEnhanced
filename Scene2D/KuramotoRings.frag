#version 330 core
/*****************************************************************************\
 *                              KuramotoRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KURAMOTO RINGS: a field of thousands of blinking lights that keep falling into step -- each light is an
 *  oscillator; at first they flicker at random, then neighbours pull each other into rhythm and spiral waves of
 *  flashes sweep across the field, turning around wandering centres like the waves in a chemical clock; then the
 *  order dissolves into flicker again, and re-forms elsewhere.
 *
 *  Each light takes its colour from the photograph beneath.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the waves travel (integrated, jump-free)
 *    audioSpread     -> how strongly the field synchronises
 *    audioKick       -> the flashes flare (light)
 *    audioMode       -> colour: cool in minor, warm in major
 *    audioHigh       -> the flicker sparkles (light)
 *    audioSwell      -> the glow between the lights (slow)
 *
 *  Knobs: dotP (light spacing), armsP (spiral arms), photoP (photo colours), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float dotP;   ///< Dot knob: light spacing, 0..1.
uniform float armsP;  ///< Arms knob: spiral arms, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}

/**  Phase of the Kuramoto field at a point: travelling spiral waves from four centres.
 *
 * @param x     The point. (in)
 * @param T     The scene's time. (in)
 * @param arms  Arms of the spirals. (in)
 *
 * @return
 *   The phase (radians).
 **/
float phaseAt( vec2 x, float T, float arms )
{
    float ph = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        vec2  c = 0.6
                  * vec2( sin( 0.017 * sceneTime * ( 1.0 + 0.3 * fi ) + fi * 2.1 ),
                          0.4 * cos( 0.013 * sceneTime * ( 1.0 + 0.2 * fi ) + fi * 1.4 ) );
        vec2  d = x - c;
        float charge = mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0;
        ph += charge * arms * atan( d.y, d.x ) + 9.0 * length( d ) * exp( -length( d ) * 0.5 );
    }
    return ph - T;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 2.0 * sceneTime + 10.0 * audioAdvance;
    float arms = floor( 1.0 + 2.0 * clamp( armsP, 0.0, 1.0 ) ); // integer: the atan cut vanishes under cos
    // Synchrony comes and goes, in slowly moving regions.
    float sync = smoothstep( 0.35, 0.65,
                             0.5 + 0.5 * sin( 0.05 * sceneTime + 3.0 * fbm3( p * 0.8 ) ) * 0.8
                                 + 0.3 * ( clamp( audioSpread, 0.0, 1.0 ) - 0.5 ) );
    float S = 28.0 + 30.0 * ( 1.0 - clamp( dotP, 0.0, 1.0 ) );
    vec2  g = p * S;
    vec2  gi = floor( g );
    vec3  col = vec3( 0.0 );
    vec2  uv0 = p * 0.6 + 0.5;
    vec3  base = glowColour( imgLod( uv0, 5.0 ), p, hueP * 0.159 );
    base = mix( base, base * mix( vec3( 0.7, 0.9, 1.2 ), vec3( 1.2, 0.9, 0.7 ), mode ), 0.5 );
    col += base * ( 0.02 + 0.06 * swell ) * sync;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            vec2  c = id + 0.2 + 0.6 * hash22( id );
            vec2  cw = c / S;
            float own = hash21( id + 3.0 ) * 6.2831853 + T * ( 0.9 + 0.2 * hash21( id + 4.0 ) ); // its own free rhythm
            float wave = phaseAt( cw, T, arms );
            // Blend phases on the circle (no wrap jump): mix the unit vectors.
            vec2  u = mix( vec2( cos( own ), sin( own ) ), vec2( cos( wave ), sin( wave ) ), sync );
            float ph = atan( u.y, u.x );
            float flash = pow( max( 0.0, cos( ph ) ), 6.0 );
            float d = length( g - c );
            vec3  pc = mix( base, glowColour( imgLod( cw * 0.6 + 0.5, 3.0 ), cw, hueP * 0.159 ),
                            clamp( photoP, 0.0, 1.0 ) * 0.7 );
            float I = 0.06 + flash * ( 1.1 + 1.2 * kick ) + ( 1.0 - sync ) * hi * 0.4 * flash;
            col += pc * ( smoothstep( 0.3, 0.08, d ) * 1.2 + exp( -d * 3.5 ) * 0.25 ) * I;
        }
    // x2.50 (17.10.2026): the screen showed 0.017 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    finish( col * 2.50 );
}
