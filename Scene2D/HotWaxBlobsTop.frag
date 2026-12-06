#version 330 core
/*****************************************************************************\
 *                              HotWaxBlobsTop.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOT WAX BLOBS TOP: looking down into a giant lava lamp -- soft, glowing blobs of coloured wax rise toward us,
 *  grow, merge and pull apart in the warm liquid, their centres bright where they are closest and their edges dark
 *  and translucent, lit from below so the whole lamp glows; the blobs' colours come from the photograph.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the blobs rise and drift (integrated, jump-free)
 *    audioSpread     -> blob size
 *    audioBass       -> the lamp glows brighter (light)
 *    audioMode       -> the liquid: blue in minor, amber in major
 *    audioRoughness  -> the blob surfaces wobble
 *    audioSwell      -> blob merging (slow)
 *
 *  Knobs: blobP (blob count), glowP (glow strength), photoP (photo colours), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float blobP;  ///< Blob knob: blob count, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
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
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.06 * sceneTime + 0.4 * audioAdvance;
    vec3  liquid = mix( vec3( 0.05, 0.12, 0.3 ), vec3( 0.35, 0.15, 0.03 ), mode );
    vec3  col = liquid * ( 0.5 + 0.5 * bass ) * ( 0.7 + 0.3 * fbm3( p * 1.5 + T ) );
    // Blobs: metaballs on a drifting jittered grid, their heights (nearness) cycling.
    float S = 1.6 + 1.2 * clamp( blobP, 0.0, 1.0 );
    vec2  g = p * S + vec2( 0.3 * T, 0.2 * T );
    vec2  gi = floor( g );
    float F = 0.0;
    vec3  C = vec3( 0.0 );
    float H = 0.0;
    float R = ( 0.3 + 0.15 * clamp( audioSpread, 0.0, 1.0 ) ) * ( 0.9 + 0.3 * swell );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            vec2  c = id + 0.5
                      + 0.3 * vec2( sin( T * ( 0.8 + 0.4 * h ) + h * 6.28 ), cos( T * ( 0.7 + 0.4 * h ) + h * 9.0 ) );
            // Rising toward us: the blob swells and brightens, then sinks away (continuous).
            float rise = 0.5 + 0.5 * sin( T * ( 0.6 + 0.5 * h ) + h * 12.0 );
            vec2  d = g - c;
            float ang = atan( d.y, d.x );
            vec2  u = vec2( cos( ang ), sin( ang ) );
            float rr = R * ( 0.6 + 0.6 * rise )
                       * ( 1.0 + ( 0.05 + 0.1 * rough ) * ( fbm3( u * 2.0 + h * 10.0 + T ) - 0.5 ) );
            float m = exp( -dot( d, d ) / ( rr * rr ) );
            F += m;
            vec3 pc = glowColour( imgLod( hash22( id + 3.0 ), 4.0 ), id, hueP * 0.159 + h * 0.4 );
            pc = mix( mix( vec3( 1.0, 0.35, 0.2 ), vec3( 1.0, 0.7, 0.2 ), h ), pc, clamp( photoP, 0.0, 1.0 ) * 0.8 );
            C += pc * m;
            H += rise * m;
        }
    vec3  wc = C / max( F, 1e-4 );
    float near = H / max( F, 1e-4 );
    float fw_f = fwidth( F ) + 1e-3;
    float inside = smoothstep( 0.5 - fw_f, 0.5 + fw_f, F );
    // Translucent wax: bright core, dark soft rim, glow into the liquid.
    float core = smoothstep( 0.5, 1.6, F );
    vec3  wax = wc * ( 0.3 + 1.1 * core ) * ( 0.6 + 0.6 * near );
    // A dark translucent rim just inside the edge.
    wax *= 0.55 + 0.45 * smoothstep( 0.5, 0.75, F );
    col = mix( col, wax, inside );
    col += wc * smoothstep( 0.1, 0.4, F ) * ( 1.0 - inside ) * ( 0.1 + 0.4 * clamp( glowP, 0.0, 1.0 ) )
           * ( 0.7 + 0.6 * bass );
    col += vec3( 1.0, 0.95, 0.9 ) * pow( core, 3.0 ) * near * 0.15;
    finish( col );
}
