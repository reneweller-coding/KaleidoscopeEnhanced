#version 330 core
/*****************************************************************************\
 *                              SquaredSquareCollage.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SQUARED SQUARE COLLAGE: a square cut into twenty-one squares of all different sizes (Duijvestijn's perfect
 *  squared square of side 112, the smallest there is), repeated over the whole picture; every square shows the
 *  photo at its own scale and every one turns its picture slowly, each at its own phase.
 *
 *  Seams are only seams: the photo's colours fill every square.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the squares' turns, offset against each other (integrated)
 *    audioSwell      -> the sizes breathe: the pictures zoom in the squares a little
 *
 *  Knobs: copiesP (how many copies of the big square across the picture), turnP (how far the pictures turn), hueP.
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

uniform float copiesP; ///< Copies knob: how many copies of the big square across the picture, 0..1.
uniform float turnP;   ///< Turn knob: how far the pictures turn, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  One square of the perfect squared square: its corner and its side.
 *
 * @param i  The square, 0..20. (in)
 *
 * @return
 *   x, y and the side, in units of the big square's side divided by 112.
 **/
vec3 squareAt( int i )
{
    if ( i == 0 )
        return vec3( 0.0, 0.0, 50.0 );
    if ( i == 1 )
        return vec3( 50.0, 0.0, 35.0 );
    if ( i == 2 )
        return vec3( 85.0, 0.0, 27.0 );
    if ( i == 3 )
        return vec3( 85.0, 27.0, 8.0 );
    if ( i == 4 )
        return vec3( 93.0, 27.0, 19.0 );
    if ( i == 5 )
        return vec3( 50.0, 35.0, 15.0 );
    if ( i == 6 )
        return vec3( 65.0, 35.0, 17.0 );
    if ( i == 7 )
        return vec3( 82.0, 35.0, 11.0 );
    if ( i == 8 )
        return vec3( 82.0, 46.0, 6.0 );
    if ( i == 9 )
        return vec3( 88.0, 46.0, 24.0 );
    if ( i == 10 )
        return vec3( 0.0, 50.0, 29.0 );
    if ( i == 11 )
        return vec3( 29.0, 50.0, 25.0 );
    if ( i == 12 )
        return vec3( 54.0, 50.0, 9.0 );
    if ( i == 13 )
        return vec3( 63.0, 50.0, 2.0 );
    if ( i == 14 )
        return vec3( 63.0, 52.0, 7.0 );
    if ( i == 15 )
        return vec3( 70.0, 52.0, 18.0 );
    if ( i == 16 )
        return vec3( 54.0, 59.0, 16.0 );
    if ( i == 17 )
        return vec3( 70.0, 70.0, 42.0 );
    if ( i == 18 )
        return vec3( 29.0, 75.0, 4.0 );
    if ( i == 19 )
        return vec3( 33.0, 75.0, 37.0 );
    return vec3( 0.0, 79.0, 33.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.15 + 1.0 * audioPhase;
    float copies = 1.2 + 1.6 * clamp( copiesP, 0.0, 1.0 );
    vec2  q = fract( ( p / copies ) * vec2( 1.0, 1.0 ) + 0.5 + vec2( 0.03 * sin( 0.05 * t ), 0.0 ) ) * 112.0;
    vec3  col = vec3( 0.0 );
    for ( int i = 0; i < 21; ++i )
    {
        vec3 s = squareAt( i );
        vec2 l = ( q - s.xy ) / s.z;
        if ( l.x >= 0.0 && l.x < 1.0 && l.y >= 0.0 && l.y < 1.0 )
        {
            float fi = float( i );
            float ang = ( 0.3 + 0.9 * clamp( turnP, 0.0, 1.0 ) ) * sin( t * ( 0.5 + 0.07 * fi ) + 1.7 * fi );
            vec2  d = rot2( ang ) * ( l - 0.5 );
            float zoom = 0.9 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) * sin( 0.3 * t + fi );
            vec2  uv = d * zoom * ( 0.9 + 0.06 * fi ) + 0.5 + 0.1 * ( hash22( vec2( fi, 1.0 ) ) - 0.5 );
            col = imgLod( uv, 0.5 );
            float edge = smoothstep( 0.0, 0.03, min( min( l.x, l.y ), min( 1.0 - l.x, 1.0 - l.y ) ) * s.z / 12.0 );
            col *= 0.8 + 0.25 * edge;
        }
    }
    finish( col * 1.05 );
}
