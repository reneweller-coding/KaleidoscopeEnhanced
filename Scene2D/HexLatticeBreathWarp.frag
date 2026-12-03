#version 330 core
/*****************************************************************************\
 *                              HexLatticeBreathWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEX LATTICE BREATH WARP: a hexagonal net whose points contract and expand in turn, like a honeycomb under
 *  pressure: neighbouring cells breathe a third of a breath apart, so that the photo, stretched on the net, swells
 *  and shrinks cell by cell in a slow rolling pattern with soft walls between the cells.
 *
 *  The breathing runs once through every bar and its strength follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the breathing runs once a bar
 *    audioSwell      -> the strength of the breathing
 *
 *  Knobs: cellP (the size of the cells), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float cellP; ///< Cell size knob, 0..1.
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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.2 - 0.09 * clamp( cellP, 0.0, 1.0 );
    float qa = ( 0.57735 * p.x - 0.33333 * p.y ) / s;
    float ra = ( 0.66667 * p.y ) / s;
    vec3  cu = vec3( qa, -qa - ra, ra );
    vec3  rc = floor( cu + 0.5 );
    vec3  df = abs( rc - cu );
    if ( df.x > df.y && df.x > df.z )
        rc.x = -rc.y - rc.z;
    else if ( df.y > df.z )
        rc.y = -rc.x - rc.z;
    else
        rc.z = -rc.x - rc.y;
    vec2  c0 = s * vec2( 1.73205 * ( rc.x + 0.5 * rc.z ), 1.5 * rc.z );
    float bar = rhyBar();
    float amp = 0.3 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec2  D = vec2( 0.0 );
    float ws = 0.0;
    for ( int k = -1; k < 6; ++k )
    {
        vec2 ck = c0;
        vec3 rk = rc;
        if ( k >= 0 )
        {
            float a = 1.0471976 * float( k );
            ck = c0 + s * 1.73205 * vec2( cos( a ), sin( a ) );
        }
        float qk = ( 0.57735 * ck.x - 0.33333 * ck.y ) / s, rk2 = ( 0.66667 * ck.y ) / s;
        float col = mod( floor( qk + 0.5 ) - floor( rk2 + 0.5 ) + 30.0, 3.0 );
        float b = amp * sin( 6.2831853 * bar + 2.0943951 * col );
        float d2 = dot( p - ck, p - ck );
        float wk = exp( -d2 / ( 0.9 * s * s ) );
        D += wk * b * ( p - ck );
        ws += wk;
    }
    D /= max( ws, 1e-4 );
    vec3  c = imgLod( ( p + D ) * 0.8 + 0.5, 0.7 );
    float edge = smoothstep( 0.0, 0.06 * s, 0.866 * s - length( p - c0 ) );
    finish( c * 1.08 );
}
