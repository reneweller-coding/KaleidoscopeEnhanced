#version 330 core
/*****************************************************************************\
 *                              KMeansPaletteVoronoi.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  K MEANS PALETTE VORONOI: a decomposition by k colour centres: the picture is divided into cells by the nearest
 *  palette colour, the centres wander on slow orbits, and the cell boundaries swing with them; every cell carries
 *  the colour of the photo at its centre and the photo shines through it, so the picture is half photo, half
 *  palette.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the centres wander: the music carries them (integrated)
 *    audioKick    -> the borders light up (light only)
 *    audioSwell   -> how much of the palette (against the photo) is shown
 *
 *  Knobs: sizeP (the radius of the orbits), hueP.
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
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float R = 0.35 + 0.35 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.025 * sceneTime + 0.6 * sceneAdvance;
    float d1 = 1e3;
    float d2 = 1e3;
    vec2  best = vec2( 0.0 );
    for ( int k = 0; k < 14; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 3.7 ) );
        vec2  cen = R * vec2( 1.5 * sin( ( 0.6 + h.x ) * t + 6.28 * h.y ), cos( ( 0.5 + h.y ) * t + 6.28 * h.x ) );
        float d = length( p - cen );
        if ( d < d1 )
        {
            d2 = d1;
            d1 = d;
            best = cen;
        }
        else if ( d < d2 )
            d2 = d;
    }
    vec3 pal = imgLod( best * 0.85 + 0.5, 3.2 );
    pal = mix( vec3( luma( pal ) ), pal, 1.25 );
    vec3  ph = imgLod( p * 0.85 + 0.5, 0.5 );
    float mixv = 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = mix( ph, pal * ( 0.8 + 0.4 * smoothstep( 0.0, 0.5, d1 ) ), mixv );
    float border = smoothstep( 0.0, 0.012, d2 - d1 );
    finish( ( col * ( 0.3 + 0.7 * border ) + pal * ( 1.0 - border ) * 0.45 * clamp( audioKick, 0.0, 1.0 ) ) * 1.15 );
}
