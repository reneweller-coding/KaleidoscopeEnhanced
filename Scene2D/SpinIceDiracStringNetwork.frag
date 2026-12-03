#version 330 core
/*****************************************************************************\
 *                              SpinIceDiracStringNetwork.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPIN ICE DIRAC STRING NETWORK: spin ice: spins on the edges of a lattice, whose ice rules are broken by
 *  monopoles that are joined by Dirac strings; the picture shows a lattice of photo in which chains of flipped
 *  spins run between pairs of monopoles.
 *
 *  Every edge is a short bar with an arrowhead; the bars on four strings (between four pairs of wandering
 *  monopoles) are flipped, and shine brighter.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the monopoles wander (integrated)
 *    audioSpread  -> the number of monopole pairs (smoothed)
 *
 *  Knobs: sizeP (the size of the lattice), hueP.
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
    float S = 0.07 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec2  f = fract( g );
    float t = 0.03 * audioAdvance + 0.04 * sceneTime;
    float np = 2.0 + 2.0 * clamp( audioSpread, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.5 ) * 0.18;
    for ( int e = 0; e < 2; ++e )
    {
        vec2  a = e == 0 ? vec2( f.x - 0.5, f.y ) : vec2( f.y - 0.5, f.x );
        float along = e == 0 ? f.x - 0.5 : f.y - 0.5;
        float across = e == 0 ? f.y : f.x;
        float flip = 0.0;
        for ( int k = 0; k < 4; ++k )
        {
            float fk = float( k );
            vec2  h = hash22( vec2( fk, 13.0 ) );
            vec2  A = floor(
                vec2( 10.0 * sin( t * ( 0.6 + h.x ) + 6.28 * h.y ), 6.0 * cos( t * ( 0.5 + h.y ) + 6.28 * h.x ) ) );
            vec2  B = floor( vec2( 10.0 * sin( t * ( 0.5 + h.y ) + 3.0 + 6.28 * h.x ),
                                   6.0 * cos( t * ( 0.7 + h.x ) + 2.0 + 6.28 * h.y ) ) );
            float on = clamp( np - fk, 0.0, 1.0 );
            float xlo = min( A.x, B.x );
            float xhi = max( A.x, B.x );
            float ylo = min( A.y, B.y );
            float yhi = max( A.y, B.y );
            if ( e == 0 && abs( gi.y - A.y ) < 0.5 && gi.x >= xlo && gi.x < xhi )
                flip = max( flip, on );
            if ( e == 1 && abs( gi.x - B.x ) < 0.5 && gi.y >= ylo && gi.y < yhi )
                flip = max( flip, on );
        }
        float h2 = hash21( gi + vec2( float( e ) * 7.0, 3.0 ) );
        float dir = ( h2 < 0.5 ? 1.0 : -1.0 ) * ( flip > 0.5 ? -1.0 : 1.0 );
        vec3  c = imgLod( ( gi + 0.5 ) * S * 0.85 + 0.5, 1.2 );
        c = mix( vec3( luma( c ) ), c, 1.4 );
        float bar = ( 1.0 - smoothstep( 0.03, 0.08, abs( across - 0.5 ) ) )
                    * ( 1.0 - smoothstep( 0.4, 0.45, abs( along ) ) );
        float ah = abs( along * dir - 0.28 );
        float head = ( 1.0 - smoothstep( 0.0, 0.03, abs( abs( across - 0.5 ) - ah * 0.9 - 0.0 ) ) ) * step( ah, 0.14 )
                     * step( 0.0, 0.14 - ah );
        float shape = max( bar, head * 0.8 );
        float bright = flip > 0.5 ? 1.6 : 0.8;
        vec3  ec = flip > 0.5 ? mix( c, vec3( 1.0, 0.7, 0.35 ), 0.5 ) : c;
        col = mix( col, ec * bright, shape );
    }
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 13.0 ) );
        vec2  A = floor(
            vec2( 10.0 * sin( t * ( 0.6 + h.x ) + 6.28 * h.y ), 6.0 * cos( t * ( 0.5 + h.y ) + 6.28 * h.x ) ) );
        float on = clamp( np - fk, 0.0, 1.0 );
        float d = length( g - A - 0.0 );
        col += vec3( 1.0, 0.3, 0.2 ) * exp( -d * d / 0.06 ) * on * 0.8;
    }
    finish( col * 1.1 );
}
