#version 330 core
/*****************************************************************************\
 *                              CyanotypeSunPrint.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION CYANOTYPE SUN PRINT: the incoming scene exposes itself onto the outgoing one as a blueprint, then a
 *  water front rinses the sheet and the true colours come back.
 *
 *  A cyanotype exposes in order of how much light each part receives, so the
 *  shader gives every pixel a threshold taken from the incoming scene's own
 *  luminance and lets one rising exposure value cross those thresholds.  The
 *  picture therefore builds shadows-first, the way a real sun print does, rather
 *  than fading in uniformly.
 *
 *  The colour path matters as much as the order: unexposed sensitiser is a pale
 *  yellow-green, and it goes through a dull sage before Prussian blue appears.
 *  Taking the short way straight to blue would look like a blue tint instead of
 *  a chemical change.
 *
 *  Audio Reactivity:
 *    audioSwell -> how hard the sun is: the softness of the exposure edge (slow)
 *    audioMid   -> the paper's warmth (colour)
 *    audioHigh  -> the wet sheen along the rinse front (light)
 *    audioKick  -> the light on the wet paper (light)
 *
 *  Per-activation variety: contrastP, washP, hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< slow loudness swell: the only envelope allowed to shape geometry
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float contrastP; ///< Contrast knob, 0.6..1.8.
uniform float washP;     ///< Wash knob, 0.7..1.5.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

const float Pi = 3.14159265358979; ///< Pi.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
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
/**  Luminance of a colour.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance (Rec. 709).
 **/
float lum( vec3 c )
{
    return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float con = ( contrastP > 0.0 ) ? contrastP : 1.0;
    float wash = ( washP > 0.0 ) ? washP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float half_w = aspect * 0.5;

    float d = clamp( 1.0 - interpolation, 0.0, 1.0 );

    // The rinse front sweeps across at the end of the turn; the paper cockles
    // in a narrow band right at the water's edge and nowhere else.
    // (Over the last 60 % of the turn since 04.12.2026, with a softer edge and a wider margin that the edge clears at
    // both ends: over the last third it crossed most of the frame in eight frames of a 2 s fade, seven times the
    // motion around it on the bench with the event piece.)
    float fx = mix( -half_w - 0.35, half_w + 0.35, smoothstep( 0.40, 1.0, d ) );
    float band = exp( -pow( ( p.x - fx ) / ( 0.075 * wash ), 2.0 ) );
    vec2  cockle = vec2( 0.0 );
    cockle.y = band * 0.010 * sin( p.y * 34.0 + audioAdvance * 0.05 );
    cockle.x = band * 0.006 * valueNoise2( vec2( p.y * 12.0, 5.1 ) );
    vec2 suv = clamp( uv + cockle, 0.0, 1.0 );

    vec3 src1 = texture( tex1, suv ).rgb;
    vec3 src0 = texture( tex0, suv ).rgb;

    // Exposure: every pixel carries its own threshold, the exposure value rises
    // past all of them.  The two ends are exact by construction -- at d = 0 the
    // value sits below every threshold, at d = 1 above every one.
    // (at least 0.15 since the evening of 04.12.2026, 0.03 until then: with a high contrast knob the whole sheet
    // exposed within a tenth of the fade -- six frames, one flat sheet of blue: 2 flat frames on the transition bench)
    float w = clamp( 0.06 + 0.22 / max( con, 0.2 ) + 0.10 * clamp( audioSwell, 0.0, 1.0 ), 0.15, 0.45 );
    // (the sheet exposes by the new scene's light and a slow mottle since 04.12.2026: by the light alone a scene of
    // one brightness -- a dark one -- exposed everywhere at once, one flat sheet of blue within a few frames on the
    // bench with the event piece)
    float thr = mix( lum( src1 ), valueNoise2( p * 3.0 + 7.3 ), 0.5 ); // (0.35 until the evening of 04.12.2026)
    float e = d * ( 1.0 + 2.0 * w ) - w;
    float a = smoothstep( thr - w, thr + w, e );

    // The chemistry's own colour path: pale yellow-green, dull sage, then
    // Prussian blue.  The middle stop is what makes it read as a chemical turn.
    vec3 pale = mix( vec3( 0.88, 0.86, 0.62 ), vec3( 0.90, 0.87, 0.55 ),
                     clamp( audioMid * 2.0, 0.0, 1.0 ) );
    vec3 sage = vec3( 0.36, 0.52, 0.50 );
    // hueP tones the print the way tannin or tea does with a real cyanotype.
    // Toning is a nudge, not a change of colour: a tea-toned cyanotype is
    // still a blue print.
    vec3 prus = mix( vec3( 0.09, 0.26, 0.56 ), vec3( 0.26, 0.20, 0.30 ), 0.35 * fract( hue * 0.159 ) );
    // The sage is a stop on the way, not a destination: it is gone by a third
    // of the exposure, and everything past that is Prussian blue deepening.
    vec3 blue = ( a < 0.32 ) ? mix( pale, sage, smoothstep( 0.0, 0.32, a ) )
                             : mix( sage, prus, smoothstep( 0.32, 0.90, a ) );
    // A cyanotype's shadows are the MOST exposed, so they are the darkest.
    // Brightening them was backwards and washed the whole print out.
    blue *= 0.88 + 0.34 * thr;

    // Paper: laid fibre, visible mostly where the sheet is still pale.
    float fibre = valueNoise2( p * vec2( 70.0, 300.0 ) ) * 0.6 + valueNoise2( p * 160.0 ) * 0.4;
    blue *= 0.93 + 0.14 * fibre * ( 1.0 - a * 0.6 );

    // The emulsion sits ON the outgoing scene and takes it over as it exposes.
    // (the old scene shows faintly through the sheet: the paper is a print of it)
    vec3 col = mix( src0, blue, a * 0.85 );

    // The rinse: unexposed sensitiser washes out and the real picture returns.
    float wet = smoothstep( fx + 0.18 * wash, fx - 0.18 * wash, p.x );
    col = mix( col, src1, wet );

    // Wet paper is glossy right at the front, and only there.
    // (the treble and the kick together at 40 % of the gloss since 04.12.2026: 0.20 and 0.14 over 0.06 lit the front
    // to six times its light, V7d)
    col += vec3( 0.55, 0.72, 0.80 ) * band
           * 0.06 * ( 1.0 + 0.2 * clamp( audioHigh * 2.0, 0.0, 1.0 ) + 0.2 * clamp( audioKick, 0.0, 1.0 ) );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
