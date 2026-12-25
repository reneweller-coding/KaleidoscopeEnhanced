#version 330 core
/*****************************************************************************\
 *                              BreathingFractalZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Forked from https://www.shadertoy.com/view/DsscWn (the same fold/rotate fractal core as BreathingFractal.frag,
 *  extended here with an oscillating zoom and a final palette remap).
 *
 *  Palette from https://www.shadertoy.com/view/dlVSDK (iq-style cosine palette).
 *
 *  Adapted to our engine: GLSL 1.20 (gl_FragCoord/resolution/time); the
 *  original's comma-operator loop body de-golfed into ordinary statements; its
 *  mouse-driven per-iteration detune (iMouse.x) replaced by the (smoothed)
 *  spectral centroid, since this engine has no mouse input; jump-free audio
 *  motion (host-integrated audioAdvance added to time, never time*audio);
 *  beat-driven breathing/brightness; mood grade; and IMAGE-DRIVEN colour: a
 *  drifting crop of the source picture (imgPal) rotates the palette's hue
 *  (hueRot) so the lattice colours come from the ever-changing image, on top
 *  of the shader's own cosine palette remap.
 *
 *  @author an unknown Shadertoy author (the original shader), René Weller (adaptation)
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSwell;     ///< slow loudness swell -> breathing deepens
uniform float audioBarPhase;  ///< 0..1 per bar -> palette wanders per bar

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float oscP;      ///< zoom oscillation speed (0 -> 0.05; 0.03 = glacial, 0.09 = lively)
uniform float deepP;     ///< zoom oscillation depth (0 -> 4.0; 2.5 = shallow, 4.5 = deep)
uniform float breathP;   ///< breath ring frequency  (0 -> 20; 12 = broad, 30 = tight)
uniform float palShiftP; ///< cosine palette offset  (0 -> 0; any value = different colour family)
uniform int   kSides;    ///< >=2: weave a spinning n-fold image rosette in (0 = off)
uniform float rosetteP;  ///< rosette strength       (0 -> 0.22)

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
}

/**  n-fold kaleidoscopic mirror fold of a centred coordinate.
 *
 * @param p      The coordinate (centred). (in)
 * @param sides  Number of mirrors. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 kaleido( vec2 p, float sides )
{
    float a = atan( p.y, p.x );
    float r = length( p );
    float seg = 3.14159265 / sides;
    a = mod( a + 3.14159265, 2.0 * seg ) - seg;
    a = abs( a );
    return vec2( cos( a ), sin( a ) ) * r;
}


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  A colour of the photo along a slowly wandering arc (palette lookup).
 *
 * @param x  Position along the arc (radians). (in)
 *
 * @return
 *   The photo's colour there (RGB).
 **/
vec3 imgPal( float x )
{
    vec2 cc = vec2( 0.5 )
              + 0.32 * vec2( cos( time * 0.045 + audioPhase * 0.12 ), sin( time * 0.033 + audioPhase * 0.09 ) );
    return img( 1.0 - abs( fract( 0.5 * ( cc + 0.24 * vec2( cos( x ), sin( x * 1.31 ) ) ) ) * 2.0 - 1.0 ) );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  iq-style cosine palette (https://www.shadertoy.com/view/dlVSDK).
 *
 * @param t  Position on the palette. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 palette( float t )
{
    vec3 a = vec3( 0.2, 0.7, 0.4 );
    vec3 b = vec3( 0.5, 0.8, 0.5 );
    vec3 c = vec3( 1.0, 2.0, 1.0 );
    vec3 d = vec3( 0.0, 0.33333, 0.66666 );
    return imgPalette( t );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  v = resolution;
    vec2  p = gl_FragCoord.xy;
    float tt = time + audioAdvance * 2.0; // jump-free (host-integrated) clock

    // Per-activation character (constant during the scene):
    float osc_v = ( oscP <= 0.001 ) ? 0.05 : oscP;
    float deep_v = ( deepP <= 0.01 ) ? 4.0 : deepP;
    float breath_v = ( breathP <= 0.01 ) ? 20.0 : breathP;

    // Slow zoom oscillation (bounded, so it never crosses zero / flips sign).
    float zoom = -5.0 + abs( sin( tt * osc_v ) ) * deep_v;
    p = ( ( p - v * 0.5 ) * 0.4 / v.y ) / zoom;

    // Breathing effect: stronger on the beat, deeper with the slow swell.
    p += p * sin( dot( p, p ) * breath_v - tt )
         * ( 0.04 + 0.02 * audioSwell + 0.02 * audioSwell );

    vec4 c = vec4( 0.0 );
    for ( float i = 0.5; i < 8.0; i += 1.0 )
    {
        // Fractal fold + per-iteration rotation (mouse-detune -> centroid).
        mat2 rot = mat2( cos( 0.01 * ( tt + audioCentroid * 5.0 ) * i * i
                              + 0.78 * vec4( 1.0, 7.0, 3.0, 1.0 ) ) );
        p = abs( 2.0 * fract( p - 0.5 ) - 1.0 ) * rot;
        c += exp( -abs( p.y ) * 5.0 ) * ( cos( vec4( 0.0, 0.7, 1.5, 0.0 ) * i ) * 0.5 + 0.2 );
    }

    // Palette remap: per-activation colour-family offset + a gentle once-per-
    // bar wander (continuous across the bar wrap).
    c = vec4( palette( c.x + palShiftP + 0.15 * sin( audioBarPhase * 6.28318 ) ), 1.0 );
    c = clamp( c, 0.0, 1.0 );

    vec3 col = c.rgb;
    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.2 * audioBeat + 0.12 * audioOnset;

    // Mood grade.
    col *= mix( vec3( 0.75, 0.85, 1.20 ), vec3( 1.25, 1.05, 0.75 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Image-driven colour: a drifting crop of the picture rotates the hue.
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 6.0
                              + length( gl_FragCoord.xy / resolution - 0.5 ) * 4.0 ),
                      vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 3.0 + time * 0.05 );

    // Per-activation: a spinning n-fold kaleidoscopic image rosette woven into
    // the lattice (squared -> only its bright parts, keeps the depth).
    if ( kSides >= 2 )
    {
        float ka = time * 0.02 + audioPhase * 0.04;
        vec2  kp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        kp = mat2( cos( ka ), sin( ka ), -sin( ka ), cos( ka ) ) * kp;
        vec3  ros = img( 1.0 - abs( fract( 0.5 * ( kaleido( kp, float( kSides ) ) * 0.8 + 0.5 ) ) * 2.0 - 1.0 ) );
        float ros_w = ( rosetteP <= 0.001 ) ? 0.22 : rosetteP;
        col += ros * ros * ros_w * ( 0.6 + 0.4 * audioLevel );
    }

    col *= 0.9 + 0.5 * audioLevel;

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( clamp( col, 0.0, 1.0 ) ) * 0.7;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
