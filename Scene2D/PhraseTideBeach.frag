#version 330 core
/*****************************************************************************\
 *                              PhraseTideBeach.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHRASE TIDE BEACH: a beach where the tide is the phrase clock -- the water line climbs the sand through each
 *  phrase and falls back as the next begins (a sine of the phrase position, continuous through the wrap) -- and the
 *  drop is the breaking wave: at the drop a wall of foam rolls up the beach as round spray, then draws back.
 *
 *  The photo is the sand and the sky; wet sand mirrors it.  Camera fixed on the shore.
 *
 *  Audio Reactivity:
 *    audioPhrasePos -> tide level (continuous: sin of the position)
 *    audioDrop      -> the breaking wave (the drop; foam and spray, objects)
 *    sceneAdvance   -> wavelets and spray drift (continuous)
 *    audioSwell     -> sunlight on the water (slow)
 *    audioLevel     -> brightness
 *
 *  Per-activation variety: slopeP, foamP, hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioDropSlow;  ///< The drop's envelope with an eased rise (half a second), 0..1: geometry may follow it
                              ///< (rule V7d).

uniform float slopeP; ///< Slope knob, 0..1.
uniform float foamP;  ///< Foam knob, 0..1.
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
        p = p * 2.03 + 5.0;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float slope = 0.06 + 0.08 * clamp( slopeP, 0.0, 1.0 );
    float foam_amt = 0.6 + 0.6 * clamp( foamP, 0.0, 1.0 );
    float sunlight = 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    // The tide: a sine of the phrase position -- continuous at the wrap.
    float tide = 0.5 - 0.5 * cos( clamp( audioPhrasePos, 0.0, 1.0 ) * 6.2831853 );
    float drop = clamp( audioDrop, 0.0, 1.0 );
    // (a slow twin for what places things: rule V7d, 03.12.2026)
    float drop_s = clamp( audioDropSlow, 0.0, 1.0 );

    // Beach seen from the dune: sky at the top, sea in the middle, sand
    // below; the water line runs across at y = water_y (tide) with wavelets.
    float horizon = 0.22;
    float water_y = -0.35 + 0.35 * tide;
    // The breaking wave: at the drop the foam wall runs up the beach and
    // draws back -- its reach is a smooth pulse of the drop envelope.
    // (two thirds as far as until 04.12.2026: a third of the frame within the eased drop's half second was the
    // whole lower frame swept by the foam)
    // (A tenth of the frame at most: at a fifth, half the frame -- the sea's edge -- moved by three per cent a frame
    // in the eased drop's half second, eleven jumps on the last look run, 04.12.2026.)
    float break_reach = smoothstep( 0.0, 0.35, drop_s ) * ( 1.0 - smoothstep( 0.35, 1.0, drop_s ) ) * 0.09;
    // (the sine squared: the sine itself left at its steepest, the water line ran up three per cent of the frame a
    // frame as the eased drop set in -- nineteen jumps on the last look run, 04.12.2026)
    float sr = sin( clamp( drop_s, 0.0, 1.0 ) * 3.14159 );
    float break_reach2 = sr * sr * 0.08;
    float reach = max( break_reach, break_reach2 );
    float wavelet = 0.02 * sin( p.x * 12.0 + sceneAdvance * 2.0 ) + 0.01 * sin( p.x * 31.0 - sceneAdvance * 3.1 );
    float line_y = water_y + reach + wavelet + 0.01 * fbm( vec2( p.x * 6.0, sceneAdvance * 0.3 ) );

    vec3 col;
    if ( p.y > horizon )
    {
        // Sky: the photo top, warm with the sun.
        col = img( vec2( p.x / aspect + 0.5, ( p.y - horizon ) / ( 0.5 - horizon ) * 0.5 + 0.5 ) )
              * mix( vec3( 0.6, 0.75, 1.0 ), imgPalette( hue * 0.159 + 0.6 ), 0.4 );
        col += vec3( 1.0, 0.85, 0.6 ) * exp( -length( p - vec2( -0.3, 0.42 ) ) * 5.0 ) * sunlight * 0.5;
    }
    else if ( p.y > line_y )
    {
        // Sea: the palette in blue-green, sparkle from the sun, darker far.
        float depth_t = ( p.y - line_y ) / max( horizon - line_y, 1e-3 );
        vec3  sea = mix( imgPalette( hue * 0.159 + 0.55 ) * vec3( 0.4, 0.8, 1.0 ), vec3( 0.1, 0.35, 0.5 ),
                         depth_t * 0.7 );
        float sparkle = pow( fbm( vec2( p.x * 20.0 + sceneAdvance, p.y * 60.0 - sceneAdvance * 0.5 ) ), 6.0 ) * 6.0;
        sea += vec3( 1.0, 0.95, 0.85 ) * sparkle * sunlight * 0.5;
        // Foam at the water line, more in the break.
        // (the drop's light at 40 % of the rest: 0.4 + 2.0 * drop lit the foam to six times within three frames of
        // the drop -- twelve jumps on the catalogue bench with the event piece, 04.12.2026)
        float foam = smoothstep( 0.06 + reach * 0.3, 0.0, p.y - line_y ) * foam_amt * ( 0.6 + 0.25 * drop );
        foam *= 0.6 + 0.4 * fbm( vec2( p.x * 25.0, p.y * 40.0 + sceneAdvance * 3.0 ) );
        col = mix( sea, vec3( 0.95, 0.97, 1.0 ), clamp( foam, 0.0, 1.0 ) );
    }
    else
    {
        // Sand: the photo, warm; wet below the highest recent water.
        vec3  sand = img( vec2( p.x / aspect + 0.5, ( p.y + 0.5 ) * 0.5 ) )
                     * mix( vec3( 0.9, 0.8, 0.6 ), imgPalette( hue * 0.159 + 0.1 ), 0.35 );
        float wet = smoothstep( 0.0, 0.12, line_y - p.y );
        float wet_line = smoothstep( 0.03, 0.0, line_y - p.y );
        // Wet sand mirrors the sky.
        vec3 mirror = img( vec2( p.x / aspect + 0.5, 0.75 ) )
                      * mix( vec3( 0.6, 0.75, 1.0 ), imgPalette( hue * 0.159 + 0.6 ), 0.4 );
        sand = mix( sand, mix( sand * 0.7, mirror, 0.5 ),
                    ( 1.0 - wet ) * 0.6 * ( 1.0 - smoothstep( 0.0, 0.25, line_y - p.y ) ) );
        col = sand;
        // (the drop's light at 40 % here too: ( 0.3 + drop ) lit the wet line to three times within four frames of
        // the drop -- five jumps on the look run after the catalogue bench, 04.12.2026; the spray follows the eased
        // drop, as the wave does)
        col += vec3( 0.95, 0.97, 1.0 ) * wet_line * foam_amt * 0.5 * ( 0.6 + 0.25 * drop );
        // Spray at the break: round droplets flung up the beach, on the
        // scene clock, only while the wave runs.
        vec2  su = ( p + vec2( sceneAdvance * 0.2, -sceneAdvance * 0.8 ) ) * 45.0;
        vec2  sc = floor( su );
        vec2  sf = fract( su ) - 0.5;
        vec2  so = vec2( hash21( sc + 1.3 ), hash21( sc + 5.9 ) ) - 0.5;
        float spray = smoothstep( 0.22, 0.06, length( sf - so * 0.6 ) ) * step( 0.92, hash21( sc ) )
                      * smoothstep( 0.3, 0.0, p.y - line_y + 0.1 ) * drop_s;
        col += vec3( 0.95, 0.97, 1.0 ) * spray;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
