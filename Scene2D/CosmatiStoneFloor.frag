#version 330 core
/*****************************************************************************\
 *                              CosmatiStoneFloor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COSMATI STONE FLOOR: a Cosmati floor: marble in circles, guilloches and bands, with pieces of gold and glass;
 *  the photo gives the colour of the stones, and the circles and bands turn slowly against each other.
 *
 *  Every square holds a mosaic roundel of three rings of tesserae turning in opposite directions, the corners hold
 *  straight bands, and the lime joints are pale.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the number of bands (the rings' fineness) glides
 *    audioAdvance     -> the roundels turn (integrated)
 *
 *  Knobs: sizeP (the size of the squares), hueP.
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

/**  One ring of a roundel, laid in a given number of stones.
 *
 * @param ci     The roundel's cell. (in)
 * @param S      The cells' size. (in)
 * @param a      The angle round the roundel's centre. (in)
 * @param ring   The ring's number from the centre. (in)
 * @param ringw  A ring's width (of the roundel's radius). (in)
 * @param fr     The place across the ring, 0..1. (in)
 * @param rot    The roundels' turn. (in)
 * @param N      The number of stones in the ring (even: the angle's seam falls on a joint). (in)
 *
 * @return
 *   The colour.
 **/
vec3 ringStones( vec2 ci, float S, float a, float ring, float ringw, float fr, float rot, float N )
{
    float dirr = mod( ring, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float u = ( a + dirr * rot * ( 1.0 + ring ) ) / 6.2831853 * N;
    float k = floor( u );
    float fk = fract( u );
    float ac = ( k + 0.5 ) / N * 6.2831853 - dirr * rot * ( 1.0 + ring );
    vec2  cp = ( ci * S ) + ( 0.5 * S ) * ( ( ring + 0.5 ) * ringw ) * vec2( cos( ac ), sin( ac ) );
    vec3  c = imgLod( cp * 0.85 + 0.5, 1.3 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    // (the stones are numbered modulo their count, so one keeps its colour while it turns past the left)
    float gold = step( 0.9, hash21( vec2( mod( k, N ), ring + ci.x * 3.0 + ci.y * 5.0 ) ) );
    c = mix( c, vec3( 0.95, 0.75, 0.3 ), gold * 0.8 );
    float edge = smoothstep( 0.0, 0.1, fk ) * ( 1.0 - smoothstep( 0.9, 1.0, fk ) ) * smoothstep( 0.0, 0.1, fr )
                 * ( 1.0 - smoothstep( 0.9, 1.0, fr ) );
    return c * ( 0.45 + 0.65 * edge ) + vec3( 0.8, 0.77, 0.7 ) * ( 1.0 - edge ) * 0.35;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.3 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  d = ( q - ci ) * S;
    float r = length( d ) / ( 0.5 * S );
    float a = atan( d.y, d.x );
    float rot = 0.015 * audioAdvance + 0.012 * sceneTime;
    vec3  col;
    if ( r < 0.92 )
    {
        float ringw = 0.92 / 3.0;
        float ring = floor( r / ringw );
        float fr = fract( r / ringw );
        // The stones' number glides with the swell: one laying cross-faded into the next, two stones more.  (As
        // 10 + 6 ring + floor( 4 swell ) every ring was laid anew in one frame whenever the swell crossed a quarter --
        // four jumps in twenty seconds on the bench with the event piece, 03.12.2026 -- and an odd number left a
        // stone cut in two on the angle's seam.)
        float sw = 2.0 * clamp( audioSwell, 0.0, 1.0 );
        float lo = min( floor( sw ), 1.0 );
        float N = 10.0 + 6.0 * ring + 2.0 * lo;
        col = mix( ringStones( ci, S, a, ring, ringw, fr, rot, N ),
                   ringStones( ci, S, a, ring, ringw, fr, rot, N + 2.0 ), smoothstep( 0.3, 0.7, sw - lo ) );
    }
    else
    {
        float band = abs( fract( ( abs( d.x ) + abs( d.y ) ) / ( 0.12 * S * 2.0 ) + 0.5 * rot ) - 0.5 );
        vec3  c = imgLod( ( ci * S + d ) * 0.85 + 0.5, 1.5 );
        float st = smoothstep( 0.18, 0.22, band );
        col = mix( c * 0.5, vec3( 0.85, 0.82, 0.75 ) * 0.8, st * 0.55 );
        col *= 0.8 + 0.3 * hash21( floor( vec2( abs( d.x ), abs( d.y ) ) / ( 0.08 * S ) ) + ci );
    }
    finish( col * 1.15 );
}
