#version 330 core
/*****************************************************************************\
 *                              ChromaKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHROMA KALEIDOSCOPE: twelve mirror segments, one per pitch class.
 *
 *  The chroma vector decides how brightly each segment burns, so a chord is a pattern of lit wedges and a key
 *  change rotates that pattern around the ring; the melody note breathes a soft halo over its own wedge.  In fifths
 *  mode the wedges are ordered by the circle of fifths, so harmonic neighbours sit side by side and a diatonic
 *  chord lights a contiguous arc. Harmony becomes geometry -- and the fold count is fixed at twelve, so the mirror
 *  itself never jumps.
 *
 *  Audio Reactivity:
 *    audioChroma[12]  -> wedge brightness (the whole point)
 *    audioMelodyPitch -> soft halo over the melody's wedge (glides)
 *    audioKick        -> the ring pulses inward
 *    audioBeat        -> wedge brightness (light only, V7d)
 *    sceneAdvance     -> ring rotation and the endless photo zoom
 *
 *  Per-activation variety: fifthsP (chromatic or fifths order), zoomP, hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBeat;        ///< Beat envelope, 0..1.
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float fifthsP; ///< Fifths knob: chromatic or fifths order, 0..1.
uniform float zoomP;   ///< Zoom knob, 0..1.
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

/**  Circular distance between two positions on a 12-ring.
 *
 * @param a  One position, 0..12. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The distance, 0..6.
 **/
float ringDist( float a, float b )
{
    float d = abs( a - b );
    return min( d, 12.0 - d );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    bool  fifths = fifthsP > 0.5;
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float zoom = ( zoomP > 0.05 ? zoomP : 1.0 );

    float       r = length( p );
    float       a = atan( p.y, p.x ) + sceneAdvance * 0.12;
    const float sector = 6.2831853 / 12.0;
    float       ang = mod( a, 6.2831853 );
    float       k = floor( ang / sector ); // wedge index (spatial)
    float       loc = mod( ang, sector );
    float       mir = abs( loc - sector * 0.5 ); // mirrored inside the wedge

    // Which pitch class this wedge shows.
    float pc = fifths ? mod( k * 7.0, 12.0 ) : k;
    // Normalise by the loudest class so the chord always burns at full
    // brightness whatever the absolute chroma level.
    float maxc = 1e-3;
    for ( int i = 0; i < 12; ++i )
        maxc = max( maxc, audioChroma[i] );
    float e = clamp( audioChroma[int( pc )] / maxc, 0.0, 1.0 );

    // The melody's halo: a smooth kernel over ring distance, so the halo
    // crossfades between wedges as the pitch glides.
    float mp = clamp( audioMelodyPitch, 0.0, 0.9999 ) * 12.0;
    float mpos = fifths ? mod( mp * 7.0, 12.0 ) : mp; // where that class sits on the ring
    float halo = exp( -pow( ringDist( mpos, k + 0.5 ), 2.0 ) * 1.6 );

    // Photo folded into the wedge, sampled in log-polar so the zoom is
    // endless.
    vec2  q = r * vec2( cos( mir ), sin( mir ) ) * zoom;
    float lr = log( length( q ) + 0.3 ) * 0.9 + sceneAdvance * 0.06;
    float an = atan( q.y, q.x ) * 0.15915494;
    vec2  uv = vec2( fract( an * 2.0 + lr * 0.3 ), fract( lr * 0.6 ) );
    vec3  tex = img( uv );

    // Wedge tint from the palette, keyed by the pitch class so the same note
    // is always the same colour family.
    vec3 tint = imgPalette( hue * 0.159 + pc / 12.0 );
    // (0.55 + 0.6 e^2, from 0.3 + 1.1 e^2: where the music came back in another key every sector took its new
    // light at once, and the frame's light nearly doubled in four frames -- the bench with the event piece,
    // 03.12.2026)
    float bright = ( 0.55 + 0.6 * e * e + 0.4 * halo ) * ( 1.0 + 0.2 * audioBeat );
    vec3  col = mix( tex, tex * tint * 1.8, 0.6 ) * bright * ( 0.9 + 0.4 * audioLevel );

    // Wedge seams; the kick pulses a ring inward.
    float seam = exp( -min( loc, sector - loc ) * 50.0 ) * 0.25;
    col += imgPalette( hue * 0.159 + 0.85 ) * seam * ( 0.5 + e );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float ring_r = 0.55 - 0.3 * audioSwell;
    col += tint * exp( -abs( r - ring_r ) * 20.0 ) * 0.5 * audioKick;
    // The ring itself, dark centre so the wedges read.
    col *= smoothstep( 0.02, 0.12, r );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
