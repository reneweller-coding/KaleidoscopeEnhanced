#version 330 core
/*****************************************************************************\
 *                              RadarChartPolygonBreath.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RADAR CHART POLYGON BREATH: radar charts: the photo is divided into twelve sectors whose means form a polygon;
 *  many polygons on top of each other (for parts of the photo) breathe with their measured values.
 *
 *  Each polygon carries the mean colour of its part of the photo, and the spokes behind them give a web of rings
 *  and rays.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the windows of the photo slide, so the polygons change shape (integrated)
 *    audioSwell       -> the breathing of the polygons
 *
 *  Knobs: sizeP (the size of the polygons), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
    float r = length( p );
    float a = atan( p.y, p.x );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.2;
    float web = 0.0;
    for ( int i = 1; i <= 4; ++i )
        web += 1.0 - smoothstep( 0.0, 0.004, abs( r - 0.1 * float( i ) * ( 0.8 + 0.4 * clamp( sizeP, 0.0, 1.0 ) ) ) );
    web += ( 1.0 - smoothstep( 0.0, 0.01, abs( fract( a / 6.2831853 * 12.0 + 0.5 ) - 0.5 ) * r ) )
           * smoothstep( 0.5, 0.3, r );
    col += vec3( 0.5, 0.55, 0.6 ) * web * 0.18;
    float u = a / 6.2831853 * 12.0;
    float k0 = floor( u );
    float fk = fract( u );
    float rs = 0.22 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float br = 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    for ( int m = 0; m < 5; ++m )
    {
        float fm = float( m );
        vec2 win = 0.5
                   + 0.22
                         * vec2( sin( 0.13 * audioHarmAdvance + 1.7 * fm ), cos( 0.11 * audioHarmAdvance + 2.3 * fm ) );
        float v0 = 0.0;
        float v1 = 0.0;
        for ( int j = 0; j < 2; ++j )
        {
            float kk = mod( k0 + float( j ), 12.0 );
            float ang = ( kk + 0.5 ) / 12.0 * 6.2831853;
            vec3  c = imgLod( win + 0.1 * vec2( cos( ang ), sin( ang ) ), 2.0 );
            float v = luma( c );
            if ( j == 0 )
                v0 = v;
            else
                v1 = v;
        }
        float v = mix( v0, v1, fk );
        float rm = rs * ( 0.5 + 1.1 * v ) * br * ( 0.55 + 0.12 * fm );
        vec3  cm = imgLod( win, 3.0 );
        cm = mix( vec3( luma( cm ) ), cm, 1.4 );
        float fill = 1.0 - smoothstep( rm - 0.004, rm, r );
        float line = 1.0 - smoothstep( 0.0, 0.004, abs( r - rm ) );
        col = mix( col, cm, fill * 0.22 );
        col = mix( col, cm * 1.4, line * 0.85 );
    }
    finish( col * 1.15 );
}
