#version 330 core
/*****************************************************************************\
 *                              SaltWatercolorBlooms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SALT WATERCOLOR BLOOMS: salt sprinkled into wet watercolour -- in a dark, saturated wash, each salt grain draws
 *  the pigment away and leaves a pale starburst: tiny feathery crystals of light spread across the colour like
 *  frost flowers, clustering where the salt fell thickly, while the wash itself shifts slowly between the
 *  photograph's colours.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the washes drift, the bursts grow (integrated, jump-free)
 *    audioSpread     -> burst size
 *    audioKick       -> the bursts brighten (light)
 *    audioMode       -> the wash: cool deep blues in minor, warm magentas in major (tint)
 *    audioRoughness  -> the feathering of the bursts
 *    audioSwell      -> wash saturation (slow)
 *
 *  Knobs: saltP (salt density), washP (wash darkness), photoP (photo colours in the wash), hueP.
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

uniform float saltP;  ///< Salt knob: salt density, 0..1.
uniform float washP;  ///< Wash knob: wash darkness, 0..1.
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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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
    float T = 0.02 * sceneTime + 0.15 * audioAdvance;
    // The wash: soft variations of two or three pigments.
    vec2 uv = p * 0.4 + 0.5 + 0.1 * vec2( fbm3( p + T ), fbm3( p - T + 3.0 ) );
    vec3 ph = imgK( uv, 4.0 );
    vec3 pig = mix( mix( vec3( 0.1, 0.2, 0.55 ), vec3( 0.55, 0.1, 0.4 ), mode ),
                    glowColour( ph, p, hueP * 0.159 ) * 0.7, 0.5 * clamp( photoP, 0.0, 1.0 ) );
    // The wash itself carries the kaleidoscoped photo's colours.
    pig = mix( pig,
               glowColour( imgK( uv * 1.6, 1.5 ), p, hueP * 0.159 ) * ( 0.4 + 0.6 * luma( imgK( uv * 1.6, 1.5 ) ) ),
               0.55 * clamp( photoP + 0.3, 0.0, 1.3 ) );
    pig = max( mix( vec3( luma( pig ) ), pig, 0.8 + 0.6 * swell ), 0.0 );
    float wash_v = 0.75 + 0.25 * fbm( p * 2.0 + vec2( T, 0.0 ) );
    vec3  col = mix( vec3( 0.95, 0.93, 0.88 ), pig,
                     clamp( wash_v * ( 0.75 + 0.35 * clamp( washP, 0.0, 1.0 ) ), 0.0, 1.0 ) );
    // Salt bursts: jittered grains; each a feathery starburst of paler colour.
    float burst_r = 0.3 + 0.3 * clamp( audioSpread, 0.0, 1.0 );
    float cluster_f = ( 0.25 + 0.75 * smoothstep( 0.3, 0.7, fbm3( p * 1.5 + 9.0 ) ) )
                      * ( 0.3 + 0.7 * clamp( saltP, 0.0, 1.0 ) );
    float bleach = 0.0;
    for ( int L = 0; L < 2; ++L )
    {
        float fl = float( L );
        float S = 6.0 + 6.0 * fl;
        vec2  g = p * S + fl * 7.0;
        vec2  gi = floor( g );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 id = gi + vec2( i, j );
                if ( hash21( id + fl ) > cluster_f )
                    continue;
                vec2  c = id + 0.2 + 0.6 * hash22( id + fl * 3.0 );
                vec2  d = g - c;
                float r = length( d );
                float grow = smoothstep( 0.0, 1.0, fract( T * 2.0 + hash21( id + 5.0 ) ) );
                float life = fract( T * 2.0 + hash21( id + 5.0 ) );
                float R = burst_r * ( 0.5 + 0.5 * hash21( id + 2.0 ) ) * ( 0.3 + 0.7 * grow );
                float ang = atan( d.y, d.x );
                vec2  u = vec2( cos( ang ), sin( ang ) );
                // Feathery arms: noise on the unit circle (seamless).
                float arms = 0.7 + 0.3 * ( fbm3( u * ( 3.0 + 4.0 * rough ) + id ) - 0.5 ) * 2.0
                             + 0.15 * valueNoise2( u * 14.0 + id * 3.0 );
                float b = smoothstep( R * arms, R * arms * 0.3, r );
                b *= smoothstep( 1.0, 0.8, life ) * smoothstep( 0.0, 0.05, life );
                bleach = max( bleach, b * ( 0.7 - 0.2 * fl ) );
            }
    }
    // Pale starbursts with a slightly darker rim (pigment pushed outward).
    vec3 pale = mix( col, vec3( 0.95, 0.93, 0.88 ), 0.75 );
    col = mix( col, pale * ( 1.0 + 0.3 * kick ), bleach );
    col *= 1.0 - 0.15 * smoothstep( 0.0, 0.2, bleach ) * ( 1.0 - smoothstep( 0.2, 0.5, bleach ) );
    finish( col );
}
