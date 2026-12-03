#version 330 core
/*****************************************************************************\
 *                              RomanescoConeSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROMANESCO CONE SPIRALS: the romanesco: cones in Fibonacci spirals, every cone itself made of cones; the photo
 *  sets the colour of the tips, and the spirals turn with the growth.
 *
 *  Points sit at the golden angle on a spreading disc, each is the tip of a cone shaded like a little pyramid, and
 *  the divergence angle breathes a little round the golden angle so the arms of the spirals reorder slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the growth: the whole turns (integrated)
 *    audioHarmAdvance -> the divergence angle breathes round the golden angle (integrated)
 *
 *  Knobs: sizeP (the size of the cones), hueP.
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
    float cs = 0.028 + 0.022 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float phi = 2.39996323 + 0.012 * sin( 0.04 * audioHarmAdvance + 0.015 * sceneTime );
    float rot = 0.02 * audioAdvance + 0.015 * sceneTime;
    vec2  q = rot2( -rot ) * p;
    float r = length( q );
    float n0 = ( r / cs ) * ( r / cs );
    float dmin = 1e3;
    float bestn = 0.0;
    vec2  bestp = vec2( 0.0 );
    float lo = max( floor( n0 ) - 30.0, 0.0 );
    for ( int i = 0; i < 64; ++i )
    {
        float n = lo + float( i );
        float rr = cs * sqrt( n );
        float a = n * phi;
        vec2  pt = rr * vec2( cos( a ), sin( a ) );
        float d = length( q - pt );
        if ( d < dmin )
        {
            dmin = d;
            bestn = n;
            bestp = pt;
        }
    }
    float R = cs * 0.95;
    float cone = clamp( 1.0 - dmin / R, 0.0, 1.0 );
    vec2  lp = ( q - bestp ) / R;
    vec3  c = imgLod( rot2( rot ) * bestp * 0.85 + 0.5, 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    float shade = 0.55
                  + 0.6
                        * clamp( dot( normalize( vec3( lp, 1.0 - dmin / R ) ), normalize( vec3( -0.4, 0.5, 0.8 ) ) ),
                                 0.0, 1.0 );
    vec3  col = c * shade * ( 0.6 + 0.6 * cone ) * 1.15 * smoothstep( 0.0, 0.1, cone + 0.05 );
    finish( col );
}
