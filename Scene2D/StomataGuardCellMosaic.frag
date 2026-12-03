#version 330 core
/*****************************************************************************\
 *                              StomataGuardCellMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STOMATA GUARD CELL MOSAIC: stomata: bean-shaped pairs of guard cells in a mosaic of epidermis cells that open
 *  and close; the photo colours the cells, and the degrees of opening run through the leaf in waves.
 *
 *  The epidermis is a field of jittered cells with thin walls, a third of the cells holds a stoma (a pair of
 *  crescents round a slit), and the slits widen and narrow as a wave runs over the leaf.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the degree of opening
 *    sceneAdvance -> the wave of opening runs through the leaf and the cells shift against each other: the music
 *                    carries both (integrated)
 *    audioKick    -> the guard cells' rims light up (light only)
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
    float S = 0.12 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float d1 = 1e3;
    float d2 = 1e3;
    vec2  best = vec2( 0.0 );
    vec2  best_id = vec2( 0.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.3 * ( h - 0.5 ) * 2.0
                       + 0.1
                             * vec2( sin( 2.5 * sceneAdvance + 0.1 * sceneTime + 6.2831853 * h.x ),
                                     cos( 2.1 * sceneAdvance + 0.08 * sceneTime + 6.2831853 * h.y ) );
            float d = length( g - pt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best = pt;
                best_id = cj;
            }
            else if ( d < d2 )
                d2 = d;
        }
    vec3 c = imgLod( best * S * 0.85 + 0.5, 1.8 );
    c = mix( vec3( luma( c ) ), c, 1.25 );
    vec3  col = c * ( 0.6 + 0.4 * smoothstep( 0.0, 0.45, d1 ) ) * 1.2;
    float h0 = hash21( best_id + 7.0 );
    float wall = smoothstep( 0.0, 0.05, d2 - d1 );
    col *= 0.45 + 0.55 * wall;
    if ( h0 < 0.4 )
    {
        float ang = 6.2831853 * hash21( best_id + 1.3 );
        vec2  q = rot2( ang ) * ( g - best );
        float wv = 0.5 + 0.5 * sin( 0.7 * best_id.x + 0.5 * best_id.y - 0.05 * sceneTime - 3.0 * sceneAdvance );
        float op = clamp( 0.1 + 0.55 * clamp( audioSwell, 0.0, 1.0 ) + 0.5 * wv, 0.0, 1.0 );
        float a = 0.36;
        float b = 0.21;
        float ell = ( q.x / a ) * ( q.x / a ) + ( q.y / b ) * ( q.y / b );
        float slit = abs( q.y ) < op * b * 0.65 * ( 1.0 - ( q.x / a ) * ( q.x / a ) ) ? 1.0 : 0.0;
        float inside = ( 1.0 - smoothstep( 0.9, 1.0, ell ) );
        float rim = 1.0 - smoothstep( 0.0, 0.06, abs( ell - 0.92 ) );
        vec3  guard = mix( c, vec3( 0.5, 0.9, 0.45 ) * ( 0.5 + 0.7 * luma( c ) ), 0.45 ) * 1.25;
        col = mix( col, guard, inside );
        col = mix( col, vec3( 0.03 ), inside * slit * 0.92 );
        col += vec3( 0.8, 0.95, 0.6 ) * rim * ( 0.25 + 0.35 * clamp( audioKick, 0.0, 1.0 ) );
    }
    finish( col );
}
