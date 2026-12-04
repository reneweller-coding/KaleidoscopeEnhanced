#version 330 core
/*****************************************************************************\
 *                              EuclideanRhythmMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EUCLIDEAN RHYTHM MANDALA: a field of mandalas made of rhythms -- every mandala is a set of concentric rings of
 *  round beads, each ring a Euclidean rhythm (k hits spread as evenly as possible over n steps, the pattern behind
 *  the tresillo, the cinquillo and countless others), the hits lit, the rests dim.
 *
 *  The rings turn against each other, a step per beat or per bar, and the denser the music's onsets, the more hits
 *  every ring holds.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the rings turn on the beat (the beats counted on the state pass: continuous)
 *    audioOnset      -> the onsets' density (smoothed on the state pass) sets how many hits each ring holds
 *    audioKick       -> the hits flash (light)
 *
 *  Knobs: ringsP (rings per mandala), sizeP (the mandalas' size), photoP (photo share), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float ringsP; ///< Rings knob: rings per mandala, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 2 1 120
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: texel 0 counts the beats (wraps of the beat phase), texel 1 smooths the onset density.
 *
 * @return
 *   Texel 0: the beats (r), the last beat phase (g); texel 1: the smoothed onset density (r).
 **/
vec4 stateStep()
{
    int i = int( gl_FragCoord.x );
    if ( stateFrame < 0.5 )
        return i == 0 ? vec4( 0.0, audioBeatPhase, 0.0, 1.0 ) : vec4( 0.4, 0.0, 0.0, 1.0 );
    vec4 c = texelFetch( texState, ivec2( i, 0 ), 0 );
    if ( i == 0 )
        return vec4( c.r + ( audioBeatPhase < c.g - 0.5 ? 1.0 : 0.0 ), audioBeatPhase, 0.0, 1.0 );
    return vec4( mix( c.r, clamp( audioOnset * 1.5, 0.0, 1.0 ), 0.004 ), 0.0, 0.0, 1.0 ); // over a couple of seconds
}

/**  Whether step s of a Euclidean rhythm E(k, n) is a hit (Bjorklund's pattern by the floor formula).
 *
 * @param s  The step. (in)
 * @param k  The hits. (in)
 * @param n  The steps. (in)
 *
 * @return
 *   1 for a hit, 0 for a rest.
 **/
float euclidHit( float s, float k, float n )
{
    return floor( ( s + 1.0 ) * k / n ) - floor( s * k / n ) > 0.5 ? 1.0 : 0.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    vec4 b = texelFetch( texState, ivec2( 0, 0 ), 0 );
    // The count and the phase it was taken with, both from the state: while the host holds the picture at a stop
    // of the music the state steps a twentieth as often, and with the live phase the picture stood a beat
    // back from the phase's wrap to the next step (03.12.2026).
    float beats = b.r + clamp( b.g, 0.0, 1.0 );
    float dens = texelFetch( texState, ivec2( 1, 0 ), 0 ).r;
    float S = 0.55 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    // a hexagonal field of mandalas
    vec2  a = vec2( 1.0, 1.7320508 ) * S;
    vec2  h1 = mod( p, a ) - 0.5 * a, h2 = mod( p - 0.5 * a, a ) - 0.5 * a;
    vec2  loc = dot( h1, h1 ) < dot( h2, h2 ) ? h1 : h2;
    vec2  id = floor( ( p - loc ) / ( 0.5 * S ) + 0.5 );
    float hm = hash21( id );
    int   nr = int( 3.0 + 3.99 * clamp( ringsP, 0.0, 1.0 ) );
    float r = length( loc ) / S, ang = atan( loc.y, loc.x );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    for ( int j = 0; j < 7; ++j )
    {
        if ( j >= nr )
            break;
        float fj = float( j );
        float rr = 0.12 + 0.36 * ( fj + 0.5 ) / float( nr );
        float n = 5.0 + floor( 11.0 * hash11( hm * 13.0 + fj * 3.1 ) );
        float kf = clamp( n * ( 0.2 + 0.55 * dens ) * ( 0.7 + 0.6 * hash11( hm * 7.0 + fj ) ), 1.0, n - 1.0 );
        float k0 = floor( kf ), kfr = smoothstep( 0.3, 0.7, fract( kf ) );
        float dir = mod( fj + hm * 2.0, 2.0 ) < 1.0 ? 1.0 : -1.0;
        float per = 1.0 + floor( 3.0 * hash11( hm * 3.0 + fj * 5.0 ) ); // a step every one to three beats
        float turn = dir * 6.2831853 * beats / ( n * per );
        float sa = ( ang - turn ) / 6.2831853 * n;
        float st = floor( sa + 0.5 );
        float step_w = mod( st, n );
        vec2  bp = rr * vec2( cos( ( st / n ) * 6.2831853 + turn ), sin( ( st / n ) * 6.2831853 + turn ) );
        float d = length( loc / S - bp );
        float rb = min( 0.42 * 6.2831853 * rr / n, 0.075 );
        col += tone * 0.06 * exp( -pow( ( r - rr ) / 0.006, 2.0 ) ); // the ring's track, faint
        float hit = mix( euclidHit( step_w, k0, n ), euclidHit( step_w, k0 + 1.0, n ), kfr );
        float bead = smoothstep( rb, rb * 0.5, d );
        if ( bead > 0.001 )
        {
            vec3 photo = imgLod( ( p - loc ) * 0.5 + 0.5 + bp * 0.3, 1.0 );
            vec3 cb = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
            cb *= mix( 0.18, 1.3 + 0.5 * clamp( audioKick, 0.0, 1.0 ), hit );
            col = mix( col, cb, bead );
        }
    }
    finish( col * 1.2 );
}
