#version 330 core
/*****************************************************************************\
 *                              AiryBeamCurves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AIRY BEAM CURVES: Airy beams -- light that bends without anything bending it: the main lobe of an Airy profile
 *  accelerates sideways along a parabola as it propagates, trailed by its side lobes, and heals itself behind an
 *  obstacle.
 *
 *  Several beams cross the frame along their curves, mirrored left and right, their lobes interleaving; a dark disc
 *  drifts through them and the beams re-form behind it.  The light carries the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the bending: a high melody curves the beams harder (smoothed by the swell)
 *    audioAdvance    -> the light flows along the beams (integrated)
 *    audioKick       -> the main lobes flash (light)
 *
 *  Knobs: beamsP (how many beams), lobeP (lobe width), photoP (photo share), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float beamsP; ///< Beams knob: how many beams, 0..1.
uniform float lobeP;  ///< Lobe knob: lobe width, 0..1.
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

/**  The Airy function (asymptotic forms, joined smoothly near zero).
 *
 * @param x  The argument. (in)
 *
 * @return
 *   Ai(x).
 **/
float airy( float x )
{
    if ( x > 0.5 )
        return exp( -0.6666667 * pow( x, 1.5 ) ) / ( 2.0 * 1.7724539 * pow( x, 0.25 ) );
    if ( x < -0.5 )
    {
        float ax = -x;
        return sin( 0.6666667 * pow( ax, 1.5 ) + 0.7853982 ) / ( 1.7724539 * pow( ax, 0.25 ) );
    }
    return 0.355 - 0.259 * x; // the Taylor start, between the two forms
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    vec2 q = vec2( abs( p.x ), p.y ); // mirrored left and right
    int  n = 2 + int( 4.0 * clamp( beamsP, 0.0, 1.0 ) );
    // (two thirds of the former reach, 04.12.2026: the melody's pitch sets off at its full pace when a note comes,
    // and the beams -- at rest until then -- bent off with it, nine times the motion around them)
    float bend = 1.3 + 1.1 * clamp( audioMelodyPitch, 0.0, 1.0 );
    float x0 = 0.03 + 0.03 * clamp( lobeP, 0.0, 1.0 );
    // a dark disc drifting through the beams (they heal behind it)
    vec2  ob = vec2( 0.45 + 0.3 * sin( 0.05 * sceneTime ), 0.25 * sin( 0.07 * sceneTime ) );
    float shadow = smoothstep( 0.06, 0.09, length( q - ob ) );
    float I = 0.0, lobe_ph = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        float z = q.x; // propagation runs outward from the centre
        float y0 = -0.4 + 0.8 * ( fi + 0.5 ) / float( n );
        float dir = mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float s = ( dir * ( q.y - y0 ) - bend * z * z ) / x0; // the transverse coordinate in the beam's frame
        float a = airy( s ) * exp( 0.08 * min( s, 0.0 ) );
        I += a * a;
        // (the flow is added below, not weighted here: times the lobe's height -- which follows the melody through
        // the bend -- the advance so far turned the colour by itself times each change of the height; 04.12.2026)
        lobe_ph += a * s;
    }
    // the shadow heals: its depth fades with the distance travelled past it
    float heal = mix( shadow, 1.0, smoothstep( 0.0, 0.35, q.x - ob.x ) );
    I *= q.x < ob.x ? 1.0 : heal;
    float lit = 1.0 - exp( -I * 9.0 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( 0.3 + 0.1 * sin( lobe_ph - 0.3 * audioAdvance ) + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.3, photo * 1.5, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit + photo * 0.05;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.8, 1.0, lit ) * 0.3 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
