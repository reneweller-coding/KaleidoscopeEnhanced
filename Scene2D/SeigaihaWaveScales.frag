#version 330 core
/*****************************************************************************\
 *                              SeigaihaWaveScales.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SEIGAIHA WAVE SCALES: seigaiha, the Japanese wave pattern: overlapping arcs, each wave made of concentric rings;
 *  the photo colours the rings, and the scales wander like a swell over the surface, with a breathing overlap.
 *
 *  The rows are staggered, the lower rows lie over the upper ones, and every wave shows rings of three or more
 *  bands whose colour comes from the photo at the wave's centre.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the overlap of the scales (the radius against the spacing)
 *    sceneAdvance -> the swell wanders: the music carries most of the drift (integrated; without music it creeps)
 *    audioKick    -> the rings' white lines light up (light only)
 *
 *  Knobs: sizeP (the size of the scales), hueP.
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
    float S = 0.13 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    float R = S * ( 0.58 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) );
    float sl = 0.02 * sceneTime + 1.1 * sceneAdvance;
    float kick = clamp( audioKick, 0.0, 1.0 );
    vec2  q = vec2( p.x + 0.0, p.y ) / S;
    float row0 = floor( q.y * 2.0 );
    float best_y = 1e3;
    vec3  col = vec3( 0.04 );
    float found = 0.0;
    for ( int dr = -2; dr <= 2; ++dr )
    {
        float row = row0 + float( dr );
        float cy = row * 0.5 * S;
        float stag = mod( row, 2.0 ) * 0.5;
        float cx0 = floor( q.x - stag - sl * ( 1.0 + 0.2 * mod( row, 3.0 ) ) + 0.5 );
        for ( int dc = -1; dc <= 1; ++dc )
        {
            float cxi = cx0 + float( dc );
            vec2  cen = vec2( ( cxi + stag + sl * ( 1.0 + 0.2 * mod( row, 3.0 ) ) ) * S, cy );
            float d = length( p - cen );
            if ( d < R && cy < best_y + 0.0 )
            {
                best_y = cy;
                float u = d / R;
                float ring = floor( u * 4.0 );
                float fr = fract( u * 4.0 );
                vec3  c = imgLod( cen * 0.85 + 0.5, 1.6 );
                c = mix( vec3( luma( c ) ), c, 1.35 );
                float tone = mod( ring, 2.0 ) < 0.5 ? 1.15 : 0.62;
                float line = smoothstep( 0.0, 0.1, fr ) * ( 1.0 - smoothstep( 0.9, 1.0, fr ) );
                col = c * tone * ( 0.5 + 0.5 * line ) * ( 0.85 + 0.2 * smoothstep( 1.0, 0.0, u ) );
                col += vec3( 0.9, 0.92, 1.0 ) * ( 1.0 - line ) * ( 0.18 + 0.3 * kick );
                found = 1.0;
            }
        }
    }
    finish( col * 1.15 );
}
