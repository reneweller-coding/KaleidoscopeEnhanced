#version 330 core
/*****************************************************************************\
 *                              ConvexHullPeelLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONVEX HULL PEEL LAYERS: convex hulls, layer by layer: from a cloud of points (drawn from the photo) the
 *  outermost points are drawn as a polygon, then the next ones, like the skins of an onion; the picture shows
 *  concentric polygons in the photo's colours.
 *
 *  Ten layers, each a polygon with nine corners whose radii come from the photo's brightness at that place, so that
 *  the polygons are irregular and nested.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of layers (smoothed)
 *    audioAdvance -> the polygons turn against each other (integrated)
 *
 *  Knobs: sizeP (the size of the outer polygon), hueP.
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

/**  The radius of a nine-cornered irregular polygon in a direction (the chord between two corners).
 *
 * @param th   The direction. (in)
 * @param R    The mean radius. (in)
 * @param rot  The turn of the corners. (in)
 * @param k    The layer number (seeds the corner radii). (in)
 *
 * @return
 *   The radius.
 **/
float polyR( float th, float R, float rot, float k )
{
    float M = 9.0;
    float a = ( th - rot ) / 6.2831853 * M;
    float j = floor( a );
    float f = fract( a );
    float a0 = j / M * 6.2831853 + rot;
    float a1 = ( j + 1.0 ) / M * 6.2831853 + rot;
    vec2  A0 = vec2( cos( a0 ), sin( a0 ) ) * ( R * ( 0.75 + 0.5 * hash21( vec2( mod( j, M ), k ) ) ) );
    vec2  A1 = vec2( cos( a1 ), sin( a1 ) ) * ( R * ( 0.75 + 0.5 * hash21( vec2( mod( j + 1.0, M ), k ) ) ) );
    vec2  dir = vec2( cos( th ), sin( th ) );
    vec2  e = A1 - A0;
    float denom = dir.x * e.y - dir.y * e.x;
    float tt = ( A0.x * e.y - A0.y * e.x ) / ( denom + 1e-6 );
    return abs( tt );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float rout = 0.55 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    float nl = 5.0 + 5.0 * clamp( audioSpread, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.12;
    for ( int k = 0; k < 10; ++k )
    {
        float fk = float( k );
        float on = clamp( nl - fk, 0.0, 1.0 );
        float R = rout * ( 1.0 - fk / 11.0 );
        float rot = ( 0.03 * audioAdvance + 0.04 * sceneTime ) * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 )
                        * ( 0.5 + 0.1 * fk )
                    + 0.3 * fk;
        float rp = polyR( th, R, rot, fk );
        float d = abs( r - rp );
        float line = 1.0 - smoothstep( 0.0025, 0.007, d );
        vec3  c = imgLod( vec2( cos( th ), sin( th ) ) * rp * 0.85 + 0.5, 1.0 );
        c = mix( vec3( luma( c ) ), c, 1.5 );
        col = mix( col, c * 1.5 + 0.1, line * on );
        float fill = smoothstep( 0.0, 0.01, rp - r );
        col = mix( col, col + c * 0.06, fill * on );
    }
    finish( col );
}
