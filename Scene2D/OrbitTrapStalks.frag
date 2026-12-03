#version 330 core
/*****************************************************************************\
 *                              OrbitTrapStalks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ORBIT TRAP STALKS: Julia sets coloured not by escape time but by orbit traps -- how close each orbit comes to
 *  the two axes (Pickover's stalks) and to a ring: fine luminous stems and hairs grow from the set's spirals, and
 *  where an orbit is caught in a trap it shows the photo at the point where it was caught.
 *
 *  The parameter c wanders along the edge of the Mandelbrot set, so the stems grow, twist and rejoin.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the melody nudges c (a small, smoothed offset): the stems lean with the tune
 *    audioPhase      -> c's walk along the edge (integrated)
 *    audioSwell      -> the traps' width (thicker stems in loud passages)
 *    audioKick       -> the stems flash (light)
 *
 *  Knobs: trapP (which trap leads: axes or ring), zoomP (how close in), photoP (photo share), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float trapP;  ///< Trap knob: which trap leads: axes or ring, 0..1.
uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    float zoom = 1.05 - 0.6 * clamp( zoomP, 0.0, 1.0 );
    vec2  z = p * zoom * 2.0;
    // c walks along the main cardioid's edge, slightly outside it
    float a = 0.03 * sceneTime + 0.02 * audioPhase;
    vec2  e = vec2( cos( a ), sin( a ) );
    vec2  c = 0.5 * e - 0.25 * vec2( e.x * e.x - e.y * e.y, 2.0 * e.x * e.y );
    c *= 1.02;
    c += 0.02 * ( clamp( audioMelodyPitch, 0.0, 1.0 ) - 0.5 ) * vec2( 0.6, 1.0 );
    float w = 0.012 + 0.025 * clamp( audioSwell, 0.0, 1.0 );
    float ring_r = 0.6;
    float trap_axes = 1e9, trap_ring = 1e9;
    vec2  catch_axes = vec2( 0.0 ), catch_ring = vec2( 0.0 );
    float esc = 0.0;
    for ( int i = 0; i < 90; ++i )
    {
        z = vec2( z.x * z.x - z.y * z.y, 2.0 * z.x * z.y ) + c;
        float r2 = dot( z, z );
        if ( r2 > 64.0 )
        {
            esc = float( i ) / 90.0;
            break;
        }
        float da = min( abs( z.x ), abs( z.y ) );
        if ( da < trap_axes )
        {
            trap_axes = da;
            catch_axes = z;
        }
        float dr = abs( sqrt( r2 ) - ring_r );
        if ( dr < trap_ring )
        {
            trap_ring = dr;
            catch_ring = z;
        }
    }
    float lead = clamp( trapP, 0.0, 1.0 );
    float trap = mix( trap_axes, trap_ring, lead );
    vec2  caught = mix( catch_axes, catch_ring, lead );
    float stalk = exp( -trap / w );
    vec3  photo = imgLod( caught * 0.35 + 0.5, 0.5 );
    vec3  tone = imgPalette( atan( caught.y, caught.x ) / 6.2831853 + 0.03 * audioPhase );
    vec3  glow = mix( tone * 1.4, photo * 1.5, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) );
    vec3  col = glow * stalk * ( 0.8 + 0.6 * clamp( audioKick, 0.0, 1.0 ) )
                + imgLod( p * 0.7 + 0.5, 2.0 ) * 0.1 * ( 1.0 - stalk );
    col += tone * 0.15 * smoothstep( 0.0, 0.4, esc ) * ( 1.0 - stalk );
    finish( col );
}
