#version 330 core
/*****************************************************************************\
 *                              StadiumFloodlights.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STADIUM FLOODLIGHTS: an empty football stadium on a rainy night -- the four great floodlight masts at the
 *  corners, each a tall lattice tower carrying a banked grid of lamps, their beams cutting down through the drizzle
 *  and mist as solid white cones that meet over the pitch; the rain shows up as silver streaks in the light and
 *  falls away into dark outside it.
 *
 *  The stands curve round in shadow, rows of empty seats; the wet green pitch shines with the reflections of the
 *  lamps.  The camera stands still in the top of the stand.
 *
 *  Audio Reactivity:
 *    audioKick   -> the lamp banks brighten (light)
 *    audioSwell  -> the mist in the beams (slow)
 *    audioHigh   -> the glitter of the rain in the beams (light)
 *    audioLevel  -> brightness
 *    sceneTime / sceneAdvance -> the rain falling, the mist drifting
 *
 *  Per-activation variety: rainP (how hard it rains), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float rainP; ///< Rain knob: how hard it rains, 0..1.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    float px = 1.0 / resolution.y;
    float rain = 0.4 + 0.6 * clamp( rainP, 0.0, 1.0 );

    // Night sky, low cloud lit faintly by the stadium.
    vec3 col = mix( vec3( 0.05, 0.05, 0.07 ), vec3( 0.015, 0.015, 0.025 ), smoothstep( 0.0, 0.5, p.y ) );
    col += vec3( 0.15, 0.15, 0.17 ) * fbm( vec2( p.x * 2.0 + T * 0.01, p.y * 3.0 ) ) * smoothstep( 0.5, 0.1, p.y )
           * 0.4;

    // The pitch: a rectangle in perspective, seen from the upper stand.
    float y_n = -0.46, y_f = -0.06;
    float tq = clamp( ( p.y - y_n ) / ( y_f - y_n ), 0.0, 1.0 );
    float half_w = mix( 0.66, 0.36, tq );
    float wz = tq / ( tq + ( 1.0 - tq ) * 1.9 ); // perspective-corrected depth 0 near .. 1 far
    vec2  pq = vec2( p.x / half_w, wz );
    float in_p = smoothstep( 1.0 + px * 3.0 / half_w, 1.0 - px * 3.0 / half_w, abs( pq.x ) ) * step( y_n, p.y )
                 * step( p.y, y_f );
    float stripes = 0.5 + 0.5 * sign( sin( pq.y * 3.14159 * 12.0 ) );
    vec3  grass = mix( vec3( 0.07, 0.28, 0.09 ), vec3( 0.1, 0.35, 0.12 ), stripes );
    // Pitch markings: halfway line, centre circle, touchlines, the boxes.
    vec2  m = vec2( pq.x * 1.55, ( pq.y - 0.5 ) * 2.2 );
    float fw_m = fwidth( m.y ) * 1.5 + 0.004;
    float lines = smoothstep( fw_m, 0.0, abs( m.y ) ) + smoothstep( fw_m * 1.5, 0.0, abs( length( m ) - 0.2 ) )
                  + smoothstep( 0.02, 0.0, abs( abs( pq.x ) - 0.97 ) )
                  + smoothstep( fw_m, 0.0, abs( abs( m.y ) - 1.08 ) ) * step( abs( pq.x ), 0.98 )
                  + smoothstep( fw_m, 0.0, abs( abs( m.y ) - 0.85 ) ) * step( abs( m.x ), 0.62 )
                  + smoothstep( 0.012, 0.0, abs( abs( m.x ) - 0.62 ) ) * step( 0.85, abs( m.y ) )
                        * step( abs( m.y ), 1.08 );
    grass = mix( grass, vec3( 0.85 ), clamp( lines, 0.0, 1.0 ) * 0.8 );
    // The stands all around: rows of seats parallel to the pitch, dark.
    float d_s = max( abs( pq.x ) - 1.0, max( y_n - p.y, p.y - y_f ) * 3.0 );
    float rows = 0.5 + 0.5 * sin( d_s * 160.0 );
    vec3  stand = mix( vec3( 0.03, 0.03, 0.05 ), vec3( 0.08, 0.06, 0.12 ), rows * 0.6 );
    stand = mix( stand, stand * imgPalette( 0.7 + hueP * 0.159 ) * 2.0, 0.2 );
    float pitch = in_p;
    vec3  ground = mix( stand, grass, pitch );
    // The stand's top edge: the far roof line against the sky.
    float bowl = smoothstep( px * 2.0, -px * 2.0, p.y - ( 0.02 + 0.06 * p.x * p.x ) );
    col = mix( col, ground, bowl );
    // The four masts: two at the far corners (small), two at the near ones (tall).
    vec2 lamps[4];
    lamps[0] = vec2( -0.5, 0.26 );
    lamps[1] = vec2( 0.5, 0.26 );
    lamps[2] = vec2( -0.78, 0.42 );
    lamps[3] = vec2( 0.78, 0.42 );
    vec2 foots[4];
    foots[0] = vec2( -0.5, 0.02 );
    foots[1] = vec2( 0.5, 0.02 );
    foots[2] = vec2( -0.8, -0.3 );
    foots[3] = vec2( 0.8, -0.3 );
    float I = 0.9 + 0.8 * kick;
    vec3  lamp_c = vec3( 1.0, 0.98, 0.94 );
    vec3  beams = vec3( 0.0 );
    float lit = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        vec2  L = lamps[i];
        float s = ( i < 2 ) ? 0.6 : 1.0;
        // The lattice mast.
        float mast = sdSeg( p, foots[i], L ) - 0.006 * s;
        float lattice = step( 0.5, fract( ( p.y - foots[i].y ) * 60.0 / s ) ) * 0.5 + 0.5;
        col = mix( col, vec3( 0.06, 0.06, 0.07 ) * lattice, smoothstep( px, -px, mast ) );
        // The lamp bank: a grid of bright lamps.
        vec2  bq = ( p - L ) / s;
        float bank = step( abs( bq.x ), 0.06 ) * step( abs( bq.y ), 0.03 );
        vec2  lg = fract( bq * vec2( 50.0, 50.0 ) ) - 0.5;
        float lamp = smoothstep( 0.35, 0.2, length( lg ) ) * bank;
        col = mix( col, vec3( 0.05 ), bank * 0.8 );
        col += lamp_c * lamp * 2.0 * I;
        col += lamp_c * exp( -length( bq ) * 12.0 ) * 0.3 * I;
        // The beam: a cone from the bank down toward the centre of the pitch.
        vec2  target = vec2( -0.1 * sign( L.x ), -0.24 );
        vec2  dir = normalize( target - L );
        vec2  rel = p - L;
        float along = dot( rel, dir );
        float across = abs( dot( rel, vec2( -dir.y, dir.x ) ) );
        float spread = 0.04 * s + along * 0.32;
        float cone = smoothstep( spread, spread * 0.3, across ) * step( 0.0, along );
        float mist = ( 0.5 + 0.5 * fbm( p * 4.0 + vec2( T * 0.03, -T * 0.02 ) ) ) * ( 0.5 + 0.7 * swell );
        beams += lamp_c * cone * exp( -along * 0.9 ) * mist * 0.22 * I;
        lit += cone * exp( -along * 1.0 );
    }
    col += beams;
    // Reflections of the lamps in the wet pitch.
    col += lamp_c * 0.08 * pitch * ( 0.5 + 0.5 * valueNoise2( p * vec2( 40.0, 120.0 ) ) ) * clamp( lit, 0.0, 1.0 );
    // Rain: silver streaks visible where the beams light it.
    {
        vec2  rq = vec2( p.x + p.y * 0.08, p.y ) * vec2( 160.0, 5.0 ) + vec2( 0.0, T * 6.0 );
        vec2  ri = floor( rq ), rf = fract( rq );
        float streak = step( 1.0 - 0.18 * rain, hash21( ri ) ) * smoothstep( 0.14, 0.0, abs( rf.x - 0.5 ) )
                       * smoothstep( 0.0, 0.3, rf.y ) * smoothstep( 1.0, 0.6, rf.y );
        col += vec3( 0.85, 0.88, 0.95 ) * streak * clamp( lit * 1.5, 0.0, 1.0 ) * ( 0.25 + 0.6 * hi );
        col += vec3( 0.5 ) * streak * 0.02;
    }

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
