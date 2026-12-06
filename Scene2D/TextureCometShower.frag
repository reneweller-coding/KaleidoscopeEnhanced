#version 330 core
/*****************************************************************************\
 *                              TextureCometShower.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE COMET SHOWER: a shower of comets across a starry night -- bright heads streak diagonally over the sky
 *  trailing long curved tails that fan out and fade, some tails split into a straight blue ion tail and a curved
 *  golden dust tail; the sky behind is the photograph turned into a deep night with faint stars, and the heads take
 *  their colours from it.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the comets fly (integrated, jump-free)
 *    audioSpread     -> tail length
 *    audioKick       -> the heads flare (light)
 *    audioMode       -> palette: icy blue in minor, golden in major
 *    audioHigh       -> the stars twinkle (light)
 *    audioSwell      -> the sky's glow (slow)
 *
 *  Knobs: densityP (comets), angleP (flight direction), skyP (photo in the sky), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float angleP;   ///< Angle knob: flight direction, 0..1.
uniform float skyP;     ///< Sky knob: photo in the sky, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
    vec2  uv = p * 0.5 + 0.5 + vec2( 0.002, 0.0 ) * sceneTime;
    vec3  sky = imgLod( uv, 3.0 );
    sky = mix( vec3( 0.01, 0.015, 0.04 ), sky * vec3( 0.12, 0.14, 0.25 ), 0.3 + 0.5 * clamp( skyP, 0.0, 1.0 ) )
          * ( 0.7 + 0.6 * swell );
    vec3 col = sky;
    // Stars: round, twinkling.
    vec2  sg = p * 70.0;
    vec2  si = floor( sg );
    float st = smoothstep( 0.25, 0.0, length( fract( sg ) - 0.25 - 0.5 * hash22( si ) ) )
               * step( 0.94, hash21( si + 1.0 ) );
    col += vec3( 0.8, 0.85, 1.0 ) * st
           * ( 0.3 + 0.4 * sin( sceneTime * ( 1.0 + hash21( si ) ) + hash21( si + 2.0 ) * 30.0 ) * hi + 0.2 );
    // Comets: lanes along the flight direction.
    float ang = -0.5 - 0.6 * clamp( angleP, 0.0, 1.0 );
    vec2  dir = vec2( cos( ang ), sin( ang ) );
    vec2  nrm = vec2( -dir.y, dir.x );
    float along = dot( p, dir ), across = dot( p, nrm );
    float lane_w = 0.12 - 0.06 * clamp( densityP, 0.0, 1.0 );
    float li = floor( across / lane_w );
    float tail_l = 0.3 + 0.5 * clamp( audioSpread, 0.0, 1.0 );
    float fly = 0.4 * sceneTime + 2.5 * audioAdvance;
    vec3  ice = vec3( 0.6, 0.85, 1.0 ), gold = vec3( 1.0, 0.8, 0.4 );
    for ( int k = -1; k <= 1; ++k )
    {
        float lane = li + float( k );
        float h = hash11( lane * 0.37 + 4.0 );
        if ( h > 0.6 )
            continue;
        float spd = 0.6 + 0.6 * hash11( lane * 1.3 );
        float period = 3.5;
        float hx = mod( fly * spd + h * 10.0, period ) - period * 0.5; // head position along the lane
        float c0 = ( lane + 0.5 + 0.3 * ( hash11( lane * 2.1 ) - 0.5 ) ) * lane_w;
        float da = along - hx * 1.4; // behind the head: da < 0
        float dc = across - c0;
        // Dust tail curves away from the lane; ion tail straight.
        float behind = max( -da, 0.0 );
        float curve_off = 0.15 * behind * behind * ( h - 0.3 );
        float spread = 0.004 + 0.06 * behind / tail_l;
        float dust = exp( -pow( ( dc - curve_off ) / spread, 2.0 ) ) * exp( -behind / tail_l ) * step( da, 0.0 );
        float ion = exp( -pow( dc / ( 0.002 + 0.01 * behind ), 2.0 ) ) * exp( -behind / ( tail_l * 1.5 ) )
                    * step( da, 0.0 );
        float head = exp( -( da * da + dc * dc ) / 0.00008 );
        float fade = smoothstep( period * 0.5, period * 0.35, abs( hx ) ); // appear and vanish smoothly at the lane
                                                                           // ends
        vec3 hc = glowColour( imgLod( vec2( h, fract( h * 7.0 ) ), 4.0 ), vec2( lane, 0.0 ), hueP * 0.159 );
        vec3 dust_c = mix( mix( ice, gold, mode ), hc, 0.3 );
        col += ( dust_c * dust * 0.8 + ice * ion * 0.6 + vec3( 1.0 ) * head * ( 1.5 + 2.5 * kick ) ) * fade;
    }
    finish( col );
}
