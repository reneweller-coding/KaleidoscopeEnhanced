#version 330 core
/*****************************************************************************\
 *                              FareyIdealTriangles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FAREY IDEAL TRIANGLES: the Farey diagram in the upper half-plane: ideal triangles between fractions, each the
 *  same hyperbolic triangle seen under the modular group, in every one the photo, ever narrower toward the real
 *  axis at the bottom of the picture where the fractions crowd.
 *
 *  The picture is the modular tessellation: every point is moved back into the fundamental domain by translations
 *  and inversions, and the photo is read there; thin bright lines are the domain's walls.  The domain's translation
 *  wanders with the drive of the music, the depth of the reduction follows the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the half-plane slides along the real axis (integrated)
 *    audioSpread     -> the depth of the reduction (finer triangles fading in)
 *
 *  Knobs: scaleP (the scale of the half-plane), hueP.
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

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The picture of one state of the reduction: the photo in the reduced point, the triangles' walls and their turn.
 *
 * @param z      The reduced point in the half-plane. (in)
 * @param flip   How many inversions the reduction took (its parity shades the triangle). (in)
 * @param steps  How many steps the reduction took (the photo's level of detail). (in)
 *
 * @return
 *   The colour.
 *
 * One function for both pictures of the level that fades in (main()): the modulation moves each number of the source
 * on its own (ShaderModScan), and written out twice only one copy moved -- the two pictures differed by it, and the
 * picture jumped whenever a level came or went (ChairTilingZoom on the review bench: the whole frame 18 % brighter
 * from one frame to the next, 03.12.2026).
 **/
vec3 fareyShown( vec2 z, float flip, float steps )
{
    z.x -= floor( z.x + 0.5 );
    float wall = min( abs( abs( z.x ) - 0.5 ), abs( length( z ) - 1.0 ) );
    vec2  uv = vec2( 0.5 + z.x * 0.9, 0.5 - ( z.y - 1.3 ) * 0.5 );
    return imgLod( uv, 0.8 + 0.1 * steps ) * ( 0.85 + 0.15 * mod( flip, 2.0 ) ) + 0.35 * smoothstep( 0.02, 0.0, wall );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sc = 1.2 + 2.5 * clamp( scaleP, 0.0, 1.0 );
    vec2  z = vec2( p.x * sc + 0.05 * audioAdvance + 0.01 * sceneTime, ( p.y + 0.5 + 0.01 ) * sc );
    float flip = 0.0;
    float steps = 0.0;
    // The last step of the reduction fades in (w_last): the picture one step short of it is kept and mixed with it.
    // As a whole number of steps (6 + int(8.0 * spread)) the deepest triangles came and went from one frame to the
    // next whenever the sound's spread crossed an eighth (02.12.2026).
    // (Eight levels over the spread's range, as ever.  A first version of the fade showed three frames at 26 times
    // their neighbourhood in 21 s on the review bench and was taken for the spread moving too fast; it was the
    // modulation moving one of two copies of a number -- see fareyShown().)
    float D = 6.0 + 8.0 * clamp( audioSpread, 0.0, 1.0 );
    vec2  z_par = z;
    float flip_par = 0.0;
    float steps_par = 0.0;
    float w_last = 1.0;
    for ( int i = 0; i < 14; ++i )
    {
        float w = clamp( D - float( i ), 0.0, 1.0 );
        if ( w <= 0.0 )
            break;
        z_par = z;
        flip_par = flip;
        steps_par = steps;
        w_last = w;
        z.x -= floor( z.x + 0.5 );
        float n2 = dot( z, z );
        if ( n2 < 1.0 )
        {
            z = vec2( -z.x, z.y ) / n2;
            flip += 1.0;
        }
        steps += 1.0;
    }
    float depth = smoothstep( 0.0, 0.05, p.y + 0.5 );
    vec3  shown = fareyShown( z, flip, steps );
    if ( w_last < 1.0 )
        shown = mix( fareyShown( z_par, flip_par, steps_par ), shown, w_last );
    finish( shown * mix( 0.5, 1.1, depth ) );
}
