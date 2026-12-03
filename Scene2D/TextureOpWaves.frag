#version 330 core
/*****************************************************************************\
 *                              TextureOpWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE OP WAVES: an op-art painting in motion -- fine parallel stripes that swell, pinch and ripple in waves so
 *  the flat surface seems to billow like cloth; the photograph bends the stripes (its bright parts push them apart,
 *  dark parts pull them together), so each photo creates its own landscape of optical folds; the stripes run in
 *  interleaved colours taken from the photo, and a slow wave travels through them.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the waves travel (integrated, jump-free)
 *    audioSpread     -> how strongly the photo bends the stripes
 *    audioHarmAdvance -> the stripe direction sways on with every chord change
 *    audioMode       -> palette: black/white in minor, photo colours in major
 *    audioKick       -> the light stripes brighten (light)
 *    audioSwell      -> wave height (slow)
 *
 *  Knobs: stripeP (stripe density), bendP (base bending), colourP (colour stripes), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float stripeP; ///< Stripe knob: stripe density, 0..1.
uniform float bendP;   ///< Bend knob: base bending, 0..1.
uniform float colourP; ///< Colour knob: colour stripes, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    float T = 0.05 * sceneTime + 0.4 * audioAdvance;
    float dir_a = 0.3 * sin( 0.01 * sceneTime + 0.6 * audioHarmAdvance );
    vec2  d = vec2( cos( dir_a ), sin( dir_a ) );
    vec2  uv = p * 0.6 + 0.5 + vec2( 0.003, 0.002 ) * sceneTime;
    float h = luma( imgLod( uv, 5.5 ) );
    float bend = ( 0.3 + 0.7 * clamp( bendP, 0.0, 1.0 ) ) * ( 0.5 + clamp( audioSpread, 0.0, 1.0 ) );
    float N = 22.0 + 30.0 * clamp( stripeP, 0.0, 1.0 );
    float wave = ( 0.25 + 0.35 * swell ) * sin( dot( p, vec2( -d.y, d.x ) ) * 3.0 + T * 2.0 )
                 * sin( dot( p, d ) * 1.3 - T * 1.3 );
    float ph = dot( p, d ) + 0.25 * bend * ( h - 0.5 ) + 0.05 * wave
               + 0.02 * sin( dot( p, vec2( -d.y, d.x ) ) * 7.0 + T * 3.0 );
    float x = ph * N;
    float px = fwidth( x ) + 1e-4;
    // Stripe duty cycle varies too (swelling stripes): part of the op effect.
    float duty = 0.5 + 0.25 * sin( dot( p, vec2( -d.y, d.x ) ) * 2.0 - T ) * ( 0.5 + swell );
    float f = fract( x );
    float s = smoothstep( duty - px, duty + px, f ) * ( 1.0 - smoothstep( 1.0 - px, 1.0, f ) )
              + smoothstep( px, 0.0, f );
    s = 1.0 - clamp( s, 0.0, 1.0 ); // 1 on the light stripe
    // Colour: which stripe we are on (space), alternating palette colours.
    float k = floor( x );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  c1 = imgPalette( fract( k * 0.137 + hueP * 0.159 ) );
    c1 = c1 / max( max( c1.r, max( c1.g, c1.b ) ), 0.2 );
    vec3 light = mix( vec3( 0.95 ), c1 * 0.95, clamp( colourP, 0.0, 1.0 ) * ( 0.3 + 0.7 * mode ) );
    vec3 dark = mix( vec3( 0.03 ), c1 * 0.12, 0.5 * clamp( colourP, 0.0, 1.0 ) );
    // Fade the stripes to their mean where they get finer than a pixel.
    float fine = smoothstep( 0.35, 0.6, px );
    vec3  col = mix( dark, light * ( 1.0 + 0.3 * kick ), mix( s, duty, fine ) );
    finish( col );
}
