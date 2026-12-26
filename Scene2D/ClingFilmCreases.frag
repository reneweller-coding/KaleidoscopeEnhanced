#version 330 core
/*****************************************************************************\
 *                              ClingFilmCreases.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLING FILM CREASES: clear film over the photo, drawn tight at one point: from there sharp creases run in every
 *  direction, bending the light so the photo shifts across each crease and a hard glint runs along it.
 *
 *  The point of tension wanders, more creases crowd in as the music swells.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the point of tension wanders (integrated)
 *    audioSwell      -> how many creases are in view and how hard they bend the light
 *
 *  Knobs: creasesP (the base number of creases), reachP (how far they bend the photo), hueP.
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

uniform float creasesP; ///< Creases knob: the base number of creases, 0..1.
uniform float reachP;   ///< Reach knob: how far they bend the photo, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The film with a whole number of creases round its middle, so that the way round ends as it began.
 *
 * @param uv     The point in the photo. (in)
 * @param r      Distance from the middle. (in)
 * @param th     Angle, radians. (in)
 * @param n      Number of creases, whole. (in)
 * @param pull   How far a face shifts the photo. (in)
 * @param sheen  Light on the creases. (in)
 *
 * @return
 *   The colour.
 **/
vec3 film( vec2 uv, float r, float th, float n, float pull, float sheen )
{
    float warp = ( valueNoise2( vec2( r * 4.0, 3.1 ) + 1.6 * vec2( cos( th ), sin( th ) ) ) - 0.5 ) * 0.5 * r;
    float arc = th * n / 6.2831853 + warp * 4.0;
    float fr = abs( fract( arc ) - 0.5 ) * 2.0;
    float crease = exp( -pow( fr / 0.05, 2.0 ) ) * smoothstep( 0.0, 0.12, r );
    float face = mod( floor( arc ), n );
    vec2  off = ( hash22( vec2( face, 5.0 ) ) - 0.5 ) * pull * smoothstep( 0.0, 0.5, r );
    return imgLod( uv + off, 0.5 ) * ( 0.85 + 0.25 * hash21( vec2( face, 1.0 ) ) )
           + crease * sheen * vec3( 1.0, 0.98, 0.95 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.15 + 1.0 * audioPhase;
    vec2  c = 0.3 * vec2( sin( 0.7 * t ), cos( 0.5 * t ) );
    vec2  d = p - c;
    float r = length( d );
    float th = atan( d.y, d.x );
    float N = 7.0 + 8.0 * clamp( creasesP, 0.0, 1.0 ) + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    // whole numbers of creases, the next one melting in as the swell asks for more
    float pull = 0.02 + 0.07 * clamp( reachP, 0.0, 1.0 ), sheen = 0.25 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = mix( film( uv, r, th, floor( N ), pull, sheen ), film( uv, r, th, floor( N ) + 1.0, pull, sheen ),
                     smoothstep( 0.0, 1.0, fract( N ) ) );
    finish( col );
}
