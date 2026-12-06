#version 330 core
/*****************************************************************************\
 *                              TextureFlipDisc.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE FLIP DISC: a giant flip-disc display, the kind once used on buses and stations -- thousands of round
 *  discs, dark on one side and fluorescent on the other, show the photograph; as the picture drifts and a threshold
 *  sweeps through it, waves of discs flip over on their axles, glinting edge-on for a moment as they turn; the
 *  fluorescent faces glow softly in the dark housing.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the picture drifts and the flip waves travel (integrated)
 *    audioSpread     -> how soft the flip wave is (how many discs are mid-turn)
 *    audioKick       -> the faces flare (light)
 *    audioMode       -> face colour: cyan-green in minor, yellow-orange in major
 *    audioHigh       -> the turning discs glint (light)
 *    audioSwell      -> the threshold sways (more or less of the picture lit)
 *
 *  Knobs: discP (disc size), waveP (flip wave strength), colourP (photo colour on the faces), hueP.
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

uniform float discP;   ///< Disc knob: disc size, 0..1.
uniform float waveP;   ///< Wave knob.
uniform float colourP; ///< Colour knob: photo colour on the faces, 0..1.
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float S = 30.0 + 30.0 * ( 1.0 - clamp( discP, 0.0, 1.0 ) );
    vec2  g = p * S;
    vec2  cid = floor( g );
    vec2  l = fract( g ) - 0.5;
    vec2  cw = ( cid + 0.5 ) / S;
    float T = 0.02 * sceneTime + 0.15 * audioAdvance;
    vec2  uv = cw * 0.6 + 0.5 + vec2( T, 0.4 * T );
    float lum = luma( imgLod( uv, 2.0 ) ) - luma( imgLod( uv, 6.0 ) ) + 0.5; // local contrast: every photo shows
    // Threshold with travelling waves: discs flip progressively as it passes.
    float thr = 0.5 + 0.15 * ( swell - 0.5 )
                + ( 0.08 + 0.15 * clamp( waveP, 0.0, 1.0 ) )
                      * sin( dot( cw, vec2( 3.0, 1.5 ) ) - 1.5 * sceneTime - 8.0 * audioAdvance );
    float soft = 0.03 + 0.08 * clamp( audioSpread, 0.0, 1.0 );
    float th = 3.14159265 * smoothstep( -soft, soft, lum - thr ); // 0 dark face .. pi fluorescent face
    float c = cos( th );
    // The disc turns about its horizontal axle: its height shrinks by |cos|.
    float R = 0.42;
    vec2  e = vec2( l.x, l.y / max( abs( c ), 0.04 ) );
    float rr = length( e ) / R;
    float px = S / resolution.y * 2.5 / R;
    float disc = smoothstep( 1.0 + px, 1.0 - px, rr );
    vec3  face = mix( vec3( 0.2, 1.0, 0.6 ), vec3( 1.0, 0.85, 0.1 ), mode );
    face = mix( face, glowColour( imgLod( uv, 3.0 ), cw, hueP * 0.159 ), clamp( colourP, 0.0, 1.0 ) * 0.6 );
    vec3 dark = vec3( 0.04, 0.04, 0.045 );
    vec3 dc = c < 0.0 ? face * ( 0.75 + 0.35 * ( -c ) ) * ( 1.0 + 0.8 * kick ) : dark * ( 0.6 + 0.6 * c );
    // Edge-on glint while turning.
    float turning = 1.0 - abs( c );
    dc += vec3( 1.0 ) * pow( turning, 6.0 ) * ( 0.3 + 1.2 * hi ) * smoothstep( 0.9, 0.2, rr );
    // Housing, axle and a faint glow of lit neighbours.
    vec3 housing = vec3( 0.015, 0.015, 0.02 );
    housing += face * 0.04 * smoothstep( 0.0, 1.0, -c );
    float axle = smoothstep( 0.03, 0.0, abs( l.y ) ) * smoothstep( 0.5, 0.42, abs( l.x ) ) * ( 1.0 - disc );
    vec3  col = mix( housing, dc, disc );
    col += vec3( 0.1 ) * axle;
    finish( col );
}
