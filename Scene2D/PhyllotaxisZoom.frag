#version 330 core
/*****************************************************************************\
 *                              PhyllotaxisZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHYLLOTAXIS ZOOM: a sunflower spiral that never ends in either direction.
 *
 *  Seed n sits at log-radius b*n and angle n*golden angle, so the pattern maps onto itself under "one seed inward"
 *  (shrink by e^b, turn by the golden angle): the zoom is periodic in that step and seamless, the seeds grow with
 *  their radius as in the real flower, and the centre is not a centre but another infinity.  Each seed carries a
 *  pitch class: the twelve chroma classes tile the spiral, so a chord lights whole parastichy arms at once.
 *
 *  Audio Reactivity:
 *    audioChroma[12]  -> which seeds glow (n mod 12 = pitch class)
 *    audioMelodyPitch -> detunes the golden angle a hair: the arms tilt
 *    audioBeat        -> seeds swell (envelope, continuous)
 *    audioKick        -> a light pulse from the centre
 *    sceneAdvance     -> the zoom (music-paced, periodic, seamless)
 *
 *  Per-activation variety: zoomP (zoom rate), tiltP (chirality), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioChroma[12];  ///< Pitch-class energies (12 values).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioBeat;        ///< Beat envelope, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float zoomP; ///< Zoom knob, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  An angle wrapped into -pi..pi.
 *
 * @param a  The angle (radians). (in)
 *
 * @return
 *   The wrapped angle.
 **/
float wrapAngle( float a )
{
    return a - 6.2831853 * floor( a / 6.2831853 + 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    const float B = 0.0105; // log-radius per seed
    float       chir = ( tiltP > 0.5 ) ? 1.0 : -1.0;
    // Golden angle.  The melody tilts the arms -- tiny, continuous: a twist by log-radius, as a detuned golden
    // angle would (n x detune, n = log-radius / B), but in the screen's own log-radius, so the zoom's wrap stays
    // exact (a detuned angle in the wrap turned the field by the detune at every wrap, and by the detune times
    // the wrap count -- growing with the scene -- whenever the melody moved).
    float G = chir * 2.39996323;
    float tilt = chir * 0.0035 * ( clamp( audioMelodyPitch, 0.0, 1.0 ) - 0.5 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    // The zoom: pattern flows outward.  Periodic in one seed step, and the
    // wrap is an exact symmetry of the pattern, so it cannot be seen: a wrap
    // moves every coordinate one seed step (rho + B, angle + G), and the seed
    // that was n is now n + 1 at the same place (its identity, n - m, below).
    // Until 02.12.2026 the angle turned AGAINST the step (- m G): every wrap
    // turned the field by two golden angles and relabelled the seeds' colours,
    // a jump 2.5 times a second that the jump screening caught.
    float zoom = sceneAdvance * 0.16 * ( zoomP > 0.05 ? zoomP : 1.0 ) + sceneTime * 0.02;
    float m = floor( zoom / B );
    float lr = log( length( p ) + 1e-5 );
    float rho = lr - ( zoom - m * B );
    float th = atan( p.y, p.x ) + m * G - lr / B * tilt;

    // Nearest seeds: candidates around n0 = rho / B; only the ones whose
    // angle happens to fall near ours matter, the loop finds them.
    float n0 = rho / B;
    float best = 1e9, best_n = 0.0;
    for ( int j = -16; j <= 16; ++j )
    {
        float n = floor( n0 ) + float( j );
        float dr = rho - B * n;
        float da = wrapAngle( th - n * G );
        float d2 = dr * dr + da * da;
        if ( d2 < best )
        {
            best = d2;
            best_n = n;
        }
    }
    float d = sqrt( best );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Seed disc in log-polar space: the same size for every seed there,
    // so on screen it grows with the radius.  The beat swells them.
    float rad = 0.09 * ( 1.0 + 0.18 * audioSwell );
    float disc = smoothstep( rad, rad * 0.78, d );
    float rim = smoothstep( rad * 0.78, rad * 0.55, d );

    // Colour: pitch class of the seed decides how bright it glows; the
    // palette walks along a 21-parastichy so neighbouring arms differ.
    float seed = best_n - m; // the seed's identity: the same across a wrap
    float pc = mod( seed, 12.0 );
    if ( pc < 0.0 )
        pc += 12.0;
    float e = clamp( audioChroma[int( pc )], 0.0, 1.0 );
    vec3  seed_col = imgPalette( hue * 0.159 + fract( seed / 21.0 ) );
    vec3  col = seed_col * disc * ( 0.55 + 1.4 * e + 0.3 * audioLevel );
    col += seed_col * rim * ( 0.3 + 0.5 * e );
    // Gaps between seeds: a faint version of the photo so the field is never
    // black.
    float r = length( p );
    // The photo mirrored round the circle, not wrapped: it does not tile, and fract() drew a cut on the right
    // axis (17.10.2026).  A triangle wave of the plain angle / (2 pi) meets itself at the cut (0.5 on both sides);
    // the wrapped rho and th jumped at every wrap, the zoom's own log-radius flows.
    vec2 puv = vec2( ( log( r + 1e-5 ) - zoom ) * 0.35, atan( p.y, p.x ) * 0.159 );
    col += img( abs( fract( puv * 0.5 ) * 2.0 - 1.0 ) ) * 0.12 * ( 1.0 - disc );

    // Kick: light from the centre.  The very centre is aliased seed-dust, so
    // it dims softly.
    col *= 1.0 + 0.4 * audioKick * exp( -r * 4.0 );
    col *= smoothstep( 0.0, 0.05, r );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
