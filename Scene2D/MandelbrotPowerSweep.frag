#version 330 core
/*****************************************************************************\
 *                              MandelbrotPowerSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANDELBROT POWER SWEEP: z^p + c with the power p gliding from two to four: the main cardioid becomes a rosette
 *  with more and more arms, and the photo follows every arm.
 *
 *  The photo is the orbit trap: wherever an orbit of the iteration lands in a window of the plane it gathers the
 *  photo there, so the picture shows in every copy of the fractal, turned, mirrored and nested, in its own colours;
 *  where no orbit lands, the plain photo a little dimmed.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom into the fractal (integrated, a raised cosine: no jump)
 *    audioHarmAdvance -> the power p glides from chord to chord (integrated)
 *    audioSwell      -> how deep the zoom goes and how brightly the trap reads
 *
 *  Knobs: depthP (the zoom's depth), iterP (the quality of the iteration), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float depthP; ///< Depth knob, 0..1.
uniform float iterP;  ///< Iter knob: the quality of the iteration, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}


// ---- fractals with the photo as orbit trap ----
/**  The photo at an iterate of an orbit, if the iterate lies in the trap window: the photo covers the window |x|, |y|
 * < sc, mirrored beyond it by the photo's mirror repeat.
 *
 * @param z   The iterate. (in)
 * @param sc  The window's half size. (in)
 *
 * @return
 *   The photo's colour (rgb) and the trap's weight (a: 1 well inside the window, 0 outside).
 **/
vec4 fracTrap( vec2 z, float sc )
{
    vec2  q = z / sc;
    float w = ( 1.0 - smoothstep( 0.75, 1.0, max( abs( q.x ), abs( q.y ) ) ) ) * step( dot( z, z ), 1e6 );
    if ( w < 0.002 )
        return vec4( 0.0 );
    return vec4( imgLod( q * 0.5 + 0.5, 0.6 ), w );
}

/**  The zoom of an endless-looking fractal tour: a raised cosine over the clock (continuous in value and speed, no
 * wrap jump), from the whole set to a deep zoom and back.
 *
 * @param run    The clock; one cycle per unit. (in)
 * @param depth  How deep the zoom goes, in powers of e. (in)
 *
 * @return
 *   The scale of the view, 1 (the whole set) down to exp(-depth).
 **/
float fracZoom( float run, float depth )
{
    return exp( -depth * ( 0.5 - 0.5 * cos( 6.2831853 * run ) ) );
}

/**  The finished colour of a fractal pixel: the photo gathered by the trap where the orbit visited the window, the
 * dimmed photo's far-away colour where it did not, shaded by how long the orbit lived.
 *
 * @param acc   The sum of the trap's colours weighted. (in)
 * @param accw  The sum of the weights. (in)
 * @param esc   How long the orbit lived, 0 (escaped at once) to 1 (never). (in)
 * @param uv    The pixel's place in the photo, for the background. (in)
 *
 * @return
 *   The colour.
 **/
vec3 fracCompose( vec3 acc, float accw, float esc, vec2 uv )
{
    vec3 hit = acc / max( accw, 1e-3 );
    vec3 bg = imgLod( uv, 2.0 ) * ( 0.55 + 0.4 * esc );
    return mix( bg, hit, smoothstep( 0.0, 0.6, accw ) );
}

/**  A real power of a complex number (principal branch).
 *
 * @param z  The base. (in)
 * @param p  The power. (in)
 *
 * @return
 *   z to the power p.
 **/
vec2 fcPow( vec2 z, float p )
{
    float r = length( z ), a = atan( z.y, z.x );
    return pow( r, p ) * vec2( cos( p * a ), sin( p * a ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  bg = p * 0.8 + 0.5;
    float run = 0.012 * sceneTime + 0.025 * audioAdvance;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float depth = 0.6 * ( 1.2 + 2.0 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.5 + 0.7 * sw );
    float zoom = fracZoom( run, depth );
    float h = audioHarmAdvance;
    float ph = 0.3 * sceneTime + 3.0 * audioPhase;
    float pw = 2.0 + 2.0 * ( 0.5 - 0.5 * cos( 0.35 * h ) ) + 0.5 * sw, pn = floor( pw );
    vec2  c = p * 2.6 * zoom + vec2( 0.1, 0.0 ) * zoom;
    vec2  z = vec2( 0.0 );
    vec2  z0 = c;
    vec3  acc = vec3( 0.0 );
    float accw = 0.0;
    float esc = 1.0;
    for ( int i = 0; i < 40; ++i )
    {
        if ( i >= 30 )
            break;
        // two whole powers, the one fading into the other: a broken power is not the same after one turn, and tore the
        // picture along a line at every step of the orbit
        z = mix( fcPow( z, pn ), fcPow( z, pn + 1.0 ), pw - pn ) + c;
        if ( dot( z, z ) > 16.0 )
        {
            esc = float( i ) / float( 30 );
            break;
        }
        vec4  tr = fracTrap( z, 1.7 );
        float w = tr.a * exp( -3.0 * 0.06 * float( i ) );
        acc += tr.rgb * w;
        accw += w;
    }
    finish( fracCompose( acc, accw, esc, bg ) * ( 0.9 + 0.3 * sw ) );
}
