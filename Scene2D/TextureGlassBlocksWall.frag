#version 330 core
/*****************************************************************************\
 *                              TextureGlassBlocksWall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GLASS BLOCKS WALL: a wall of pressed glass blocks with the photograph moving slowly behind it -- each
 *  block bends the view in its own pattern (ribbed, rippled, pillowed or with concentric waves), so the picture
 *  breaks into a grid of distorted fragments, sharp in some blocks and swimming in others; the blocks' edges gleam,
 *  the mortar joints are pale, and a highlight wanders across the glass.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the scene behind glides past (integrated, jump-free)
 *    audioSpread     -> refraction strength
 *    audioKick       -> the block edges gleam (light)
 *    audioMode       -> glass tint: blue-green in minor, amber in major
 *    audioRoughness  -> the ripples get finer
 *    audioSwell      -> the light behind brightens (slow)
 *
 *  Knobs: blockP (block size), mortarP (joint width), patternP (pattern mix), hueP.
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

uniform float blockP;   ///< Block knob: block size, 0..1.
uniform float mortarP;  ///< Mortar knob: joint width, 0..1.
uniform float patternP; ///< Pattern knob: pattern mix, 0..1.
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
    float bs = 0.18 + 0.15 * clamp( blockP, 0.0, 1.0 );
    vec2  g = p / bs;
    vec2  bi = floor( g );
    vec2  l = fract( g ) - 0.5; // -0.5..0.5 in the block
    float h = hash21( bi );
    // Pattern of this block (four kinds), blended by the knob so it can change smoothly.
    float kind = floor( fract( h + clamp( patternP, 0.0, 1.0 ) * 0.999 ) * 4.0 );
    float freq = 6.0 + 6.0 * rough;
    vec2  off;
    if ( kind < 0.5 )
        off = vec2( sin( l.x * freq * 3.14 ), 0.0 ) * 0.08; // ribbed
    else if ( kind < 1.5 )
        off = vec2( sin( l.y * freq * 3.0 + l.x * 4.0 ), sin( l.x * freq * 3.0 ) ) * 0.05; // rippled
    else if ( kind < 2.5 )
        off = -l * 0.6 * ( 1.0 - 4.0 * dot( l, l ) ); // pillow (magnifying)
    else
    {
        float rr = length( l );
        off = l / max( rr, 1e-3 ) * sin( rr * freq * 8.0 ) * 0.04;
    } // concentric
    off *= 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    vec2 uv = p * 0.5 + 0.5 + vec2( 0.01, 0.004 ) * sceneTime + vec2( 0.06, 0.0 ) * audioAdvance + off * bs;
    vec3 behind = imgLod( uv, 0.8 + 1.5 * step( 0.5, kind ) * ( 1.0 - step( 2.5, kind ) ) ) * ( 0.8 + 0.4 * swell );
    vec3 tint = mix( vec3( 0.8, 0.95, 0.95 ), vec3( 1.05, 0.9, 0.7 ), mode );
    vec3 col = behind * tint;
    // Block edge: the glass thickens and gleams near the border.
    float ed = 0.5 - max( abs( l.x ), abs( l.y ) ); // distance to the block border
    float px = fwidth( g.x ) * 1.2;
    col *= 0.7 + 0.3 * smoothstep( 0.0, 0.08, ed );
    vec3 gc = glowColour( imgLod( uv, 5.0 ), bi * 0.1, hueP * 0.159 );
    col += mix( gc, vec3( 1.0 ), 0.6 ) * exp( -( ed - 0.02 ) * ( ed - 0.02 ) / 0.0003 ) * ( 0.15 + 0.5 * kick );
    // Mortar joints.
    float mw = 0.015 + 0.03 * clamp( mortarP, 0.0, 1.0 );
    float mortar = smoothstep( mw + px, mw - px, ed );
    col = mix( col, vec3( 0.72, 0.7, 0.66 ) * ( 0.8 + 0.2 * valueNoise2( g * 40.0 ) ), mortar );
    // A highlight wandering over the glass.
    vec2 hc = vec2( 0.6 * sin( 0.04 * sceneTime ), 0.3 * cos( 0.03 * sceneTime ) );
    col += vec3( 1.0 ) * exp( -dot( p - hc, p - hc ) * 8.0 ) * 0.12 * ( 1.0 - mortar );
    finish( col );
}
