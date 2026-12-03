#version 330 core
/*****************************************************************************\
 *                              StreamgraphLayersFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STREAMGRAPH LAYERS FLOW: a streamgraph: the photo is cut into layers by colour class, and they flow as surging
 *  bands from left to right in the width of the respective amount of colour, in a snake of waves.
 *
 *  Each layer takes the photo's colours where it flows, and the stack is centred, so the whole picture rises and
 *  falls like one body.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the surging runs on: the music carries most of the flow (integrated; without music it creeps)
 *    audioSwell   -> the depth of the waves
 *    audioKick    -> the layers' crests light up (light only)
 *
 *  Knobs: sizeP (the number of layers), hueP.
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
    float asp = resolution.x / resolution.y;
    float xn = p.x / asp + 0.5;
    float n = 5.0 + 3.0 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.012 * sceneTime + 0.6 * sceneAdvance;
    float kick = clamp( audioKick, 0.0, 1.0 );
    float dep = 0.3 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    float w[8];
    float tot = 0.0;
    for ( int k = 0; k < 8; ++k )
    {
        float fk = float( k );
        float v = 0.5 + 0.5 * sin( 6.0 * xn + 2.1 * fk + 7.0 * t );
        v *= 0.55 + 0.45 * sin( 3.0 * xn - 1.3 * fk - 4.0 * t + 1.0 );
        float l = luma( imgLod( vec2( xn, ( fk + 0.5 ) / 8.0 ) * 0.85 + 0.075, 2.5 ) );
        w[k] = ( fk < n ? 1.0 : 0.0 ) * ( 0.25 + dep * v + 0.5 * l );
        tot += w[k];
    }
    float scale = 0.8 / max( tot, 1e-3 );
    float yb = -0.4 * ( 1.0 + 0.0 * dep ) + 0.0;
    float cum = -0.5 * tot * scale + 0.06 * sin( 3.0 * xn + 5.0 * t );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.12;
    for ( int k = 0; k < 8; ++k )
    {
        float y0 = cum;
        float y1 = cum + w[k] * scale;
        cum = y1;
        float dm = ( p.y - 0.5 * ( y0 + y1 ) ) / max( 0.5 * ( y1 - y0 ), 1e-3 );
        float al = ( 1.0 - smoothstep( 0.92, 1.0, abs( dm ) ) ) * step( 0.001, w[k] );
        vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
        float fk = float( k );
        c = mix( c, c.gbr, 0.15 * mod( fk, 3.0 ) );
        float crest = max( 1.0 - dm * dm, 0.0 );
        c *= 0.75 + 0.35 * sqrt( crest ) + 0.35 * kick * crest * crest;
        col = mix( col, c * 1.15, al );
    }
    finish( col );
}
