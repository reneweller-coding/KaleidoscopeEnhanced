#version 330 core
/*****************************************************************************\
 *                              ElectrowettingDropletArray.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ELECTROWETTING DROPLET ARRAY: electrowetting: a lattice of electrodes moves drops from field to field; the
 *  picture shows drops of photo that move on a lattice, merge and split.
 *
 *  Each lattice cell holds a drop that hops to a neighbouring cell in soft steps; where two drops touch, they fuse
 *  by their field, and every drop is a lens on the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the size of the drops
 *    audioAdvance -> the hopping goes on (integrated)
 *
 *  Knobs: sizeP (the size of the electrodes), hueP.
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
    float S = 0.16 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec2  f = fract( g );
    float t = 0.1 * audioAdvance + 0.15 * sceneTime;
    float field = 0.0;
    vec2  cen = vec2( 0.0 );
    float wsum = 0.0;
    float rr = 0.26 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    for ( int dy = -2; dy <= 2; ++dy )
        for ( int dx = -2; dx <= 2; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            float hp = t + h.x * 4.0;
            float k = floor( hp );
            // to the next electrode and back: the round ends where the next one starts, whichever way that goes
            float fr = smoothstep( 0.1, 0.4, fract( hp ) ) * ( 1.0 - smoothstep( 0.6, 0.9, fract( hp ) ) );
            float hh = hash21( cj + k * 3.7 );
            vec2  dir = hh < 0.25
                            ? vec2( 1.0, 0.0 )
                            : ( hh < 0.5 ? vec2( -1.0, 0.0 ) : ( hh < 0.75 ? vec2( 0.0, 1.0 ) : vec2( 0.0, -1.0 ) ) );
            float alive = step( 0.25, hash21( cj + 7.0 ) );
            vec2  pt = cj + 0.5 + dir * fr;
            vec2  d = g - pt;
            float fl = alive * exp( -dot( d, d ) / ( rr * rr ) * 1.6 );
            field += fl;
            cen += pt * fl;
            wsum += fl;
        }
    cen /= max( wsum, 1e-3 );
    float inside = smoothstep( 0.42, 0.5, field );
    float gridl = 1.0 - smoothstep( 0.0, 0.02, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    vec3  bg = imgLod( p * 0.85 + 0.5, 0.8 );
    vec2  magn = ( cen * S ) * 0.85 + 0.5 - ( g - cen ) * S * 0.85 * 1.4;
    vec3  lens = imgLod( magn, 0.6 );
    lens = mix( vec3( luma( lens ) ), lens, 1.35 );
    vec3 col = bg * 0.45 + vec3( 0.3, 0.35, 0.4 ) * gridl * 0.25;
    col = mix( col, lens * 1.25, inside );
    finish( col );
}
