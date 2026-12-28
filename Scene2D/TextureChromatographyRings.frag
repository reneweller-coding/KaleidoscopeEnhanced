#version 330 core
/*****************************************************************************\
 *                              TextureChromatographyRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CHROMATOGRAPHY RINGS: paper chromatography, circle after circle -- on filter paper, drops of ink spread
 *  outward as solvent soaks through, and each ink separates into rings of its component pigments (a black splitting
 *  into violet, blue, yellow and pink bands), with feathered, spiky outer fronts; the paper takes its tone from the
 *  photograph.
 *
 *  Many spots overlap across the endless sheet and slowly develop anew.  Mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the solvent spreads (integrated, jump-free)
 *    audioSpread     -> spot size
 *    audioKick       -> the wet front glistens (light)
 *    audioMode       -> the inks: cool (blue-violet) in minor, warm (red-orange) in major (tint)
 *    audioRoughness  -> the front gets spikier
 *    audioSwell      -> ring intensity (slow)
 *
 *  Knobs: spotP (spot density), bandP (bands per spot), paperP (photo in the paper), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float spotP;  ///< Spot knob: spot density, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
uniform float paperP; ///< Paper knob: photo in the paper, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5;
    vec3  paper = vec3( 0.96, 0.95, 0.92 ) * ( 0.97 + 0.03 * fbm3( p * 60.0 ) );
    paper = groundOf( p, paper, 0.85 );
    paper = mix( paper, paper * ( 0.75 + 0.35 * imgLod( uv, 3.0 ) ), 0.3 * clamp( paperP, 0.0, 1.0 ) );
    vec3  col = paper;
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    float S = 1.4 + 1.2 * clamp( spotP, 0.0, 1.0 );
    vec2  g = p * S;
    vec2  gi = floor( g );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            float cyc = T * ( 0.5 + 0.4 * h ) + h * 3.0;
            float life = fract( cyc );
            float gen = floor( cyc );
            vec2  c = id + 0.5 + 0.3 * ( hash22( id + gen * 1.7 ) - 0.5 );
            float R = ( 0.3 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) ) * ( 0.6 + 0.5 * hash21( id + gen ) )
                      * sqrt( smoothstep( 0.0, 0.7, life ) );
            vec2  d = g - c;
            float ang = atan( d.y, d.x );
            vec2  u = vec2( cos( ang ), sin( ang ) );
            float spikes = ( 0.04 + 0.12 * rough ) * ( valueNoise2( u * 20.0 + h * 9.0 ) - 0.5 )
                           + 0.05 * ( fbm3( u * 3.0 + gen ) - 0.5 );
            float rr = length( d ) / max( R, 1e-3 ) + spikes;
            if ( rr > 1.2 )
                continue;
            float alpha = smoothstep( 0.0, 0.08, life ) * smoothstep( 1.0, 0.8, life );
            // Bands: pigments separated by how far they travel.
            float nb = 3.0 + 3.0 * clamp( bandP, 0.0, 1.0 );
            float bi = floor( rr * nb );
            float bf = fract( rr * nb );
            float hk = fract( h * 3.7 + bi * 0.23 + gen * 0.11 + hueP * 0.159 );
            vec3  pig = hsv2rgb( vec3( fract( mix( 0.6, 0.0, mode ) + ( hk - 0.5 ) * 0.5 ), 0.75, 0.9 ) );
            pig = mix( pig, glowColour( imgLod( hash22( id + gen ), 4.0 ), id, hueP * 0.159 ), 0.2 );
            // Each band is darkest at its outer edge (the pigment front).
            float dens = ( 0.3 + 0.5 * smoothstep( 0.3, 1.0, bf ) ) * ( 0.6 + 0.6 * swell ) * step( rr, 1.0 );
            col *= mix( vec3( 1.0 ), pig, dens * alpha );
            // Wet solvent front.
            col += vec3( 1.0 ) * exp( -abs( rr - 1.0 ) * 30.0 ) * ( 1.0 - smoothstep( 0.0, 0.7, life ) ) * 0.08
                   * ( 1.0 + 2.0 * kick ) * alpha;
            col *= 1.0 - 0.12 * exp( -abs( rr - 1.0 ) * 40.0 ) * alpha; // a faint tide line
        }
    finish( col );
}
