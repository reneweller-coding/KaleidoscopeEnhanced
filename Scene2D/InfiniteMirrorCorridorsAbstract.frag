#version 330 core
/*****************************************************************************\
 *                              InfiniteMirrorCorridorsAbstract.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INFINITE MIRROR CORRIDORS ABSTRACT: two mirrors meeting at an angle that is not a whole fraction of a circle --
 *  the photo between them is reflected again and again, and the images fan out round the hinge, overlapping where
 *  the angle does not close, each reflection a little dimmer and more tinted than the last.
 *
 *  The angle between the mirrors wanders, so the fan opens, closes and its copies slide over each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChromaHue  -> the mirrors' angle follows the key's hue (continuous)
 *    audioPhase      -> the fan turns round its hinge (integrated)
 *    audioKick       -> the mirror edges flash (light)
 *
 *  Knobs: angleP (the base angle), depthP (how many reflections stay bright), hingeP (where the hinge sits), hueP.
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

uniform float angleP; ///< Angle knob: the base angle, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float hingeP; ///< Hinge knob: where the hinge sits, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  hinge = vec2( ( clamp( hingeP, 0.0, 1.0 ) - 0.5 ) * 0.8, -0.1 );
    vec2  d = p - hinge;
    float r = length( d ), a = atan( d.y, d.x ) - 0.03 * audioPhase - 0.01 * sceneTime;
    float wedge = 0.6 + 0.5 * clamp( angleP, 0.0, 1.0 ) + 0.15 * sin( audioChromaHue );
    // fold the angle into the wedge between the two mirrors, counting the reflections
    float cnt = 0.0;
    float aa = mod( a, 6.2831853 );
    for ( int i = 0; i < 24; ++i )
    {
        if ( aa >= 0.0 && aa <= wedge )
            break;
        if ( aa > wedge )
            aa = 2.0 * wedge - aa; // reflect in the second mirror
        if ( aa < 0.0 )
            aa = -aa; // reflect in the first
        cnt += 1.0;
    }
    vec2  q = hinge + r * vec2( cos( aa ), sin( aa ) );
    vec3  photo = imgLod( q * 0.75 + 0.5, 0.4 + 0.15 * cnt );
    float keep = 0.75 + 0.2 * clamp( depthP, 0.0, 1.0 );
    vec3  tint = imgPalette( cnt * 0.07 + 0.03 * audioPhase );
    vec3  col = mix( photo, photo * tint * 1.8, min( cnt * 0.08, 0.6 ) ) * pow( keep, cnt );
    float edge = exp( -pow( min( aa, wedge - aa ) * r * 300.0, 2.0 ) );
    col += mix( tint, vec3( 1.0 ), 0.5 ) * edge * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
