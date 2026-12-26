#version 330 core
/*****************************************************************************\
 *                              PollenTubeGrowthTips.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLLEN TUBE GROWTH TIPS: pollen tubes: tubes grow from pollen grains through the tissue towards the ovules, with
 *  a calcium pulse at the tip; the photo is the tissue, and the tubes grow with the advance and branch.
 *
 *  Fourteen tubes rise from the lower edge on wavy paths, each growing to its tip (and then restarting from the
 *  bottom, slowly faded), a branch splits off higher up, and a ring of light pulses at every tip.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the tubes grow (integrated)
 *    audioSwell   -> the growth rate (the length reached) and the pulse
 *
 *  Knobs: sizeP (the thickness of the tubes), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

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
    vec3  tissue = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  col = tissue * 0.5;
    float g = 0.012 * audioAdvance + 0.018 * sceneTime;
    float th = 0.004 + 0.006 * clamp( sizeP, 0.0, 1.0 );
    float swl = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    for ( int k = 0; k < 14; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 6.1 ) );
        float x0 = ( h.x - 0.5 ) * asp * 0.95;
        float cyc = fract( g * ( 0.6 + 0.6 * h.y ) + h.x );
        float ytip = -0.5 + 1.15 * cyc * swl + 0.0;
        float alive = smoothstep( 0.0, 0.06, cyc ) * ( 1.0 - smoothstep( 0.84, 1.0, cyc ) ); // grown out, it withers
        float ph = 6.2831853 * h.y;
        float kx = 3.0 + 4.0 * h.x;
        float y = p.y;
        float xc = x0 + 0.07 * sin( kx * y + ph ) + 0.03 * sin( 2.3 * kx * y + 2.0 * ph );
        float ybr = -0.5 + 0.55 * ( 0.3 + 0.5 * h.x );
        float xb = xc + ( y > ybr ? 0.35 * ( h.y - 0.5 ) * ( y - ybr ) : 0.0 );
        float d = abs( p.x - xc );
        float on = step( -0.5, y ) * step( y, ytip );
        float db = abs( p.x - xb );
        float onb = step( ybr, y ) * step( y, ytip ) * ( y > ybr ? 1.0 : 0.0 );
        float tube = ( 1.0 - smoothstep( th * 0.6, th, d ) ) * on;
        tube = max( tube, ( 1.0 - smoothstep( th * 0.5, th * 0.8, db ) ) * onb * step( 0.5, h.y + 0.2 ) );
        float tipd = length( vec2( p.x - ( xc + ( y > ybr ? 0.0 : 0.0 ) ), p.y - ytip ) );
        float tip = exp( -tipd * tipd / 0.0004 );
        float ring = ( 1.0 - smoothstep( 0.0, 0.01, abs( tipd - 0.03 - 0.02 * sin( 6.0 * g * 3.0 + fk ) ) ) ) * 0.5;
        vec3  tc = mix( vec3( luma( tissue ) ), tissue, 1.4 ) * 1.5 + 0.1;
        col = mix( col, tc, tube * 0.85 * alive );
        col += vec3( 1.0, 0.9, 0.5 ) * ( tip + ring * step( p.y, ytip + 0.05 ) ) * 0.7 * swl * alive;
    }
    finish( col );
}
