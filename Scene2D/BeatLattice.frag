#version 330 core
/*****************************************************************************\
 *                              BeatLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A BEAT-FIRST primary effect, built for rhythmic music.
 *
 *  Research-informed:
 *
 *    onsets/beats -> impulsive pulsation (envelope-followed pops — fast attack,
 *                    organic release, exactly the "pip-and-pop" kinetic);
 *    percussive material -> ANGULAR geometry (crisp folded shards);
 *    beatPhase (continuous) -> an expanding ring wave that rides the tempo grid;
 *    barPhase -> a slow per-bar rotation of the highlight;
 *    downbeat -> a brighter, wider ring on the bar's "1".
 *  The image fills the angular shards (image-forward) with imgPal/hueRot colour
 *  variance; all motion is continuous (no snapping) and strobe-safe (the beat
 *  values arrive slew-limited from the host).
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioDownbeat;  ///< Downbeat accent: a decaying pulse on the bar's 1, 0..1.
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioBass;      ///< Bass band level, 0..1.

const float Pi = 3.14159265358979; ///< Pi.

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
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

/**  Kaleidoscope fold of the coordinate with the given mirrors.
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
    float seg = Pi / sides;
    a = mod( a + Pi, 2.0 * seg ) - seg;
    a = abs( a );
    return vec2( cos( a ), sin( a ) ) * r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    p = rot( audioPhase * 0.20 + time * 0.02 ) * p;
    float r = length( p );

    // 8-fold angular fold + a second hard crease -> crisp percussive shards.
    vec2 fp = kaleido( p, 8.0 );
    // (03.12.2026: the frame follows the slow swell, V7d)
    vec2  g = abs( fract( fp * ( 2.6 + 0.4 * audioSwell ) ) - 0.5 );
    float crease = min( g.x, g.y );
    float edges = smoothstep( 0.12, 0.02, crease );

    // The image fills the shards; the beat pops their brightness (envelope pop).
    vec2 iuv = fp * 0.55 + 0.5 + ( g - 0.25 ) * 0.12;
    vec3 pic = img( 1.0 - abs( fract( 0.5 * ( iuv ) ) * 2.0 - 1.0 ) );

    // Ring wave riding the CONTINUOUS beat phase: expands outward once per beat.
    // It grows out of the centre and is gone before the phase wraps: at full strength at both ends a disc stood in
    // the centre from one frame to the next, once a beat, while the ring left through the corners (02.12.2026).
    float ring_r = audioBeatPhase * 1.15;
    // (Wider as it grows and gone by the frame's edge since 04.12.2026: at a ninth of a unit wide and full strength
    // it left through the top and the bottom edge, 0.5 from the centre, crossing their tiles within three frames on
    // every beat -- 25 frames of a blinking tile in 22 s on the bench with the event piece.)
    // (its light divided by the same width: widened at full strength it was a broad bright band that lifted the whole
    // frame by a quarter within four frames)
    float ring = exp( -pow( ( r - ring_r ) * 9.0 / ( 1.0 + 3.0 * r ), 2.0 ) ) / ( 1.0 + 3.0 * r )
                 * smoothstep( 0.0, 0.25, audioBeatPhase ) * ( 1.0 - smoothstep( 0.3, 0.55, audioBeatPhase ) );
    // Downbeat: a wider, brighter surge on the bar's "1".
    float db_ring = exp( -pow( ( r - audioBarPhase * 1.3 ) * 5.0, 2.0 ) ) * audioDownbeat
                    * smoothstep( 0.0, 0.04, audioBarPhase ) * smoothstep( 0.95, 0.7, audioBarPhase ); // from nought to
                                                                                                       // nought

    // Bar-phase highlight rotating once per bar.
    float ang = atan( p.y, p.x ) / ( 2.0 * Pi ) + 0.5;
    float swp = 0.5 + 0.5 * cos( ( ang - audioBarPhase ) * 2.0 * Pi );
    swp = swp * swp * swp;

    // (Since 04.12.2026 the beat lifts the whole picture by a sixth at most and the creases by 40 %: the picture
    // went to more than twice its light on every beat and the creases to four times -- 26 frames of a blinking tile
    // in 22 s on the bench with the event piece, on the snare; at 40 % of the whole picture it still pulsed by a third
    // in two frames.  The bases carry the mean the beat used to add.)
    vec3 col = pic * ( 0.68 + 0.08 * audioBeat + 0.03 * audioOnset );
    col += edges * imgPal( crease * 10.0 + r * 2.0 ) * ( 0.90 + 0.30 * audioBeat );
    col += ring * imgPal( r * 3.0 ) * ( 0.55 + 0.22 * audioBeat );
    col += db_ring * imgPal( r * 3.0 + 1.5 ) * 0.35; // (0.8 until 04.12.2026: a ring that exists only on the downbeat)
    col *= 0.80 + 0.35 * swp;

    // Mood grade + image-driven hue variance.
    col *= mix( vec3( 0.75, 0.85, 1.20 ), vec3( 1.25, 1.05, 0.75 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 6.0 + length( uv - 0.5 ) * 4.0 ), vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 3.0 + time * 0.05 );

    col *= 0.9 + 0.4 * audioLevel;
    col *= 1.0 - 0.25 * dot( p, p );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
