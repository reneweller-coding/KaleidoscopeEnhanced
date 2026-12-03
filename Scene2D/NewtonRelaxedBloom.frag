#version 330 core
/*****************************************************************************\
 *                              NewtonRelaxedBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEWTON RELAXED BLOOM: Newton's method for a polynomial whose roots wander, but relaxed -- each step goes only
 *  part of the way (or too far): instead of the knife-sharp basins of the plain method, the basins swell into soft,
 *  petal-like blooms with lace at their seams, and where the relaxation overshoots, new rings of petals open.
 *
 *  Each root's basin is its own cut of the photo, shaded by how fast it converged.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma     -> the roots' positions: the strongest pitch classes pull roots toward their angles (smoothed)
 *    audioSwell      -> the relaxation (loud: overshoot, more petals)
 *    audioPhase      -> the roots turn as a whole (integrated)
 *    audioKick       -> the seams flash (light)
 *
 *  Knobs: rootsP (how many roots: 3 to 6), relaxP (the base relaxation), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).

uniform float rootsP; ///< Roots knob: how many roots: 3 to 6, 0..1.
uniform float relaxP; ///< Relax knob: the base relaxation, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   a / b.
 **/
vec2 cdivN( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-8 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    int  n = 3 + int( 3.99 * clamp( rootsP, 0.0, 1.0 ) );
    vec2 root[6];
    for ( int k = 0; k < 6; ++k )
    {
        float fk = float( k );
        // the root's angle, nudged by the pitch class it sits on
        float pc = mod( fk * 12.0 / float( n ), 12.0 );
        float pull = clamp( audioChroma[int( pc )], 0.0, 1.0 );
        float a = 6.2831853 * fk / float( n ) + 0.04 * audioPhase + 0.3 * sin( 0.03 * sceneTime + fk );
        root[k] = ( 0.55 + 0.25 * pull + 0.1 * sin( 0.05 * sceneTime + 2.0 * fk ) ) * vec2( cos( a ), sin( a ) );
    }
    float relax = 0.75 + 0.6 * clamp( relaxP, 0.0, 1.0 ) + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    vec2  z = p * 1.5;
    float it = 0.0;
    for ( int i = 0; i < 40; ++i )
    {
        // p'(z) / p(z) = sum 1 / (z - r_k): the Newton step is z -= relax / sum
        vec2 s = vec2( 0.0 );
        for ( int k = 0; k < 6; ++k )
        {
            if ( k >= n )
                break;
            s += cdivN( vec2( 1.0, 0.0 ), z - root[k] );
        }
        vec2 step_z = cdivN( vec2( relax, 0.0 ), s );
        z -= step_z;
        it += exp( -dot( step_z, step_z ) * 400.0 );
        if ( dot( step_z, step_z ) < 1e-8 )
            break;
    }
    int   best = 0;
    float bd = 1e9;
    for ( int k = 0; k < 6; ++k )
    {
        if ( k >= n )
            break;
        float d = length( z - root[k] );
        if ( d < bd )
        {
            bd = d;
            best = k;
        }
    }
    float fb = float( best );
    float speed = clamp( it / 40.0, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.29, 0.53 ) * fb;
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( fb / float( n ) + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo, 0.35 + 0.55 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.35 + 0.9 * speed );
    float seam = abs( dFdx( fb ) ) + abs( dFdy( fb ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * min( seam, 1.0 ) * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
