#version 330 core
/*****************************************************************************\
 *                              EuclideanPhotoRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EUCLIDEAN PHOTO RINGS: four rings, each carrying a Euclidean rhythm -- three in eight, five in eight, seven in
 *  twelve, five in sixteen -- the hits of the rings are windows into the photo, and the rings turn through one
 *  another, a flash at the top as each hit passes the pointer; where the rings are dark only a faint ghost of the
 *  photo stays.
 *
 *  With the spectral spread more hits join each ring (crossing over).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the rings turn a whole number of times in a phrase (so the pattern closes)
 *    audioSpread     -> more hits per ring, crossing over
 *    audioBarPhase   -> a soft pulse over the whole bar
 *
 *  Knobs: ringP (the width of the rings), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float ringP; ///< Ring knob, 0..1.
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
/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/**  Whether a step is a hit in the Euclidean rhythm of h hits in n steps.
 *
 * @param k  The step. (in)
 * @param n  The number of steps. (in)
 * @param h  The number of hits. (in)
 *
 * @return
 *   1 for a hit, otherwise 0.
 **/
float eucHit( int k, int n, int h )
{
    return ( ( k * h ) % n ) < h ? 1.0 : 0.0;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float r = length( p ), a = atan( p.y, p.x );
    float ph = rhyPhrase();
    float sp = smoothstep( 0.25, 0.75, clamp( audioSpread, 0.0, 1.0 ) );
    float w = 0.03 + 0.03 * clamp( ringP, 0.0, 1.0 );
    vec3  col = imgLod( uv, 3.0 ) * 0.3;
    vec3  c = imgLod( uv, 0.6 );
    float top = exp( -pow( ( mod( a - 1.5707963 + 3.1415927, 6.2831853 ) - 3.1415927 ) / 0.12, 2.0 ) );
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        float rc = 0.13 + 0.105 * fi;
        int   n = i == 0 ? 8 : ( i == 1 ? 8 : ( i == 2 ? 12 : 16 ) );
        int   h = i == 0 ? 3 : ( i == 1 ? 5 : ( i == 2 ? 7 : 5 ) );
        float m = i == 0 ? 2.0 : ( i == 1 ? -3.0 : ( i == 2 ? 4.0 : -2.0 ) );
        float ang = a - 6.2831853 * m * ph;
        float s = ( ang / 6.2831853 + 1.0 ) * float( n );
        float sf = mod( s, float( n ) );
        int   k = int( sf );
        float fk = fract( sf );
        float hit = mix( eucHit( k, n, h ), eucHit( k, n, h + 2 ), sp );
        float arc = smoothstep( 0.0, 0.1, fk ) * smoothstep( 1.0, 0.9, fk );
        float band = smoothstep( w, w - 0.012, abs( r - rc ) );
        col += smoothstep( w + 0.006, w, abs( r - rc ) ) * 0.025;
        col = mix( col, c * ( 1.0 + 0.8 * hit * top ), band * hit * arc );
    }
    col = mix( col, c * 1.2, smoothstep( 0.045, 0.035, r ) );
    finish( col * ( 0.95 + 0.15 * sin( 6.2831853 * rhyBar() ) ) );
}
