#version 330 core
/*****************************************************************************\
 *                              GlitterFlakeLacquerSparkle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GLITTER FLAKE LACQUER SPARKLE: glitter lacquer: thousands of flakes at random tilts whose sparkle changes with
 *  the direction of the light; the photo colours the flakes, and the light source wanders softly so that every
 *  flake fades in and out softly.
 *
 *  The flakes are small round plates on a jittered net, each with its own normal; the highlight of a flake is a
 *  high power of the reflection, so only flakes near the mirror direction glint.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the size of the flakes (smoothed)
 *    audioAdvance -> the light wanders (integrated)
 *
 *  Knobs: sizeP (the flake density), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.012 + 0.012 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) ) * ( 1.0 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float la = 0.02 * audioAdvance + 0.045 * sceneTime;
    vec3  L = normalize( vec3( 0.8 * cos( la ), 0.8 * sin( 0.8 * la + 1.0 ), 0.6 ) );
    vec3  V = vec3( 0.0, 0.0, 1.0 );
    vec3  H = normalize( L + V );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.5 ) * 0.12 + vec3( 0.01, 0.012, 0.02 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0;
            float d = length( g - pt );
            float R = 0.38 + 0.12 * h.x;
            if ( d > R )
                continue;
            vec2  nxy = ( hash22( cj + 17.0 ) - 0.5 ) * 0.9;
            vec3  N = normalize( vec3( nxy, 1.0 ) );
            float spec = pow( max( dot( N, H ), 0.0 ), 140.0 );
            vec3  c = imgLod( pt * S * 0.85 + 0.5, 1.2 );
            c = mix( vec3( luma( c ) ), c, 1.5 );
            float disc = 1.0 - smoothstep( R * 0.8, R, d );
            col += ( c * 0.35 + c * 2.6 * spec + vec3( 1.0 ) * spec * 0.8 ) * disc;
        }
    finish( col * 1.05 );
}
