#version 330 core
/*****************************************************************************\
 *                              HexbinDensityMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEXBIN DENSITY MOSAIC: a hexagon binning: the photo is counted in honeycombs, and each cell shows the density of
 *  the pixels in its colour as a raised shading; the size of the cells glides so the picture walks from fine to
 *  coarse and back.
 *
 *  The cells' heights follow how much structure the photo has under each cell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the cell size glides (integrated)
 *    audioSwell   -> the height of the relief
 *
 *  Knobs: sizeP (the largest cell), hueP.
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float big = 18.0 + 22.0 * clamp( sizeP, 0.0, 1.0 );
    float sb = exp( mix( log( 5.0 ), log( big ), 0.5 + 0.5 * sin( 0.05 * sceneTime + 0.03 * audioAdvance ) ) );
    float S = sb * px;
    vec2  q = fc / S;
    vec2  r = vec2( 1.0, 1.7320508 );
    vec2  h = r * 0.5;
    vec2  a = mod( q, r ) - h;
    vec2  b = mod( q - h, r ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  id = q - gv;
    vec2  cc = id * S;
    vec2  uvc = ( cc - 0.5 * resolution ) / resolution.y * 0.85 + 0.5;
    float lod = log2( sb ) - 0.2;
    vec3  c = imgLod( uvc, lod );
    float m2 = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        float ang = 1.5707963 * float( i );
        m2 += abs( luma( imgLod( uvc + 0.4 * sb / 270.0 * vec2( cos( ang ), sin( ang ) ), lod - 1.0 ) ) - luma( c ) );
    }
    float dens = clamp( m2 * 3.0, 0.0, 1.0 );
    float hd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) );
    float rim = smoothstep( 0.5, 0.42, hd );
    float rel = 1.0 + ( 0.45 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ) * ( dens - 0.4 ) * ( 0.6 - hd * 1.1 );
    vec3  col = c * rel * rim + ( 1.0 - rim ) * vec3( 0.03 );
    finish( col * 1.15 );
}
