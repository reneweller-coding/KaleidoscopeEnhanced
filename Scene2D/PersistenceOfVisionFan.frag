#version 330 core
/*****************************************************************************\
 *                              PersistenceOfVisionFan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PERSISTENCE-OF-VISION FAN: a picture that exists only in the afterimage.
 *
 *  A few spokes turn about the centre; each frame they paint the photo's colour along their length, and the
 *  previous frame (texPrevFrame) is kept with a decay -- so the photo appears as the sum of many sweeps, like the
 *  LED fans that draw pictures in the air, and fades where the spokes have not passed for a while.  The spokes turn
 *  on the music's pace; the spectrum decides how bright each radius is painted, so the picture is an analyser of
 *  its own.  Feedback converges: decay plus a soft knee before re-injection.
 *
 *  Audio Reactivity:
 *    texPrevFrame      -> the afterimage (the whole point)
 *    sceneAdvance      -> spoke rotation (music-paced, continuous)
 *    audioSpectrum[32] -> paint brightness by radius (light)
 *    audioKick         -> the hub flashes (light)
 *    audioSwell        -> afterimage persistence (slow)
 *
 *  Per-activation variety: spokesP (spoke count), speedP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texPrevFrame;  ///< last frame's fully composited image (unit 34)
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float spokesP; ///< Spokes knob: spoke count, 2..5.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = gl_FragCoord.xy / resolution;
    float aspect = resolution.x / resolution.y;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float spokes = floor( ( spokesP > 1.5 ? spokesP : 3.0 ) + 0.5 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    float r = length( p );
    float a = atan( p.y, p.x );
    float rot = sceneAdvance * 2.6 * ( speedP > 0.05 ? speedP : 1.0 ) + sceneTime * 0.5;

    // Spokes: thin wedges at rot + k * 2pi/spokes.  Angular width in radians
    // shrinks with radius so the painted line has constant thickness.
    // (drawn as the sweep they cover in a frame since 04.12.2026: the spoke stepped 0.017..0.023 rad per frame, half
    // to all of its own width, so the fresh line jumped from place to place and the frame alternated -- shimmer 0.94 on
    // the catalogue bench with the event piece.  The swept wedge trails the spoke by the turn of 1/30 s, estimated
    // from the mean pace since activation, and its paint is scaled so a pass leaves as much as the thin spoke did.)
    float sector = 6.2831853 / spokes;
    float s_ang = mod( a - rot + 0.5 * sector, sector ) - 0.5 * sector; // signed: < 0 is behind the spoke
    float line_w = 0.012 / max( r, 0.05 );
    float pace = sceneAdvance / max( sceneTime, 2.0 );                 // mean music pace, slow and continuous
    float omega = 2.6 * ( speedP > 0.05 ? speedP : 1.0 ) * pace + 0.5; // d rot / d t (rad/s)
    float sweep = 1.25 * omega / 30.0;                                 // the turn of one frame, with a margin
    float d_ang = max( max( s_ang, -sweep - s_ang ), 0.0 );            // distance to the swept arc
    float on_spoke = ( 1.0 - smoothstep( line_w * 0.5, line_w, d_ang ) ) * ( 1.5 * line_w / ( sweep + 1.5 * line_w ) );

    // What the spoke paints: the photo at this pixel, weighted by the
    // spectrum band of this radius.
    float u = clamp( r / 0.95, 0.0, 0.9999 );
    float e = clamp( audioSpectrum[int( u * 32.0 )] * 1.8, 0.0, 1.0 );
    vec3  paint = img( uv ) * ( 0.35 + 1.3 * e ) + imgPalette( hue * 0.159 + u * 0.6 ) * 0.25 * e;
    // Tip sparkle.
    paint += imgPalette( hue * 0.159 + 0.9 ) * exp( -abs( r - 0.9 ) * 40.0 ) * 0.6;

    // The afterimage: decay the previous frame, soft-knee it so the sum
    // converges, then add the fresh paint on the spokes.
    vec3  prev = texture( texPrevFrame, uv ).rgb;
    float decay = 0.98 + 0.012 * clamp( audioSwell, 0.0, 1.0 ); // ~1 s of persistence: the picture builds up without
                                                                // saturating
    prev *= decay;
    prev /= 1.0 + 0.06 * max( prev.r, max( prev.g, prev.b ) );
    // Everything that is NOT the afterimage goes into `fresh`; the previous
    // frame is never multiplied by anything but the decay (a global
    // brightness factor inside the loop shortened the persistence to a few
    // frames and the picture never built up).
    vec3 fresh = paint * on_spoke * 0.9 * ( 0.9 + 0.2 * audioLevel );
    // (the kick's light at 40 % since 04.12.2026: 0.5 + 1.5 kick flashed the hub to four times its base)
    fresh += imgPalette( hue * 0.159 + 0.95 ) * exp( -r * 25.0 ) * ( 0.5 + 0.2 * audioKick );
    fresh *= 1.0 - 0.5 * smoothstep( 0.92, 1.1, r );
    vec3 col = prev + fresh;

    // Soft knee ABOVE 1 only: the feedback must stay linear below it, or the
    // tone map eats the afterimage a little more every frame.
    vec3  cat_tone = max( col, 0.0 );
    float mx = max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    cat_tone /= 1.0 + 0.35 * max( mx - 1.0, 0.0 );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
