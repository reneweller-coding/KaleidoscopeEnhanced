#version 330 core
/*****************************************************************************\
 *                              PeanoCurveWeaveTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PEANO CURVE WEAVE TILES: the Peano curve: a curve that divides a square into nine parts and runs through all of
 *  them in serpentine lines; the picture shows the photo in stripes that follow the curve and get finer with every
 *  level, with a wandering number of levels.
 *
 *  Every pixel finds its place on the curve through the base-three digits of its position, and the photo is read
 *  along the curve like a ribbon.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the number of levels glides (the levels are cross-faded)
 *    audioAdvance     -> the ribbon slides along the curve (integrated)
 *
 *  Knobs: sizeP (the size of the square), hueP.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/**  The place of a point of the unit square along the Peano curve (the base-three digits, with the reflections).
 *
 * @param q  The point. (in)
 * @param L  The level. (in)
 *
 * @return
 *   The position on the curve 0..1.
 **/
float peano( vec2 q, int L )
{
    float idx = 0.0;
    float sc = 1.0;
    bool  fx = false;
    bool  fy = false;
    for ( int k = 0; k < 6; ++k )
    {
        if ( k >= L )
            break;
        vec2  g = clamp( floor( q * 3.0 ), 0.0, 2.0 );
        vec2  f = q * 3.0 - g;
        float cx = g.x;
        float cy = g.y;
        if ( fx )
            cx = 2.0 - cx;
        if ( fy )
            cy = 2.0 - cy;
        float d = cx * 3.0 + ( mod( cx, 2.0 ) > 0.5 ? 2.0 - cy : cy );
        sc /= 9.0;
        idx += d * sc * 9.0 / 9.0;
        bool oddx = mod( cx, 2.0 ) > 0.5;
        bool oddy = mod( cy, 2.0 ) > 0.5;
        if ( oddx )
            fy = !fy;
        if ( oddy )
            fx = !fx;
        q = f;
        sc = sc;
        idx = idx;
    }
    return idx;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 1.0 + 0.4 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = clamp( vec2( p.x / ( S * 0.9 ) * 0.5625 + 0.5, p.y / ( S * 0.9 ) + 0.5 ), 0.001, 0.999 );
    float lf = 2.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.04 * sceneTime + 1.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
    int   l0 = int( floor( lf ) );
    float f = smoothstep( 0.0, 1.0, fract( lf ) );
    float a = peano( q, l0 );
    float b = peano( q, l0 + 1 );
    float t = mix( a, b, f );
    float slide = 0.01 * audioAdvance + 0.02 * sceneTime;
    vec2  uv = vec2( t * 3.0 + slide, 0.5 + 0.28 * sin( 6.2831853 * t * 1.0 + 0.5 * slide ) ); // the photo there and
                                                                                               // back
    vec3  c = richOf( uv, 3.0 );
    vec3  pc = richOf( p * 0.85 + 0.5, 1.5 );
    vec3  col = mix( c, pc, 0.25 );
    float edge = 0.85 + 0.15 * cos( 60.0 * t );
    finish( col * edge * 1.15 );
}
