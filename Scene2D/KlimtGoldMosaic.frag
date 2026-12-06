#version 330 core
/*****************************************************************************\
 *                              KlimtGoldMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KLIMT GOLD MOSAIC: a golden-period panel.
 *
 *  A field of beaten gold leaf carries tendrils that coil into spirals, scattered eyes of concentric rings and
 *  little black-and-white squares; down the middle a gown of glass tesserae is set from the photo, sprinkled with
 *  ornamental discs.  A slow light moves across the panel and the gold answers it -- the leaf flares where the
 *  light passes, each spiral glows with its own band, and the treble strikes glints off the flakes.  The music
 *  carries the light across, turns the spirals and sends ripples out through the eyes' rings.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> glow of the spirals and eyes (their bands)
 *    audioSwell        -> the passing light's strength (slow)
 *    audioHigh         -> glints on the gold flakes (light)
 *    sceneAdvance      -> the light moving across the panel: the music carries most of it (integrated)
 *    audioPhase        -> the spirals turn, the eyes' rings ripple outward (integrated)
 *
 *  Per-activation variety: gownP (width of the gown), hueP.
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
uniform float audioPhase;        ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float gownP; ///< Gown knob: width of the gown, 0..1.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    return vec2( hash21( p ), hash21( p + 17.3 ) );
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

/**  Distance to an Archimedean spiral r = b * theta about c (a few turns).
 *
 * @param q      The point. (in)
 * @param c      Centre of the spiral. (in)
 * @param b      Spacing factor. (in)
 * @param turns  Number of turns. (in)
 *
 * @return
 *   The distance.
 **/
float spiralD( vec2 q, vec2 c, float b, float turns )
{
    vec2  d = q - c;
    float r = length( d );
    float a = atan( d.y, d.x );
    if ( a < 0.0 )
        a += 6.2831853;
    float k = floor( ( r / b - a ) / 6.2831853 + 0.5 );
    k = clamp( k, 0.0, turns );
    float rs = b * ( a + k * 6.2831853 );
    return abs( r - rs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float gown_w = mix( 0.22, 0.36, clamp( gownP, 0.0, 1.0 ) );

    // The light: a soft band that travels slowly across the panel.
    // (B2, 20.11.2026: the scene measured among the 5 % least reactive: the music carries the light, turns the spirals
    // and ripples the eyes.)
    float lx = sin( sceneTime * 0.04 + sceneAdvance * 1.6 ) * aspect * 0.55;
    float light = exp( -pow( ( p.x - lx + p.y * 0.4 ) * 2.2, 2.0 ) ) * ( 0.55 + 0.6 * swell );

    // Gold leaf: flakes (irregular cells) each at its own tilt, so each
    // catches the passing light a little differently.
    vec2  fq = p * 38.0;
    vec2  fi = floor( fq ), ff = fract( fq );
    float tilt = hash21( fi );
    float crack = smoothstep( 0.0, 0.06, min( min( ff.x, 1.0 - ff.x ), min( ff.y, 1.0 - ff.y ) ) );
    vec3  gold_base = mix( vec3( 0.72, 0.52, 0.2 ), vec3( 0.95, 0.78, 0.38 ), 0.3 + 0.5 * tilt );
    gold_base = mix( gold_base, imgPalette( hue * 0.159 + 0.08 ) * 1.2, 0.12 );
    gold_base *= 0.75 + 0.35 * fbm( p * 6.0 );
    float spec = pow( clamp( 1.0 - abs( tilt - 0.5 - ( p.x - lx ) * 0.3 ), 0.0, 1.0 ), 8.0 );
    vec3  col = gold_base * ( 0.55 + 0.9 * light ) * ( 0.85 + 0.15 * crack )
                + vec3( 1.0, 0.9, 0.6 ) * spec * light * 0.6;
    // Glints.
    float gl = step( 0.985, hash21( fi + floor( sceneTime * 0.0 ) + 3.0 ) ) * spec;
    col += vec3( 1.0, 0.95, 0.8 ) * gl * ( 0.2 + 1.2 * hi );

    // Spirals: black-outlined gold coils (the Tree of Life's tendrils).
    for ( int i = 0; i < 7; ++i )
    {
        float fi2 = float( i );
        vec2 c = vec2( ( hash11( fi2 * 3.1 + 1.0 ) - 0.5 ) * aspect * 0.95, ( hash11( fi2 * 7.7 + 2.0 ) - 0.5 ) * 0.9 );
        if ( abs( c.x ) < gown_w * 0.6 )
            c.x += sign( c.x + 0.001 ) * gown_w * 0.8;
        float b = 0.008 + 0.008 * hash11( fi2 * 5.5 );
        float turn = 0.35 * audioPhase * ( mod( fi2, 2.0 ) < 0.5 ? 1.0 : -1.0 );
        vec2  pr = c + mat2( cos( turn ), -sin( turn ), sin( turn ), cos( turn ) ) * ( p - c );
        float d = spiralD( pr, c, b, 3.0 + floor( hash11( fi2 ) * 3.0 ) );
        float within = smoothstep( b * 6.2831853 * 5.0, b * 6.2831853 * 3.0, length( p - c ) );
        int   band = int( mod( fi2 * 5.0 + 3.0, 32.0 ) );
        float e = clamp( audioSpectrum[band] * 1.5, 0.0, 1.0 );
        float line = smoothstep( 0.004, 0.0015, d ) * within;
        float outline = smoothstep( 0.007, 0.004, d ) * within;
        col = mix( col, vec3( 0.05, 0.03, 0.02 ), outline * 0.85 );
        col = mix( col, vec3( 1.0, 0.82, 0.4 ) * ( 0.8 + 0.8 * e + light ), line );
    }

    // Eyes: concentric rings in black, gold and a colour from the photo.
    vec2  eg = p * 5.0 + 0.5;
    vec2  ei = floor( eg ), ef = fract( eg ) - 0.5;
    vec2  ej = ( hash22( ei + 4.0 ) - 0.5 ) * 0.4;
    float ed = length( ( ef - ej ) * vec2( 1.0, 1.5 ) );
    float eye_on = step( 0.6, hash21( ei + 9.0 ) ) * step( gown_w, abs( p.x ) );
    float er = 0.13 + 0.05 * hash21( ei );
    float e_rings = step( ed, er ) * ( 0.5 + 0.5 * sin( ed / er * 18.0 - 1.5 * audioPhase ) );
    int   eb = int( mod( hash21( ei + 2.0 ) * 32.0, 32.0 ) );
    float ee = clamp( audioSpectrum[eb] * 1.5, 0.0, 1.0 );
    vec3  eye_c = mix( vec3( 0.05 ), imgPalette( hue * 0.159 + hash21( ei + 6.0 ) * 0.5 ) * 1.2, e_rings );
    eye_c = mix( eye_c, vec3( 1.0, 0.8, 0.35 ), smoothstep( 0.35, 0.2, ed / er ) * ( 0.5 + 0.5 * ee ) );
    col = mix( col, eye_c, eye_on * step( ed, er ) );

    // Small black-and-white squares scattered on the gold.
    vec2  sg = p * 14.0;
    vec2  si = floor( sg ), sf = fract( sg );
    float sq = step( 0.85, hash21( si + 12.0 ) ) * step( gown_w, abs( p.x ) );
    float in_sq = step( 0.25, sf.x ) * step( sf.x, 0.75 ) * step( 0.25, sf.y ) * step( sf.y, 0.75 );
    float chk = mod( floor( sf.x * 4.0 ) + floor( sf.y * 4.0 ), 2.0 );
    col = mix( col, mix( vec3( 0.06 ), vec3( 0.9, 0.88, 0.82 ), chk ), sq * in_sq );

    // The gown down the middle: tesserae from the photo with gold grout,
    // flaring out toward the bottom, sprinkled with ornamental discs.
    float gw = gown_w * ( 0.75 + 0.5 * ( 0.5 - p.y ) );
    float gm = smoothstep( gw + 0.01, gw - 0.01, abs( p.x + 0.02 * sin( p.y * 6.0 ) ) );
    if ( gm > 0.0 )
    {
        vec2  tq = p * vec2( 60.0, 60.0 );
        vec2  ti = floor( tq ), tf = fract( tq );
        vec3  tess = img( clamp( ( ti + 0.5 ) / vec2( 60.0 * aspect, 60.0 ) + 0.5, 0.0, 1.0 ) );
        float gg = dot( tess, vec3( 0.333 ) );
        tess = mix( vec3( gg ), tess, 1.35 ) * ( 0.8 + 0.3 * hash21( ti ) );
        float grout = smoothstep( 0.0, 0.12, min( min( tf.x, 1.0 - tf.x ), min( tf.y, 1.0 - tf.y ) ) );
        vec3  gown = mix( gold_base * 0.8, tess * ( 0.9 + 0.5 * light ), grout );
        // Ornamental discs on the gown.
        vec2  dg = p * 9.0;
        vec2  di = floor( dg ), df = fract( dg ) - 0.5;
        float dd = length( df - ( hash22( di ) - 0.5 ) * 0.3 );
        float disc = step( dd, 0.18 ) * step( 0.5, hash21( di + 3.0 ) );
        vec3  disc_c = mix( vec3( 1.0, 0.8, 0.35 ), vec3( 0.05 ), step( 0.5, fract( dd * 16.0 ) ) );
        gown = mix( gown, disc_c * ( 0.8 + light ), disc );
        col = mix( col, gown, gm );
        col = mix( col, vec3( 0.08, 0.05, 0.02 ), exp( -abs( abs( p.x ) - gw ) * 300.0 ) * 0.8 );
    }

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
