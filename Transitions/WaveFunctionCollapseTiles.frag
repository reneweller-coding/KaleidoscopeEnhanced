#version 330 core
/*****************************************************************************\
 *                              WaveFunctionCollapseTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION WAVE FUNCTION COLLAPSE TILES: the frame is a grid of tiles held in superposition -- every candidate
 *  at once, which reads as a blur -- and the certainty spreads outward from a few seeds until every tile has
 *  settled on the incoming scene.
 *
 *  Two things make this the algorithm rather than a checkerboard fade.  First,
 *  a tile in superposition is the AVERAGE of its candidates, not a faded
 *  version of the answer: it looks like several pictures at once, and it gets
 *  sharper as candidates are eliminated.  Second, collapse PROPAGATES -- a tile
 *  settles because its neighbours have, so certainty grows outward from seeds as
 *  a front, and tiles far from every seed stay uncertain the longest.
 *
 *  The candidates a tile is choosing between agree with its neighbours', because
 *  the offset they are drawn from varies smoothly across the grid.  Independent
 *  random candidates would make the uncertain region noise instead of a picture
 *  that has not decided yet.
 *
 *  Audio Reactivity:
 *    audioHigh  -> the light on a tile as it settles (light)
 *    audioKick  -> the light across the uncertain field (light)
 *
 *  Per-activation variety: tilesP, seedsP, hueP.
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

uniform float tilesP; ///< Tiles knob, 0..1.
uniform float seedsP; ///< Seeds knob, 0..1.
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
    const float K[17] = float[17]( 0.0000, 0.0989, 0.1381, 0.1722, 0.2064, 0.2400, 0.2714, 0.3008, 0.3300, 0.3602,
                                   0.3916, 0.4251, 0.4611, 0.5015, 0.5502, 0.6135, 1.0000 );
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
    float tiles = 10.0 + floor( clamp( tilesP, 0.0, 1.0 ) * 14.0 ); // rolled ONCE
    float seeds = 2.0 + floor( clamp( seedsP, 0.0, 1.0 ) * 3.0 );   // rolled ONCE
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;

    float d = evenProgress( clamp( 1.0 - interpolation, 0.0, 1.0 ) );
    // The decorations come and go with the fade's own time, squared (no slope at the ends), since 04.12.2026: on the
    // re-timed progress -- which runs the first and the last sixteenth at several times the mean pace -- their
    // whole entrance fell into a few frames (the bench with the event piece).
    float arc = sin( clamp( 1.0 - interpolation, 0.0, 1.0 ) * Pi );
    arc *= arc;

    float nx = tiles; // constant: ny below is floored, so any envelope here stepped the grid
    float ny = max( 3.0, floor( nx / aspect ) );
    vec2  grid = vec2( floor( nx ), ny );
    vec2  g = uv * grid;
    vec2  gi = floor( g );
    vec2  gf = fract( g );
    vec2  tile_uv = ( gi + 0.5 ) / grid;

    // Certainty spreads from a handful of seeds: a tile settles because its
    // neighbours did, so what matters is the distance to the nearest seed.
    float near = 1e9;
    for ( int i = 0; i < 5; ++i )
    {
        if ( float( i ) >= seeds )
            break;
        float fi = float( i );
        vec2  sd = vec2( hash21( vec2( fi, 1.7 ) ), hash21( vec2( fi, 9.3 ) ) );
        near = min( near, length( ( tile_uv - sd ) * vec2( aspect, 1.0 ) ) );
    }
    float rate = 1.1; // constant: an envelope on a scale re-lays the whole pattern (speed pass 14.09.2026)
    // Each tile also has its own small hesitation, so the front is ragged.
    float when = near / ( 1.35 * rate ) + hash21( gi + 21.1 ) * 0.10;
    float settled = smoothstep( when, when + 0.16, d );

    // In superposition the tile is the AVERAGE of its candidates.  The offsets
    // vary smoothly across the grid, so neighbouring tiles are choosing between
    // compatible pictures rather than unrelated ones.
    vec3  sup = vec3( 0.0 );
    float wsum = 0.0;
    for ( int k = 0; k < 5; ++k )
    {
        float fk = float( k );
        float a = 6.2831853 * fk / 5.0;
        vec2  dir = vec2( cos( a ), sin( a ) );
        float amp = 0.10 * ( 0.4 + 0.9 * valueNoise2( gi * 0.35 + fk * 3.1 ) );
        vec2  cand = clamp( uv + dir * amp * ( 1.0 - settled ), 0.0, 1.0 );
        float w = 1.0 / ( 1.0 + fk );
        sup += textureLod( tex1, cand, 0.0 ).rgb * w;
        wsum += w;
    }
    sup /= wsum;

    vec3 definite = textureLod( tex1, uv, 0.0 ).rgb;
    vec3 tile = mix( sup, definite, settled );

    // Before anything has reached a tile it is still showing the old picture.
    // (the common start over 0.4 of the progress, not 0.2, since 04.12.2026: every tile near a seed starts with it, a
    // large share of the frame, and over 0.2 it went within seven frames of a 2 s fade -- the bench with the event
    // piece)
    float touched = smoothstep( 0.0, 0.40, d ) * smoothstep( when - 0.22, when, d );
    vec3  col = mix( texture( tex0, uv ).rgb, tile, clamp( touched, 0.0, 1.0 ) );
    // (the last settle over the fade's own last fifth: on the re-timed progress it took the last 40 % of it within
    // the last sixteenth of the fade)
    col = mix( col, definite, smoothstep( 0.80, 1.0, clamp( 1.0 - interpolation, 0.0, 1.0 ) ) );

    // The moment a tile settles it flashes, and the grid shows while it works.
    float snap = exp( -pow( ( d - when ) / 0.05, 2.0 ) );
    vec3  glow = mix( vec3( 0.86, 0.92, 1.0 ), vec3( 1.0, 0.94, 0.84 ), fract( hue * 0.159 ) );
    col += glow * snap * arc * ( 0.15 + 0.06 * clamp( audioHigh * 2.0, 0.0, 1.0 ) );
    float edge = smoothstep( 0.05, 0.0, min( min( gf.x, 1.0 - gf.x ), min( gf.y, 1.0 - gf.y ) ) );
    col *= 1.0 - edge * 0.22 * arc * ( 1.0 - settled );
    col += glow * edge * arc * 0.05 * clamp( audioKick, 0.0, 1.0 );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
