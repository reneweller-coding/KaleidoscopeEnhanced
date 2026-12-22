#version 330 core
/*****************************************************************************\
 *                              CosmicMicrowaveBackgroundSky.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COSMIC MICROWAVE BACKGROUND SKY: the oldest light, as a sky.
 *
 *  The anisotropy map is built from noise at eight angular scales, and the amplitude of each scale is a spectrum
 *  band -- the acoustic peaks of the early universe were literally sound waves in the plasma, so here the music's
 *  spectrum IS the power spectrum: bass paints the large blobs, treble the fine grain.  We look out from inside the
 *  sphere; the view turns slowly and breathes closer on the swell; the classic blue-red map is tinted by the
 *  palette.  The camera never jolts.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> multipole amplitudes (the whole point)
 *    sceneAdvance      -> the sky turns (continuous)
 *    audioSwell        -> zoom breath (slow)
 *    audioKick         -> the dipole (our own motion) flashes (light)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: grainP (fine-scale weight), tiltP (view axis), hueP.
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
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float grainP; ///< Grain knob: fine-scale weight, 0..1.
uniform float tiltP;  ///< Tilt knob, 0..1.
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

/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise3( vec3 x )
{
    ivec3 i = ivec3( floor( x ) ); // whole numbers: a corner is the same number seen from every cell round it
    vec3  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( hash13( vec3( i ) ), hash13( vec3( i + ivec3( 1, 0, 0 ) ) ), f.x ),
                     mix( hash13( vec3( i + ivec3( 0, 1, 0 ) ) ), hash13( vec3( i + ivec3( 1, 1, 0 ) ) ), f.x ), f.y ),
                mix( mix( hash13( vec3( i + ivec3( 0, 0, 1 ) ) ), hash13( vec3( i + ivec3( 1, 0, 1 ) ) ), f.x ),
                     mix( hash13( vec3( i + ivec3( 0, 1, 1 ) ) ), hash13( vec3( i + ivec3( 1, 1, 1 ) ) ), f.x ), f.y ),
                f.z );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float grain = 0.5 + 0.5 * clamp( grainP, 0.0, 1.0 );
    // View direction: the sky turns slowly; the swell breathes the field of
    // view (slow).
    float fov = 1.0 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    vec3  rd = normalize( vec3( p.x, p.y, fov ) );
    float yaw = sceneAdvance * 0.05 + sceneTime * 0.01;
    float pitch = 0.3 * ( clamp( tiltP, 0.0, 1.0 ) - 0.5 );
    rd = vec3( cos( yaw ) * rd.x + sin( yaw ) * rd.z, rd.y, -sin( yaw ) * rd.x + cos( yaw ) * rd.z );
    rd = vec3( rd.x, cos( pitch ) * rd.y - sin( pitch ) * rd.z, sin( pitch ) * rd.y + cos( pitch ) * rd.z );

    // The map: eight angular scales, each weighted by four bands averaged
    // (bass -> big blobs, treble -> fine grain); the sum is the temperature
    // anisotropy.
    float T = 0.0;
    float norm = 0.0;
    for ( int k = 0; k < 8; ++k )
    {
        float e = 0.0;
        for ( int j = 0; j < 4; ++j )
            e += clamp( audioSpectrum[k * 4 + j] * 1.5, 0.0, 1.0 );
        e *= 0.25;
        float scale = 1.6 * pow( 1.9, float( k ) );
        float w = ( 0.35 + 1.2 * e ) * ( k >= 5 ? grain : 1.0 );
        T += ( valueNoise3( rd * scale + float( k ) * 7.0 ) - 0.5 ) * w / ( 1.0 + 0.25 * float( k ) );
        norm += w / ( 1.0 + 0.25 * float( k ) );
    }
    T = T / max( norm, 1e-3 ) * 6.0; // roughly -1 .. 1 (the noise sum is narrow)
    // The dipole: our own motion through the CMB, a smooth hot/cold pair
    // that flashes on the kick.
    vec3 dipole_dir = normalize( vec3( 0.6, 0.2, 0.7 ) );
    T += dot( rd, dipole_dir ) * ( 0.15 + 0.35 * audioKick );

    // Colour: the classic map (blue cold, red hot, through white) tinted by
    // the palette so it belongs to the photo.
    vec3  cold = mix( vec3( 0.1, 0.25, 0.95 ), imgPalette( hue * 0.159 + 0.6 ), 0.2 );
    vec3  hot = mix( vec3( 1.0, 0.3, 0.1 ), imgPalette( hue * 0.159 + 0.05 ), 0.2 );
    vec3  mid = mix( vec3( 0.9, 0.85, 0.6 ), imgPalette( hue * 0.159 + 0.3 ), 0.2 );
    float u = clamp( T * 0.5 + 0.5, 0.0, 1.0 );
    vec3  col = ( u < 0.5 ) ? mix( cold, mid, u * 2.0 ) : mix( mid, hot, ( u - 0.5 ) * 2.0 );
    col *= 0.55 + 0.6 * audioLevel;
    // Galactic plane: a faint band of foreground dust, the photo.
    float plane = exp( -abs( rd.y - 0.15 * sin( rd.x * 2.0 ) ) * 6.0 );
    col = mix( col, img( fract( vec2( atan( rd.z, rd.x ) * 0.159 + 0.5, rd.y * 0.5 + 0.5 ) ) ) * 0.35, plane * 0.2 );
    col *= 1.0 - 0.3 * smoothstep( 0.7, 1.15, length( p ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
