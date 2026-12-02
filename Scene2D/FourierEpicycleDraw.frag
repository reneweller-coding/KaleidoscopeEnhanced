#version 330 core
/*****************************************************************************\
 *                              FourierEpicycleDraw.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOURIER EPICYCLE DRAW: a chain of rotating circles -- each turning at its own harmonic, its radius the energy of
 *  a spectrum band -- whose last point draws a closed curve, the way a Fourier series traces a shape.
 *
 *  The pen runs on the scene clock; the trace it leaves is the curve of the last cycle, fading; the circles' radii
 *  are the bands (smoothed by the drawing itself), the kick lights the pen, the treble sparkles the circles, the
 *  photo shows through the drawn shape.  Camera still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> the circles' light (one band each)
 *    audioSwell        -> the circles' size (slow)
 *    sceneAdvance      -> the rotation and the pen (continuous)
 *    audioKick         -> pen light (light)
 *    audioHigh         -> circle sparkle (light)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: termsP, traceP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float termsP; ///< Terms knob, 0..1.
uniform float traceP; ///< Trace knob, 0..1.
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

/**  Radius of term k: a fixed geometric fall-off, breathing with the slow swell; the band energy only lights it.
 *
 * @param k  The term. (in)
 * @param e  Receives the band energy, 0..1. (out)
 *
 * @return
 *   The radius.
 **/
float termRadius( int k, out float e )
{
    e = clamp( audioSpectrum[int( mod( float( k ) * 3.0 + 1.0, 32.0 ) )] * 1.5, 0.0, 1.0 );
    // Until 02.12.2026 the radius took 30 % from the band itself: the spectrum rises within ~45 ms, and every note
    // reshaped the whole drawn curve in a frame or two (the jump screening of that night).
    return ( 0.34 / ( 1.0 + float( k ) * 0.9 ) ) * ( 0.75 + 0.25 * clamp( audioSwell, 0.0, 1.0 ) );
}

/**  Position of the pen (end of the chain) at phase t (0..1), and the circle centres along the way for drawing.
 *
 * @param t      Phase, 0..1. (in)
 * @param terms  Number of terms. (in)
 * @param upTo   Last term included. (in)
 *
 * @return
 *   The position.
 **/
vec2 chainPos( float t, int terms, int upTo )
{
    vec2 q = vec2( 0.0 );
    for ( int k = 0; k < 12; ++k )
    {
        if ( k >= terms || k > upTo )
            break;
        float e;
        float r = termRadius( k, e );
        float freq = float( k ) + 1.0 - 2.0 * float( k ) * step( 0.5, hash11( float( k ) * 7.7 ) ); // some terms rotate
                                                                                                    // backward
        float ph = t * 6.2831853 * freq + hash11( float( k ) * 3.3 ) * 6.28;
        q += vec2( cos( ph ), sin( ph ) ) * r;
    }
    return q;
}

/**  Distance from a point to a segment.
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segDist( vec2 p, vec2 a, vec2 b )
{
    vec2  d = b - a;
    float t = clamp( dot( p - a, d ) / max( dot( d, d ), 1e-6 ), 0.0, 1.0 );
    return length( p - ( a + d * t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    int   terms = 5 + int( clamp( termsP, 0.0, 1.0 ) * 6.0 );
    float trace_len = 0.5 + 0.5 * clamp( traceP, 0.0, 1.0 );
    float t = fract( sceneAdvance * 0.12 + sceneTime * 0.025 );
    vec2  origin = vec2( -0.25, 0.0 );

    // Paper: the photo dim.
    vec3 col = img( gl_FragCoord.xy / resolution ) * imgPalette( hue * 0.159 + 0.6 ) * 0.45 + vec3( 0.04, 0.04, 0.05 );

    // The trace: sample the pen path over the last trace_len of the cycle.
    float trace = 0.0;
    vec2  prev = origin + chainPos( t - trace_len, terms, 99 );
    for ( int s = 1; s <= 90; ++s )
    {
        float ts = t - trace_len + trace_len * float( s ) / 90.0;
        vec2  q = origin + chainPos( ts, terms, 99 );
        float d = segDist( p, prev, q );
        float age = 1.0 - float( s ) / 90.0;
        trace = max( trace, smoothstep( 0.006, 0.002, d ) * ( 1.0 - age * 0.8 ) );
        prev = q;
    }
    vec3 trace_col = imgPalette( hue * 0.159 + 0.2 ) * 1.6 + 0.2;
    // Where the trace runs, the photo shows through brighter (the drawn shape).
    col = mix( col, img( gl_FragCoord.xy / resolution ) * 1.3, trace * 0.5 );
    col += trace_col * trace * 1.4;

    // The circles and the arms.
    vec2 c = origin;
    for ( int k = 0; k < 12; ++k )
    {
        if ( k >= terms )
            break;
        float e;
        float r = termRadius( k, e );
        vec2  nxt = origin + chainPos( t, terms, k );
        float ring = smoothstep( 0.004, 0.001, abs( length( p - c ) - r ) );
        float arm = smoothstep( 0.004, 0.001, segDist( p, c, nxt ) );
        vec3  cc = imgPalette( hue * 0.159 + float( k ) * 0.08 ) * 1.3 + 0.2;
        col += cc * ring * ( 0.35 + 0.5 * e ) * ( 1.0 + 0.8 * clamp( audioHigh * 2.0, 0.0, 1.0 ) * e );
        col += vec3( 0.9 ) * arm * 0.5;
        c = nxt;
    }
    // The pen: a bright round point at the chain's end, lit by the kick.
    float pen = smoothstep( 0.014, 0.006, length( p - c ) );
    col += ( trace_col + 0.3 ) * pen * ( 1.0 + 2.0 * audioKick );
    col += trace_col * exp( -length( p - c ) * 25.0 ) * ( 0.3 + 1.0 * audioKick );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
