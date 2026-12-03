#version 330 core
/*****************************************************************************\
 *                              SnakeScaleKeelRows.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SNAKE SCALE KEEL ROWS: snake skin: keeled scales in rows that gape apart when the body bends; the photo colours
 *  the scales, and the bend runs as a wave over the skin.
 *
 *  The scales overlap like roof tiles (the lower rows lie over the upper ones), every scale has a central keel and
 *  a shaded rim, and the rows slide sideways by a wave that bends the skin.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the bending wave runs over the skin (integrated)
 *    audioSpread  -> the number of keels per scale (smoothed: one, two, three)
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
    float S = 0.09 + 0.07 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    float row0 = floor( q.y );
    float best_y = 1e3;
    vec3  col = vec3( 0.03 );
    float bend = 0.5;
    for ( int dr = -2; dr <= 1; ++dr )
    {
        float row = row0 + float( dr );
        float wv = sin( 0.45 * row - 0.04 * audioAdvance - 0.08 * sceneTime );
        float off = 0.5 * mod( row, 2.0 ) + 0.35 * wv;
        float cx0 = floor( q.x - off + 0.5 );
        for ( int dc = -1; dc <= 1; ++dc )
        {
            float cxi = cx0 + float( dc );
            vec2  cen = vec2( cxi + off, row );
            vec2  d = q - cen;
            float w = 0.62;
            float sd = pow( abs( d.x ) / w, 2.0 ) + pow( max( d.y + 0.5, 0.0 ) / 1.15, 2.0 ) * 1.0;
            if ( d.y > -0.5 && d.y < 0.9 && abs( d.x ) < w && sd < 1.0 && row < best_y + 1e-3 )
            {
                best_y = row;
                vec3 c = imgLod( cen * S * 0.85 + 0.5, 1.5 );
                c = mix( vec3( luma( c ) ), c, 1.35 );
                float keels = 1.0 + floor( 2.0 * clamp( audioSpread, 0.0, 1.0 ) );
                float keel = 1.0 - smoothstep( 0.0, 0.08, abs( fract( d.x * keels * 0.9 + 0.5 ) - 0.5 ) / keels );
                float rim = smoothstep( 0.7, 1.0, sd );
                float shade = 0.5 + 0.7 * ( 1.0 - clamp( ( d.y + 0.5 ) / 1.3, 0.0, 1.0 ) );
                col = c * shade * ( 1.0 - 0.45 * rim ) * ( 0.85 + 0.35 * keel ) * 1.15;
            }
        }
    }
    finish( col );
}
