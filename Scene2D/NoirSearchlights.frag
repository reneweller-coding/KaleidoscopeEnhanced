#version 330 core
/*****************************************************************************\
 *                              NoirSearchlights.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOIR SEARCHLIGHTS: searchlight beams sweeping through a hazy night -- three to six beams come in from beyond the
 *  frame, swing slowly, cross and part again; they only show where they meet the haze, which drifts and curls and
 *  is made of the photograph's own masses, so each beam carries a moving piece of the picture in silver.
 *
 *  Where two beams cross the haze burns brightest.  Endless and mirrorable: the lamps stand all round, no ground.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the haze drifts (integrated, jump-free)
 *    audioPhase      -> the beams sweep (integrated)
 *    audioSpread     -> the beams widen
 *    audioRoughness  -> the haze curls tighter
 *    audioMode       -> the light's temperature: cold in minor, warm in major (slow blend)
 *    audioHarmChange -> the beams swing further out (slow envelope)
 *    audioBass       -> the lamps' strength (light)
 *
 *  Knobs: beamsP (how many lamps, set per activation), hazeP (haze density),
 *  photoP (how much the haze is the photo), reachP (how far the beams carry), hueP (tint).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;     ///< Spectral spread, 0..1.
uniform float audioRoughness;  ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;       ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.
uniform float audioBass;       ///< Bass band level, 0..1.

uniform float beamsP; ///< Beams knob: how many lamps, set per activation, 0..1.
uniform float hazeP;  ///< Haze knob: haze density, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float reachP; ///< Reach knob: how far the beams carry, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    // Haze: drifting, curling, shaped by the photo's broad masses.
    vec2  q = p * ( 1.8 + 0.8 * rough ) + vec2( 0.035 * sceneTime + 0.2 * audioAdvance, 0.017 * sceneTime );
    vec2  w = vec2( fbm3( q + 2.3 ), fbm3( q.yx - 1.1 ) ) - 0.5;
    float photo = luma( imgLod( p * 0.4 + 0.5 + 0.1 * w, 4.5 ) );
    float m = luma( imgLod( vec2( 0.5 ), 9.0 ) );
    float haze = mix( fbm( q + 1.5 * w ), smoothstep( 0.3 * m, 1.6 * m + 0.1, photo ), 0.6 * clamp( photoP, 0.0, 1.0 ) )
                 + 0.3 * ( fbm3( q * 3.1 + 2.0 * w ) - 0.5 );
    haze = smoothstep( 0.35 - 0.2 * clamp( hazeP, 0.0, 1.0 ), 0.85, haze );
    // The beams: lamps on a ring beyond the frame, each swinging on its own slow sine.
    float n = floor( 3.0 + 3.99 * clamp( beamsP, 0.0, 1.0 ) );
    float width = 0.012 + 0.02 * clamp( audioSpread, 0.0, 1.0 );
    // (a tenth of a radian further at most: at 0.25 the thin beams swung their own width a frame where a change of
    // harmony began -- nine jumps on the look run after the catalogue bench, 04.12.2026)
    float swing = 0.35 + 0.1 * clamp( audioHarmChange, 0.0, 1.0 );
    float reach = 1.2 + 1.4 * clamp( reachP, 0.0, 1.0 );
    float light = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= n )
            break;
        float fi = float( i );
        float base = 6.2831853 * ( fi + 0.37 * hash11( fi + 3.0 ) ) / n + 0.006 * sceneTime;
        vec2  o = 1.25 * vec2( cos( base ), sin( base ) ) * vec2( 1.6, 1.0 );
        float sweep = base + 3.14159265
                      + swing
                            * sin( 0.11 * sceneTime * ( 0.7 + 0.6 * hash11( fi ) ) + 0.25 * audioPhase
                                   + 6.0 * hash11( fi + 9.0 ) );
        vec2  dir = vec2( cos( sweep ), sin( sweep ) );
        vec2  rel = p - o;
        float along = dot( rel, dir );
        float off = abs( rel.x * dir.y - rel.y * dir.x );
        float wd = width * ( 1.0 + 0.35 * max( along, 0.0 ) );
        float core = exp( -( off * off ) / ( wd * wd ) ) + 0.12 * exp( -off / ( wd * 6.0 ) ); // the beam and its halo
        light += core * smoothstep( 0.0, 0.25, along ) * exp( -max( along, 0.0 ) / reach );
    }
    vec3 cold = vec3( 0.74, 0.83, 1.0 ), warm = vec3( 1.0, 0.85, 0.64 );
    vec3 light_c = mix( mix( cold, warm, clamp( audioMode, 0.0, 1.0 ) ), hsv2rgb( vec3( hueP, 0.35, 1.0 ) ), 0.1 );
    // The lamps' strength on the bass at 35 % of the rest (at 0.5 the dark frame's beams rose by 60 % within two
    // frames of every bass entry: 20 jumps on the catalogue bench with the event piece, 04.12.2026).
    vec3 col = light_c * light * ( 0.15 + 1.2 * haze ) * ( 0.85 + 0.3 * bass ) * 1.5;
    col += light_c * 0.02 * haze; // the night itself, barely
    finish( col );
}
