#version 330 core
/*****************************************************************************\
 *                              SchroederPoleLace.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCHROEDER POLE LACE: Schroeder's method on a function with a pole, z^3 - 1 + a / z: a net of poles and cusps,
 *  the photo hanging on its edges like lace.
 *
 *  The photo is the orbit trap: wherever an orbit of the iteration lands in a window of the plane it gathers the
 *  photo there, so the picture shows in every copy of the fractal, turned, mirrored and nested, in its own colours;
 *  where no orbit lands, the plain photo a little dimmed.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom into the fractal (integrated, a raised cosine: no jump)
 *    audioSwell      -> the pole's strength a (slow)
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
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

/**  The product of two complex numbers.
 *
 * @param a  The first factor. (in)
 * @param b  The second factor. (in)
 *
 * @return
 *   a times b.
 **/
vec2 fcMul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  The quotient of two complex numbers.
 *
 * @param a  The dividend. (in)
 * @param b  The divisor. (in)
 *
 * @return
 *   a divided by b.
 **/
vec2 fcDiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  bg = p * 0.8 + 0.5;
    float run = 0.012 * sceneTime + 0.025 * audioAdvance;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float depth = 0.6 * ( 0.8 + 1.6 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.5 + 0.7 * sw );
    float zoom = fracZoom( run, depth );
    float h = audioHarmAdvance;
    float ph = 0.3 * sceneTime + 3.0 * audioPhase;
    vec2  z = p * 2.8 * zoom;
    // The pole's strength on the swell, over a narrower range: on the spectrum's spread the basins of the whole
    // fractal moved from frame to frame -- a jump on the catalogue bench with the event piece (04.12.2026).
    vec2  a = vec2( 0.22 + 0.16 * sw, 0.0 );
    vec2  z0 = z;
    vec3  acc = vec3( 0.0 );
    float accw = 0.0;
    float esc = 1.0;
    for ( int i = 0; i < 40; ++i )
    {
        if ( i >= 14 )
            break;
        vec2 iz = fcDiv( vec2( 1.0, 0.0 ), z );
        vec2 f = fcMul( z, fcMul( z, z ) ) - vec2( 1.0, 0.0 ) + fcMul( a, iz );
        vec2 f1 = 3.0 * fcMul( z, z ) - fcMul( a, fcMul( iz, iz ) );
        vec2 f2 = 6.0 * z + 2.0 * fcMul( a, fcMul( iz, fcMul( iz, iz ) ) );
        vec2 den = fcMul( f1, f1 ) - fcMul( f, f2 );
        z -= fcDiv( fcMul( f, f1 ), den );
        if ( dot( z, z ) > 100.0 )
        {
            esc = float( i ) / float( 14 );
            break;
        }
        vec4  tr = fracTrap( z, 1.4 );
        float w = tr.a * exp( -3.0 * 0.12 * float( i ) );
        acc += tr.rgb * w;
        accw += w;
    }
    finish( fracCompose( acc, accw, esc, bg ) * ( 0.9 + 0.3 * sw ) );
}
