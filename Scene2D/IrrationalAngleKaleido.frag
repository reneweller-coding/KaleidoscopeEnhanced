#version 330 core
/*****************************************************************************\
 *                              IrrationalAngleKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  IRRATIONAL ANGLE KALEIDO: two mirrors at the angle pi over the golden ratio: their reflections never close up,
 *  and the photo covers itself in ever new fans, as many as the number of reflections allows; the fans are dense,
 *  the photo seen in thousands of orientations at once.
 *
 *  The angle glides lightly around the irrational value with the chords of the music and the number of reflections
 *  follows the spectral spread (a deeper level fades in).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the angle glides around pi over phi
 *    audioSpread     -> the depth of the reflections (a deeper level fading in)
 *
 *  Knobs: zoomP (the zoom into the photo), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpread;      ///< Spectral spread, 0..1.

uniform float zoomP; ///< Zoom knob, 0..1.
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

/**  The photo seen through two mirrors after a number of reflections.
 *
 * @param p    The pixel. (in)
 * @param al   The angle between the mirrors. (in)
 * @param dep  The number of reflections. (in)
 *
 * @return
 *   The colour.
 **/
vec3 twoMirrors( vec2 p, float al, int dep )
{
    vec2 n2 = vec2( -sin( al ), cos( al ) );
    for ( int i = 0; i < 16; ++i )
    {
        if ( i >= dep )
            break;
        p.y = abs( p.y );
        float d = dot( p, n2 );
        if ( d < 0.0 )
            p -= 2.0 * d * n2;
    }
    return imgLod( rot2( 0.01 * sceneTime ) * p * ( 0.8 + 0.8 * clamp( zoomP, 0.0, 1.0 ) ) * 0.8 + 0.5, 0.7 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float al = 3.1415927 / 1.6180339 + 0.05 * sin( 0.45 * audioHarmAdvance );
    float D = 3.0 + 9.0 * clamp( audioSpread, 0.0, 1.0 );
    int   d0 = int( floor( D ) );
    finish( mix( twoMirrors( p, al, d0 ), twoMirrors( p, al, d0 + 1 ), smoothstep( 0.0, 1.0, fract( D ) ) ) * 1.05 );
}
