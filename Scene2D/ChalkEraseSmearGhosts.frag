#version 330 core
/*****************************************************************************\
 *                              ChalkEraseSmearGhosts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHALK ERASE SMEAR GHOSTS: smears on a blackboard: chalk that was wiped away with a sponge in strokes, leaving
 *  shadows of old traces; the photo stands as a chalk drawing, and the smears wander.
 *
 *  The chalk drawing is the photo's light, dusted on a dark board; wide curved wipe strokes replace it by a
 *  blurred, pale ghost drawn out along the stroke, and the strokes slowly move.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the width of the wipes
 *    audioAdvance -> the wipes wander (integrated)
 *
 *  Knobs: sizeP (the chalk's grain), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float t = 0.01 * audioAdvance + 0.015 * sceneTime;
    vec2  uv = p * 0.85 + 0.5;
    vec3  c = imgLod( uv, 0.8 );
    float l = luma( c );
    float grain = valueNoise2( fc / px * ( 0.8 + 0.8 * clamp( sizeP, 0.0, 1.0 ) ) ) * 0.6
                  + valueNoise2( fc / px * 2.3 + 4.0 ) * 0.4;
    float chalk = smoothstep( 0.35, 0.8, l ) * smoothstep( 0.3, 0.7, grain + 0.3 * l );
    float wipe = 0.0;
    vec2  smear_dir = vec2( 0.0 );
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float cx = 0.9 * sin( t * ( 2.0 + fk ) + 2.0 * fk );
        float rad = 0.55 + 0.2 * fk;
        vec2  cen = vec2( cx * 0.8, -0.7 + 0.5 * fk );
        float d = length( p - cen );
        float w = ( 0.1 + 0.12 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 1.0 + 0.3 * fk );
        float band = exp( -pow( ( d - rad ) / w, 2.0 ) );
        wipe = max( wipe, band );
    }
    vec3  ghostc = imgLod( uv + vec2( 0.0, 0.0 ), 2.8 );
    float gh = smoothstep( 0.35, 0.8, luma( ghostc ) ) * 0.35;
    float chalkv = mix( chalk, gh, wipe ) + wipe * 0.12 * valueNoise2( fc / px * vec2( 0.3, 2.5 ) );
    vec3  board = vec3( 0.07, 0.1, 0.09 ) * ( 0.8 + 0.4 * valueNoise2( fc / px * 0.5 ) );
    vec3  chalkc = mix( vec3( 0.95 ), c * 1.3, 0.35 );
    finish( board + chalkc * chalkv * 1.05 );
}
