#version 330 core
/*****************************************************************************\
 *                              SmokeColourCollide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SMOKE COLOUR COLLIDE: two streams of coloured smoke blown into each other against black -- one magenta from the
 *  left, one cyan-teal from the right, lit hard from the side like a studio smoke photograph.
 *
 *  Where they meet they curl up into billowing vortices and fine filaments, rolling over one another, their colours
 *  mixing to violet and white at the seam, wisps tearing off and fading into the dark.  The streams flow steadily;
 *  the camera is still.
 *
 *  The smoke is advected by a curl-noise velocity field (divergence-free),
 *  so the filaments roll and stretch like real smoke.
 *
 *  Audio Reactivity:
 *    audioSwell  -> the density of the smoke (slow)
 *    audioBass   -> the glow where the colours meet (light)
 *    audioLevel  -> brightness
 *    sceneTime / sceneAdvance -> the streams flowing (continuous)
 *
 *  Per-activation variety: turbP (how turbulent), hueP (the pair of colours).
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float turbP; ///< Turb knob: how turbulent, 0..1.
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
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}

float gT; ///< The chain's (or scene's) time this frame.

/**  Curl of a scalar potential: a divergence-free velocity field.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 curl( vec2 p )
{
    float e = 0.05;
    vec2  q = p + vec2( 0.0, gT * 0.05 );
    float n1 = fbm3( q + vec2( 0.0, e ) ), n2 = fbm3( q - vec2( 0.0, e ) );
    float n3 = fbm3( q + vec2( e, 0.0 ) ), n4 = fbm3( q - vec2( e, 0.0 ) );
    return vec2( n1 - n2, n4 - n3 ) / ( 2.0 * e );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    gT = sceneTime + sceneAdvance * 0.4;
    float turb = 0.6 + 0.8 * clamp( turbP, 0.0, 1.0 );

    // Trace the point back along the flow to find where its smoke came from:
    // the streams enter from the sides, a rising drift plus the curl field.
    vec2 q = p;
    for ( int i = 0; i < 10; ++i )
    {
        vec2 v = curl( q * 2.2 ) * 0.05 * turb + vec2( 0.0, 0.025 );
        q -= v;
    }
    // The two streams: dense near their nozzles, spreading as they travel
    // (the nozzles sit low, so the rising drift centres the collision).
    q.y += 0.22;
    float flow = gT * 0.18;
    float left = smoothstep( 0.35, 0.0, abs( q.y + 0.05 * sin( q.x * 3.0 + flow ) ) ) * smoothstep( 0.35, -0.9, q.x );
    float right = smoothstep( 0.35, 0.0, abs( q.y - 0.05 * sin( q.x * 3.0 - flow ) ) ) * smoothstep( -0.35, 0.9, q.x );
    // Density detail: filaments stretched by the flow.
    float fil = fbm( q * vec2( 5.0, 9.0 ) + vec2( -flow, 0.0 ) );
    float fil2 = fbm( q * vec2( 5.0, 9.0 ) + vec2( flow, 3.0 ) );
    float d_l = left * smoothstep( 0.3, 0.75, fil ) * ( 0.7 + 0.6 * swell );
    float d_r = right * smoothstep( 0.3, 0.75, fil2 ) * ( 0.7 + 0.6 * swell );
    // The colours: a complementary pair, turned by hueP.
    float h = hueP * 0.3;
    vec3  c_l = 0.5 + 0.5 * cos( 6.2831853 * ( h + 0.9 + vec3( 0.0, 0.33, 0.67 ) ) );
    vec3  c_r = 0.5 + 0.5 * cos( 6.2831853 * ( h + 0.45 + vec3( 0.0, 0.33, 0.67 ) ) );
    c_l = mix( c_l, imgPalette( 0.9 + hueP * 0.159 ), 0.1 ) * 1.3;
    c_r = mix( c_r, imgPalette( 0.45 + hueP * 0.159 ), 0.1 ) * 1.3;
    // Side lighting: the smoke's edges facing the light glow, the far side is shadowed.
    float e = 0.01;
    float gx = fbm( q * vec2( 5.0, 9.0 ) + vec2( -flow, 0.0 ) + vec2( e * 5.0, 0.0 ) ) - fil;
    float lit = clamp( 0.6 - gx * 20.0, 0.2, 1.4 );
    vec3  col = c_l * d_l * lit + c_r * d_r * lit;
    // Where they meet: white-violet heat.
    float meet = sqrt( d_l * d_r );
    col += vec3( 1.0, 0.9, 1.0 ) * meet * ( 0.6 + 1.2 * bass );
    // Wisps fading into the dark.
    col *= smoothstep( 0.75, 0.3, abs( p.y ) );

    // x2.50 (17.10.2026): the screen showed 0.021 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    col *= ( 0.9 + 0.2 * audioLevel ) * 2.50;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
