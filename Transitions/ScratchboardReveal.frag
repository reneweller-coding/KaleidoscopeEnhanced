#version 330 core
/*****************************************************************************\
 *                              ScratchboardReveal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION SCRATCHBOARD REVEAL: the outgoing scene goes to a black ground, and the incoming one is scraped out
 *  of it in hatched strokes.
 *
 *  Three hatch sets at fixed angles open one after another, and a stroke only
 *  opens where the incoming picture is bright enough to deserve it -- so the
 *  first set carves the highlights, the second the midtones, the third fills in.
 *  That is how a scratchboard is actually worked, and it is why the picture
 *  arrives as drawing rather than as a wipe.
 *
 *  Each stroke's width is jittered along its own length, which is what keeps the
 *  line chalky instead of mechanical.  Coverage is forced to one at the very end
 *  so the ground is completely gone in the last frame.
 *
 *  Audio Reactivity:
 *    audioAdvance -> a slow drift of the stroke phase (continuous)
 *    audioSwell  -> the stroke width (slow)
 *    audioHigh    -> the chalky glow along a fresh stroke (light)
 *    audioSwell   -> the ground's depth (colour)
 *
 *  Per-activation variety: hatchP, angleP, hueP.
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

uniform float hatchP; ///< Hatch knob, 0.7..1.5.
uniform float angleP; ///< Angle knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  One hatch set: parallel strokes at angle a, of spacing f, whose width follows the local tone.
 *
 * @param p      The point. (in)
 * @param a      Angle of the strokes (radians). (in)
 * @param f      Strokes per unit. (in)
 * @param tone   The local tone, 0..1. (in)
 * @param width  Base width of a stroke. (in)
 * @param drift  Drift of the strokes. (in)
 *
 * @return
 *   How far the pixel is into a stroke, 0..1.
 *
 * Returns how far this pixel is INTO a stroke, 0..1.
 **/
float hatch( vec2 p, float a, float f, float tone, float width, float drift )
{
    vec2  q = rot2D( a ) * p;
    float s = q.y * f + drift;
    float cell = floor( s );
    float u = fract( s ) - 0.5;
    // Chalky: the stroke wanders and thins along its own length.
    float wob = ( valueNoise2( vec2( q.x * 3.2, cell * 1.7 ) ) - 0.5 ) * 0.34;
    float thin = 0.55 + 0.75 * valueNoise2( vec2( q.x * 1.4 + cell * 3.1, cell * 0.7 ) );
    float half_w = clamp( width * tone * thin, 0.0, 0.48 );
    return smoothstep( half_w, half_w * 0.45, abs( u - wob * half_w ) );
}

/**  The progress, re-timed so that the change is spread evenly over the fade (knots measured by
 * Tools/transition_warp.py; a monotone cubic through them, identity at 0 and 1).
 *
 * @param d  The progress, 0..1. (in)
 *
 * @return
 *   The re-timed progress, 0..1.
 **/
float evenProgress( float d )
{
    const float K[17] = float[17]( 0.0000, 0.0408, 0.0622, 0.0841, 0.1172, 0.1528, 0.1802, 0.2056, 0.2327, 0.2644,
                                   0.3145, 0.4125, 0.4861, 0.5794, 0.6847, 0.8470, 1.0000 );
    float       x = clamp( d, 0.0, 1.0 ) * 16.0;
    int         i = int( min( floor( x ), 15.0 ) );
    float       f = x - float( i );
    float       p0 = K[i];
    float       p1 = K[i + 1];
    float       pm = K[max( i - 1, 0 )];
    float       pn = K[min( i + 2, 16 )];
    float       dl = p1 - p0;
    // Tangents limited to three times the flatter neighbouring slope: the curve never runs backwards.  At both ends
    // no slope (04.12.2026): the first and the last stretch often skip, at five times the mean pace, a part where
    // the transition shows nothing -- and the change set off at that pace in the first frames of the fade and
    // stopped from it in the last (SpinodalDecomposition, WaveFunctionCollapseTiles on the bench).
    float m0 = ( i == 0 ) ? 0.0 : min( 0.5 * ( p1 - pm ), 3.0 * min( dl, p0 - pm ) );
    float m1 = ( i == 15 ) ? 0.0 : min( 0.5 * ( pn - p0 ), 3.0 * min( dl, pn - p1 ) );
    float f2 = f * f;
    float f3 = f2 * f;
    return ( 2.0 * f3 - 3.0 * f2 + 1.0 ) * p0 + ( f3 - 2.0 * f2 + f ) * m0 + ( 3.0 * f2 - 2.0 * f3 ) * p1
           + ( f3 - f2 ) * m1;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hatch_dens = ( hatchP > 0.0 ) ? hatchP : 1.0;
    float ang_base = clamp( angleP, 0.0, 1.0 );
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float d = evenProgress( clamp( 1.0 - interpolation, 0.0, 1.0 ) );

    vec3  src0 = texture( tex0, uv ).rgb;
    vec3  src1 = texture( tex1, uv ).rgb;
    float tone = clamp( lum( src1 ) * 1.25, 0.0, 1.0 );

    // The ground: the outgoing scene goes to black board.
    float ink = 0.88 * smoothstep( 0.0, 0.14, d );
    // hueP runs the board from cold black to the warm brown boards.
    vec3 board = mix( vec3( 0.020, 0.019, 0.028 ), vec3( 0.036, 0.024, 0.016 ), fract( hue * 0.159 ) );
    board *= 1.0 + 0.3 * clamp( audioBass, 0.0, 1.0 ); // (0.8 until 04.12.2026)
    board *= 0.85 + 0.30 * valueNoise2( p * 260.0 );
    vec3 ground = mix( src0, board, ink );

    // Three sets, opened in turn.  The first works the highlights only.
    float a0 = mix( 0.35, 0.95, ang_base );
    float drift = audioAdvance * 0.012;
    float wid = ( 0.30 + 0.14 * clamp( audioSwell, 0.0, 1.0 ) );

    // (the first layer sets in while the ink still settles, and more gently, since 04.12.2026: after the board had
    // stood still it began within a few frames -- the bench with the event piece)
    float g1 = smoothstep( 0.03, 0.40, d );
    float g2 = smoothstep( 0.20, 0.56, d );
    float g3 = smoothstep( 0.36, 0.78, d );

    float freq = 78.0 * hatch_dens;
    float s1 = hatch( p, a0, freq, smoothstep( 0.55, 1.0, tone ) * g1, wid, drift ) * g1;
    float s2 = hatch( p, a0 - 1.15, freq * 1.31, smoothstep( 0.25, 0.85, tone ) * g2, wid, -drift * 0.7 ) * g2;
    float s3 = hatch( p, a0 + 1.05, freq * 1.73, smoothstep( 0.02, 0.60, tone ) * g3, wid, drift * 0.4 ) * g3;

    float scraped = clamp( max( max( s1, s2 ), s3 ), 0.0, 1.0 );
    // The last strokes join up and the ground is gone.
    scraped = mix( scraped, 1.0, smoothstep( 0.74, 1.0, d ) );

    vec3 col = mix( ground, src1, scraped );

    // A fresh scrape throws up a chalky edge.
    float fresh = clamp( s1 * ( 1.0 - g2 ) + s2 * ( 1.0 - g3 ) + s3, 0.0, 1.0 );
    float edge = fresh * ( 1.0 - scraped * 0.55 ) * ( 1.0 - smoothstep( 0.74, 1.0, d ) );
    col += vec3( 0.92, 0.90, 0.84 ) * edge * ( 0.18 + 0.07 * clamp( audioHigh * 2.0, 0.0, 1.0 ) );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
