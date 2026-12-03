#version 330 core
/*****************************************************************************\
 *                              BogoliubovShockFronts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BOGOLIUBOV SHOCK FRONTS: waves in a superfluid: long waves run at a constant speed of sound, short ones faster,
 *  in proportion to the square of the wave number (Bogoliubov's dispersion); a source moving faster than sound
 *  leaves a cone of shock fronts, the Mach cone, whose fine ripples run ahead of it in the cone's edge.
 *
 *  Three sources move over the picture and every one draws its wake: the photo is shifted by the wakes and shaded
 *  by their slopes.  The speed of the sources follows the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the speed of the sources (above the speed of sound)
 *    audioAdvance    -> the sources move (integrated)
 *
 *  Knobs: waveP (the strength of the wakes), hueP.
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

uniform float waveP; ///< Wave knob.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.02 * sceneTime + 0.06 * audioAdvance;
    float c0 = 1.0;
    // the sources' speed over the sound's, 1.55 to 1.85 with the swell (1.25 to 2.65 until 03.12.2026): the speed sets
    // every wave number of the wake, a wave number times the place is a phase, and while the swell moved the
    // whole pattern ran -- 18 bursts in 21 s on the last bench of that day, the frame's light unchanged
    float V = c0 * ( 1.55 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) );
    float thm = acos( clamp( c0 / V, 0.0, 1.0 ) );
    float A = 0.012 + 0.03 * clamp( waveP, 0.0, 1.0 );
    vec2  D = vec2( 0.0 );
    for ( int s = 0; s < 3; ++s )
    {
        float fs = float( s );
        vec2  pos = vec2( 0.6 * sin( 1.0 * t + 2.0 * fs ), 0.3 * sin( 1.37 * t + 1.3 * fs ) );
        vec2  vel = vec2( 0.6 * cos( 1.0 * t + 2.0 * fs ), 0.3 * 1.37 * cos( 1.37 * t + 1.3 * fs ) );
        float va = atan( vel.y, vel.x );
        vec2  rel = rot2( -va ) * ( p - pos );
        float eta = 0.0;
        vec2  grd = vec2( 0.0 );
        for ( int j = 0; j < 24; ++j )
        {
            float u = ( float( j ) + 0.5 ) / 24.0;
            float th = ( u * 2.0 - 1.0 ) * thm * 0.98;
            float k = 2.0 * sqrt( max( V * V * cos( th ) * cos( th ) - c0 * c0, 0.0 ) ) * 14.0;
            vec2  kv = k * vec2( cos( th ), sin( th ) );
            float ph = dot( kv, rel );
            float wgt = ( 1.0 - abs( u * 2.0 - 1.0 ) * 0.5 ) / ( 1.0 + 0.04 * k );
            eta += wgt * sin( ph );
            grd += wgt * cos( ph ) * kv;
        }
        float behind = smoothstep( 0.1, -0.2, rel.x );
        // the wake with the source's speed: the two components of its velocity pass near zero together now and then,
        // its direction turns over within a few frames there, and the wake behind it -- the photo bent over a third
        // of the frame -- turned with it (the catalogue bench, 03.12.2026)
        float moving = smoothstep( 0.05, 0.25, length( vel ) );
        D += A * ( rot2( va ) * grd ) * 0.02 * behind * 3.0 * moving;
    }
    vec3 c = imgLod( ( p + D ) * 0.8 + 0.5, 0.7 );
    finish( c * ( 0.8 + 0.2 * clamp( length( D ) * 25.0, 0.0, 1.0 ) ) * 1.08 );
}
