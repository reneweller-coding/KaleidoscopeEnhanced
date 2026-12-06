#version 330 core
/*****************************************************************************\
 *                              TextureGasGiantDive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GAS GIANT DIVE: hovering over the cloud tops of a gas giant -- broad bands of atmosphere race past each
 *  other in opposite directions, their edges curling into festoons and eddies, great oval storms turn slowly
 *  between them, and the colours (cream, ochre, rust, blue-grey) are drawn from the photograph's palette; the band
 *  structure stretches endlessly across the view.
 *
 *  Mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the jets flow (integrated, jump-free)
 *    audioSpread     -> the jets' speed contrast
 *    audioRoughness  -> turbulence at the band edges
 *    audioKick       -> lightning in the storms (light)
 *    audioMode       -> palette warmth
 *    audioSwell      -> the storms swell (slow)
 *
 *  Knobs: bandP (band count), stormP (storm size), contrastP, hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float bandP;     ///< Band knob, 0..1.
uniform float stormP;    ///< Storm knob: storm size, 0..1.
uniform float contrastP; ///< Contrast knob, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/** @{ */
float gBands, gT, gShear; ///< gBands: Number of cloud bands this frame; gT: The chain's (or scene's) time this frame;
                          ///< gShear: Shear between the bands this frame.
/** @} */
/**  Cloud texture advected by the zonal jets (flow-map with two phases).
 *
 * @param x       The point. (in)
 * @param phaseT  Phase of the flow map. (in)
 *
 * @return
 *   The cloud value.
 **/
float clouds( vec2 x, float phaseT )
{
    float u = sin( x.y * gBands ) * gShear; // jet speed at this latitude
    vec2  q = x - vec2( u * phaseT, 0.0 );
    vec2  w = vec2( fbm3( q * 1.5 ), fbm3( q * 1.5 + 5.0 ) ) - 0.5;
    return fbm( vec2( q.x * 1.2, q.y * 6.0 ) + w * 1.2 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    gBands = 5.0 + 6.0 * clamp( bandP, 0.0, 1.0 );
    gShear = 0.15 + 0.2 * clamp( audioSpread, 0.0, 1.0 );
    vec2 x = p * 1.5;
    // Storms: ovals on a jittered grid; they swirl the coordinates.
    float S = 1.2;
    vec2  g = x * vec2( S, S * 1.6 );
    vec2  gi = floor( g );
    float storm_size = ( 0.15 + 0.15 * clamp( stormP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * swell );
    float storm_glow = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 id = gi + vec2( i, j );
            if ( hash21( id ) > 0.45 )
                continue;
            vec2  c = id + 0.5 + 0.3 * ( hash22( id + 1.0 ) - 0.5 )
                      + vec2( 0.1 * sin( 0.02 * sceneTime + hash21( id + 2.0 ) * 6.28 ), 0.0 ); // bounded wander
            vec2  d = ( g - c ) / vec2( 1.6, 1.0 );
            float R = storm_size * ( 0.6 + 0.8 * hash21( id + 3.0 ) );
            float fall = exp( -dot( d, d ) / ( R * R ) ) * smoothstep( 0.95, 0.5, length( g - c ) ); // ends inside the
                                                                                                     // 3x3 search
            float ang = fall * ( 3.0 + 1.5 * sin( 0.1 * sceneTime + 0.5 * audioAdvance + hash21( id + 4.0 ) * 6.28 ) )
                        * ( hash21( id + 6.0 ) < 0.5 ? 1.0 : -1.0 ); // bounded winding
            g = c + rot2( ang ) * ( g - c );
            storm_glow += fall * step( 0.7, hash21( id + 5.0 ) );
        }
    x = g / vec2( S, S * 1.6 );
    // Flow map: two phases half a period apart, cross-faded (no smearing forever).
    float T = 0.15 * sceneTime + 1.0 * audioAdvance;
    float P = 6.0;
    float ph1 = fract( T / P ), ph2 = fract( T / P + 0.5 );
    float c1 = clouds( x + 3.1 * floor( T / P ), ph1 * P );
    float c2 = clouds( x + 3.1 * floor( T / P + 0.5 ) + 7.7, ph2 * P );
    float wgt = abs( ph1 * 2.0 - 1.0 ); // 1 where phase 1 is at its seam
    float cl = mix( c1, c2, wgt );
    // Band colours from the photo palette by latitude, modulated by the clouds.
    float lat = x.y * gBands / 6.2831853;
    float band = 0.5 + 0.5 * sin( x.y * gBands * 0.5 + 0.7 );
    vec3  c_a = imgPalette( fract( lat * 0.37 + hueP * 0.159 ) );
    vec3  c_b = imgPalette( fract( lat * 0.37 + 0.33 + hueP * 0.159 ) );
    vec3  col = mix( c_a, c_b, smoothstep( 0.3, 0.7, band + ( cl - 0.5 ) * ( 0.8 + 0.8 * rough ) ) );
    col = mix( col, col * mix( vec3( 0.85, 0.9, 1.1 ), vec3( 1.15, 0.95, 0.8 ), mode ), 0.6 );
    float con = 0.6 + 0.8 * clamp( contrastP, 0.0, 1.0 );
    col *= 0.55 + con * 0.6 * cl;
    col += vec3( 1.0, 0.95, 0.9 ) * smoothstep( 0.65, 0.9, cl ) * 0.15;
    // Lightning inside the storms.
    col += vec3( 0.7, 0.8, 1.0 ) * storm_glow * kick * 0.6;
    finish( col );
}
