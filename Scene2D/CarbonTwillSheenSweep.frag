#version 330 core
/*****************************************************************************\
 *                              CarbonTwillSheenSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CARBON TWILL SHEEN SWEEP: carbon fibre in twill: two fibre directions that change in a twill and scatter the
 *  light in bands; the light wanders, and the bands run over the surface; the photo colours the resin above.
 *
 *  Every weave cell holds a bundle of fibres across or along (by the twill rule), an anisotropic highlight runs
 *  along each bundle, and a clear coat tints with the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the light wanders (integrated)
 *    audioSpread  -> the weave width (smoothed)
 *
 *  Knobs: sizeP (the weave width), hueP.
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
    float W = ( 0.035 + 0.03 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / W;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float la = 0.03 * audioAdvance + 0.06 * sceneTime;
    vec3  L = normalize( vec3( 0.7 * cos( la ), 0.7 * sin( 1.2 * la ), 0.55 ) );
    float tw = mod( ci.x - ci.y, 4.0 ) < 2.0 ? 1.0 : 0.0;
    vec3  T = tw > 0.5 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 );
    float across = tw > 0.5 ? f.y : f.x;
    float along = tw > 0.5 ? f.x : f.y;
    float bump = sin( 3.1415927 * across );
    vec3  N = normalize( tw > 0.5 ? vec3( 0.0, ( across - 0.5 ) * 1.4, 1.0 )
                                  : vec3( ( across - 0.5 ) * 1.4, 0.0, 1.0 ) );
    vec3  H = normalize( L + vec3( 0.0, 0.0, 1.0 ) );
    float tl = dot( T, H );
    float spec = pow( max( sqrt( max( 1.0 - tl * tl, 0.0 ) ), 0.0 ), 18.0 ) * max( dot( N, H ), 0.0 );
    float ripple = 0.8 + 0.2 * sin( 6.2831853 * along * 2.0 + 3.0 * across );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    c = mix( vec3( luma( c ) ), c, 1.35 );
    vec3  base = vec3( 0.04, 0.04, 0.05 ) + 0.12 * c;
    vec3  col = base * ( 0.5 + 0.5 * bump ) * ripple + spec * mix( vec3( 1.0 ), c * 1.5, 0.6 ) * 0.9;
    float seam = smoothstep( 0.0, 0.05, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    finish( col * ( 0.5 + 0.5 * seam ) * 1.4 );
}
