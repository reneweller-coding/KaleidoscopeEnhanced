#version 330 core
/*****************************************************************************\
 *                              LambWaveGuidePhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LAMB WAVE GUIDE PHOTO: Lamb waves in a plate: symmetric and antisymmetric modes, each with a dispersion of its
 *  own -- the slow flexural mode that turns to a surface wave at high frequency, the fast extensional mode, and the
 *  higher modes that appear only above their cut-off frequency -- which lie on top of one another and draw streaky
 *  patterns of interference in the photo.
 *
 *  The number of modes follows the key (a new mode fading in).  The plate rings on with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of modes (a new one fading in)
 *    audioAdvance    -> the plate rings on (integrated)
 *    audioSwell      -> the size of the waves
 *
 *  Knobs: plateP (the thickness of the plate), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float plateP; ///< Plate knob: the thickness of the plate, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
    float tt = 0.5 * sceneTime + 0.4 * audioAdvance;
    float nm = 1.5 + 2.5 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float thick = 0.6 + 0.8 * clamp( plateP, 0.0, 1.0 );
    float A = 0.2 * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  D = vec2( 0.0 ), G = vec2( 0.0 ), V = vec2( 0.0 );
    for ( int m = 0; m < 4; ++m )
    {
        float fm = float( m );
        float wm = clamp( nm - fm, 0.0, 1.0 );
        for ( int i = 0; i < 8; ++i )
        {
            float fi = float( i ) + 8.0 * fm;
            vec3  h = vec3( hash11( fi * 3.17 + 0.3 ), hash11( fi * 7.31 + 1.1 ), hash11( fi * 1.93 + 5.7 ) );
            float k = 3.0 * exp( h.x * 2.4 ) / thick;
            float th = 6.2831853 * h.y;
            vec2  dir = vec2( cos( th ), sin( th ) );
            float w = m == 0 ? 0.04 * k * k / sqrt( 1.0 + 0.02 * k * k )
                             : ( m == 1 ? 1.6 * k / sqrt( 1.0 + 0.1 * k )
                                        : sqrt( pow( 4.0 + 3.0 * fm, 2.0 ) + 1.6 * k * k ) );
            float ph = k * dot( p, dir ) - w * tt + 6.2831853 * h.z;
            // (the waves whose phase runs more than a quarter turn a frame fade out since 04.12.2026: the fastest
            // modes moved the photo's fine detail by a quarter of their period a frame, and where the music's
            // advance surged on a kick they aliased -- blinking tiles on the bench with the event piece, on the kick)
            // (the amplitude falls with the wavenumber as 1 / (1 + 0.5 k) since the evening of 04.12.2026, 0.15 k until
            // then: a short wave moved the photo by more than its own length over its period -- the map folded over,
            // and the folds slid on every frame, the fine detail in them aliasing: the shimmer measure 1.05)
            float a = wm * A / ( 1.0 + 0.5 * k ) * ( 1.0 - smoothstep( 35.0, 60.0, w ) );
            D += a * dir * cos( ph );
            G += a * k * dir * cos( ph );
            V += a * w * dir * sin( ph );
        }
    }
    // The photo at the mip of its scale on the screen and of the way the waves carry it in a frame of 1/30 s (the
    // clock runs at ~0.9 with the music's advance), whichever is coarser -- since 04.12.2026, a fixed 0.7 until then:
    // at 360 lines the photo is shrunk some 2.4 times, and the waves moved its detail by several pixels a frame (20
    // tile frames on the catalogue bench with the event piece, the photo's fine detail blinking where they ran).
    float tex_h = float( textureSize( tex0, 0 ).y );
    float lod_px = log2( max( 0.8 * tex_h / resolution.y, 1.0 ) );
    float mv = length( V ) * ( 0.9 / 30.0 ) * 0.8 * tex_h;
    vec3  c = imgLod( ( p + D ) * 0.8 + 0.5, max( max( 0.7, lod_px ), log2( max( mv, 1.0 ) ) ) );
    vec3  n = normalize( vec3( -G * 0.3, 1.0 ) );
    float lam = clamp( dot( n, normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0, 1.0 );
    finish( c * ( 0.6 + 0.5 * lam ) );
}
