#version 330 core
/*****************************************************************************\
 *                              BaryonAcousticRipples.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BARYON ACOUSTIC RIPPLES: the sound waves of the early universe, frozen into the galaxy distribution as faint
 *  rings of one fixed scale around every overdensity.
 *
 *  Galaxies are round dots of the photo, denser on the shells; the whole pattern expands steadily over the scene
 *  arc (the universe growing), the shells light with their spectrum band, and the bass breathes the cosmic web
 *  between them.  Literally acoustic: the ring scale is the sound horizon.  Camera still.
 *
 *  Audio Reactivity:
 *    sceneProgress     -> expansion (the arc, continuous)
 *    sceneAdvance      -> slow drift (continuous)
 *    audioSpectrum[32] -> shell glow per ring (light, from 0.35 to full; the band with its neighbours)
 *    audioBass         -> web glow (light)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: seedsP (number of overdensities), scaleP, hueP.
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
uniform float audioBass;         ///< Bass band level, 0..1.
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float seedsP; ///< Seeds knob: number of overdensities, 0..1.
uniform float scaleP; ///< Scale knob.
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
    int   n_seeds = 4 + int( clamp( seedsP, 0.0, 1.0 ) * 5.0 );
    float horizon = ( 0.22 + 0.12 * clamp( scaleP, 0.0, 1.0 ) );
    // Expansion: the comoving pattern grows over the arc, drifting slowly.
    float expand = 1.0 + 0.9 * clamp( sceneProgress, 0.0, 1.0 );
    vec2  q = p / expand + vec2( sceneAdvance * 0.004, 0.0 );

    // Density field: the cosmic web (fbm) plus the BAO shells around seeds.
    float web = fbm( q * 4.0 + 3.0 );
    float shells = 0.0;
    vec3  shell_col = vec3( 0.0 );
    for ( int i = 0; i < 9; ++i )
    {
        if ( i >= n_seeds )
            break;
        float fi = float( i );
        vec2  c = vec2( ( hash11( fi * 3.7 ) - 0.5 ) * 1.4, ( hash11( fi * 5.3 ) - 0.5 ) * 0.9 );
        float r = length( q - c );
        float ring = exp( -pow( ( r - horizon ) / 0.022, 2.0 ) );
        float core = exp( -r * r / 0.004 );
        // The ring's band with its neighbours, and the ring lit from 0.35 of its glow to the full, not from dark: a
        // note lit a ring a third of the frame across within two frames, and its galaxies came with it (the density
        // followed the band and crossed their thresholds) -- 9 jumps in 22 s on the catalogue bench, 03.12.2026.  The
        // galaxies follow the ring's shape alone now; the light carries the music.
        int   band = int( mod( fi * 4.0 + 2.0, 32.0 ) );
        float e = clamp( ( audioSpectrum[max( band - 1, 0 )] + 2.0 * audioSpectrum[band]
                           + audioSpectrum[min( band + 1, 31 )] )
                             * 0.4,
                         0.0, 1.0 );
        shells += ring * 0.75 + core * 0.8;
        shell_col += imgPalette( hue * 0.159 + fi * 0.11 ) * ring * ( 0.35 + 0.65 * e );
    }
    float density = clamp( web * 0.9 + shells * 0.9, 0.0, 2.0 );

    // Galaxies: round dots whose presence follows the density.
    vec3  col = vec3( 0.0 );
    float scale = 70.0 * expand;
    for ( int layer = 0; layer < 2; ++layer )
    {
        vec2  gu = q * scale * ( 1.0 + 0.5 * float( layer ) ) + float( layer ) * 17.0;
        vec2  cell = floor( gu );
        vec2  f = fract( gu ) - 0.5;
        vec2  off = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
        float h = hash21( cell );
        // a galaxy fades in and out as the density passes its threshold (step() popped it, the density following
        // the spectrum -- the jump screening of 02.12.2026)
        float thr = 1.0 - clamp( density, 0.0, 1.0 ) * 0.8 - 0.06;
        float present = smoothstep( thr - 0.04, thr + 0.04, h );
        float d = length( f - off * 0.6 );
        float sz = 0.08 + 0.14 * hash21( cell + 9.9 );
        float dot_ = smoothstep( sz, sz * 0.3, d ) * present;
        vec3  gc = img( 1.0 - abs( fract( 0.5 * ( cell * 0.037 ) ) * 2.0 - 1.0 ) ) * 1.5;
        gc = mix( gc, imgPalette( hue * 0.159 + hash21( cell + 4.4 ) * 0.3 ), 0.4 );
        col += gc * dot_ * ( 1.2 + 0.8 * hash21( cell + 2.2 ) );
    }
    // The shells themselves as a faint glow, and the web on the bass.
    col += shell_col * 0.9;
    col += imgPalette( hue * 0.159 + 0.6 ) * web * web * 0.6 * ( 0.4 + 0.6 * clamp( audioBass, 0.0, 1.0 ) );
    col += imgPalette( hue * 0.159 + 0.6 ) * 0.05;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
