#version 330 core
/*****************************************************************************\
 *                              PollenStormMacro.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLLEN STORM MACRO: pollen grains in a storm of eddies, seen through a macro lens -- round grains covered in
 *  spines and pits, tumbling through the air in swirls; the ones in the plane of focus crisp and detailed, the ones
 *  nearer and farther melting into soft discs of light.
 *
 *  Three layers at different depths stream at different speeds, curling round the eddies; the photo colours the
 *  grains.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the eddies turn (integrated)
 *    audioAdvance    -> the storm streams (integrated: the music's drive)
 *    audioKick       -> the grains' spines glint (light)
 *
 *  Knobs: grainsP (how many grains), spinesP (how spiny), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float grainsP; ///< Grains knob: how many grains, 0..1.
uniform float spinesP; ///< Spines knob: how spiny, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec3  tone = imgPalette( 0.15 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.25 + tone * 0.06;
    float S0 = 0.16 - 0.06 * clamp( grainsP, 0.0, 1.0 );
    for ( int layer = 0; layer < 3; ++layer )
    {
        float fl = float( layer );
        float S = S0 * ( 0.6 + 0.4 * fl );                          // far small .. near large
        float blur = layer == 1 ? 0.0 : ( layer == 0 ? 0.5 : 0.8 ); // the middle layer is in focus
        float speed = 0.04 + 0.04 * fl;
        vec2  flow_off = vec2( speed * ( sceneTime + 2.0 * audioAdvance ), 0.0 );
        // swirl: rotate the frame round eddies (a smooth warp that turns with the phase)
        vec2 w = vec2( valueNoise2( p * 2.0 + vec2( 0.0, 0.02 * audioPhase ) + fl * 3.0 ),
                       valueNoise2( p * 2.0 + vec2( 4.0, -0.02 * audioPhase ) + fl * 3.0 ) )
                 - 0.5;
        vec2 q = p + flow_off + w * 0.15 + fl * vec2( 0.37, 0.19 );
        vec2 cell = floor( q / S );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 cc = cell + vec2( float( i ), float( j ) );
                vec2 h = hash22( cc + fl * 9.1 );
                if ( h.x < 0.45 )
                    continue;
                vec2  c = ( cc + 0.5 + 0.6 * ( h - 0.5 ) ) * S;
                float R = S * ( 0.18 + 0.1 * h.y );
                vec2  d = q - c;
                float r = length( d );
                float soft = R * ( 0.06 + blur * 0.6 );
                // the grain's outline: spines all round (sharp only in focus)
                float a = atan( d.y, d.x ) + 6.2831853 * h.x + sceneTime * ( h.y - 0.5 ) * 0.6;
                float sp = 1.0
                           + ( 0.08 + 0.12 * clamp( spinesP, 0.0, 1.0 ) )
                                 * pow( abs( sin( a * 0.5 * floor( 18.5 + 12.0 * h.y ) ) ), 6.0 ) * ( 1.0 - blur );
                float edge = smoothstep( R * sp + soft, R * sp - soft, r );
                if ( edge < 0.001 )
                    continue;
                float z = sqrt( max( 1.0 - ( r / R ) * ( r / R ), 0.0 ) );
                vec3  photo = imgLod( c * 0.5 + 0.5, 1.5 );
                vec3  cg = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
                float pits = 1.0
                             - 0.25 * ( 1.0 - blur )
                                   * smoothstep( 0.2, 0.05, length( fract( d / ( R * 0.28 ) + h * 3.0 ) - 0.5 ) );
                vec3  g = cg * ( 0.45 + 0.65 * z ) * pits;
                g += mix( cg, vec3( 1.0 ), 0.6 ) * ( sp - 1.0 ) * 4.0 * ( 0.3 + 0.7 * clamp( audioKick, 0.0, 1.0 ) )
                     * ( 1.0 - blur );
                col = mix( col, g * ( layer == 1 ? 1.0 : 0.75 ), edge * ( layer == 2 ? 0.8 : 1.0 ) );
            }
    }
    finish( col * 1.1 );
}
