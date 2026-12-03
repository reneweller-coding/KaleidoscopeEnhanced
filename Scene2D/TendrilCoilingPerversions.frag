#version 330 core
/*****************************************************************************\
 *                              TendrilCoilingPerversions.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TENDRIL COILING PERVERSIONS: tendril helices: a plant tendril that winds round a support has a "perversion" in
 *  the middle, where the handedness of the helix changes; the picture shows hundreds of tendrils in screw form with
 *  such reversals.
 *
 *  Sixteen tendrils, each drawn as two strands (front and back) of a helix whose phase runs up to a reversal point
 *  and back down above it; the photo colours the strands.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread      -> the pitch of the helices (the number of turns), smoothed
 *    audioAdvance     -> the place of the reversals wanders (integrated)
 *
 *  Knobs: sizeP (the thickness of the strands), hueP.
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
    float asp = resolution.x / resolution.y;
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.2;
    float kk = 12.0 + 12.0 * clamp( audioSpread, 0.0, 1.0 );
    float th = 0.006 + 0.01 * clamp( sizeP, 0.0, 1.0 );
    for ( int k = 0; k < 16; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 3.3 ) );
        float x0 = ( ( fk + 0.5 ) / 16.0 - 0.5 ) * asp * 0.98;
        float yp = 0.35 * sin( 0.03 * audioAdvance + 0.015 * sceneTime + 6.2831853 * h.x ) + 0.2 * ( h.y - 0.5 );
        float A = 0.035 + 0.02 * h.y;
        float y = p.y;
        float ph = y < yp ? kk * y : kk * ( 2.0 * yp - y );
        ph += 6.2831853 * h.x;
        for ( int s = 0; s < 2; ++s )
        {
            float off = s == 0 ? 0.0 : 3.1415927;
            float xs = x0 + A * sin( ph + off );
            float depth = cos( ph + off );
            float d = abs( p.x - xs );
            float w = th * ( 0.7 + 0.5 * depth );
            float al = 1.0 - smoothstep( w * 0.6, w, d );
            vec3  c = imgLod( vec2( xs * 0.85 / asp * 1.0 + 0.5 + 0.0, y * 0.85 + 0.5 ), 0.8 );
            c = mix( vec3( luma( c ) ), c, 1.4 );
            col = mix( col, c * ( 0.55 + 0.6 * ( 0.5 + 0.5 * depth ) ) * 1.3,
                       al * ( 0.55 + 0.45 * ( 0.5 + 0.5 * depth ) ) );
        }
        float pv = exp( -pow( ( p.y - yp ) / 0.012, 2.0 ) ) * ( 1.0 - smoothstep( 0.0, A * 1.5, abs( p.x - x0 ) ) );
        col += vec3( 1.0, 0.9, 0.6 ) * pv * 0.25;
    }
    finish( col );
}
