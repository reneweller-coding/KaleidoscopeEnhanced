#version 330 core
/*****************************************************************************\
 *                              InkDropsFalling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INK DROPS FALLING: drops of ink falling into a tank of clear water, seen from the side against a bright, softly
 *  blurred photograph -- each drop plunges in and becomes a descending vortex ring, a mushroom head curling outward
 *  with a thin stem trailing behind, the head spreading, branching into smaller rings and finally dissolving into a
 *  coloured cloud; dozens of plumes at different depths, each ink its own colour, absorbing the light like real
 *  dye.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the plumes sink (integrated, jump-free)
 *    audioSpread     -> how wide the heads spread
 *    audioRoughness  -> turbulence in the plumes
 *    audioBass       -> the backlight brightens (light)
 *    audioMode       -> ink colours: cool in minor, warm in major
 *    audioSwell      -> ink strength (slow)
 *
 *  Knobs: dropsP (plume density), inkP (ink darkness), photoP (photo behind), hueP.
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
uniform float audioBass;      ///< Bass band level (60-150 Hz), 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float dropsP; ///< Drops knob: plume density, 0..1.
uniform float inkP;   ///< Ink knob: ink darkness, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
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

/**  Density of one plume at local coords l (head at origin, y up), age 0..1.
 *
 * @param l       The point in the plume's frame. (in)
 * @param age     Age, 0..1. (in)
 * @param spread  Spread knob. (in)
 * @param seed    Seed of the plume. (in)
 *
 * @return
 *   The plume's density.
 **/
float plume( vec2 l, float age, float spread, float seed )
{
    float s = 0.03 + 0.08 * age * spread; // head size grows
    float amp = smoothstep( 0.0, 0.05, age ) * ( 1.0 - smoothstep( 0.55, 1.0, age ) );
    // Vortex ring head: two curling lobes.
    vec2  m = vec2( abs( l.x ), l.y );
    float rw = s * 1.2;
    vec2  lob = m - vec2( rw, 0.0 );
    float curl = atan( lob.y, lob.x ) + length( lob ) / s * 2.0;
    float head = exp( -dot( lob, lob ) / ( s * s * 0.6 ) ) * ( 0.7 + 0.3 * sin( curl * 2.0 + seed ) );
    head += 0.6 * exp( -dot( l - vec2( 0.0, s * 0.2 ), l - vec2( 0.0, s * 0.2 ) ) / ( s * s * 0.5 ) );
    // Second generation: two smaller rings dropping from the head late in life.
    float br = smoothstep( 0.35, 0.7, age );
    vec2  c2 = vec2( rw * 1.6, -s * 2.0 * br );
    float sub = exp( -dot( m - c2, m - c2 ) / ( s * s * 0.25 ) ) * br;
    // The stem trailing up to where the drop entered.
    float stem = exp( -l.x * l.x / ( 0.0001 + s * s * 0.04 ) ) * step( 0.0, l.y ) * exp( -l.y * ( 1.5 + 3.0 * age ) )
                 * 0.5;
    return ( head + sub * 0.8 + stem ) * amp / ( 1.0 + age * 2.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float spread = 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    // Turbulence warps the water.
    vec2  tw = ( vec2( fbm3( p * 4.0 + vec2( 0.0, 0.05 * sceneTime ) ),
                       fbm3( p * 4.0 + 7.0 - vec2( 0.0, 0.05 * sceneTime ) ) )
                 - 0.5 )
               * ( 0.02 + 0.05 * rough );
    vec3  absorb = vec3( 0.0 );
    float T = 0.05 * sceneTime + 0.3 * audioAdvance;
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L );
        float cw = ( 0.45 - 0.15 * clamp( dropsP, 0.0, 1.0 ) ) * ( 1.0 - 0.25 * fl );
        vec2  q = p + tw * ( 1.0 + fl ) + vec2( fl * 1.7, 0.0 );
        float ci = floor( q.x / cw );
        for ( int i = -1; i <= 1; ++i )
        {
            float c = ci + float( i );
            // Two drops per column, half a cycle apart.
            for ( int g = 0; g < 2; ++g )
            {
                float fg = float( g );
                float rate = 0.6 + 0.5 * hash11( c * 1.3 + fl * 7.0 + fg );
                float cyc = T * rate + hash11( c + fl * 3.0 + fg * 11.0 ) + fg * 0.5;
                float gen = floor( cyc ); // generation (fades to 0 at the wrap)
                float age = fract( cyc );
                float hx = hash11( c * 3.1 + gen * 1.7 + fg * 5.0 + fl );
                vec2  head = vec2( ( c + 0.2 + 0.6 * hx ) * cw, 0.62 - age * 1.5 * ( 0.7 + 0.3 * hx ) );
                float d = plume( ( q - head ) * ( 1.0 + 0.3 * fl ), age, spread, hx * 6.28 );
                float hk = hash11( gen * 0.37 + c * 0.91 + fg * 0.13 + fl );
                vec3  ink = glowColour( imgLod( vec2( hk, fract( hk * 7.3 ) ), 4.0 ), vec2( hk * 10.0, fl ),
                                        hueP * 0.159 + hk * 0.5 );
                ink = mix( ink, ink * mix( vec3( 0.7, 0.9, 1.2 ), vec3( 1.2, 0.85, 0.6 ), mode ), 0.5 );
                // Absorption: the ink removes its complementary light.
                absorb += d * ( vec3( 1.0 ) - ink * 0.85 ) / ( 1.0 + fl * 0.6 );
            }
        }
    }
    float strength = ( 1.5 + 3.0 * clamp( inkP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * swell );
    vec2  uv = p * 0.6 + 0.5 + vec2( 0.003, 0.0 ) * sceneTime;
    vec3  back = mix( vec3( 0.92, 0.94, 0.95 ), imgLod( uv, 5.0 ) * 1.2 + 0.25, 0.5 * clamp( photoP, 0.0, 1.0 ) );
    back = groundOf( p, back, 0.8 );
    back *= ( 0.75 + 0.35 * bass ) * ( 1.0 - 0.25 * length( p ) );
    vec3 col = back * exp( -absorb * strength );
    finish( col );
}
