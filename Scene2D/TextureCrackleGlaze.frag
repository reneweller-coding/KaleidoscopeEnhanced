#version 330 core
/*****************************************************************************\
 *                              TextureCrackleGlaze.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CRACKLE GLAZE: a glazed ceramic surface with the photograph fired into it -- a thick glossy glaze covers
 *  the picture, crazed by a web of fine cracks at two scales, and molten gold slowly seeps into the cracks like
 *  kintsugi, running along them, filling some and leaving others dark, then fading as new veins fill; the glaze
 *  pools deeper in the photo's hollows and catches a gliding light.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the gold runs along the cracks (integrated)
 *    audioSpread     -> how many cracks carry gold
 *    audioKick       -> the gold flares (light)
 *    audioMode       -> the glaze: celadon in minor, warm ivory in major
 *    audioRoughness  -> the fine crazing
 *    audioSwell      -> the glaze depth (slow)
 *
 *  Knobs: crackP (crack scale), goldP (gold brightness), glazeP (glaze tint), hueP.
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

uniform float crackP; ///< Crack knob: crack scale, 0..1.
uniform float goldP;  ///< Gold knob: gold brightness, 0..1.
uniform float glazeP; ///< Glaze knob: glaze tint, 0..1.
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

/**  Voronoi crack distance (F2 - F1) and the cell id.
 *
 * @param x    The point. (in)
 * @param cid  Receives the cell. (out)
 *
 * @return
 *   The crack distance (x) and the cell id (y).
 **/
vec2 crackle( vec2 x, out vec2 cid )
{
    vec2  i = floor( x ), f = fract( x );
    float f1 = 9.0, f2 = 9.0;
    cid = i;
    for ( int y = -1; y <= 1; ++y )
        for ( int xx = -1; xx <= 1; ++xx )
        {
            vec2  o = vec2( xx, y );
            vec2  c = o + 0.1 + 0.8 * hash22( i + o );
            float d = length( f - c );
            if ( d < f1 )
            {
                f2 = f1;
                f1 = d;
                cid = i + o;
            }
            else if ( d < f2 )
                f2 = d;
        }
    return vec2( f2 - f1, f1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.6 + 0.5 + vec2( 0.002, 0.001 ) * sceneTime;
    vec3  ph = imgLod( uv, 0.8 );
    float cs = 4.0 + 5.0 * clamp( crackP, 0.0, 1.0 );
    vec2  w = p * cs + 0.3 * vec2( fbm3( p * 2.0 ), fbm3( p * 2.0 + 4.0 ) );
    vec2  id1, id2;
    vec2  c1 = crackle( w, id1 );
    vec2  c2 = crackle( w * 3.1 + 7.0, id2 );
    float px = fwidth( w.x ) + 1e-4;
    float crack1 = smoothstep( px * 2.0, 0.0, c1.x );
    float crack2 = smoothstep( px * 4.0, 0.0, c2.x ) * ( 0.3 + 0.7 * rough );
    // Gold: runs along the big cracks; which cracks and how far is a slow field.
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    float run_field = fbm3( p * 1.2 + vec2( T, -0.5 * T ) );
    float carry = smoothstep( 0.6 - 0.25 * clamp( audioSpread, 0.0, 1.0 ), 0.75, run_field );
    float gold = crack1 * carry;
    float gold_wide = smoothstep( px * 5.0, 0.0, c1.x ) * carry;
    // The glaze over the photo: tinted, glossy, deeper in the hollows.
    vec3  glaze_c = mix( vec3( 0.75, 0.9, 0.82 ), vec3( 1.0, 0.95, 0.85 ), mode );
    float hollow = 1.0 - luma( imgLod( uv, 4.0 ) );
    vec3  col = mix( ph, ph * glaze_c, 0.4 + 0.4 * clamp( glazeP, 0.0, 1.0 ) );
    col = mix( col, glaze_c * luma( col ) * 1.2, ( 0.15 + 0.25 * swell ) * hollow );
    // Each crackle cell tilts a little: slightly different gloss.
    col *= 0.93 + 0.1 * hash21( id1 );
    // Dark cracks (dirt), gold cracks.
    col *= 1.0 - 0.6 * crack1 * ( 1.0 - carry ) - 0.35 * crack2;
    vec3 gold_c = vec3( 1.0, 0.78, 0.35 );
    gold_c = mix( gold_c, gold_c * glowColour( imgLod( uv, 5.0 ), p, hueP * 0.159 ) * 1.3, 0.15 );
    float gl = ( 0.8 + 0.8 * clamp( goldP, 0.0, 1.0 ) ) * ( 1.0 + 1.2 * kick );
    col = mix( col, gold_c * gl, gold );
    col += gold_c * gold_wide * 0.15 * gl;
    // Gloss highlight gliding over the glaze.
    vec2  hd = vec2( 0.6 * sin( 0.03 * sceneTime ), 0.3 * cos( 0.023 * sceneTime ) );
    float hl = exp( -dot( p - hd, p - hd ) * 5.0 ) * ( 0.6 + 0.4 * hash21( id1 ) );
    col += vec3( 1.0 ) * hl * 0.18;
    finish( col );
}
