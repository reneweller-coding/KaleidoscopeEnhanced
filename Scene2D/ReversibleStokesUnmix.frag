#version 330 core
/*****************************************************************************\
 *                              ReversibleStokesUnmix.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REVERSIBLE STOKES UNMIX: G.
 *
 *  I. Taylor's famous demonstration -- dye in a viscous fluid between two cylinders is sheared into a thin spiral
 *  by turning the inner cylinder, so it looks hopelessly mixed; then the cylinder is turned back the same number of
 *  turns and the dye un-mixes, exactly, because Stokes flow is reversible.  Here the fluid is the photo, with blobs
 *  of a second cut of it as dye; the shear follows the Couette profile, strongest at the inner cylinder.  Over a
 *  phrase it winds and unwinds: whole on the one.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the cylinder's turn: out to the phrase's middle, back to its one (continuous, exact)
 *    audioDrop       -> after a drop the next phrase winds more turns
 *    audioSwell      -> the dye blobs swell
 *    audioKick       -> the inner cylinder's rim flashes (light)
 *
 *  Knobs: turnsP (how many turns at the middle), innerP (the inner cylinder's size), dyeP (how many dye blobs),
 *  hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioDropSlow;  ///< The drop's envelope with an eased rise (half a second), 0..1: geometry may follow it
                              ///< (rule V7d).

uniform float turnsP; ///< Turns knob: how many turns at the middle, 0..1.
uniform float innerP; ///< Inner knob: the inner cylinder's size, 0..1.
uniform float dyeP;   ///< Dye knob: how many dye blobs, 0..1.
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
    float r = length( p ), a = atan( p.y, p.x );
    float ri = 0.04 + 0.08 * clamp( innerP, 0.0, 1.0 ), ro = 1.15;
    float prog = audioPhrasePos;
    float turns = ( 1.5 + 4.0 * clamp( turnsP, 0.0, 1.0 ) ) * ( 1.0 + 0.6 * clamp( audioDropSlow, 0.0, 1.0 ) );
    float phi = 6.2831853 * turns * sin( 3.14159265 * prog ); // out and back: zero on the phrase's one
    // the Couette profile: the angular displacement falls off as 1/r^2 from the inner to the outer cylinder
    float w = clamp( ( 1.0 / ( r * r ) - 1.0 / ( ro * ro ) ) / ( 1.0 / ( ri * ri ) - 1.0 / ( ro * ro ) ), 0.0, 1.0 );
    float a0 = a - phi * w; // where this fluid was before the turn
    vec2  q = r * vec2( cos( a0 ), sin( a0 ) );
    vec2  uv = q * 0.8 + 0.5;
    vec3  photo = imgLod( uv, 0.3 + 2.5 * smoothstep( 1.0, 12.0, abs( phi ) * w * r * 6.0 / 6.2831853 ) );
    // the dye: soft blobs of a second cut of the photo, fixed in the unwound fluid
    float dye = 0.0;
    int   nb = 3 + int( 5.0 * clamp( dyeP, 0.0, 1.0 ) );
    for ( int i = 0; i < 8; ++i )
    {
        if ( i >= nb )
            break;
        vec2  c = ( vec2( hash11( float( i ) * 3.1 + 0.4 ), hash11( float( i ) * 5.7 + 0.2 ) ) - 0.5 )
                  * vec2( 1.5, 0.9 );
        float rad = ( 0.06 + 0.05 * hash11( float( i ) * 1.3 ) ) * ( 1.0 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
        dye = max( dye, smoothstep( rad, rad * 0.6, length( q - c ) ) );
    }
    vec3 second = imgLod( vec2( 1.0 - uv.y, uv.x ) * 1.2, 0.5 );
    vec3 tone = imgPalette( 0.6 + 0.03 * audioPhase );
    vec3 col = mix( photo, mix( second, second * tone * 1.8, 0.5 ) * 1.2, dye * 0.85 );
    // the cylinders: the inner one dark with a lit rim
    float inner = smoothstep( ri, ri - 0.006, r );
    col = mix( col, vec3( 0.02 ), inner );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * exp( -pow( ( r - ri ) * 120.0, 2.0 ) )
           * ( 0.3 + 0.7 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
