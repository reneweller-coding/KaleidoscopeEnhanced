#version 330 core
/*****************************************************************************\
 *                              DarkNebulaBokGlobules.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DARK NEBULA / BOK GLOBULES: cocoons of dust in silhouette before a glowing emission nebula -- the photo IS the
 *  nebula.
 *
 *  The globules are a ray-marched density field (fbm blobs, domain-warped on the scene clock), and the nebula and
 *  the stars behind them dim by the integrated column, so the cocoons have a front, a back and soft edges where the
 *  dust thins. The swell thickens the dust (slow); onsets ignite protostars deep inside the cocoons, which then
 *  glow through the dust as reddened points -- light, never motion.  The camera never moves.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the dust drifts and folds (continuous)
 *    audioSwell   -> dust density (slow)
 *    audioOnset   -> protostars ignite inside the globules (light)
 *    audioLevel   -> nebula brightness
 *    audioKick    -> the nebula's rim glow pulses (light)
 *
 *  Per-activation variety: densP, globP (globule count/scale), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float densP; ///< Density knob, 0..1.
uniform float globP; ///< Glob knob: globule count/scale, 0..1.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec3 p )
{
    float v = 0.0, a = 0.5;
    mat3  R = mat3( 0.8, 0.6, 0.0, -0.6, 0.8, 0.0, 0.0, 0.0, 1.0 )
              * mat3( 1.0, 0.0, 0.0, 0.0, 0.8, 0.6, 0.0, -0.6, 0.8 );
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise3( p );
        p = R * p * 2.05 + 3.7;
        a *= 0.5;
    }
    return v;
}

/**  Globule centres: a handful of cocoons, each drifting slowly.
 *
 * @param k  Index of the globule. (in)
 * @param t  Time of the drift. (in)
 *
 * @return
 *   The globule's centre.
 **/
vec3 globCentre( int k, float t )
{
    float fk = float( k );
    return vec3( ( hash11( fk * 3.1 ) - 0.5 ) * 3.2 + 0.25 * sin( t * 0.07 + fk ),
                 ( hash11( fk * 5.3 ) - 0.5 ) * 1.8 + 0.2 * cos( t * 0.05 + fk * 1.7 ),
                 5.0 + hash11( fk * 7.7 ) * 4.0 );
}

/**  Density of the dark nebula at a point: a base plus the globules.
 *
 * @param q      The point. (in)
 * @param t      Time of the drift. (in)
 * @param base   Base density. (in)
 * @param nGlob  Number of globules (up to 6). (in)
 *
 * @return
 *   The density.
 **/
float density( vec3 q, float t, float base, int nGlob )
{
    float d = 0.0;
    for ( int k = 0; k < 6; ++k )
    {
        if ( k >= nGlob )
            break;
        vec3  c = globCentre( k, t );
        float rr = 0.9 + 0.7 * hash11( float( k ) * 9.1 );
        vec3  dq = ( q - c ) / rr;
        float core = exp( -dot( dq, dq ) * 1.6 );
        float wisp = fbm( q * 1.1 + vec3( t * 0.05, 0.0, 0.0 ) + float( k ) );
        d += core * ( 0.55 + 0.9 * wisp );
    }
    return clamp( d * base, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float base = ( 1.3 + 0.8 * clamp( densP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    int   nGlob = 3 + int( clamp( globP, 0.0, 1.0 ) * 3.0 );
    float t = sceneAdvance * 0.5 + sceneTime * 0.1;

    vec3 ro = vec3( 0.0 );
    vec3 rd = normalize( vec3( p.x, p.y, 1.3 ) );

    // The nebula behind everything: the photo, glowing, with a slow drift and
    // a rim pulse on the kick; stars as round jittered points.
    vec2 nuv = 1.0
               - abs( fract( 0.5 * ( vec2( p.x * 0.35 + 0.5 + sceneAdvance * 0.004, p.y * 0.5 + 0.5 ) ) ) * 2.0 - 1.0 );
    // The nebula: the photo as glowing gas, mottled by fbm so it reads as
    // gas and not as a flat picture.
    float gas_mot = 0.5 + 0.9 * fbm( vec3( p * 2.5, sceneAdvance * 0.02 ) );
    vec3  neb = img( nuv ) * imgPalette( hue * 0.159 + 0.05 ) * 4.5 * gas_mot * ( 0.7 + 0.6 * audioLevel )
                + imgPalette( hue * 0.159 + 0.05 ) * 0.25;
    neb += imgPalette( hue * 0.159 + 0.9 ) * 0.15 * audioKick;
    vec2  su = p * 70.0;
    vec2  cell = floor( su );
    vec2  f = fract( su ) - 0.5;
    float hs = hash13( vec3( cell, 1.0 ) );
    vec2  off = vec2( hash13( vec3( cell, 2.0 ) ), hash13( vec3( cell, 3.0 ) ) ) - 0.5;
    float star = smoothstep( 0.14, 0.02, length( f - off * 0.6 ) ) * step( 0.975, hs )
                 * ( 0.5 + 0.8 * hash13( vec3( cell, 4.0 ) ) );
    vec3  bg = neb + vec3( star ) * 1.2;

    // March the dust: transmittance, and protostars lit inside on the onset.
    float     trans = 1.0;
    vec3      col = vec3( 0.0 );
    const int Steps = 36;
    float     t0 = 3.0, t1 = 10.5;
    float     dt = ( t1 - t0 ) / float( Steps );
    float     onset = clamp( audioOnset, 0.0, 1.0 );
    vec3      dust_col = imgPalette( hue * 0.159 + 0.6 ) * 0.06;
    vec3      proto_col = vec3( 1.0, 0.45, 0.2 ) * 3.0;
    for ( int i = 0; i < Steps; ++i )
    {
        float tt = t0 + ( float( i ) + 0.5 ) * dt;
        vec3  q = ro + rd * tt;
        float d = density( q, t, base, nGlob );
        if ( d < 0.004 )
            continue;
        // Protostars: one per globule, deep inside; they glow through the dust
        // as reddened points, brighter on the onset.
        vec3 lit = vec3( 0.0 );
        for ( int k = 0; k < 6; ++k )
        {
            if ( k >= nGlob )
                break;
            vec3  c = globCentre( k, t );
            float dd = dot( q - c, q - c );
            float fam = step( 0.35, hash11( float( k ) * 2.2 ) );
            lit += proto_col * exp( -dd * 6.0 ) * ( 0.15 + 1.2 * onset * fam );
        }
        float absorb = d * dt * 1.8;
        col += ( dust_col + lit * d ) * absorb * trans;
        trans *= exp( -absorb );
        if ( trans < 0.01 )
            break;
    }
    col += bg * trans;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
