#version 330 core
/*****************************************************************************\
 *                              PhotoWatershedFlood.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO WATERSHED FLOOD: a flood over the photo's brightness as a landscape -- every point runs downhill to the
 *  floor of its own basin, as the watershed transform has it, and the water rises: wherever the land lies below the
 *  water's level, its basin fills with its own colour, a glassy lake with the picture shimmering through.
 *
 *  The level rises and falls once a phrase, so lakes spread, meet at the watersheds and drain away again.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the water rises and falls once a phrase (continuous)
 *    audioAdvance    -> the photo drifts and the water shimmers (integrated)
 *
 *  Knobs: depthP (how high the water rises), basinP (the basins' size), photoP (how much of the picture shows
 *  through),
 *  hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float depthP; ///< Depth knob, 0..1.
uniform float basinP; ///< Basin knob: the basins' size, 0..1.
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
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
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
    float prog = audioPhrasePos;
    vec2  drift = 0.04 * vec2( sin( 0.014 * sceneTime + 0.01 * audioAdvance ), cos( 0.011 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float lod_b = 3.5 + 1.5 * clamp( basinP, 0.0, 1.0 );
    float land = luma( imgLod( uv, lod_b - 1.5 ) );
    // down to the basin's floor
    vec2 x = uv;
    for ( int i = 0; i < 14; ++i )
    {
        vec2  g = texGrad( x, lod_b );
        float gl = length( g );
        if ( gl < 1e-3 )
            break;
        x -= g / gl * exp2( lod_b ) / 1024.0 * 1.5;
    }
    vec2  basin = floor( x * 14.0 );
    float level = ( 0.2 + 0.5 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.5 - 0.5 * cos( 6.2831853 * prog ) ) + 0.08;
    float under = smoothstep( level, level - 0.04, land );
    vec3  photo = imgLod( uv, 0.0 );
    vec3  lake = imgPalette( hash21( basin ) + 0.03 * audioPhase );
    float shimmer = 0.5 + 0.5 * sin( 40.0 * ( land - level ) + 0.6 * sceneTime + 0.2 * audioAdvance );
    vec3  water = mix( lake * ( 0.7 + 0.5 * shimmer ), photo, 0.3 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
    water += ( 1.0 - smoothstep( 0.0, 0.025, abs( land - level ) ) ) * 0.25 * mix( lake, vec3( 1.0 ), 0.6 ); // the
                                                                                                             // shore's
                                                                                                             // glint
    vec3 col = mix( photo, water, under );
    finish( col * 1.05 );
}
