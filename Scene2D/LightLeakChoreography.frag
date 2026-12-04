#version 330 core
/*****************************************************************************\
 *                              LightLeakChoreography.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT LEAK CHOREOGRAPHY: light leaking into a camera -- soft coloured flares, halos and streaks drifting over
 *  the photo, choreographed: over a phrase they gather in from the edges, sweep across in arcs, bloom where they
 *  meet, and fade out at the phrase's end to begin again from other edges.
 *
 *  The photo stays, the light dances over it, tinted from the photo's own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the choreography's progress (continuous over a phrase)
 *    audioSwell      -> the leaks' strength
 *    audioKick       -> the blooms flash (light)
 *
 *  Knobs: leaksP (how many leaks), sizeP (their size), streakP (how much they streak), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float leaksP;  ///< Leaks knob: how many leaks, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float streakP; ///< Streak knob: how much they streak, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float prog = audioPhrasePos;
    // The set of leaks changes every sixteen seconds -- cross-faded over the last two of them.  (Switched by floor(),
    // every leak that stood in the frame leapt to another path and tint in one frame: 17 times the neighbourhood on
    // the catalogue bench with the event piece, 04.12.2026.)
    float phr_t = sceneTime / 16.0;
    float phr_w = smoothstep( 0.875, 1.0, fract( phr_t ) );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.4 );
    int   n = 3 + int( 5.0 * clamp( leaksP, 0.0, 1.0 ) );
    float sz = 0.22 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    vec3  light = vec3( 0.0 );
    for ( int sset = 0; sset < 2; ++sset )
    {
        float w_set = sset == 0 ? 1.0 - phr_w : phr_w;
        if ( w_set <= 0.0 )
            continue;
        float phr = float( int( floor( phr_t ) ) + sset );
        for ( int i = 0; i < 8; ++i )
        {
            if ( i >= n )
                break;
            float fi = float( i );
            // each leak enters from an edge, sweeps an arc through the frame and leaves
            float a0 = 6.2831853 * hash11( fi * 3.1 + phr * 0.7 );
            vec2  from = 1.3 * vec2( cos( a0 ), 0.6 * sin( a0 ) );
            vec2  to = -from.yx * vec2( 1.0, -1.0 ) * 0.8;
            float s = smoothstep( 0.0, 1.0, clamp( ( prog - 0.1 * fi / float( n ) ) * 1.2, 0.0, 1.0 ) );
            vec2  mid = 0.5 * ( from + to )
                        + 0.4 * vec2( -( to - from ).y, ( to - from ).x ) * ( hash11( fi * 5.7 ) - 0.5 );
            vec2  c = mix( mix( from, mid, s ), mix( mid, to, s ), s );
            vec2  vel = normalize( mix( mid - from, to - mid, s ) + 1e-4 );
            vec2  d = p - c;
            // a soft blob stretched along its path (the streak)
            float st = 1.0 + 3.0 * clamp( streakP, 0.0, 1.0 );
            vec2  dl = vec2( dot( d, vel ) / st, dot( d, vec2( -vel.y, vel.x ) ) );
            float b = exp( -dot( dl, dl ) / ( sz * sz ) );
            float fade = sin( 3.14159265 * s );
            vec3  tint = imgPalette( hash11( fi * 2.3 + phr ) + 0.03 * audioPhase );
            tint /= max( max( tint.r, tint.g ), max( tint.b, 0.05 ) );
            light += tint * b * fade * w_set;
        }
    }
    float str = 0.9 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    // screen blend: the light brightens the photo without washing it out
    vec3 l = light * str * ( 0.9 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
    vec3 col = 1.0 - ( 1.0 - photo * 0.85 ) * ( 1.0 - clamp( l, 0.0, 1.0 ) * 0.95 );
    finish( col );
}
