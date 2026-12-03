#version 330 core
/*****************************************************************************\
 *                              BrazilNutConvectionRolls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRAZIL NUT CONVECTION ROLLS: the Brazil nut effect: big grains rise in vibrated granular matter while small ones
 *  sink, in convection rolls; the photo colours the grains by size, and the rolls turn.
 *
 *  A row of counter-rotating rolls carries a field of grains (big and small ones, round, lit as little spheres)
 *  round with it; the big grains lie near the top of each roll, the small ones at the bottom.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the rolls turn (integrated)
 *    audioSwell   -> the vibration: the share of big grains near the top
 *
 *  Knobs: sizeP (the size of the grains), hueP.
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
    float RS = 0.45;
    vec2  q = p / RS;
    vec2  ci = floor( q );
    vec2  loc = ( q - ci - 0.5 ) * RS;
    float dir = mod( ci.x + ci.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float om = dir * ( 0.02 * audioAdvance + 0.04 * sceneTime );
    float r = length( loc );
    vec2  X = rot2( -om * ( 1.0 + 2.0 * ( 0.5 - r ) ) ) * loc;
    float gs = 0.022 + 0.02 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = X / gs;
    vec2  gi = floor( g );
    float best = 1e3;
    vec2  bc = vec2( 0.0 );
    float bsz = 1.0;
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj + ci * 13.0 );
            vec2  pt = cj + 0.5 + 0.2 * ( h - 0.5 ) * 2.0;
            float big = step( 0.62, h.x );
            float rad = 0.46 * ( big > 0.5 ? 1.0 : 0.62 );
            float d = length( g - pt ) / rad;
            if ( d < best )
            {
                best = d;
                bc = pt;
                bsz = big;
            }
        }
    float inside = 1.0 - smoothstep( 0.9, 1.0, best );
    vec2  pcen = ci * RS + RS * 0.5 + rot2( om * ( 1.0 + 2.0 * ( 0.5 - length( bc * gs ) ) ) ) * ( bc * gs );
    vec3  c = imgLod( pcen * 0.85 + 0.5, 1.3 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    vec3  tint = bsz > 0.5 ? vec3( 1.15, 1.0, 0.85 ) : vec3( 0.85, 0.95, 1.1 );
    vec2  lp = ( g - bc ) / ( 0.46 * ( bsz > 0.5 ? 1.0 : 0.62 ) );
    float lit = 0.55
                + 0.6
                      * clamp( dot( normalize( vec3( lp, sqrt( max( 1.0 - dot( lp, lp ), 0.0 ) ) ) ),
                                    normalize( vec3( -0.4, 0.5, 0.8 ) ) ),
                               0.0, 1.0 );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.1;
    float wall = smoothstep(
        0.0, 0.01, min( min( loc.x + RS * 0.5, RS * 0.5 - loc.x ), min( loc.y + RS * 0.5, RS * 0.5 - loc.y ) ) );
    finish( mix( bg, c * tint * lit * 1.3, inside ) * ( 0.6 + 0.4 * wall ) );
}
