#version 330 core
/*****************************************************************************\
 *                              TextureCloudInterior.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CLOUD INTERIOR: flying through the inside of towering clouds -- soft white and grey masses loom up out
 *  of the haze and slide past, the sun behind them turning their edges into silver and gold linings, shafts of
 *  light breaking through the gaps, darker cores glowing warm where the light scatters deep inside.
 *
 *  The clouds are built from the photograph: its bright regions become the dense cloud, so every photo gives its
 *  own cloudscape; its colours tint the light.  The flight never ends; no horizon, the view is into the clouds.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight speed (integrated, jump-free)
 *    audioSpread     -> how far the view reaches before the haze takes the clouds
 *    audioRoughness  -> the cloud edges fray into wisps
 *    audioMode       -> the sun warms from silver toward gold in major (slow blend)
 *    audioBass       -> the light breaking through the gaps (light)
 *    audioSwell      -> the density of the clouds (slow)
 *
 *  Knobs: densityP (cloud cover), sunP (sun strength), tintP (photo tint), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioBass;      ///< Bass band level (60-150 Hz), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float densityP; ///< Density knob, 0..1.
uniform float sunP;     ///< Sun knob: sun strength, 0..1.
uniform float tintP;    ///< Tint knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @expr densityP = clamp(0.4 + 0.35*swell + 0.2*seed2, 0.0, 1.0)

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

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bass = clamp( audioBass, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float z0 = 0.12 * sceneTime + 1.0 * audioAdvance;
    // The layers' spacing without the music: the flight divided by a spacing on the spread put another layer at
    // every place whenever the spread moved, minutes into the flight (03.12.2026).  The spread sets the haze.
    float spacing = 0.28;
    float reach = float( 9 ) * spacing * ( 0.6 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  sun_dir = normalize( vec2( 0.5, 0.7 ) );
    vec3  sun_c = mix( vec3( 0.95, 0.97, 1.05 ), vec3( 1.15, 0.9, 0.6 ), clamp( audioMode, 0.0, 1.0 ) );

    // The haze beyond: bright toward the sun.
    // Deep blue sky between the clouds, brighter toward the sun.
    vec3  col = mix( vec3( 0.12, 0.28, 0.6 ), vec3( 0.45, 0.62, 0.9 ),
                     0.5 + 0.5 * dot( normalize( p + 1e-4 ), sun_dir ) * smoothstep( 0.0, 0.8, length( p ) ) );
    float dens0 = 0.15 + 0.4 * clamp( densityP, 0.0, 1.0 );

    const int N = 9;
    float     base = floor( z0 / spacing ), fr = fract( z0 / spacing );
    for ( int i = N - 1; i >= 0; --i )
    {
        float li = base + float( i );
        float z = ( float( i ) + 1.0 - fr ) * spacing;
        float persp = 1.0 / z;
        vec2  q = p * persp * 0.62 + hash22( vec2( li, 7.0 ) ) * 9.0;
        // Cloud density: the photo's bright regions (soft mip), shaped by noise.
        float ph = luma( imgLod( q * 0.6, 6.0 ) );
        float avg = luma( imgLod( q * 0.6, 9.0 ) );
        float n = fbm( q * 1.3 + li * 0.7 );
        n += 0.12 * rough * ( valueNoise2( q * 9.0 + li ) - 0.5 );
        // Billows: a cloud mass (broad noise) with cauliflower tops (finer).
        float mass = valueNoise2( q * 0.55 + li * 1.3 );
        float d = mass * 0.9 + ( n - 0.5 ) * 0.35 + ( ph - avg ) * 0.35;
        float c = smoothstep( 0.62 - dens0 * 0.25, 0.68 - dens0 * 0.25, d );
        // Lighting: sample the density toward the sun; less density there = lit edge.
        vec2  qs = q + sun_dir * 0.15;
        float dl = valueNoise2( qs * 0.55 + li * 1.3 ) * 0.9 + ( fbm( qs * 1.3 + li * 0.7 ) - 0.5 ) * 0.35
                   + ( luma( imgLod( qs * 0.6, 6.0 ) ) - avg ) * 0.35;
        float lit = clamp( 0.35 + ( d - dl ) * 5.0, 0.0, 1.0 );
        float depth_in = smoothstep( 0.62, 0.95, d ); // deep inside the cloud: darker
        vec3  tint = mix( vec3( 1.0 ), glowColour( imgLod( q * 0.6, 7.0 ), q * 0.2, hueP * 0.159 ),
                          0.35 * clamp( tintP, 0.0, 1.0 ) );
        vec3  shade = mix( vec3( 0.42, 0.46, 0.55 ), vec3( 0.75, 0.6, 0.55 ), 0.3 ) * tint;
        vec3  cc = mix( shade, sun_c * 1.25, lit ) * ( 1.0 - 0.35 * depth_in * ( 1.0 - lit ) );
        // Silver lining: the thin edge facing the sun glows brightly.
        float edge = ( 1.0 - smoothstep( 0.62, 0.7, d - ( 0.0 ) ) ) * c * lit;
        cc += sun_c * edge * ( 0.8 + 0.6 * clamp( sunP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * bass );
        // Aerial perspective: far layers melt into the haze.
        float fade = smoothstep( float( N ) * spacing, float( N ) * spacing * 0.5, z ) * smoothstep( 0.03, 0.25, z );
        cc = mix( col, cc, 0.35 + 0.65 * smoothstep( reach, 0.3, z ) );
        col = mix( col, cc, c * fade );
    }
    // Shafts of light through the gaps, radiating from the sun direction.
    vec2  sp2 = sun_dir * 0.9;
    vec2  v = p - sp2;
    float ang = atan( v.y, v.x );
    float rays = pow( 0.5
                          + 0.5
                                * mix( valueNoise2( vec2( ang * 9.0, z0 * 0.3 ) ),
                                       valueNoise2( vec2( ( ang - 6.2831853 ) * 9.0, z0 * 0.3 ) ), seamW( ang ) ),
                      3.0 )
                 * exp( -length( v ) * 0.9 );
    col += sun_c * rays * ( 0.15 + 0.35 * clamp( sunP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * bass );
    finish( col );
}
