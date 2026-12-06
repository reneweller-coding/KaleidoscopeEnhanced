#version 330 core
/*****************************************************************************\
 *                              TextureDustMotes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE DUST MOTES: a quiet sunbeam in a dim old room -- a broad slanting shaft of light crosses the view, and
 *  in it thousands of dust motes drift and swirl lazily in the air currents, sparkling when they catch the light
 *  and vanishing when they leave the beam; behind, the photograph hangs in the dim room, dimly lit by the scattered
 *  light.
 *
 *  The beam slowly shifts as the sun moves.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the motes drift (integrated, jump-free)
 *    audioSpread     -> the beam widens
 *    audioHigh       -> the motes sparkle (light)
 *    audioKick       -> the beam brightens (light)
 *    audioMode       -> the light: cool morning in minor, golden afternoon in major
 *    audioSwell      -> the room's dim light (slow)
 *
 *  Knobs: moteP (mote density), beamP (beam angle), swirlP (air currents), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float moteP;  ///< Mote knob: mote density, 0..1.
uniform float beamP;  ///< Beam knob: beam angle, 0..1.
uniform float swirlP; ///< Swirl knob, 0..1.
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  lc = mix( vec3( 0.8, 0.88, 1.0 ), vec3( 1.15, 0.9, 0.6 ), mode );
    // The beam: a slanting band (repeating every 2.2 units so the plane is endless).
    float ang = -0.9 + 0.5 * clamp( beamP, 0.0, 1.0 ) + 0.08 * sin( 0.01 * sceneTime );
    vec2  bd = vec2( cos( ang ), sin( ang ) );
    float across = dot( p, vec2( -bd.y, bd.x ) ) + 0.1 * sin( 0.013 * sceneTime );
    across = mod( across + 1.1, 2.2 ) - 1.1;
    float bw = 0.15 + 0.15 * clamp( audioSpread, 0.0, 1.0 );
    float beam = smoothstep( bw, bw * 0.4, abs( across ) );
    beam *= 0.8 + 0.2 * valueNoise2( vec2( dot( p, bd ) * 3.0, across * 20.0 ) ); // soft window-frame striations
    // The room behind.
    vec2 uv = p * 0.5 + 0.5;
    vec3 room = imgLod( uv, 1.5 ) * ( 0.06 + 0.15 * swell );
    vec3 col = room + lc * beam * ( 0.12 + 0.15 * kick );
    // Motes: several layers of round specks drifting in swirling air.
    float T = 0.05 * sceneTime + 0.35 * audioAdvance;
    float sw = 0.02 + 0.06 * clamp( swirlP, 0.0, 1.0 );
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L );
        float S = 30.0 + 25.0 * fl;
        vec2  air = sw * vec2( sin( p.y * 3.0 + T * 2.0 + fl ), cos( p.x * 2.5 - T * 1.6 + fl ) );
        vec2  g = ( p + air ) * S + vec2( T * 2.0, -T * 1.2 ) * ( 1.0 + 0.3 * fl ) + fl * 9.0;
        vec2  gi = floor( g ), gf = fract( g );
        vec2  c = 0.2 + 0.6 * hash22( gi + fl );
        float on = step( hash21( gi + 3.0 + fl ), 0.15 + 0.4 * clamp( moteP, 0.0, 1.0 ) );
        float d = length( gf - c );
        float tw = 0.5 + 0.5 * sin( sceneTime * ( 1.0 + 2.0 * hash21( gi ) ) + hash21( gi + 1.0 ) * 30.0 );
        float spark = pow( tw, 6.0 ) * hi;
        float I = ( 0.5 + 0.5 * tw + 2.0 * spark ) / ( 1.0 + fl * 0.4 );
        col += lc * on * beam * ( smoothstep( 0.22, 0.05, d ) * 1.1 + exp( -d * 6.0 ) * 0.15 ) * I;
    }
    col = mix( col, col * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.3, 0.06 );
    finish( col );
}
