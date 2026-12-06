#version 330 core
/*****************************************************************************\
 *                              TextureHoloFoil.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE HOLO FOIL: the photograph printed on crumpled holographic foil -- every facet of the crinkled foil
 *  throws back a different slice of the rainbow as the light moves, colours racing across the folds in sheets,
 *  while the photo shows through the foil's diffraction as its pattern.
 *
 *  The foil itself breathes slowly (the creases shift), the light wanders, so the whole frame shimmers.  An endless
 *  field, mirrorable.
 *
 *  Diffraction: the colour of a facet is the grating equation's
 *  wavelength for its tilt against the light, so neighbouring facets show
 *  neighbouring hues, as real holographic foil does.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light's path (integrated, jump-free)
 *    audioAdvance    -> the creases shift (integrated)
 *    audioSpread     -> crease size (wide spectrum = finer crinkle)
 *    audioRoughness  -> extra fine creases
 *    audioHigh       -> sparkle on the sharpest creases (light)
 *    audioSwell      -> the rainbow's strength (slow)
 *
 *  Knobs: crinkleP (crease depth), photoP (how much the photo shows),
 *  gratingP (rainbow spacing), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float crinkleP; ///< Crinkle knob: crease depth, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float gratingP; ///< Grating knob: rainbow spacing, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** @{ */
float gT, gSc, gRough; ///< gT: The chain's (or scene's) time this frame; gSc: Scale of the pattern this frame; gRough:
                       ///< The music's roughness this frame, 0..1.
/** @} */

/**  Crumpled foil height: ridged noise (sharp creases, smooth slopes between).
 *
 * @param q  The point. (in)
 *
 * @return
 *   The foil height.
 **/
float crumple( vec2 q )
{
    float h = 0.0, a = 0.5;
    for ( int k = 0; k < 3; ++k )
    {
        h += a * ( 1.0 - abs( valueNoise2( q + vec2( gT * 0.05 * float( k + 1 ), 0.0 ) ) * 2.0 - 1.0 ) );
        q = mat2( 1.6, 1.2, -1.2, 1.6 ) * q + 3.1;
        a *= 0.5;
    }
    return h;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    gT = sceneTime + 5.0 * audioAdvance;
    gRough = clamp( audioRoughness, 0.0, 1.0 );
    gSc = 1.5 + 2.0 * clamp( audioSpread, 0.0, 1.0 );
    vec2  q = p * gSc;
    float e = 0.02;
    float h0 = crumple( q );
    vec2  grad = vec2( crumple( q + vec2( e, 0.0 ) ) - h0, crumple( q + vec2( 0.0, e ) ) - h0 ) / e;
    grad += ( 0.1 + 0.3 * gRough ) * vec2( valueNoise2( q * 5.0 ) - 0.5, valueNoise2( q * 5.0 + 9.0 ) - 0.5 );
    vec2 tilt = grad * ( 0.15 + 0.35 * clamp( crinkleP, 0.0, 1.0 ) );
    vec3 n = normalize( vec3( tilt, 1.0 ) );
    // The light wanders on a slow path.
    float lp = 0.07 * sceneTime + 0.3 * audioPhase;
    vec3  L = normalize( vec3( 0.8 * sin( lp ), 0.6 * cos( lp * 0.77 ), 1.0 ) );
    vec3  V = vec3( 0.0, 0.0, 1.0 );
    // Grating: the diffracted wavelength depends on the in-plane component of
    // (L + V) along the grating direction, relative to the facet.
    vec3  hv = L + V;
    float s = dot( hv - n * dot( hv, n ), normalize( vec3( 1.0, 0.3, 0.0 ) ) );
    float spacing = 0.35 + 0.5 * clamp( gratingP, 0.0, 1.0 );
    float lambda = fract( s * spacing + hueP * 0.159 + 0.5 );
    vec3  rainbow = hsv2rgb( vec3( lambda, 0.9, 1.0 ) );
    float spec = pow( max( dot( reflect( -L, n ), V ), 0.0 ), 6.0 );
    // The photo under the foil (seen through the diffraction as its pattern).
    vec2  uv = p * 0.8 + 0.5 + vec2( 0.006, 0.004 ) * sceneTime;
    vec3  ph = imgLod( uv + tilt * 0.01, 1.0 );
    float phw = clamp( photoP, 0.0, 1.0 );
    vec3  base = mix( vec3( 0.55 ), ph, 0.3 + 0.6 * phw ) * 0.5;
    vec3  col = base * ( 0.6 + 0.6 * luma( ph ) )
                + rainbow * ( 0.35 + 0.8 * spec ) * ( 0.6 + 0.6 * swell ) * mix( 1.0, 0.5 + luma( ph ), phw * 0.6 );
    // Sparkle on the sharpest ridges.
    float ridge = smoothstep( 0.85, 1.0, h0 / 0.94 );
    col += vec3( 1.0 ) * ridge * spec * ( 0.3 + 1.2 * hi );
    col *= 1.0 - 0.25 * ridge;
    finish( col );
}
