#version 330 core
/*****************************************************************************\
 *                              LogSpiralCellCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LOG SPIRAL CELL CARPET: a carpet of whirls: the plane cut into the cells of a logarithmic spiral lattice
 *  (sectors that wind round the middle), every cell showing the photo in a window turned by its own angle and so a
 *  carpet that spins; the cells grow outward and the whole lattice winds slowly.
 *
 *  No hole at the centre: it fills with ever smaller cells.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the lattice winds and every cell's picture turns (integrated)
 *    audioSwell      -> the cells' windows zoom
 *
 *  Knobs: armsP (the number of sectors), windP (how tightly they wind), hueP.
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

uniform float armsP; ///< Arms knob: the number of sectors, 0..1.
uniform float windP; ///< Wind knob: how tightly they wind, 0..1.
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
    float t = sceneTime * 0.1 + 0.8 * audioPhase;
    float n = 4.0 + 2.0 * floor( 3.0 * clamp( armsP, 0.0, 1.0 ) );
    float k = 1.4 + 1.4 * clamp( windP, 0.0, 1.0 );
    float r = max( length( p ), 1e-3 );
    float u = ( atan( p.y, p.x ) / 6.2831853 + 0.5 ) * n;
    float shear = 0.5 * n * 0.5;
    float v = log( r ) * k + 0.5 * u + 0.15 * t;
    float iu = floor( u ), iv = floor( v );
    vec2  f = vec2( fract( u ), fract( v ) ) - 0.5;
    float a = ( iu + 0.5 ) / n * 6.2831853 - 3.14159265;
    float lr = ( ( iv + 0.5 ) - 0.15 * t - 0.5 * ( iu + 0.5 ) ) / k;
    float rc = exp( lr );
    vec2  centre = rc * vec2( cos( a ), sin( a ) );
    vec2  d = ( p - centre ) / max( rc * 6.2831853 / n * 0.5, 1e-4 );
    float ang = 1.5 * sin( 0.5 * t + 1.3 * iu + 0.7 * iv );
    float z = 0.45 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = rot2( ang ) * d * z + 0.5 + 0.12 * ( hash22( vec2( iu, iv ) ) - 0.5 );
    vec3  col = imgLod( uv, 0.5 + 1.0 * smoothstep( 0.0, -3.0, lr ) );
    col *= 0.85 + 0.25 * smoothstep( 0.0, 0.08, 0.5 - max( abs( f.x ), abs( f.y ) ) );
    finish( col * 1.05 );
}
