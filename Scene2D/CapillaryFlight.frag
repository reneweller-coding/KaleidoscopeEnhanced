#version 330 core
/*****************************************************************************\
 *                              CapillaryFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAPILLARY FLIGHT: a flight through a blood capillary.
 *
 *  The vessel wall is a soft, translucent tube lit from within; red cells stream past on the scene clock as objects
 *  (discs that tumble); the pulse is LIGHT -- the wall flushes with the sub-bass, never moves.  Branching side
 *  vessels pass as dark mouths in the wall.  The camera flies steadily.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> flight and cell flow (continuous)
 *    audioSubBass -> wall flush (light)
 *    audioKick    -> cells brighten as they pass (light)
 *    audioSwell   -> vessel glow (slow)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: cellsP (cell density), speedP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float cellsP; ///< Cells knob: cell density, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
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

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float travel = sceneAdvance * 1.8 * ( speedP > 0.05 ? speedP : 1.0 ) + sceneTime * 0.35;
    float dens = 0.5 + 0.5 * clamp( cellsP, 0.0, 1.0 );

    // The vessel: a tube; the wall's radius varies slowly along z (the
    // vessel bends and narrows), never with the beat.
    float r = length( p );
    float a = atan( p.y, p.x );
    float depth = 1.0 / max( r, 0.02 );
    float z = depth + travel;
    float wall_r = 1.0 + 0.12 * sin( z * 0.35 ) + 0.06 * sin( z * 0.9 + a * 2.0 );
    float rr = r / wall_r;
    float depth_w = 1.0 / max( rr, 0.02 );
    float zw = depth_w + travel;

    // Wall: translucent tissue, veins of the photo, a flush on the sub-bass.
    vec3  tissue = mix( vec3( 0.55, 0.12, 0.12 ), imgPalette( hue * 0.159 + 0.05 ), 0.4 );
    float fibres = 0.6
                   + 0.4
                         * mix( valueNoise2( vec2( a * 6.0, zw * 0.8 ) ),
                                valueNoise2( vec2( ( a - 6.2831853 ) * 6.0, zw * 0.8 ) ), seamW( a ) );
    // the photo there and back, round the vessel and along it: its edges would cross the wall as lines
    vec2 uv = abs( fract( vec2( a * 0.15915494, zw * 0.03 ) ) * 2.0 - 1.0 );
    vec3 wall = tissue * fibres * ( 0.6 + 0.5 * img( uv ) );
    wall *= 1.0 + 0.6 * clamp( audioSubBass, 0.0, 1.0 );
    // Side vessels: dark mouths in the wall at intervals.
    float mouth = 0.0;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float zk = floor( zw / 7.0 + fk * 0.25 ) * 7.0 - fk * 0.25 * 7.0;
        float ak = hash11( zk * 1.3 + fk ) * 6.2831853;
        float d_a = atan( sin( a - ak ), cos( a - ak ) );
        mouth += exp( -( d_a * d_a * 6.0 + ( zw - zk - 3.5 ) * ( zw - zk - 3.5 ) * 0.8 ) );
    }
    wall = mix( wall, tissue * 0.15, clamp( mouth, 0.0, 0.85 ) );
    // Light: from ahead, warm; fog is the plasma, dim.
    float fog = 1.0 - exp( -depth_w * 0.09 );
    vec3  col = mix( wall, tissue * 0.5, clamp( fog, 0.0, 0.92 ) ) * ( 0.6 + 0.5 * audioLevel );
    col += imgPalette( hue * 0.159 + 0.1 ) * exp( -rr * 5.0 ) * ( 0.3 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );

    // Red cells: discs streaming down the tube in the near half, each on its
    // own lane (angle, radius) and phase; tumbling as objects.
    vec3 cell_col = vec3( 0.85, 0.15, 0.12 );
    for ( int k = 0; k < 14; ++k )
    {
        float fk = float( k );
        if ( hash11( fk * 4.4 ) > dens )
            continue;
        float lane = hash11( fk * 3.1 ) * 6.2831853;
        float lane_r = 0.35 + 0.5 * hash11( fk * 5.7 );
        float ph = fract( travel * ( 0.18 + 0.1 * hash11( fk * 7.9 ) ) + hash11( fk * 9.3 ) );
        float zc = 1.0 + 12.0 * ( 1.0 - ph ); // from far to near
        // Project the cell: its screen position and size from its depth.
        float sr = lane_r / zc;
        vec2  cpos = vec2( cos( lane ), sin( lane ) ) * sr;
        float size = 0.09 / zc;
        vec2  d = p - cpos;
        // Tumble: an ellipse whose axis turns with the phase.
        float tumble = ph * 12.0 + fk;
        vec2  ax = vec2( cos( tumble ), sin( tumble ) );
        float e1 = dot( d, ax ) / size,
              e2 = dot( d, vec2( -ax.y, ax.x ) ) / ( size * ( 0.55 + 0.45 * abs( sin( tumble * 0.7 ) ) ) );
        float disc = 1.0 - smoothstep( 0.85, 1.0, e1 * e1 + e2 * e2 );
        float dimple = 1.0 - 0.35 * exp( -( e1 * e1 + e2 * e2 ) * 4.0 );
        float gone = smoothstep( 0.88, 1.0, ph ); // fades out as it passes the camera
        vec3  cc = cell_col * dimple * ( 0.7 + 0.6 * audioKick ) * ( 0.5 + 0.5 * ( 1.0 - ph ) )
                   * smoothstep( 0.0, 0.1, ph ); // (04.12.2026: the phase starts over at full strength -- in one frame
                                                 // at every turn; it rises over some frames now)
        col = mix( col, cc, disc * ( 1.0 - gone ) * ( 1.0 - smoothstep( 10.0, 13.0, zc ) ) );
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
