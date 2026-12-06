#version 330 core
/*****************************************************************************\
 *                              CrepuscularRaysForest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CREPUSCULAR RAYS FOREST: sun shafts through mist between tall trunks.
 *
 *  The rays fan from a sun low behind the wood; each ray carries one spectrum band, so the fan reads the music
 *  across its width.  The mist drifts on the scene clock and the sun sinks over the scene arc, swinging the fan and
 *  warming its colour.  Pollen floats as round motes where the light is.  The photo is the wood.  Camera fixed on
 *  the path.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> brightness of each ray across the fan (light)
 *    sceneAdvance      -> mist drift and pollen (continuous)
 *    sceneProgress     -> the sun sinks, the fan swings (the arc)
 *    audioSwell        -> mist density (slow)
 *    audioHigh         -> pollen sparkle (light)
 *
 *  Per-activation variety: raysP, mistP, hueP.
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
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float raysP; ///< Rays knob, 0..1.
uniform float mistP; ///< Mist knob, 0..1.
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
        p = p * 2.03 + 3.7;
        a *= 0.5;
    }
    return v;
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
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float rays = 14.0 + floor( clamp( raysP, 0.0, 1.0 ) * 14.0 ); // once per activation
    float mist = ( 0.5 + 0.6 * clamp( mistP, 0.0, 1.0 ) ) * ( 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float clock = sceneAdvance * 0.4 + sceneTime * 0.08;
    float prog = clamp( sceneProgress, 0.0, 1.0 );
    // The sun sinks over the arc and drifts to the left, so the fan swings.
    vec2 sun = vec2( mix( 0.34, -0.1, prog ) * aspect, mix( 0.42, 0.1, prog ) );
    // Its colour warms as it sinks.
    vec3 sun_col = mix( vec3( 1.0, 0.95, 0.8 ), vec3( 1.0, 0.62, 0.3 ), prog );
    sun_col = mix( sun_col, imgPalette( hue * 0.159 + 0.08 ), 0.25 );

    // The wood: the photo, dim and green-blue away from the light.
    vec3 wood = img( uv ) * mix( vec3( 0.4, 0.45, 0.38 ), imgPalette( hue * 0.159 + 0.3 ), 0.3 );
    wood *= 0.5 + 0.5 * fbm( p * 6.0 + 3.0 );
    vec3 col = wood * ( 0.3 + 0.35 * mist );
    // Trunks: dark vertical bars at fixed positions, wider when nearer.
    for ( int i = 0; i < 9; ++i )
    {
        float fi = float( i );
        float tx = ( hash11( fi * 3.1 ) - 0.5 ) * aspect * 2.0;
        float w = 0.012 + 0.05 * hash11( fi * 5.3 );
        float lean = ( hash11( fi * 7.7 ) - 0.5 ) * 0.06;
        float d = abs( p.x - tx - lean * p.y );
        float trunk = smoothstep( w, w * 0.8, d );
        vec3  bark = img( clamp( vec2( 0.1 + fi * 0.09, uv.y * 0.8 ), 0.0, 1.0 ) ) * vec3( 0.4, 0.33, 0.26 );
        bark *= 0.6 + 0.5 * valueNoise2( vec2( p.x * 200.0, p.y * 12.0 ) );
        // Nearer trunks are darker against the mist.
        col = mix( col, bark * ( 0.25 + 0.35 * ( 1.0 - w * 12.0 ) ), trunk );
        // The rim that faces the sun catches light.
        float rim_side = sign( sun.x - tx );
        col += sun_col * smoothstep( w, w * 0.6, abs( d - w * 0.7 ) ) * step( 0.0, rim_side * ( p.x - tx ) ) * trunk
               * 0.25 * ( 1.0 - prog * 0.4 );
    }
    // The rays.  Angle from the sun; each ray is one spectrum band.
    vec2  rel = p - sun;
    float ang = atan( rel.y, rel.x );
    float dist = length( rel );
    // The fan opens downward-right from the sun; only that wedge carries rays.
    float wedge = smoothstep( -2.9, -2.2, ang ) * smoothstep( 0.35, -0.3, ang );
    float ray_idx = ( ang + 3.14159 ) / 6.2831853 * rays;
    float cell_f = fract( ray_idx );
    int   band = int( mod( floor( ray_idx ) * 2.0 + 1.0, 32.0 ) );
    float e = clamp( audioSpectrum[band] * 1.7, 0.0, 1.0 );
    // A ray is a soft wedge; its own slow shimmer comes from the mist.
    float shape = pow( 0.5 + 0.5 * cos( ( cell_f - 0.5 ) * 6.2831853 ), 2.2 );
    float shimmer = 0.7
                    + 0.5
                          * mix( fbm( vec2( ang * 6.0, dist * 3.0 - clock * 0.5 ) ),
                                 fbm( vec2( ( ang - 6.2831853 ) * 6.0, dist * 3.0 - clock * 0.5 ) ), seamW( ang ) );
    float ray = shape * wedge * shimmer * smoothstep( 0.02, 0.5, dist ) * exp( -dist * 0.9 );
    col += sun_col * ray * mist * ( 0.18 + 1.0 * e ) * 1.6;
    // The sun's own glow behind the trees.
    col += sun_col * exp( -dist * 3.2 ) * ( 0.35 + 0.4 * mist );
    col += sun_col * exp( -dist * 12.0 ) * 0.6;
    // Mist body: brighter toward the light, drifting on the clock.
    float body = fbm( p * 2.2 + vec2( clock * 0.15, clock * 0.04 ) );
    col += sun_col * mist * body * exp( -dist * 1.6 ) * 0.35;
    // Pollen: round motes drifting up, lit only inside the fan.
    for ( int layer = 0; layer < 2; ++layer )
    {
        float fl = float( layer );
        float scale = 26.0 + fl * 16.0;
        vec2  g = ( p + vec2( sin( clock * 0.4 + fl ) * 0.04, -clock * ( 0.02 + 0.015 * fl ) ) ) * scale + fl * 21.0;
        vec2  c = floor( g );
        vec2  f = fract( g ) - 0.5;
        vec2  jit = vec2( hash21( c + 1.3 ), hash21( c + 5.9 ) ) - 0.5;
        float mote = smoothstep( 0.17, 0.05, length( f - jit * 0.7 ) ) * step( 0.9, hash21( c + fl * 7.3 ) );
        col += sun_col * mote * ( 0.35 + 0.9 * hi ) * ( 0.3 + ray * 3.0 ) * 1.2;
    }
    // The floor: ferns and litter, darker, catching a little of the light.
    float floor_mask = smoothstep( -0.18, -0.42, p.y );
    col = mix( col, col * vec3( 0.7, 0.85, 0.6 ) * 0.8, floor_mask * 0.6 );
    col += sun_col * floor_mask * exp( -dist * 1.4 ) * 0.15;
    col *= 0.85 + 0.3 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
