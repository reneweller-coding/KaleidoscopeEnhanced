#version 330 core
/*****************************************************************************\
 *                              LeatherGrainCreasePatina.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LEATHER GRAIN CREASE PATINA: leather: a grain of small pits, larger creases and a patina in edges and hollows;
 *  the photo colours the leather, and the creases move as if with a breath.
 *
 *  Small cells with a bump profile give the grain, ridged noise gives the creases (which swell and ebb), and the
 *  patina is darker in the hollows of the creases and along the cell edges.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the depth of the creases (the breath)
 *    audioAdvance -> the creases wander (integrated)
 *
 *  Knobs: sizeP (the grain size), hueP.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    float S = 0.018 + 0.02 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.01 * audioAdvance + 0.015 * sceneTime;
    float cr = 1.0 - abs( fbm( p * 3.0 + vec2( t, 0.0 ) ) - 0.5 ) * 2.0;
    float cr2 = 1.0 - abs( fbm( p * 7.0 + vec2( 4.0, -t ) ) - 0.5 ) * 2.0;
    float crease = pow( cr, 3.0 ) * 0.8 + pow( cr2, 4.0 ) * 0.4;
    float breath = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec2  q = p + 0.02 * breath * vec2( fbm( p * 3.0 + vec2( 1.0, t ) ) - 0.5, fbm( p * 3.0 + vec2( 7.0, -t ) ) - 0.5 );
    vec2  g = q / S;
    vec2  gi = floor( g );
    float d1 = 1e3;
    float d2 = 1e3;
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0;
            float d = length( g - pt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
            }
            else if ( d < d2 )
                d2 = d;
        }
    float pit = smoothstep( 0.0, 0.25, d2 - d1 );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  leather = mix( vec3( 0.35, 0.2, 0.12 ), c * 1.1, 0.5 );
    float shade = 0.65 + 0.35 * pit - 0.45 * crease * breath;
    float patina = smoothstep( 0.3, 0.9, crease ) * 0.4 + ( 1.0 - pit ) * 0.25;
    vec3  col = leather * shade * ( 1.0 - 0.35 * patina );
    float e = 0.004;
    float cx = ( 1.0 - abs( fbm( ( p + vec2( e, 0.0 ) ) * 3.0 + vec2( t, 0.0 ) ) - 0.5 ) * 2.0 ) - cr;
    col += vec3( 1.0, 0.9, 0.8 ) * max( cx / e * 0.02, 0.0 ) * 0.3 * breath;
    finish( col * 1.2 );
}
