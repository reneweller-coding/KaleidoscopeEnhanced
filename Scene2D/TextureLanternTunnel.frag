#version 330 core
/*****************************************************************************\
 *                              TextureLanternTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE LANTERN TUNNEL: flying through a tunnel whose wall is made of glowing paper lanterns -- ring after ring
 *  of lanterns hung close together line the bore, each lit from within, each showing a different piece of the
 *  photograph on its paper, their warm light filling the tunnel and reflecting on the ribs between them; far ahead
 *  the rings melt into a golden glow.
 *
 *  An endless polar field like the Tunnel, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the rings slowly turn (integrated)
 *    audioSpread     -> throat depth
 *    audioMode       -> the lantern colour: amber in minor, rose-gold in major (slow blend)
 *    audioRoughness  -> the lanterns sway on their cords
 *    audioBass       -> the flames glow (light)
 *    audioKick       -> a ripple of brightness runs along the rings (light)
 *
 *  Knobs: countP (lanterns per ring), photoP (how much the paper shows the photo),
 *  gapP (spacing), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioBass;      ///< Bass band level (60-150 Hz), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float countP; ///< Count knob: lanterns per ring, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float gapP;   ///< Gap knob: spacing, 0..1.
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
    vec2  p = screenP() * 3.0;
    float bass = clamp( audioBass, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float r = length( p );
    float a = atan( p.y, p.x ) + 0.015 * sceneTime + 0.25 * audioPhase;
    float throat = 0.5 * ( 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    float z = throat / max( r, 1e-3 );
    float u = z + 0.4 * sceneTime + 1.5 * audioAdvance;
    // Lantern grid on the wall: rings along u, lanterns around a.
    float n_a = 2.0 * floor( 5.0 + 5.0 * clamp( countP, 0.0, 1.0 ) ); // even, so the seam hides
    float ring_sp = 0.55 + 0.4 * clamp( gapP, 0.0, 1.0 );
    vec2  g = vec2( a / 6.2831853 * n_a, u / ring_sp );
    vec2  gi = floor( g );
    float off = 0.5 * mod( gi.y, 2.0 ); // staggered rings
    g.x -= off;
    gi.x = mod( floor( g.x ), n_a ); // counted round the tunnel: one lantern has one number
    vec2 gf = fract( g ) - 0.5;
    // Sway: each lantern swings slightly on its cord (stetig).
    gf.x += 0.08 * clamp( audioRoughness, 0.0, 1.0 ) * sin( sceneTime * 0.8 + hash21( gi ) * 6.28 );
    vec3 flame_c = mix( vec3( 1.0, 0.55, 0.15 ), vec3( 1.0, 0.45, 0.35 ), clamp( audioMode, 0.0, 1.0 ) );
    // Lantern body: rounded barrel.
    // Round lanterns (an ellipse bulging a little along the ring direction).
    float d = length( gf * vec2( 1.0, 1.15 ) ) - 0.36; // stays inside its cell (no clipped rims)
    float fwd = fwidth( g.y ) + fwidth( g.x ) * 0.0;
    float aa = max( fwd, 0.01 ) * 1.5;
    float cov = smoothstep( aa, -aa, d );
    // The paper shows a piece of the photo (the id selects which piece).
    vec2  puv = vec2( mod( gi.x, n_a ) * 0.173, gi.y * 0.311 ) + gf * 0.35;
    vec3  paper = imgLod( puv, clamp( log2( max( fwd * 1024.0 * 0.35, 1.0 ) ), 0.0, 8.0 ) );
    vec3  tint = mix( flame_c, glowColour( paper, vec2( cos( a ), sin( a ) ) + gi.y * 0.1, hueP * 0.159 ), 0.25 )
                 * vec3( 1.1, 0.88, 0.65 );
    vec3  lit = tint * mix( 1.0, 0.4 + 1.2 * luma( paper ), clamp( photoP, 0.0, 1.0 ) * 0.8 );
    float core = exp( -length( gf ) * 6.0 );
    // Paper ribs: horizontal lines on the lantern.
    float ribs = 0.8 + 0.2 * smoothstep( 0.3, 0.0, abs( fract( gf.y * 6.0 ) - 0.5 ) );
    float ripple = 1.0 + 0.8 * kick * exp( -pow( fract( u * 0.25 - sceneTime * 0.5 ) - 0.5, 2.0 ) * 30.0 );
    vec3  lan = lit * ( 0.45 + 1.8 * core ) * ( 0.75 + 0.6 * bass ) * ripple * ribs;
    // Between the lanterns: dark wooden ribs catching their warm light.
    // The glow between lanterns needs the nearest lantern of the neighbouring
    // rows too (they are staggered), or the rows' seams show as rings.
    float dn = d;
    for ( int k = -1; k <= 1; k += 2 )
    {
        float ry = floor( u / ring_sp ) + float( k );
        float offk = 0.5 * mod( ry, 2.0 );
        float gx = a / 6.2831853 * n_a - offk;
        vec2  f2 = vec2( fract( gx ) - 0.5, u / ring_sp - ry - 0.5 );
        dn = min( dn, length( f2 * vec2( 1.0, 1.15 ) ) - 0.36 );
    }
    vec3 rib = vec3( 0.03, 0.018, 0.012 ) + flame_c * 0.18 * exp( -max( dn, 0.0 ) * 6.0 ) * ( 0.7 + 0.6 * bass );
    vec3 col = mix( rib, lan, cov );
    // Depth: far rings blur into golden haze; the far end glows.
    float far = smoothstep( 2.0, 9.0, z );
    col = mix( col, flame_c * 0.75, far );
    col += flame_c * exp( -r * 2.0 ) * ( 0.3 + 0.6 * bass );
    col *= smoothstep( 0.0, 0.25, r ) * 0.5 + 0.5;
    finish( col );
}
