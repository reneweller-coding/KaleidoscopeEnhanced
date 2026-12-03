#version 330 core
/*****************************************************************************\
 *                              BarCanonLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BAR CANON LAYERS: a canon of four layers: the photo in four windows, each following the same slow path through
 *  the phrase one bar later than the one before, turned and scaled a little more; every layer echoes the movement
 *  of the one before it, so the picture is a motion played four times in staggered entries.
 *
 *  The path closes at the end of the phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the path through the phrase (the layers follow it one bar apart)
 *    audioSwell      -> the layers' opacity
 *
 *  Knobs: sizeP (the size of the windows), hueP.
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


/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/**  The path of a layer through the phrase.
 *
 * @param ph  The phrase's phase of this layer, any value. (in)
 *
 * @return
 *   The window's centre.
 **/
vec2 canonPath( float ph )
{
    return 0.3 * vec2( sin( 6.2831853 * ph ), 0.7 * sin( 6.2831853 * 2.0 * ph + 0.8 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float ph = rhyPhrase();
    float sz = 0.9 + 0.5 * clamp( sizeP, 0.0, 1.0 );
    vec3  col = imgLod( ( p + 0.1 * canonPath( ph ) ) * 0.8 + 0.5, 0.6 ) * 0.8;
    for ( int k = 1; k < 5; ++k )
    {
        float fk = float( k );
        float pk = ph - fk / 8.0;
        vec2  cen = canonPath( pk );
        float ang = 0.4 * sin( 6.2831853 * pk ) + 0.12 * fk;
        vec2  q = rot2( -ang ) * ( p - cen );
        float hs = 0.46 * sz * ( 1.0 - 0.16 * fk );
        vec2  d = abs( q ) - vec2( hs * 1.5, hs ) + 0.04;
        float inside = smoothstep( 0.04, 0.0, max( d.x, d.y ) );
        vec3  c = imgLod( q * ( 0.9 + 0.12 * fk ) * 0.8 + 0.5 + 0.2 * cen, 0.6 );
        col = mix( col, c * 1.1, inside * ( 0.55 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) );
    }
    finish( col );
}
