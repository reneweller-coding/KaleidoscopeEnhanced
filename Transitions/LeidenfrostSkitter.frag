#version 330 core
/*****************************************************************************\
 *                              LeidenfrostSkitter.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION LEIDENFROST SKITTER: the outgoing scene breaks into droplets that ride on their own vapour and
 *  skitter away, uncovering the incoming scene on the hot plate beneath.
 *
 *  Above the Leidenfrost point a drop does not wet the surface: it floats on a
 *  cushion of its own vapour, and with almost nothing to hold it, it slides on
 *  the smallest slope and hardly slows down.  So each droplet here keeps its own
 *  direction and its own steady speed for the whole turn -- a drop that
 *  decelerated would be a drop that is touching something.
 *
 *  The other half of the effect is under the drop, not in it: the vapour cushion
 *  is a lens, so the incoming scene is bent where a droplet passes over it.  And
 *  a floating drop shrinks as it boils away, which is what finally clears the
 *  frame.
 *
 *  Audio Reactivity:
 *    audioSwell -> the plate's temperature: the cushion's thickness (slow)
 *    audioSwell   -> the drift direction the drops all lean into (slow)
 *    audioHigh    -> the specular point on each drop (light)
 *    audioKick    -> the light off the plate (light)
 *
 *  Per-activation variety: dropsP, driftP, hueP.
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

uniform float dropsP; ///< Drops knob, 0..1.
uniform float driftP; ///< Drift knob, 0.6..1.6.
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
    const float K[17] = float[17]( 0.0000, 0.0285, 0.0478, 0.0692, 0.1070, 0.1497, 0.1984, 0.2722, 0.3557, 0.4408,
                                   0.5278, 0.6160, 0.7051, 0.7974, 0.8848, 0.9300, 1.0000 );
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
    float drops = 2.0 + floor( clamp( dropsP, 0.0, 1.0 ) * 3.0 ); // rolled ONCE
    float drift = ( driftP > 0.0 ) ? driftP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    vec2  sc = vec2( 1.0 / aspect, 1.0 );

    float d = evenProgress( clamp( 1.0 - interpolation, 0.0, 1.0 ) );
    float arc = sin( d * Pi );

    // The plate's temperature sets how thick the cushion is.
    float cushion = 0.55 + 0.75 * clamp( audioSwell, 0.0, 1.0 );
    // The whole plate leans one way; the drops all take that slope.
    float lean = ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 ) * 1.6;

    float cell = 0.66 / drops;
    vec2  g = p / cell;
    vec2  gi = floor( g );

    float in_drop = 0.0, rim_d = 0.0, spec = 0.0, cush_d = 0.0;
    vec2  bend = vec2( 0.0 );
    vec2  drop_uv = uv;

    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2 id = gi + vec2( float( i ), float( j ) );
            vec2 jit = vec2( hash21( id + 5.3 ), hash21( id + 12.1 ) ) - 0.5;
            vec2 c0 = ( id + 0.5 + jit * 0.7 ) * cell;
            // Its own direction and its own steady speed, both fixed: nothing here
            // slows a drop down, because nothing is touching it.
            float a = hash21( id + 31.7 ) * 6.2831853;
            vec2  dir = vec2( cos( a ) + lean * 0.7, sin( a ) * 0.7 + 0.25 );
            // Kept within the searched neighbourhood, or a drop would wink out
            // when it crosses out of it.
            float spd = cell * ( 0.40 + 0.50 * hash21( id + 44.9 ) ) * drift;
            // Bounded the same way: a drop that slides out of the searched
            // neighbourhood would wink out at a cell boundary.
            vec2 c = c0 + dir * min( spd * d, cell * 1.5 );
            // Boiling away: the radius falls steadily.
            // Well inside its cell: touching drops read as a heap of marbles
            // instead of separate drops riding on their own vapour.
            float r = cell * 0.42 * ( 1.0 - 0.62 * d ) * ( 0.72 + 0.5 * hash21( id + 7.7 ) );
            if ( r <= 0.0 )
                continue;
            vec2  q = p - c;
            float dist = length( q );
            float inside = smoothstep( r, r * 0.90, dist );
            if ( inside > in_drop )
            {
                in_drop = inside;
                // A drop is a lens: what is inside it is bent toward its centre.
                float rr = clamp( dist / r, 0.0, 1.0 );
                vec2  n = ( dist > 1e-5 ) ? q / dist : vec2( 0.0 );
                drop_uv = clamp( uv - n * ( 0.5 - 0.5 * cos( rr * Pi ) ) * r * 0.55 * sc, 0.0, 1.0 );
                spec = exp( -pow( length( q - vec2( -r * 0.34, r * 0.34 ) ) / ( r * 0.20 ), 2.0 ) );
            }
            rim_d = max( rim_d, exp( -pow( ( dist - r ) / ( r * 0.16 ), 2.0 ) ) );
            // The vapour cushion reaches past the drop and bends the plate under it.
            float halo = exp( -pow( dist / ( r * 1.9 ), 2.0 ) );
            cush_d = max( cush_d, halo );
            bend += ( ( dist > 1e-5 ) ? q / dist : vec2( 0.0 ) ) * halo * 0.018 * cushion;
        }

    // Nothing of the drops exists at either end of the turn: at the start the
    // film is unbroken, at the end the plate is dry.
    float begun = smoothstep( 0.0, 0.08, d ) * ( 1.0 - smoothstep( 0.86, 1.0, d ) );
    bend *= begun;
    drop_uv = mix( uv, drop_uv, begun );

    // The plate, seen through the vapour.
    vec3 plate = textureLod( tex1, clamp( uv + bend * sc, 0.0, 1.0 ), 0.0 ).rgb;
    plate *= 1.0 + cush_d * 0.20 * arc * ( 0.3 + 0.12 * clamp( audioKick, 0.0, 1.0 ) );

    // textureLod: the lens offset is picked per pixel by a branch, so its
    // implicit derivative jumps at a drop's edge and the sampler would drop
    // to its coarsest mip level -- blurred rectangular blocks.
    vec3 drop = textureLod( tex0, drop_uv, 0.0 ).rgb;
    // A drop is water, not a marble: the plate shows through it, refracted.
    drop = mix( drop, plate * 0.85, 0.30 * begun );
    // Denser than air: it darkens at the rim and carries a highlight.
    drop *= 1.0 - rim_d * 0.42 * begun;
    // A small, tight highlight: brightening the whole drop turned a field of
    // droplets into a field of lamps.
    drop += vec3( 1.0, 0.97, 0.92 ) * spec * in_drop * begun
            * ( 0.16 + 0.30 * clamp( audioHigh * 2.0, 0.0, 1.0 ) );

    // At the start the film is unbroken; at the end the plate is dry.
    float broken = smoothstep( 0.0, 0.22, d );
    float cover = mix( 1.0, in_drop, broken );
    cover *= 1.0 - smoothstep( 0.86, 1.0, d );

    vec3 col = mix( plate, drop, clamp( cover, 0.0, 1.0 ) );
    col += vec3( 0.90, 0.94, 1.0 ) * rim_d * cover * arc * 0.06;

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
