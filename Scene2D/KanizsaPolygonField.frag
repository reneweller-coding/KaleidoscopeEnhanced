#version 330 core
/*****************************************************************************\
 *                              KanizsaPolygonField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KANIZSA POLYGON FIELD: illusory contours: discs with a wedge cut out ("pac-men") stand at the corners of a
 *  regular polygon, their cuts facing in, and between them the eye sees the polygon as a bright body lifted from
 *  the ground, its edges drawn where there are none.
 *
 *  A lattice of such polygons fills the picture; they turn, and the number of corners changes by gliding (each
 *  corner fades in as the polygon grows another).  The discs are the photo's dark tones on a bright ground cut from
 *  the photo.  The corners follow the key, the turn the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of corners (fading in and out, 3 to 8)
 *    audioPhase      -> the polygons turn (integrated)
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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
    float s = 0.62 - 0.2 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / s + 0.5 );
    vec2  d = p - cell * s;
    float rot = 0.12 * audioPhase + 0.015 * sceneTime + 0.4 * hash21( cell );
    float nn = 3.5 + 4.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance + 1.7 * hash21( cell ) ) );
    float disc = 0.0;
    for ( int k = 0; k < 9; ++k )
    {
        float fk = float( k );
        float w = clamp( nn - fk, 0.0, 1.0 );
        float n = max( nn, 3.0 );
        float ang = rot + 6.2831853 * fk / n;
        vec2  v = 0.27 * s * vec2( cos( ang ), sin( ang ) );
        vec2  e = d - v;
        float da = abs( mod( atan( e.y, e.x ) - ( ang + 3.1415927 ) + 3.1415927, 6.2831853 ) - 3.1415927 );
        float half0 = 1.5707963 - 3.1415927 / n;
        float cut = smoothstep( half0 - 0.04, half0 + 0.04, da );
        disc = max( disc, w * smoothstep( 0.006, -0.006, length( e ) - 0.14 * s ) * cut );
    }
    vec3 c = imgLod( p * 0.8 + 0.5, 1.5 );
    vec3 bg = mix( imgLod( p * 0.8 + 0.5, 3.5 ), vec3( 1.0 ), 0.55 );
    finish( mix( bg, c * 0.15, disc ) );
}
