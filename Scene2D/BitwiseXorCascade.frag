#version 330 core
/*****************************************************************************\
 *                              BitwiseXorCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BITWISE XOR CASCADE: binary patterns -- x XOR y, x AND y, x OR y -- as a carpet of cells over which the photo
 *  lies as a palette: the value of every cell picks a colour out of the photo; the carpet scrolls, and at every bar
 *  it grows by one more binary place, so the patterns of fine triangles that fill in are born in the order of the
 *  bits.
 *
 *  The scroll is the drive of the music, the number of places follows the phrase (one more each bar up to its
 *  middle and one fewer each bar after it, crossing over smoothly).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the number of binary places (one more each bar, crossing over)
 *    audioAdvance    -> the scroll (integrated; the pattern for the shift and for the next shift crossing over)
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

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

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


/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/**  The palette value of a cell: the photo at a place chosen by the bits.
 *
 * @param x     The cell column. (in)
 * @param y     The cell row. (in)
 * @param bits  The number of binary places. (in)
 * @param op    The operation, 0 xor, 1 and, 2 or. (in)
 *
 * @return
 *   The colour.
 **/
vec3 xorCell( int x, int y, int bits, int op )
{
    int   m = ( 1 << bits ) - 1;
    int   v = op == 0 ? ( ( x ^ y ) & m ) : ( op == 1 ? ( ( x & y ) & m ) : ( ( x | y ) & m ) );
    float t = float( v ) / float( m );
    return imgLod( vec2( 0.08 + 0.84 * t, 0.3 + 0.4 * fract( float( v ) * 0.618 ) ), 2.0 );
}
/**  The picture for one shift and a number of places.
 *
 * @param cell  The cell. (in)
 * @param sh    The whole shift. (in)
 * @param bits  The number of places. (in)
 * @param op    The operation. (in)
 *
 * @return
 *   The colour.
 **/
vec3 xorPic( ivec2 cell, int sh, int bits, int op )
{
    return xorCell( abs( cell.x + sh ), abs( cell.y ), bits, op );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float cs = 0.016 + 0.016 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = vec2( ( p.x + 0.5 * asp ) / cs, ( 0.5 - p.y ) / cs );
    ivec2 cell = ivec2( floor( g ) );
    float sh = 0.4 * audioAdvance + 0.5 * sceneTime;
    int   s0 = int( floor( sh ) );
    // the places grow over the first half of the phrase and go back over the second: at the phrase's end they ran
    // from 8 back to 3 in one frame, and the operator changed every 50 s at once (the jump screening, 02.12.2026)
    float ph = rhyPhrase();
    float bf = 3.0 + 5.0 * ( 1.0 - abs( 2.0 * ph - 1.0 ) );
    int   b0 = int( floor( bf ) );
    float of = 0.02 * sceneTime;
    int   op0 = int( mod( floor( of ), 3.0 ) );
    int   op1 = int( mod( floor( of ) + 1.0, 3.0 ) );
    float fo = smoothstep( 0.9, 1.0, fract( of ) ); // the next operator over the last 5 s
    float fb = smoothstep( 0.0, 1.0, fract( bf ) );
    float fs = smoothstep( 0.0, 1.0, fract( sh ) );
    vec3  a0 = mix( xorPic( cell, s0, b0, op0 ), xorPic( cell, s0 + 1, b0, op0 ), fs );
    vec3  a1 = mix( xorPic( cell, s0, b0 + 1, op0 ), xorPic( cell, s0 + 1, b0 + 1, op0 ), fs );
    vec3  pic = mix( a0, a1, fb );
    if ( fo > 0.0 )
    { // the same for the whole frame: no divergence
        vec3 c0 = mix( xorPic( cell, s0, b0, op1 ), xorPic( cell, s0 + 1, b0, op1 ), fs );
        vec3 c1 = mix( xorPic( cell, s0, b0 + 1, op1 ), xorPic( cell, s0 + 1, b0 + 1, op1 ), fs );
        pic = mix( pic, mix( c0, c1, fb ), fo );
    }
    vec2  f = fract( g ) - 0.5;
    float box = smoothstep( 0.55, 0.45, max( abs( f.x ), abs( f.y ) ) );
    finish( pic * mix( 0.8, 1.1, box ) * 1.05 );
}
