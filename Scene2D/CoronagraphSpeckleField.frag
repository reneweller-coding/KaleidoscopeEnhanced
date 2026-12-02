#version 330 core
/*****************************************************************************\
 *                              CoronagraphSpeckleField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CORONAGRAPH SPECKLE FIELD: direct imaging of exoplanets.
 *
 *  A coronagraph mask blocks the star; what remains is the speckle halo -- a field of diffraction speckles whose
 *  brightness is the spectrum (band by radius) -- rotating slowly with the sky (angular differential imaging: the
 *  speckles turn with the telescope, the planets do not), so the few steady round dots that stay put are the
 *  planets.  The photo is the residual halo texture; the swell is the halo level.  Camera still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> speckle brightness by radius (light)
 *    sceneAdvance      -> field rotation (continuous)
 *    audioSwell        -> halo level (slow)
 *    audioKick         -> the mask edge glints (light)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: planetsP, speckleP, hueP.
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

uniform float planetsP; ///< Planets knob, 0..1.
uniform float speckleP; ///< Speckle knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    int   n_planets = 2 + int( clamp( planetsP, 0.0, 1.0 ) * 3.0 );
    float speckle_dens = 30.0 + 30.0 * clamp( speckleP, 0.0, 1.0 );
    // 0.6 .. 1.2 (17.10.2026): from 0.3 the field went dark in every quiet passage (a fifth of its loud brightness).
    float halo = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float rot = sceneAdvance * 0.12 + sceneTime * 0.025;
    float r = length( p );
    float mask_r = 0.08;

    // Rotating frame for the speckles.
    float c2 = cos( rot ), s2 = sin( rot );
    vec2  q = mat2( c2, -s2, s2, c2 ) * p;

    // Halo: the photo as a soft residual, falling off with radius; Airy
    // rings faintly.
    vec3 col = ( interpolation * textureLod( tex0, q * 0.6 + 0.5, 3.0 )
                 + ( 1.0 - interpolation ) * textureLod( tex1, q * 0.6 + 0.5, 3.0 ) )
                   .rgb;
    col *= imgPalette( hue * 0.159 + 0.6 ) * 1.1 * halo * exp( -r * 1.6 );
    float airy = pow( 0.5 + 0.5 * cos( r * 90.0 ), 6.0 ) * exp( -r * 3.0 ) * 0.6;
    col += imgPalette( hue * 0.159 + 0.5 ) * airy * halo;

    // Speckles: a grid of hashed spots in the rotating frame; brightness
    // from the band at that radius; they shimmer slowly (a noise clock).
    vec2  gu = q * speckle_dens;
    vec2  cell = floor( gu );
    vec2  f = fract( gu ) - 0.5;
    vec2  off = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
    float d = length( f - off * 0.5 );
    float rr = length( ( cell + 0.5 + off * 0.5 ) / speckle_dens );
    int   band = int( clamp( rr / 0.7 * 31.0, 0.0, 31.0 ) );
    float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
    float present = step( 0.3, hash21( cell + 1.1 ) );
    float shimmer = 0.6 + 0.4 * sin( sceneAdvance * 1.5 + hash21( cell + 9.9 ) * 6.28 );
    float speckle = exp( -d * d * 40.0 ) * present * ( 0.35 + 0.65 * e ) * shimmer * exp( -rr * 1.0 );
    vec3  sp_col = mix( vec3( 0.9, 0.85, 0.8 ), imgPalette( hue * 0.159 + hash21( cell + 5.5 ) * 0.2 ), 0.5 ) * 2.0;
    col += sp_col * speckle * halo * 2.5;

    // Planets: steady round dots in the fixed frame (they do not rotate).
    for ( int i = 0; i < 5; ++i )
    {
        if ( i >= n_planets )
            break;
        float fi = float( i );
        float pa = hash11( fi * 3.7 ) * 6.2831853;
        float pr = 0.16 + 0.32 * hash11( fi * 5.1 );
        vec2  pp = vec2( cos( pa ), sin( pa ) ) * pr;
        float pd = length( p - pp );
        float sz = 0.008 + 0.006 * hash11( fi * 7.3 );
        vec3  pc = mix( vec3( 1.0, 0.85, 0.7 ), imgPalette( hue * 0.159 + 0.3 + fi * 0.15 ), 0.5 ) * 1.8;
        col += pc * ( smoothstep( sz, sz * 0.4, pd ) + exp( -pd / ( sz * 3.0 ) ) * 0.4 );
    }
    // The coronagraph mask: black disc with a bright glinting rim.
    float mask = smoothstep( mask_r, mask_r * 0.97, r );
    float rim = smoothstep( 0.006, 0.0, abs( r - mask_r ) );
    col = mix( col, vec3( 0.0 ), mask );
    col += imgPalette( hue * 0.159 + 0.9 ) * rim * ( 0.3 + 1.2 * audioKick );
    // The inner working angle ring, faint.
    col += vec3( 0.4, 0.45, 0.6 ) * smoothstep( 0.003, 0.0, abs( r - mask_r * 2.2 ) ) * 0.15;
    // x1.75 (17.10.2026): the screen showed 0.031 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    col *= ( 0.75 + 0.5 * audioLevel ) * 1.75;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
