#version 330 core
/*****************************************************************************\
 *                              HartungScratches.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HARTUNG SCRATCHES: Hans Hartung's late scratched paintings -- a field of luminous colour (from the photograph)
 *  covered by a dark layer into which sheaves of fine lines have been scratched, fanning out like grass or thrown
 *  straws, each scratch revealing the bright colour beneath; new sheaves are scratched while old ones slowly close
 *  over.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the scratching (integrated, jump-free)
 *    audioSpread     -> how wide the sheaves fan out
 *    audioKick       -> the revealed colour flares (light)
 *    audioMode       -> the top layer: blue-black in minor, brown-black in major
 *    audioRoughness  -> the scratches get wilder
 *    audioSwell      -> the colour beneath glows (slow)
 *
 *  Knobs: sheafP (sheaves), lineP (lines per sheaf), lengthP (scratch length), hueP.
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

uniform float sheafP;  ///< Sheaf knob: sheaves, 0..1.
uniform float lineP;   ///< Line knob: lines per sheaf, 0..1.
uniform float lengthP; ///< Length knob: scratch length, 0..1.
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.4 + 0.5;
    vec3  under = imgLod( uv, 3.0 );
    under = glowColour( under, p, hueP * 0.159 ) * ( 0.6 + 0.5 * luma( under ) ) * ( 0.8 + 0.5 * swell );
    vec3 top = mix( vec3( 0.02, 0.03, 0.07 ), vec3( 0.07, 0.04, 0.03 ), mode );
    top *= 0.8 + 0.4 * fbm3( p * 3.0 );
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    float scratch = 0.0;
    float S = 1.3 + 1.2 * clamp( sheafP, 0.0, 1.0 );
    vec2  g = p * S;
    vec2  gi = floor( g );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            float cyc = T * ( 0.5 + 0.5 * h ) + h * 4.0;
            float life = fract( cyc );
            float gen = floor( cyc );
            if ( hash21( id + gen * 3.1 ) > 0.7 )
                continue;
            // A sheaf: lines fanning from a root point.
            vec2  root = id + vec2( 0.2 + 0.6 * hash21( id + gen ), 0.1 + 0.3 * hash21( id + gen + 2.0 ) );
            float base_a = 1.5708 + ( hash21( id + gen + 5.0 ) - 0.5 ) * 1.2;
            float fan = 0.3 + 0.9 * clamp( audioSpread, 0.0, 1.0 );
            float n_l = 8.0 + 16.0 * clamp( lineP, 0.0, 1.0 );
            vec2  d = g - root;
            float r = length( d );
            float a = atan( d.y, d.x ) - base_a;
            float L = ( 0.5 + 0.7 * clamp( lengthP, 0.0, 1.0 ) ) * ( 0.6 + 0.4 * hash21( id + gen + 7.0 ) );
            float grow = smoothstep( 0.0, 0.2, life );
            // Nearest line in the fan (angles jittered per line).
            float la = ( a / fan + 0.5 ) * n_l;
            float li = floor( la );
            if ( li < 0.0 || li >= n_l )
                continue;
            float jit = ( hash21( vec2( li, h + gen ) ) - 0.5 ) * 0.8 * ( 0.5 + rough );
            float line_a = ( ( li + 0.5 + jit ) / n_l - 0.5 ) * fan;
            float llen = L * ( 0.5 + 0.5 * hash21( vec2( h + gen, li ) ) );
            float dist = abs( sin( a - line_a ) ) * r;
            float w = 0.004 * ( 1.0 - 0.7 * r / max( llen, 1e-3 ) );
            float on = smoothstep( w + 0.003, w, dist ) * step( r, llen * grow ) * step( 0.0, cos( a - line_a ) );
            float fade = smoothstep( 1.0, 0.75, life );
            scratch = max( scratch, on * fade );
        }
    vec3 col = mix( top, under * ( 1.0 + 0.7 * kick ), scratch );
    // x2.50 (17.10.2026): the screen showed 0.016 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    finish( col * 2.50 );
}
