#version 330 core
/*****************************************************************************\
 *                              WovenCaneHexagonWebbing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WOVEN CANE HEXAGON WEBBING: cane webbing: the hexagonal weave of rattan, in which three directions of thread
 *  make holes; the photo shines through the holes and colours the threads, and the light glides across the weave.
 *
 *  Three sets of strands at sixty degrees, over and under, leave hexagonal openings; the photo is seen through the
 *  openings, the strands are lit like cylinders by a light that wanders.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the width of the holes (smoothed)
 *    audioAdvance -> the light glides (integrated)
 *
 *  Knobs: sizeP (the size of the weave), hueP.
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
    float S = 0.07 + 0.06 * clamp( sizeP, 0.0, 1.0 );
    float la = 0.02 * audioAdvance + 0.04 * sceneTime;
    vec2  ld = vec2( cos( la ), sin( la ) );
    float wdt = 0.16 + 0.1 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) );
    float strand = 0.0;
    vec3  scol = vec3( 0.0 );
    float depth = 0.0;
    float best = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float a = 1.0471976 * fk + 0.2618;
        vec2  ax = vec2( cos( a ), sin( a ) );
        vec2  nx = vec2( -ax.y, ax.x );
        float s = dot( p, nx ) / S;
        float u = dot( p, ax ) / S;
        float fr = fract( s ) - 0.5;
        float over = 0.5 + 0.5 * sin( 6.2831853 * ( u * 0.5 + fk / 3.0 ) );
        float cyl = sqrt( max( 1.0 - ( fr / wdt ) * ( fr / wdt ), 0.0 ) );
        float on = 1.0 - smoothstep( wdt * 0.85, wdt, abs( fr ) );
        float z = over * 0.6 + fk * 0.001;
        if ( on > 0.0 && z > depth )
        {
            depth = z;
            best = on;
            float lit = 0.4
                        + 0.7
                              * clamp( dot( vec2( cyl * sign( fr ), 0.0 ) + 0.0, vec2( 1.0, 0.0 ) ) * 0.0
                                           + dot( ld, nx ) * fr / wdt * 0.5 + 0.5 * cyl,
                                       0.0, 1.0 );
            vec3  c = imgLod( p * 0.85 + 0.5 + 0.02 * fk, 1.2 );
            c = mix( vec3( luma( c ) ), c, 1.2 );
            scol = mix( vec3( 0.55, 0.38, 0.2 ), c * 1.1, 0.35 ) * lit * ( 0.7 + 0.5 * over );
        }
    }
    vec3 thru = imgLod( p * 0.85 + 0.5, 0.8 );
    thru = mix( vec3( luma( thru ) ), thru, 1.3 );
    vec3 col = mix( thru * 1.1 + vec3( 0.05 ), scol * 1.3, best );
    finish( col );
}
