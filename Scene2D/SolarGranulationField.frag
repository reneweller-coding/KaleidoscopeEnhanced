#version 330 core
/*****************************************************************************\
 *                              SolarGranulationField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOLAR GRANULATION FIELD: the boiling skin of a star without the star -- an endless field of convection cells,
 *  hot plasma welling up bright in the middle of each granule and sinking dark in the lanes between them; granules
 *  swell, split in two and fade, the lanes closing over them, the whole field seething.
 *
 *  The louder the music, the harder it boils: the cells grow brighter, the lanes deeper.  The photo tints the
 *  plasma.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioLevel      -> how hard the field boils: brighter granules, darker lanes
 *    audioAdvance    -> the granules evolve (integrated)
 *    audioKick       -> the brightest granules flare (light)
 *
 *  Knobs: sizeP (the granules' size), laneP (the lanes' width), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float laneP;  ///< Lane knob: the lanes' width, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  The granulation: distance to the nearest and second-nearest of wandering cell centres (Worley), so each granule
 * is bright inside and the lanes between them dark.
 *
 * @param x  The point (in granule units). (in)
 * @param t  The field's time. (in)
 *
 * @return
 *   The nearest (x) and second-nearest (y) distance, the granule's hash (z).
 **/
vec3 granules( vec2 x, float t )
{
    vec2  c = floor( x );
    float d1 = 1e9, d2 = 1e9, hid = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 cc = c + vec2( float( i ), float( j ) );
            vec2 h = hash22( cc );
            // each centre wanders; a granule now and then splits (its centre swings out of the cell and back)
            vec2  o = 0.5
                      + 0.38
                            * vec2( sin( t * ( 0.6 + 0.5 * h.x ) + 6.2831853 * h.y ),
                                    cos( t * ( 0.5 + 0.6 * h.y ) + 6.2831853 * h.x ) );
            float d = length( x - cc - o );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                hid = hash21( cc );
            }
            else if ( d < d2 )
                d2 = d;
        }
    return vec3( d1, d2, hid );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sz = 0.07 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.25 * sceneTime + 0.8 * audioAdvance;
    vec2  x = p / sz + vec2( 0.03, 0.01 ) * t;
    vec3  g = granules( x, t );
    vec3  g2 = granules( x * 2.3 + 7.1, t * 1.4 ); // the finer seething inside
    float lane = g.y - g.x;
    float lw = 0.12 + 0.2 * clamp( laneP, 0.0, 1.0 );
    float boil = 0.5 + 0.8 * clamp( audioLevel, 0.0, 1.0 );
    float bright = smoothstep( 0.0, lw, lane ) * ( 0.7 + 0.3 * smoothstep( 0.7, 0.0, g.x ) ) * ( 0.85 + 0.3 * g.z );
    bright *= 0.85 + 0.15 * smoothstep( 0.0, 0.15, g2.y - g2.x );
    vec3 photo = imgLod( p * 0.5 + 0.5, 2.0 );
    vec3 hot = mix( vec3( 1.0, 0.75, 0.35 ), photo * 1.5, 0.3 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
    vec3 tone = imgPalette( 0.1 + 0.03 * audioPhase );
    vec3 col = mix( vec3( 0.15, 0.05, 0.02 ) * ( 1.2 - 0.5 * boil ), hot * mix( vec3( 1.0 ), tone * 1.4, 0.2 ),
                    bright * ( 0.6 + 0.5 * boil ) );
    col += hot * smoothstep( 0.92, 1.0, g.z ) * bright * 0.4 * clamp( audioKick, 0.0, 1.0 );
    finish( col );
}
