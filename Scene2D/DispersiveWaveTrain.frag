#version 330 core
/*****************************************************************************\
 *                              DispersiveWaveTrain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DISPERSIVE WAVE TRAIN: the Kelvin wake, without a ship -- a point disturbance moving over deep water leaves a
 *  wedge of 19.5 degrees filled with transverse waves across its axis and divergent waves along its edges, the
 *  classic feathered V.
 *
 *  Here several such wakes drift over the frame in different directions, their patterns crossing; the water
 *  refracts the photo, the crests catch the light.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness  -> rough music sharpens the divergent crests, smooth music keeps them soft
 *    audioAdvance    -> the sources move on (integrated)
 *    audioKick       -> the cusps flash (light)
 *
 *  Knobs: sourcesP (how many wakes), waveP (the wavelength), depthP (how strongly the water refracts), hueP.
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
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float sourcesP; ///< Sources knob: how many wakes, 0..1.
uniform float waveP;    ///< Wave knob.
uniform float depthP;   ///< Depth knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  The wake of a source at the origin moving along -x, from Kelvin's crest lines: the crests are the curves x = A
 * cos t (1 + sin^2 t), y = A cos^2 t sin t, each crest one value of A.
 *
 * @param x    The point in the source's frame (behind the source: x > 0). (in)
 * @param lam  The wavelength. (in)
 * @param ph   The crests' travel (wavelengths). (in)
 * @param ex   The divergent waves' sharpness. (in)
 *
 * @return
 *   The height.
 *
 * A point inside the 19.5 degree wedge lies on two crests (a transverse and a divergent one); both are found by
 * bisection on the ratio y / x, and the point is lit where A is near a whole number of wavelengths.
 **/
float wake( vec2 x, float lam, float ph, float ex )
{
    if ( x.x <= 0.0 )
        return 0.0;
    float r = abs( x.y ) / x.x;
    if ( r >= 0.3535 )
        return 0.0; // outside the Kelvin wedge
    float h = 0.0;
    for ( int br = 0; br < 2; ++br )
    {
        // f(t) = cos t sin t / (1 + sin^2 t) rises to 0.3535 at t = 0.6155, then falls: one root on each side
        float lo = br == 0 ? 0.0 : 0.6155, hi = br == 0 ? 0.6155 : 1.5707;
        for ( int it = 0; it < 12; ++it )
        {
            float t = 0.5 * ( lo + hi );
            float st = sin( t ), ct = cos( t );
            float f = ct * st / ( 1.0 + st * st );
            bool  below = f < r;
            if ( ( br == 0 ) == below )
                lo = t;
            else
                hi = t;
        }
        float t = 0.5 * ( lo + hi );
        float A = x.x / ( cos( t ) * ( 1.0 + sin( t ) * sin( t ) ) );
        float crest = pow( 0.5 + 0.5 * cos( 6.2831853 * ( A / lam - ph ) ), br == 0 ? 2.0 : ex );
        h += crest * ( br == 0 ? 0.7 : 1.0 );
    }
    // stronger toward the cusp line (where the two branches meet), fading with distance
    return h * ( 0.5 + 0.8 * smoothstep( 0.2, 0.35, r ) ) * exp( -x.x * 0.35 ) * smoothstep( 0.0, 0.05, x.x );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   n = 3 + int( 3.0 * clamp( sourcesP, 0.0, 1.0 ) );
    float lam = 0.05 + 0.06 * clamp( waveP, 0.0, 1.0 );
    float ex = 2.0 + 10.0 * clamp( audioRoughness, 0.0, 1.0 ); // rough music: sharper divergent crests
    float crest_run = 0.6 * sceneTime;
    float h = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        float a = 6.2831853 * hash11( fi * 3.7 );
        vec2  dir = vec2( cos( a ), sin( a ) );
        // the source moves along dir, wrapping round the frame
        float run = fract( 0.012 * sceneTime + 0.002 * audioAdvance + hash11( fi * 1.1 ) );
        float travel = run * 4.0 - 1.2;
        float fade = sin( 3.14159265 * run ); // a wake fades out before its source wraps round
        vec2  src = dir * travel + vec2( -dir.y, dir.x ) * ( hash11( fi * 5.9 ) - 0.5 ) * 0.6;
        vec2  d = p - src;
        vec2  local = vec2( -dot( d, dir ), dot( d, vec2( -dir.y, dir.x ) ) ); // behind the source: +x
        h += wake( local, lam, crest_run, ex ) * fade;
    }
    // the slope from screen-space derivatives (cheap: no second evaluation of the wakes)
    vec2 g = vec2( dFdx( h ), dFdy( h ) ) * resolution.y;
    vec2 uv = p * 0.75 + 0.5 + g * ( 0.0002 + 0.0008 * clamp( depthP, 0.0, 1.0 ) );
    vec3 photo = imgLod( uv, 0.4 );
    vec3 tone = imgPalette( 0.45 + 0.2 * h + 0.03 * audioPhase );
    vec3 col = photo * ( 0.7 + 0.4 * h )
               + mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.15, 0.8, h ) * 0.6
                     * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
