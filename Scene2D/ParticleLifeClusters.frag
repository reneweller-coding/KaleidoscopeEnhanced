#version 330 core
/*****************************************************************************\
 *                              ParticleLifeClusters.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARTICLE LIFE CLUSTERS: the look of "particle life" -- swarms of glowing particles of several species that
 *  attract and repel each other by simple asymmetric rules, so they organise into living forms: cells with
 *  membranes of one colour around a nucleus of another, chains that crawl, rings that spin, hunters chasing prey,
 *  all drifting and re-forming without end.
 *
 *  Rendered here as a field: every cell of a jittered grid holds an organism whose layered rings of particles
 *  orbit, pulse and split; neighbouring organisms merge where they touch.  Colours come from the photograph.
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the organisms crawl (integrated, jump-free)
 *    audioPhase      -> the rings spin (integrated)
 *    audioSpread     -> organism size
 *    audioRoughness  -> the membranes wobble
 *    audioHigh       -> the particles sparkle (light)
 *    audioSwell      -> the glow (slow)
 *
 *  Knobs: speciesP (how many species/rings), densityP (particles per ring),
 *  sizeP, hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float speciesP; ///< Species knob: how many species/rings, 0..1.
uniform float densityP; ///< Density knob, 0..1.
uniform float sizeP;    ///< Size knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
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

/**  A hue from the photo where the photo has colour and from a given hue where it is grey, blended on the circle.
 *
 * @param h   The hue to take where the photo is grey, in turns. (in)
 * @param ph  The photo's colour. (in)
 *
 * @return
 *   The hue in turns, -0.5..0.5.
 *
 * Chosen by `satOf(ph) > 0.2` the hue of the whole picture flipped in one frame when a photo's cross-fade carried
 * the sample over the threshold (LiquidLightShow on the calm bench, 03.12.2026).
 **/
float hueBlend( float h, vec3 ph )
{
    float w = smoothstep( 0.12, 0.28, satOf( ph ) );
    vec2  v = mix( vec2( cos( 6.2831853 * h ), sin( 6.2831853 * h ) ),
                   vec2( cos( 6.2831853 * hueOf( ph ) ), sin( 6.2831853 * hueOf( ph ) ) ), w );
    return atan( v.y, v.x ) / 6.2831853;
}

/// The trust of the last photoHue(): 1, or less where the two photos' hues are opposite and their blended direction
/// is short -- the colours grey there instead of flipping by half the circle (04.12.2026).
float gHueTrust = 1.0;

/**  The photo's hue at a place, taken from each of the two photos of the cross-fade and turned from the one to the
 * other along the shorter way as the fade goes.
 *
 * @param h    The hue to take where a photo is grey, in turns. (in)
 * @param uv   Where in the photo. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The hue in turns (take fract() of it).
 *
 * hueBlend() of the faded colour swept through half the circle in 0.4 s where the two photos' colours met near grey
 * (LiquidLightShow on the calm recheck of the catalogue bench, 03.12.2026).
 **/
float photoHue( float h, vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    float ha = hueBlend( h, textureLod( tex0, uv, lod ).rgb );
    float hb = hueBlend( h, textureLod( tex1, uv, lod ).rgb );
    vec2  v = mix( vec2( cos( 6.2831853 * hb ), sin( 6.2831853 * hb ) ),
                   vec2( cos( 6.2831853 * ha ), sin( 6.2831853 * ha ) ), clamp( interpolation, 0.0, 1.0 ) );
    gHueTrust = smoothstep( 0.0, 0.5, length( v ) ); // the colours grey where the two hues are opposite
    return atan( v.y, v.x ) / 6.2831853;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float px = 1.0 / resolution.y;
    float cell = ( 0.28 + 0.22 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    float crawl = 0.03 * sceneTime + 0.25 * audioAdvance;
    vec2  q = p / cell + vec2( crawl, crawl * 0.6 );
    vec2  gi = floor( q );
    int   n_s = 2 + int( clamp( speciesP, 0.0, 1.0 ) * 2.99 );
    vec3  col = vec3( 0.005, 0.006, 0.012 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            vec2  c = id + 0.5
                      + 0.35
                            * vec2( sin( sceneTime * 0.07 + hash21( id ) * 6.28 ),
                                    cos( sceneTime * 0.06 + hash21( id + 1.0 ) * 6.28 ) );
            vec2  d = q - c;
            float r = length( d );
            if ( r > 1.3 )
                continue;
            float ang = atan( d.y, d.x );
            float h0 = photoHue( hueP * 0.159 + hash21( id ) * 0.3, id * 0.113 + 0.5, 5.0 );
            // Rings of particles, one per species, each spinning at its own rate.
            for ( int s = 0; s < 4; ++s )
            {
                if ( s >= n_s )
                    break;
                float fs = float( s );
                float R = 0.12 + 0.2 * fs + 0.05 * sin( sceneTime * 0.3 + fs + hash21( id ) * 6.0 );
                R *= 1.0 + 0.08 * clamp( audioRoughness, 0.0, 1.0 ) * sin( ang * ( 3.0 + fs ) + sceneTime );
                float n = floor( 8.0 + 10.0 * fs * ( 0.5 + clamp( densityP, 0.0, 1.0 ) ) );
                float spin = ( mod( fs, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.25 + 0.15 * fs )
                             * ( sceneTime * 0.3 + 2.0 * audioPhase );
                float a = ang - spin;
                float k = floor( a / 6.2831853 * n + 0.5 );
                float ak = ( k / n ) * 6.2831853 + spin;
                vec2  pp = vec2( cos( ak ), sin( ak ) ) * R;
                float dd = length( d - pp );
                float pr = ( 0.028 + 0.01 * fs ) * ( 1.1 - 0.4 * clamp( densityP, 0.0, 1.0 ) );
                vec3  sc = hsv2rgb( vec3( fract( h0 + fs * 0.27 ), 0.85 * gHueTrust, 1.0 ) );
                float glow = smoothstep( pr, pr * 0.3, dd ) * 1.3
                             + exp( -dd / ( pr * 2.5 ) ) * 0.25 * ( 0.6 + 0.8 * swell );
                float tw = 0.8 + 0.2 * sin( sceneTime * 4.0 + mod( k, n ) * 1.7 + fs );
                col += sc * glow * tw * ( 0.8 + 0.6 * hi );
            }
            // The nucleus.
            vec3 nc = hsv2rgb( vec3( fract( h0 + 0.5 ), 0.6 * gHueTrust, 1.0 ) );
            col += nc * exp( -r * 14.0 ) * 0.6 * ( 0.6 + 0.6 * swell );
        }
    finish( col );
}
