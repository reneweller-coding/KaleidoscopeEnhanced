#version 330 core
/*****************************************************************************\
 *                              WireframeRidgeScan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WIREFRAME RIDGE SCAN: a wire mesh over the photo whose height is the brightness and whose lines are visible only
 *  where it climbs; the mesh turns slowly.
 *
 *  A ray is marched over the height field (brightness as height), at the hit point the lines of the grid in terrain
 *  space are drawn, and they glow where the slope is steep and fade on the flats.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of lines (smoothed)
 *    audioAdvance -> the mesh turns (integrated)
 *
 *  Knobs: sizeP (the height of the relief), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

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

/**  The height of the terrain: the photo's brightness.
 *
 * @param xz  The terrain coordinate. (in)
 *
 * @return
 *   The height.
 **/
float terr( vec2 xz )
{
    return luma( imgLod( xz * 0.5 * 0.85 + 0.5, 2.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float ang = 0.015 * audioAdvance + 0.02 * sceneTime;
    float A = 0.35 + 0.35 * clamp( sizeP, 0.0, 1.0 );
    vec3  ro = vec3( 1.45 * sin( ang ), 1.05, -1.45 * cos( ang ) );
    vec3  fw = normalize( vec3( 0.0, 0.1, 0.0 ) - ro );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) );
    vec3  up = cross( fw, rt );
    vec3  rd = normalize( fw + p.x * 1.1 * rt + p.y * 1.1 * up );
    float t = 0.5;
    float hit = 0.0;
    vec3  pos = ro;
    float prev_d = 1.0;
    for ( int i = 0; i < 64; ++i )
    {
        pos = ro + rd * t;
        float h = terr( pos.xz ) * A;
        float d = pos.y - h;
        if ( d < 0.0 && abs( pos.x ) < 1.0 && abs( pos.z ) < 1.0 )
        {
            hit = 1.0;
            break;
        }
        t += max( d * 0.5, 0.025 );
        if ( t > 6.0 )
            break;
    }
    vec3 col = imgLod( p * 0.85 + 0.5, 3.0 ) * 0.08 + vec3( 0.01, 0.015, 0.03 );
    if ( hit > 0.5 )
    {
        float e = 0.02;
        float h0 = terr( pos.xz ) * A;
        float hx = terr( pos.xz + vec2( e, 0.0 ) ) * A - h0;
        float hz = terr( pos.xz + vec2( 0.0, e ) ) * A - h0;
        float slope = length( vec2( hx, hz ) ) / e;
        float K = 12.0 + 18.0 * clamp( audioSpread, 0.0, 1.0 );
        vec2  gv = abs( fract( pos.xz * K * 0.5 ) - 0.5 );
        float line = 1.0 - smoothstep( 0.0, 0.06 + 0.0 * slope, min( gv.x, gv.y ) );
        vec3  c = imgLod( pos.xz * 0.5 * 0.85 + 0.5, 1.0 );
        c = mix( vec3( luma( c ) ), c, 1.4 );
        float vis = smoothstep( 0.05, 0.6, slope * 1.2 + 0.2 );
        col = c * 0.12 + c * 1.8 * line * vis + vec3( 0.25, 0.35, 0.5 ) * line * 0.2;
    }
    finish( col );
}
