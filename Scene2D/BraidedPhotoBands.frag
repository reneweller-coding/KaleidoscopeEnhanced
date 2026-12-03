#version 330 core
/*****************************************************************************\
 *                              BraidedPhotoBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRAIDED PHOTO BANDS: the photo in four plaits that are plaited anew without end: each plait is a band of the
 *  picture, a different window of it, running down the screen and crossing the others over and under; the crossings
 *  are shaded round like rope.
 *
 *  The plaiting runs with the music's phase and the bands widen with the spectrum.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the plaiting runs on (integrated)
 *    audioSpread     -> the bands' width
 *
 *  Knobs: swingP (how far the plaits swing), shiftP (how different the four windows are), hueP.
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

uniform float swingP; ///< Swing knob: how far the plaits swing, 0..1.
uniform float shiftP; ///< Shift knob: how different the four windows are, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.15 + 1.2 * audioPhase;
    float hw = 0.07 + 0.05 * clamp( audioSpread, 0.0, 1.0 );
    float swing = 0.12 + 0.18 * clamp( swingP, 0.0, 1.0 );
    float col_id = floor( ( p.x + 0.35 ) / 0.7 );
    float px = p.x - 0.7 * col_id;
    vec3  best = imgLod( p * 0.8 + 0.5, 4.0 ) * 0.28;
    float best_z = -9.0;
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        float ph = 3.14159265 * 0.5 * fi;
        float xc = ( fi - 1.5 ) * 0.04 + swing * sin( 6.2831853 * 0.9 * p.y - t + ph );
        float dx = px - xc;
        float z = cos( 6.2831853 * 0.9 * p.y * 2.0 - 2.0 * t + 2.0 * ph );
        float inside = smoothstep( hw, hw * 0.85, abs( dx ) );
        if ( inside > 0.01 && z > best_z )
        {
            vec2  win = ( hash22( vec2( fi + 4.0 * col_id, 2.0 ) ) - 0.5 ) * ( 0.15 + 0.6 * clamp( shiftP, 0.0, 1.0 ) );
            vec3  c = imgLod( vec2( 0.5 + dx * 1.2 + 0.3 * col_id, p.y * 0.8 + 0.5 ) + win, 0.5 );
            float rnd = sqrt( max( 1.0 - ( dx / hw ) * ( dx / hw ), 0.0 ) );
            best = mix( best, c * ( 0.55 + 0.6 * rnd ), inside );
            best_z = z;
        }
    }
    finish( best * 1.1 );
}
