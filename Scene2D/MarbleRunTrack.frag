#version 330 core
/*****************************************************************************\
 *                              MarbleRunTrack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MARBLE RUN TRACK: a looping wooden track, and marbles (round, glass, each a chroma class) rolling it on the
 *  scene clock -- down the ramps, round the loops, through the funnel, back up the lift.
 *
 *  The rail a marble rides lights in its class colour with that class's energy; the kick is the bell at the bottom
 *  of the run; the photo is the wall behind and the marbles' glass.  Camera fixed on the run.
 *
 *  Audio Reactivity:
 *    sceneAdvance    -> the marbles' travel (continuous)
 *    audioChroma[12] -> rail light by class (light)
 *    audioKick       -> the bell (light)
 *    audioSwell      -> room light (slow)
 *    audioLevel      -> brightness
 *
 *  Per-activation variety: marblesP, loopP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.

uniform float marblesP; ///< Marbles knob, 0..1.
uniform float loopP;    ///< Loop knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The track as a closed parametric curve t in 0..1: a zigzag descent with two loops and a lift back up (a
 * Lissajous-like path with vertical bias).
 *
 * @param t      Curve parameter, 0..1. (in)
 * @param loops  Size of the loops. (in)
 *
 * @return
 *   The point of the track.
 **/
vec2 trackPos( float t, float loops )
{
    float a = t * 6.2831853;
    float x = 0.62 * sin( a ) + 0.18 * sin( 3.0 * a + 1.0 ) * loops;
    float y = 0.42 * cos( a ) - 0.16 * sin( 2.0 * a ) + 0.08 * sin( 5.0 * a ) * loops;
    return vec2( x, y );
}

/**  Distance to the track (sampled in 120 segments) and the parameter there.
 *
 * @param p      The point. (in)
 * @param loops  Size of the loops. (in)
 * @param tAt    Receives the parameter at the nearest point. (out)
 *
 * @return
 *   The distance.
 **/
float trackDist( vec2 p, float loops, out float tAt )
{
    float best = 1e9;
    tAt = 0.0;
    vec2 prev = trackPos( 0.0, loops );
    for ( int s = 1; s <= 120; ++s )
    {
        float t = float( s ) / 120.0;
        vec2  q = trackPos( t, loops );
        vec2  d = q - prev;
        float u = clamp( dot( p - prev, d ) / max( dot( d, d ), 1e-6 ), 0.0, 1.0 );
        float dist = length( p - ( prev + d * u ) );
        if ( dist < best )
        {
            best = dist;
            tAt = t - ( 1.0 - u ) / 120.0;
        }
        prev = q;
    }
    return best;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    int   n_marbles = 6 + int( clamp( marblesP, 0.0, 1.0 ) * 6.0 );
    float loops = 0.6 + 0.6 * clamp( loopP, 0.0, 1.0 );
    float light = 0.8 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float clock = sceneAdvance * 0.12 + sceneTime * 0.025;

    // The wall: the photo, warm and dim.
    vec3 col = img( gl_FragCoord.xy / resolution ) * mix( vec3( 0.35 ), imgPalette( hue * 0.159 + 0.55 ) * 0.6, 0.5 )
               * light;
    col *= 0.7 + 0.3 * ( 1.0 - length( p ) * 0.6 );
    // The track: two rails and a bed, wooden.
    float tAt;
    float d = trackDist( p, loops, tAt );
    float rail = smoothstep( 0.03, 0.026, d ) - smoothstep( 0.018, 0.014, d );
    float bed = smoothstep( 0.03, 0.02, d );
    vec3  wood = mix( vec3( 0.55, 0.38, 0.2 ), img( fract( vec2( tAt * 3.0, d * 10.0 ) ) ), 0.3 ) * light;
    col = mix( col, wood * 0.7, bed );
    col = mix( col, wood, rail );
    // Which marble is nearest along the track lights the rail here.
    for ( int i = 0; i < 12; ++i )
    {
        if ( i >= n_marbles )
            break;
        float fi = float( i );
        float tm = fract( clock + fi / float( n_marbles ) + 0.02 * sin( sceneAdvance * 0.3 + fi ) );
        int   k = int( mod( fi * 5.0, 12.0 ) );
        float e = clamp( audioChroma[k] * 1.5, 0.0, 1.0 );
        vec3  mc = imgPalette( hue * 0.159 + float( k ) / 12.0 ) * 1.5 + 0.15;
        // Rail light near the marble along the track parameter (wrapped distance).
        float dt = abs( fract( tAt - tm + 0.5 ) - 0.5 );
        float rail_lit = exp( -dt * 40.0 ) * rail;
        col += mc * rail_lit * ( 0.4 + 1.2 * e );
        // The marble: a glass sphere of the photo, class-tinted, with a highlight.
        vec2  mp = trackPos( tm, loops );
        vec2  q = p - mp;
        float r = 0.04;
        float dd = length( q );
        float disc = smoothstep( r, r * 0.9, dd );
        float sh = sqrt( max( 1.0 - dd * dd / ( r * r ), 0.0 ) );
        vec3  glass = img( clamp( q / r * 0.3 + 0.5, 0.0, 1.0 ) );
        vec3  body = mix( glass * 1.2, mc, 0.45 ) * ( 0.4 + 0.7 * sh ) * light * ( 0.7 + 0.5 * e );
        body += vec3( 1.0 ) * pow( max( 1.0 - length( q / r - vec2( -0.35, 0.35 ) ) * 1.5, 0.0 ), 3.0 ) * 0.6;
        col = mix( col, body, disc );
        col += mc * exp( -dd * 40.0 ) * e * 0.4;
    }
    // The bell at the bottom of the run: a brass dome flashing on the kick.
    vec2  bell = trackPos( 0.5, loops ) + vec2( 0.0, -0.06 );
    float bd = length( p - bell );
    col = mix( col, vec3( 0.85, 0.65, 0.3 ) * light * ( 0.5 + 0.5 * sqrt( max( 1.0 - bd * bd / 0.0016, 0.0 ) ) ),
               smoothstep( 0.04, 0.036, bd ) );
    col += vec3( 1.0, 0.9, 0.6 ) * exp( -bd * 15.0 ) * audioKick * 1.5;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
