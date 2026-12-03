#version 330 core
/*****************************************************************************\
 *                              QuantumScarBilliard.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUANTUM SCAR BILLIARD: eigenstates of a chaotic stadium billiard look like random waves -- except the scarred
 *  ones, whose probability piles up along an unstable periodic orbit: the bouncing ball, the bowtie, the diamond,
 *  the V.
 *
 *  Here a random-wave background (Berry's model) carries a scar along one orbit at a time; the stadium is mirrored
 *  across the frame.  The probability density lays bare the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony moves the scar to the next periodic orbit (crossfaded)
 *    audioBass       -> the scar's strength over the random background
 *    audioPhase      -> the waves' phases turn (integrated): the speckle shimmers
 *    audioKick       -> the scar flashes (light)
 *
 *  Knobs: waveP (the wavenumber: finer or coarser waves), scarP (the base scar strength), photoP (photo share),
 *  hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP;  ///< Wave knob.
uniform float scarP;  ///< Scar knob: the base scar strength, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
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

/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The distance from a point to one of the stadium's periodic orbits (stadium: straight sides of length 2, round
 * ends of radius 1).
 *
 * @param x  The point in the stadium. (in)
 * @param k  The orbit: 0 bouncing ball, 1 bowtie, 2 diamond, 3 the long axis. (in)
 *
 * @return
 *   The distance to the orbit.
 **/
float orbitDist( vec2 x, int k )
{
    if ( k == 0 )
        return abs( x.x - 0.4 ); // a bouncing-ball orbit: up and down
    if ( k == 1 )
    {
        float a = sdSeg( x, vec2( -1.7, 0.7 ), vec2( 1.7, -0.7 ) );
        return min( a, sdSeg( x, vec2( -1.7, -0.7 ), vec2( 1.7, 0.7 ) ) );
    }
    if ( k == 2 )
    {
        float a = min( sdSeg( x, vec2( -2.0, 0.0 ), vec2( 0.0, 1.0 ) ),
                       sdSeg( x, vec2( 0.0, 1.0 ), vec2( 2.0, 0.0 ) ) );
        return min( a, min( sdSeg( x, vec2( 2.0, 0.0 ), vec2( 0.0, -1.0 ) ),
                            sdSeg( x, vec2( 0.0, -1.0 ), vec2( -2.0, 0.0 ) ) ) );
    }
    return abs( x.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  box = vec2( 2.0, 1.0 );
    vec2  q = p * 2.4;
    vec2  x = box - abs( mod( q + box, 4.0 * box ) - 2.0 * box ); // the stadium's box mirrored across the frame
    bool  inside = abs( x.x ) <= 1.0 || length( vec2( abs( x.x ) - 1.0, x.y ) ) < 1.0;
    float k = 18.0 + 22.0 * clamp( waveP, 0.0, 1.0 );
    // random waves: plane waves of one wavenumber in many directions with fixed random phases
    float ph = 0.08 * audioPhase + 0.05 * sceneTime;
    float psi = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        float fi = float( i );
        float a = 6.2831853 * hash11( fi * 1.31 + 0.2 );
        psi += cos( k * dot( x, vec2( cos( a ), sin( a ) ) ) + 6.2831853 * hash11( fi * 2.7 )
                    + ph * ( 1.0 + 0.3 * hash11( fi ) ) );
    }
    psi /= 4.9;
    // the scar: a standing wave along the orbit, strongest on it
    float h = max( audioHarmAdvance, 0.0 );
    int   o0 = int( mod( floor( h ), 4.0 ) ), o1 = int( mod( floor( h ) + 1.0, 4.0 ) );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    float sc = ( 0.6 + 1.6 * clamp( scarP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float d0 = orbitDist( x, o0 ), d1 = orbitDist( x, o1 );
    float env = mix( exp( -d0 * d0 * k * 0.8 ), exp( -d1 * d1 * k * 0.8 ), g );
    float scar = cos( k * mix( d0, d1, g ) + ph ) * env; // fringes running along the orbit
    float dens = pow( psi + sc * scar * 2.0, 2.0 ) * 0.5;
    float lit = 1.0 - exp( -dens );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( 0.3 + 0.4 * env + 0.03 * audioPhase );
    vec3  col = inside ? mix( tone * 1.2, photo * 1.4, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit
                       : imgLod( uv, 2.0 ) * 0.08;
    col += inside ? mix( tone, vec3( 1.0 ), 0.6 ) * env * lit * 0.4 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) )
                  : vec3( 0.0 );
    finish( col );
}
