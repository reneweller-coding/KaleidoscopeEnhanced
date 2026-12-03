#version 330 core
/*****************************************************************************\
 *                              FourBarLinkageCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOUR BAR LINKAGE CARPET: a carpet of four-bar linkages whose coupler points trace curves: a crank, a coupler and
 *  a rocker on a frame, the crank turning once a bar and the coupler -- a plate that carries the photo -- led
 *  through figures of eight and loops; the links are thin dark rods, the pin joints small bright dots, the plate
 *  shows the photo turned and carried with it.
 *
 *  Every unit has a crank phase of its own.  The crank follows the bar, the lengths of the links the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the crank turns once a bar (continuous)
 *    audioSwell      -> the length of the crank
 *
 *  Knobs: sizeP (the size of the units), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/**  The distance of a point to a segment.
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec2 p, vec2 a, vec2 b )
{
    vec2 pa = p - a, ba = b - a;
    return length( pa - ba * clamp( dot( pa, ba ) / max( dot( ba, ba ), 1e-6 ), 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.75 - 0.3 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / S + 0.5 );
    vec2  d = ( p - cell * S ) / S;
    float ph = 6.2831853 * ( rhyBar() + hash21( cell ) );
    float a = 0.18 + 0.12 * clamp( audioSwell, 0.0, 1.0 ), b = 0.5, cc = 0.4, dd = 0.5;
    vec2  A = vec2( -0.25, -0.1 ), D = A + vec2( dd, 0.0 );
    vec2  B = A + a * vec2( cos( ph ), sin( ph ) );
    vec2  diff = D - B;
    float dist = length( diff );
    float x = ( b * b - cc * cc + dist * dist ) / ( 2.0 * dist );
    float h = sqrt( max( b * b - x * x, 0.0 ) );
    vec2  ex = diff / dist, ey = vec2( -ex.y, ex.x );
    vec2  C = B + ex * x + ey * h;
    vec2  e1 = normalize( C - B ), e2 = vec2( -e1.y, e1.x );
    vec2  q = vec2( dot( d - B, e1 ), dot( d - B, e2 ) );
    float plate = smoothstep( 0.01, 0.0, max( abs( q.x - 0.5 * b ) - 0.5 * b * 1.0, abs( q.y - 0.1 ) - 0.2 ) );
    vec3 c = imgLod( vec2( q.x / b, q.y / b ) * 0.5 + 0.5 + 0.1 * vec2( sin( cell.x * 2.0 ), cos( cell.y * 2.0 ) ) * 0.0
                         + vec2( 0.0, 0.0 ),
                     0.9 );
    c = imgLod( vec2( q.x / b * 0.5 + 0.35, q.y / b * 0.8 + 0.5 ) * 0.8 + 0.1
                    + 0.1 * vec2( hash21( cell ), hash21( cell + 3.0 ) ),
                0.8 );
    float rods = max( max( smoothstep( 0.012, 0.004, segD( d, A, B ) ), smoothstep( 0.012, 0.004, segD( d, D, C ) ) ),
                      smoothstep( 0.008, 0.002, segD( d, A, D ) ) * 0.6 );
    float joints = 0.0;
    joints = max( joints, smoothstep( 0.03, 0.01, length( d - A ) ) );
    joints = max( joints, smoothstep( 0.03, 0.01, length( d - B ) ) );
    joints = max( joints, smoothstep( 0.03, 0.01, length( d - C ) ) );
    joints = max( joints, smoothstep( 0.03, 0.01, length( d - D ) ) );
    vec3 col = vec3( 0.04 ) + 0.35 * imgLod( p * 0.8 + 0.5, 3.0 );
    col = mix( col, c * 1.2, plate );
    col = mix( col, vec3( 0.8, 0.8, 0.82 ), rods * 0.9 );
    col = mix( col, vec3( 1.0, 0.92, 0.7 ), joints );
    finish( col );
}
