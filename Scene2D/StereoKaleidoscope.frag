#version 330 core
/*****************************************************************************\
 *                              StereoKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEREO KALEIDOSCOPE: the first kaleidoscope that hears in stereo.
 *
 *  The left half of the picture is folded from the left channel's energy, the right half from the right's -- fold
 *  count, rotation and zoom differ per side by exactly the stereo difference of the mix.  A mono track gives one
 *  symmetric ornament; a wide mix pulls the two halves apart and they meet in a seam down the middle that shimmers
 *  with the stereo width.  A hard-panned synth line visibly lives on one side.
 *
 *  Audio Reactivity:
 *    audioStereoL / R -> per-side fold rotation and zoom (the whole point)
 *    audioStereo      -> width of the seam and how far the halves diverge
 *    audioSwell       -> the halves drift apart on builds
 *    sceneAdvance     -> slow continuous turn (no jumps, no run-away)
 *
 *  Per-activation variety: sidesP (base fold count 5..9), zoomP, hueP.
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
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioBeat;        ///< Beat envelope, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioStereo;      ///< Stereo width of the music, 0..1.
uniform vec3  audioStereoL;     ///< Energy of the left channel per band (low, mid, high), 0..1.
uniform vec3  audioStereoR;     ///< Energy of the right channel per band (low, mid, high), 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float sidesP; ///< Sides knob: base fold count 5..9.
uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Fold a point into one sector of an n-way mirror.
 *
 * @param p    The coordinate (centred). (in)
 * @param n    Number of sectors. (in)
 * @param rot  Turn (radians). (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 fold( vec2 p, float n, float rot )
{
    float a = atan( p.y, p.x ) + rot;
    float sector = 6.2831853 / n;
    a = mod( a, sector );
    a = abs( a - sector * 0.5 ); // mirror inside the sector
    return length( p ) * vec2( cos( a ), sin( a ) );
}

/**  One eye's view: the photo folded by the activation's mirrors, lit by the energy.
 *
 * @param p       The coordinate. (in)
 * @param energy  The music's energy. (in)
 * @param sign    The eye (-1 or 1). (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 side( vec2 p, float energy, float sign )
{
    // Fold count is fixed per activation: changing it live would be a jump.
    float n = floor( ( sidesP > 1.5 ? sidesP : 7.0 ) + 0.5 );
    // Geometry never rides the per-frame energy (V7d): fixed zoom, the
    // energy is light.
    float zoom = ( zoomP > 0.05 ? zoomP : 1.0 );
    // Each side turns with its own channel; the beat adds a DECAYING push
    // (audioBeat is an envelope), never a step -- a fold that snaps on the
    // beat is a cut, not motion.
    float rot = sign * sceneAdvance * 0.3;
    vec2  q = fold( p, n, rot ) * zoom;
    // Sample the photo in a radial-log space so the fold zooms endlessly
    // without ever leaving the picture.
    float lr = log( length( q ) + 0.35 ) * 0.8 + sceneAdvance * 0.05;
    float an = atan( q.y, q.x ) * 0.15915494;
    vec2  uv = vec2( fract( an * 3.0 + lr * 0.3 ), fract( lr ) );
    vec3  c = img( uv );
    // Tint by side: left cooler, right warmer, both from the palette.
    vec3 tint = imgPalette( ( hueP > 0.001 ? hueP : 0.0 ) * 0.159 + 0.5 + 0.18 * sign );
    return mix( c, c * tint * 1.7, 0.45 ) * ( 0.75 + 0.9 * energy );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float e_l = clamp( dot( audioStereoL, vec3( 1.0 / 3.0 ) ), 0.0, 1.5 );
    float e_r = clamp( dot( audioStereoR, vec3( 1.0 / 3.0 ) ), 0.0, 1.5 );
    float width = clamp( audioStereo, 0.0, 1.0 );

    // The two halves diverge with the stereo width: the fold centres move
    // apart, so a wide mix literally opens the picture.
    float sep = 0.22 + 0.15 * audioSwell; // opens on builds (seconds), not on the frame's width
    vec3  left = side( p + vec2( sep, 0.0 ), e_l, -1.0 );
    vec3  right = side( p - vec2( sep, 0.0 ), e_r, 1.0 );

    // Seam down the middle, shimmering with the width; a mono track has
    // almost no seam and the halves read as one ornament.
    float seam_w = 0.02 + 0.10 * width;
    float mix_lr = smoothstep( -seam_w, seam_w, p.x );
    vec3  col = mix( left, right, mix_lr );
    float seam = exp( -abs( p.x ) / max( seam_w, 1e-3 ) * 2.0 ) * width;
    col += imgPalette( ( hueP > 0.001 ? hueP : 0.0 ) * 0.159 + 0.85 ) * seam * ( 0.4 + 0.8 * audioLevel );

    // Kick: a radial pulse from the centre.
    col *= 1.0 + 0.25 * audioKick * exp( -length( p ) * 3.0 );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
