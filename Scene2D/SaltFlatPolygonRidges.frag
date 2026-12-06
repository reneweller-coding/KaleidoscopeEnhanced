#version 330 core
/*****************************************************************************\
 *                              SaltFlatPolygonRidges.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SALT FLAT POLYGON RIDGES: salt pans: polygons of salt ridges that rise as the pan dries, with water between; the
 *  photo sets the colour of the salt and of the pools, and the polygons change their size.
 *
 *  A Voronoi net whose borders are white ridges of crystals; the cells are shallow pans that fill with water (a
 *  mirror of the photo, tinted blue-green) as the level rises, and the ridges swell and shrink with the drying.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the water level (more swell, more water in the pans)
 *    audioSpread  -> the size of the polygons (smoothed)
 *
 *  Knobs: sizeP (the size of the polygons), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.12 + 0.1 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.3 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float d1 = 1e3;
    float d2 = 1e3;
    vec2  best = vec2( 0.0 );
    vec2  bid = vec2( 0.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0;
            float d = length( g - pt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best = pt;
                bid = cj;
            }
            else if ( d < d2 )
                d2 = d;
        }
    float web = d2 - d1;
    float lvl = 0.25 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) + 0.1 * sin( 0.04 * sceneTime );
    float depth = 0.6 + 0.4 * hash21( bid + 3.0 );
    float ridge = 1.0 - smoothstep( 0.03, 0.22 * ( 1.3 - lvl ), web );
    float wet = smoothstep( 0.0, 1.0, lvl * 2.0 * depth ) * ( 1.0 - ridge );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  pool = mix( vec3( 0.15, 0.4, 0.45 ), c, 0.6 )
                 * ( 0.85 + 0.2 * sin( 60.0 * p.x + 3.0 * sceneTime ) * sin( 50.0 * p.y ) );
    vec3  salt = mix( vec3( 0.93, 0.92, 0.88 ), c, 0.2 ) * ( 0.9 + 0.2 * valueNoise2( p * 200.0 ) );
    vec3  pan = mix( salt * 0.9, pool, wet );
    vec3  col = mix( pan, salt * 1.05, ridge );
    finish( col * 1.1 );
}
