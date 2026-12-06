#version 330 core
/*****************************************************************************\
 *                              WaveformRiver.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVEFORM RIVER: the oscilloscope as geography.
 *
 *  A river winds through a night landscape; the camera flies down it on the music's pace. The water surface IS the
 *  waveform -- audioWave[64] laid along the river as ripples of light, so the wave you hear is the water you fly
 *  over -- and the melody sets the river's width and the colour it glows: a rising line widens the river and warms
 *  it, a bass-heavy passage floods the banks. The landscape is a fixed height field (nothing runs away), the river
 *  a continuous meander cut into it.
 *
 *  Audio Reactivity:
 *    audioWave[64]    -> a shimmer on the water (a new snippet every frame: kept faint)
 *    audioMelodyPitch -> glow hue of the water
 *    audioSwell       -> river width and water level (slow)
 *    audioBass        -> glow of the water
 *    sceneAdvance     -> flight down the river (music-paced)
 *    audioKick        -> the water flashes
 *    audioSwell       -> sky brightness
 *
 *  Per-activation variety: bendP (meander amplitude), heightP (relief), hueP.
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
uniform float audioWave[64];    ///< The waveform: 64 points of the time signal, -1..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float bendP;   ///< Bend knob: meander amplitude, 0.6..1.3.
uniform float heightP; ///< Height knob, 0..1.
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
        p = p * 2.03 + 11.0;
        a *= 0.5;
    }
    return v;
}

/**  The river's course: a smooth meander, fixed geography.
 *
 * @param z     Depth. (in)
 * @param bend  Bend of the meander. (in)
 *
 * @return
 *   The river's x position.
 **/
float course( float z, float bend )
{
    return bend * ( sin( z * 0.21 ) * 1.4 + sin( z * 0.053 + 1.7 ) * 2.6 + sin( z * 0.37 + 0.4 ) * 0.5 );
}

/**  Terrain height; the river valley is cut into it.
 *
 * @param xz      Position (x, z). (in)
 * @param bend    Bend of the meander. (in)
 * @param relief  Height of the relief. (in)
 * @param width   Width of the valley. (in)
 *
 * @return
 *   The terrain height.
 **/
float terrain( vec2 xz, float bend, float relief, float width )
{
    float h = relief * ( 0.9 * fbm( xz * 0.35 ) + 0.25 * fbm( xz * 1.4 ) ) - 0.2;
    float d = abs( xz.x - course( xz.y, bend ) );
    h -= 0.9 * exp( -d * d / ( width * width ) );
    return h;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float bend = ( bendP > 0.05 ) ? bendP : 1.0;
    float relief = ( heightP > 0.05 ) ? heightP : 1.0;
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float mel = clamp( audioMelodyPitch, 0.0, 1.0 );
    // Geometry only on the slow swell (V7d): the river widens and floods on
    // builds; the melody and the bass are colour and light.
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float width = 1.3 + 0.9 * sw;
    float water = -0.35 + 0.28 * sw;

    // Camera flies down the river, a little above it, looking ahead and down.
    float travel = sceneAdvance * 1.3 + sceneTime * 0.35;
    vec3  cam = vec3( course( travel, bend ), 0.75, travel );
    // Bank on the coming bend so the flight leans into the curve.
    float lean = ( course( travel + 4.0, bend ) - course( travel, bend ) ) * 0.12;
    vec3  dir = normalize( vec3( p.x + lean, p.y - 0.28, 1.25 ) );

    // Height-field march.
    float t = 0.1, hit_t = -1.0;
    vec3  pos = cam;
    for ( int i = 0; i < 64; ++i )
    {
        pos = cam + dir * t;
        float h = max( terrain( pos.xz, bend, relief, width ), water );
        float dh = pos.y - h;
        if ( dh < 0.01 * t )
        {
            hit_t = t;
            break;
        }
        t += max( dh * 0.6, 0.02 );
        if ( t > 60.0 )
            break;
    }

    vec3 col;
    vec3 sky = imgPalette( hue * 0.159 + 0.55 ) * ( 0.25 + 0.4 * audioSwell );
    if ( hit_t < 0.0 )
    {
        // Sky: a dark gradient with the palette, a photo haze near the horizon.
        float hz = smoothstep( -0.05, 0.35, dir.y );
        col = mix( sky * 1.4, sky * 0.2, hz );
        col += img( vec2( fract( dir.x * 0.5 + 0.5 ), clamp( dir.y * 2.0 + 0.2, 0.0, 1.0 ) ) ) * 0.08 * ( 1.0 - hz );
    }
    else
    {
        float land = terrain( pos.xz, bend, relief, width );
        bool  is_water = land < water + 0.005;
        if ( is_water )
        {
            // The waveform along the river: the 64 samples laid over ~18
            // units ahead, brightness only -- the geometry stays still.
            float u = clamp( ( pos.z - cam.z ) / 18.0, 0.0, 0.999 );
            // Five neighbouring samples averaged, and only a shimmer: the waveform is a new 43-ms snippet in every
            // frame, and at 0.6 the water's whole light pattern changed with each frame (the jump screening of
            // 02.12.2026 caught it on the loud passages); the ripples carry the light now.
            int   wi = int( u * 63.0 );
            float w = ( audioWave[max( wi - 2, 0 )] + audioWave[max( wi - 1, 0 )] + audioWave[wi]
                        + audioWave[min( wi + 1, 63 )] + audioWave[min( wi + 2, 63 )] )
                      / 5.0;
            float ripple = 0.5 + 0.5 * sin( pos.z * 9.0 + pos.x * 3.0 - sceneTime * 4.0 );
            vec3  water_col = imgPalette( hue * 0.159 + 0.15 + 0.35 * mel );
            float depth_shade = clamp( ( water - land ) * 2.5, 0.0, 1.0 );
            col = sky * 0.6 + water_col * ( 0.5 + 0.15 * abs( w ) + 0.45 * ripple ) * ( 0.5 + 0.5 * depth_shade );
            col += water_col * ( audioKick * 0.6 + audioBass * 0.3 );
            // Reflection of the photo, streaked.
            col += img( vec2( fract( pos.x * 0.15 + 0.5 ), fract( pos.z * 0.05 ) ) ) * 0.15;
        }
        else
        {
            // Land: dark banks lit from the river, ridges catching the sky.
            float d = abs( pos.x - course( pos.z, bend ) );
            float e = 0.02;
            vec3  nrm = normalize( vec3( terrain( pos.xz - vec2( e, 0.0 ), bend, relief, width )
                                             - terrain( pos.xz + vec2( e, 0.0 ), bend, relief, width ),
                                         2.0 * e,
                                         terrain( pos.xz - vec2( 0.0, e ), bend, relief, width )
                                             - terrain( pos.xz + vec2( 0.0, e ), bend, relief, width ) ) );
            float sky_lit = clamp( nrm.y, 0.0, 1.0 );
            vec3  ground = imgPalette( hue * 0.159 + 0.85 ) * 0.5;
            col = ground * ( 0.08 + 0.35 * sky_lit ) * ( 0.6 + 0.6 * audioLevel );
            col += imgPalette( hue * 0.159 + 0.15 + 0.35 * mel ) * exp( -d * 0.8 )
                   * ( 0.25 + 0.6 * audioLevel ); // river light on the banks
            col += img( vec2( fract( pos.x * 0.1 ), fract( pos.z * 0.1 ) ) ) * 0.05 * sky_lit;
        }
        float fog = 1.0 - exp( -hit_t * 0.045 );
        col = mix( col, sky * 0.35, clamp( fog, 0.0, 0.95 ) );
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
