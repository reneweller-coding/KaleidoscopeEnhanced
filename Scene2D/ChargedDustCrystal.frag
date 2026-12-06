#version 330 core
/*****************************************************************************\
 *                              ChargedDustCrystal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHARGED DUST CRYSTAL: a plasma crystal -- charged dust grains, held apart by their repulsion, settle into a
 *  hexagonal lattice -- melting and freezing again.
 *
 *  When the plasma heats up, every grain trembles further about its place until the lattice loses its order and the
 *  grains wander as a liquid, swapping places; when it cools they fall back into rows.  The frame is filled with
 *  the glowing round grains, coloured by the photo where they sit.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the temperature: swelling music melts the crystal (slow)
 *    audioAdvance    -> the liquid's wandering (integrated)
 *    audioKick       -> the grains flash (light)
 *
 *  Knobs: spacingP (the lattice spacing), meltP (the base temperature), photoP (photo share), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float spacingP; ///< Spacing knob: the lattice spacing, 0..1.
uniform float meltP;    ///< Melt knob: the base temperature, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float a = 0.045 + 0.035 * clamp( spacingP, 0.0, 1.0 );
    // the temperature, on the slow swell: on the arousal, which carries the raw spectral flux, the grains' reach
    // trembled with every frame and the lattice stepped (the jump screening of 02.12.2026)
    float T = clamp( 0.35 * clamp( meltP, 0.0, 1.0 ) + 0.7 * clamp( audioSwell, 0.0, 1.0 ) - 0.05, 0.0, 1.0 );
    float tw = 0.4 * sceneTime + 1.2 * audioAdvance; // the grains' own time
    // the hexagonal lattice in skewed coordinates; each grain trembles (and, hot, wanders) about its site
    vec2  sk = vec2( p.x - p.y * 0.57735, p.y * 1.1547 ) / a;
    vec2  base = floor( sk );
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    float glow = 0.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2 c = base + vec2( float( i ), float( j ) );
            vec2 site = vec2( c.x + 0.5 * c.y, c.y * 0.8660254 ) * a;
            vec2 h = hash22( c );
            // the trembling: a smooth random walk whose reach grows with the temperature (up to beyond a neighbour)
            vec2  wob = vec2( valueNoise2( c * 1.7 + vec2( tw * ( 0.6 + h.x ), 3.1 ) ),
                              valueNoise2( c * 1.3 + vec2( 7.7, tw * ( 0.6 + h.y ) ) ) )
                        - 0.5;
            vec2  wander = vec2( valueNoise2( c * 0.31 + vec2( tw * 0.11, 1.0 ) ),
                                 valueNoise2( c * 0.29 + vec2( 5.0, tw * 0.13 ) ) )
                           - 0.5;
            vec2  g = site + a * ( 0.6 * T * wob + 2.6 * T * T * wander );
            float d = length( p - g );
            float r = a * 0.33;
            float core = smoothstep( r, r * 0.4, d );
            glow += exp( -d * d / ( a * a * 0.2 ) ) * 0.25;
            if ( core > 0.001 )
            {
                vec3 photo = imgLod( site * 0.45 + 0.5, 1.0 );
                vec3 cg = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                          * ( 1.0 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cg * ( 0.7 + 0.6 * smoothstep( r, 0.0, d ) ), core );
            }
        }
    col += tone * glow * 0.35;
    finish( col * 1.3 );
}
