#version 330 core
/*****************************************************************************\
 *                              TextureFireflyGathering.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE FIREFLY GATHERING: a swarm of fireflies over the dark photograph -- thousands of small glowing points
 *  that drift, blink and gather where the photo is bright, as if drawn to its light, tracing its shapes in living
 *  sparks, then disperse and gather again elsewhere as the photo drifts; each firefly glows yellow-green (or in the
 *  photo's colour), blinking on its own rhythm with a soft halo.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the swarm drifts (integrated, jump-free)
 *    audioSpread     -> how tightly they gather on the bright parts
 *    audioKick       -> a wave of synchronized flashes (light)
 *    audioHigh       -> the blinking brightens (light)
 *    audioSwell      -> how much of the photo shows (slow)
 *    audioMode       -> colour: green-yellow in minor, warm gold in major
 *
 *  Knobs: countP (fireflies), photoP (photo visibility), colourP (photo colours vs. firefly green), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.

uniform float countP;  ///< Count knob: fireflies, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float colourP; ///< Colour knob: photo colours vs. firefly green, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    vec2  uv0 = p * 0.7 + 0.5 + vec2( 0.006, 0.004 ) * sceneTime;
    vec3  col = imgLod( uv0, 2.0 ) * ( 0.03 + 0.1 * clamp( photoP, 0.0, 1.0 ) * ( 0.5 + swell ) );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  ff_c = mix( vec3( 0.7, 1.0, 0.25 ), vec3( 1.0, 0.8, 0.3 ), mode );
    float gather = 0.5 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L );
        float cs = 0.06 - 0.014 * fl;
        vec2  g = p / cs + vec2( 0.2 * sceneTime + 2.0 * audioAdvance, 0.1 * sceneTime ) * ( 1.0 + 0.3 * fl )
                  + fl * 13.0;
        vec2  gi = floor( g );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 id = gi + vec2( i, j );
                vec2 c = id + 0.5
                         + 0.35
                               * vec2( sin( sceneTime * 0.3 + hash21( id ) * 6.28 ),
                                       cos( sceneTime * 0.27 + hash21( id + 1.0 ) * 6.28 ) );
                vec2 cw = ( c - vec2( 0.2 * sceneTime + 2.0 * audioAdvance, 0.1 * sceneTime ) * ( 1.0 + 0.3 * fl )
                            - fl * 13.0 )
                          * cs;
                // They gather on bright parts: the chance of a firefly here follows
                // the photo's local brightness.
                vec2  cuv = cw * 0.7 + 0.5 + vec2( 0.006, 0.004 ) * sceneTime;
                float b = luma( imgLod( cuv, 3.0 ) );
                float bb = luma( imgLod( cuv, 7.0 ) );
                float want = clamp( ( b - bb ) * 5.0 * gather + b * 0.6 - 0.05, 0.0, 1.0 )
                                 * ( 0.5 + 0.8 * clamp( countP, 0.0, 1.0 ) )
                             + 0.08;
                // (a firefly lights up as the photo grows bright enough for it, it is not there at a stroke)
                float here = smoothstep( 0.0, 0.08, want - hash21( id + fl * 7.0 ) );
                if ( here <= 0.0 )
                    continue;
                float d = length( g - c );
                float blink = pow(
                    max( 0.0, sin( sceneTime * ( 1.0 + hash21( id + 3.0 ) ) + hash21( id + 5.0 ) * 6.28 ) ), 3.0 );
                float wave = kick
                             * exp( -pow( ( cw.x + cw.y * 0.5 ) * 2.0 - fract( sceneTime * 0.15 ) * 9.6 + 4.8,
                                          2.0 ) ); // wraps off-screen
                float I = here * ( 0.35 + 0.8 * want + blink * ( 0.8 + 0.8 * hi ) + 1.5 * wave ) / ( 1.0 + fl * 0.5 );
                vec3  c3 = mix( ff_c, glowColour( imgLod( cuv, 4.0 ), cw, hueP * 0.159 ),
                                clamp( colourP, 0.0, 1.0 ) * 0.7 );
                col += c3 * ( smoothstep( 0.1, 0.02, d ) * 1.6 + exp( -d * 7.0 ) * 0.45 ) * I;
            }
    }
    finish( col );
}
