#version 330 core
/*****************************************************************************\
 *                              BinauralTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BINAURAL TUNNEL: a tunnel whose cross-section is the stereo image.
 *
 *  The left wall is pushed out by the left channel's energy, the right wall by the right's, and the stereo width
 *  stretches the tube vertically: a mono track is a round pipe, a wide mix a cathedral nave, a hard-panned part
 *  bulges one wall.  Ribs stream past on the music's pace; each wall is lit by its own channel, so the tube leans
 *  visibly toward whichever side is playing.
 *
 *  Audio Reactivity:
 *    audioStereoL / R -> left / right wall LIGHT (the whole point)
 *    audioStereo      -> the arris lines of the vault
 *    audioSwell       -> the vault opens on builds (slow geometry)
 *    sceneAdvance     -> forward travel (music-paced, continuous)
 *    audioKick        -> the ribs flash
 *    audioBass        -> throat glow
 *
 *  Per-activation variety: ribP (rib spacing), zoomP, hueP.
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
uniform float audioStereo;      ///< Stereo width of the music, 0..1.
uniform vec3  audioStereoL;     ///< Energy of the left channel per band (low, mid, high), 0..1.
uniform vec3  audioStereoR;     ///< Energy of the right channel per band (low, mid, high), 0..1.
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float ribP;  ///< Rib knob: rib spacing, 1.5..3.
uniform float zoomP; ///< Zoom knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float e_l = clamp( dot( audioStereoL, vec3( 1.0 / 3.0 ) ), 0.0, 1.5 );
    float e_r = clamp( dot( audioStereoR, vec3( 1.0 / 3.0 ) ), 0.0, 1.5 );
    float width = clamp( audioStereo, 0.0, 1.0 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float zoom = ( zoomP > 0.05 ) ? zoomP : 1.0;

    float r = length( p );
    float a = atan( p.y, p.x );

    // Cross-section: how much of this direction is "left" (1 at a = pi).
    float w_l = 0.5 - 0.5 * cos( a );
    float side = w_l * e_l + ( 1.0 - w_l ) * e_r;
    // Geometry on the slow swell only (V7d): the vault opens on builds.  The
    // channels are LIGHT on their walls, the width is the seam and the arris.
    float radius = 1.0 + 0.45 * abs( sin( a ) ) * clamp( audioSwell, 0.0, 1.0 );
    radius *= zoom;

    float rr = r / radius;
    float depth = 1.0 / max( rr, 0.02 );
    float travel = sceneAdvance * 1.4 + sceneTime * 0.3;
    float z = depth + travel;

    // Wall texture: the photo rolled around the tube, a hair of spiral from
    // the melody (small, so the far wall does not shear).
    float twist = 0.0;
    // (the photo's texture runs there and back by itself: a fract() here cut it at its edge)
    vec2 uv = vec2( ( a + z * twist ) * 0.15915494 * 4.0 + sceneAdvance * 0.02, z * 0.1 ); // four round: it closes
    vec3 tex = img( uv );

    // Ribs streaming past; the kick flashes them.
    float ribs = pow( 0.5 + 0.5 * cos( z * ( ribP > 0.1 ? ribP : 2.0 ) ), 10.0 );
    float rib_l = ribs * ( 0.6 + 1.4 * audioKick );

    // Each wall lit by its own channel: left cool, right warm.
    vec3 light_l = imgPalette( hue * 0.159 + 0.55 ) * e_l;
    vec3 light_r = imgPalette( hue * 0.159 + 0.95 ) * e_r;
    vec3 light = mix( light_r, light_l, w_l ) * 1.4 + 0.25;

    vec3 col = tex * light * ( 1.3 + 0.7 * audioLevel ) + imgPalette( hue * 0.159 + 0.75 ) * rib_l * 0.8;

    // Nave lines: when the mix is wide, bright arris lines run along the top
    // and bottom of the vault.
    float arris = exp( -abs( abs( sin( a ) ) - 1.0 ) * 30.0 ) * width;
    col += imgPalette( hue * 0.159 + 0.3 ) * arris * 0.6;

    // Fog with depth (rises with distance) and a throat glow on the bass.
    float fog = 1.0 - exp( -depth * 0.055 );
    col = mix( col, vec3( 0.0 ), clamp( fog, 0.0, 0.93 ) );
    col += imgPalette( hue * 0.159 + 0.1 ) * exp( -rr * 7.0 ) * ( 0.3 + 1.0 * audioBass );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
