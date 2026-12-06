#version 330 core
/*****************************************************************************\
 *                              DoubleMirrorWave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOUBLE MIRROR WAVE: two wavy mirrors facing each other -- the photograph sits between them and is reflected back
 *  and forth into an endless corridor of copies, each copy bent by the waves in the glass, the reflections growing
 *  fainter and bluer with every bounce, the mirror seams glowing.
 *
 *  The waves in both mirrors roll slowly and out of step, so the whole corridor ripples.  Endless (the reflections
 *  continue past the frame) and mirrorable by construction.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the mirrors' angle drifts (integrated, jump-free)
 *    audioAdvance    -> the waves roll along the mirrors (integrated)
 *    audioSpread     -> wave amplitude
 *    audioRoughness  -> fine ripples on the glass
 *    audioMode       -> the tint of the far reflections: blue in minor, gold in major
 *    audioHigh       -> the seams glint (light)
 *
 *  Knobs: gapP (distance between the mirrors), waveP (wave length), fadeP
 *  (how fast reflections fade), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHigh;      ///< High band level, 0..1.

uniform float gapP;  ///< Gap knob: distance between the mirrors, 0..1.
uniform float waveP; ///< Wave knob.
uniform float fadeP; ///< Fade knob: how fast reflections fade, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float ang = 0.15 * sin( 0.02 * sceneTime ) + 0.2 * audioPhase * 0.2;
    p = rot2( ang ) * p;
    float gap = 0.18 + 0.2 * clamp( gapP, 0.0, 1.0 );
    float amp = 0.02 + 0.05 * clamp( audioSpread, 0.0, 1.0 );
    float wl = 4.0 + 8.0 * clamp( waveP, 0.0, 1.0 );
    float flow = 0.3 * sceneTime + 2.0 * audioAdvance;
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    // Unfold the reflections: walk the point back into the strip between the
    // mirrors, counting bounces; each mirror's surface is wavy.
    float y = p.y;
    float x = p.x;
    float bounces = 0.0;
    float seam_d = 9.0;
    for ( int i = 0; i < 8; ++i )
    {
        float top = gap + amp * sin( x * wl + flow ) + 0.006 * rough * sin( x * 60.0 + flow * 3.0 );
        float bot = -gap + amp * sin( x * wl * 1.3 - flow * 0.8 + 1.0 ) + 0.006 * rough * sin( x * 55.0 - flow * 2.7 );
        seam_d = min( seam_d, min( abs( y - top ), abs( y - bot ) ) );
        if ( y > top )
        {
            y = 2.0 * top - y;
            bounces += 1.0;
        }
        else if ( y < bot )
        {
            y = 2.0 * bot - y;
            bounces += 1.0;
        }
        else
            break;
    }
    vec2  uv = vec2( x * 0.5 + 0.5 + 0.01 * sceneTime, y * 0.5 / gap * 0.35 + 0.5 );
    vec3  col = imgLod( uv, 0.5 + bounces * 0.4 );
    float m = luma( imgLod( uv, 8.0 ) );
    col = ( col - m ) * 1.4 + m;
    col *= mix( vec3( 1.0 ), glowColour( imgLod( uv, 5.0 ), vec2( x, bounces * 0.3 ), hueP * 0.159 ) * 1.4, 0.4 );
    // Each bounce loses light and takes on the mirror's tint.
    vec3  tint = mix( vec3( 0.6, 0.8, 1.1 ), vec3( 1.1, 0.9, 0.6 ), clamp( audioMode, 0.0, 1.0 ) );
    float fade = 0.78 - 0.15 * clamp( fadeP, 0.0, 1.0 );
    col *= pow( fade, bounces ) * mix( vec3( 1.0 ), tint, min( bounces * 0.25, 1.0 ) );
    // The mirror seams glow faintly.
    col += tint * exp( -seam_d / ( 2.0 / resolution.y * 2.5 ) ) * ( 0.1 + 0.5 * hi );
    finish( col * 1.1 );
}
