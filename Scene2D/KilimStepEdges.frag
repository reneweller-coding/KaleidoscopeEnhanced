#version 330 core
/*****************************************************************************\
 *                              KilimStepEdges.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KILIM STEP EDGES: the stepped edges of a kilim: the photo drawn in 45-degree steps of yarn, colour by colour
 *  with interlocking teeth, in five yarn colours taken from the photo itself.
 *
 *  Every step is a diamond of yarn; where two colours meet the edge climbs in stairs.  The step width follows the
 *  spectrum's width and the interlocking teeth the music's phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the width of the steps (finer yarn as the spectrum widens)
 *    audioPhase      -> the teeth between the colours shift (integrated)
 *
 *  Knobs: stepP (the base step width), toothP (how strongly the colours interlock), hueP.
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

uniform float stepP;  ///< Step knob: the base step width, 0..1.
uniform float toothP; ///< Tooth knob: how strongly the colours interlock, 0..1.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    vec2  uv0 = p * 0.8 + 0.5;
    float t = sceneTime * 0.1 + 0.8 * audioPhase;
    float N = 26.0 + 30.0 * ( 1.0 - clamp( stepP, 0.0, 1.0 ) ) * ( 1.0 - 0.3 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = rot2( 0.7853982 ) * p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    float teeth = ( 0.1 + 0.3 * clamp( toothP, 0.0, 1.0 ) ) * sin( 1.7 * cell.x + 2.3 * cell.y + t );
    vec2  cc = ( cell + 0.5 + teeth * 0.5 );
    vec2  cp = rot2( -0.7853982 ) * ( cc / N );
    vec3  c = imgLod( cp * 0.8 + 0.5, 2.0 );
    vec3  pal[5];
    pal[0] = imgLod( vec2( 0.2, 0.25 ), 5.0 );
    pal[1] = imgLod( vec2( 0.78, 0.22 ), 5.0 );
    pal[2] = imgLod( vec2( 0.5, 0.5 ), 5.0 );
    pal[3] = imgLod( vec2( 0.22, 0.78 ), 5.0 );
    pal[4] = imgLod( vec2( 0.8, 0.8 ), 5.0 );
    float best = 9.0;
    vec3  yarn = c;
    for ( int i = 0; i < 5; ++i )
    {
        float d = dot( c - pal[i], c - pal[i] );
        if ( d < best )
        {
            best = d;
            yarn = pal[i];
        }
    }
    yarn = mix( yarn, c, 0.35 );
    float stp = smoothstep( 0.5, 0.36, max( abs( f.x ), abs( f.y ) ) );
    vec3  col = yarn * ( 0.7 + 0.5 * stp ) * ( 0.85 + 0.15 * cos( 6.2831853 * f.x ) * cos( 6.2831853 * f.y ) );
    finish( col * 1.1 );
}
