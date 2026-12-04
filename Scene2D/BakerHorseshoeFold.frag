#version 330 core
/*****************************************************************************\
 *                              BakerHorseshoeFold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BAKER HORSESHOE FOLD: the baker's map as Smale's horseshoe -- the photo is stretched to twice its width, pressed
 *  to half its height and the overhang folded back on top, upside down.
 *
 *  Every fold doubles the layers: after one, two strips of the picture; after five, thirty-two; after eight the
 *  photo is a fine silk of stripes. Each new fold rolls across the frame as a moving crease; after the eighth, the
 *  picture unfolds whole again.  The square is mirrored across the screen, so the stripes run on without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> every change of harmony makes one more fold (the crease rolls across while it happens)
 *    audioSwell      -> the stripes' slow drift
 *    audioPhase      -> the palette of the creases turns (integrated)
 *    audioKick       -> the crease flashes (light)
 *
 *  Knobs: angleP (the direction the folds run), scaleP (the square's size on screen), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float angleP; ///< Angle knob: the direction the folds run, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: a clock whose speed follows the swell, summed step by step (so its speed changes, never its
 * reading).
 *
 * @return
 *   The clock, 0, 0, 1.
 **/
vec4 stateStep()
{
    float prev = stateFrame < 0.5 ? 0.0 : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( prev + ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) ) / 60.0, 0.0, 0.0, 1.0 );
}

/**  The photo coordinate under n inverse baker folds (the tent version: the right half is folded back on top).
 *
 * @param q  The point in the unit square. (in)
 * @param n  The number of folds to undo. (in)
 *
 * @return
 *   The point of the plain photo it came from.
 **/
vec2 unfold( vec2 q, float n )
{
    for ( int i = 0; i < 8; ++i )
    {
        if ( float( i ) >= n )
            break;
        q = q.y < 0.5 ? vec2( 0.5 * q.x, 2.0 * q.y ) : vec2( 1.0 - 0.5 * q.x, 2.0 * ( 1.0 - q.y ) );
    }
    return q;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    float swell_clock = texelFetch( texState, ivec2( 0, 0 ), 0 ).r; // seconds, run faster as the music swells
    vec2  p = screenP();
    float ang = 1.5707963 * floor( clamp( angleP, 0.0, 0.999 ) * 2.0 ) + 0.6 * sin( 0.01 * sceneTime );
    float sc = 0.8 + 0.6 * clamp( scaleP, 0.0, 1.0 );
    vec2  r = rot2( ang ) * p * sc;
    vec2  q = 1.0 - abs( fract( r * 0.5 + 0.5 ) * 2.0 - 1.0 ); // the unit square, mirrored across the screen
    float h = max( audioHarmAdvance, 0.0 );
    float lvl = mod( floor( h ), 9.0 );
    float f = smoothstep( 0.15, 0.85, fract( h ) ); // how far the new crease has rolled
    // the crease rolls along the stretched direction; behind it the next fold is already made.  It starts and
    // ends beyond the fold's edges (fe): rolled from 0 to 1, a stripe at each edge stood half in the old fold at
    // the end of a turn and all in the new one at the start of the next -- two jumps on the catalogue bench with
    // the event piece, 04.12.2026.
    float fe = mix( -0.04, 1.04, f );
    float front = r.x * 0.5 + 0.5;
    float past = smoothstep( fe - 0.03, fe + 0.03, 1.0 - fract( front ) );
    float n_a = lvl, n_b = mod( lvl + 1.0, 9.0 );
    vec2  drift = vec2( 0.0, 0.004 * swell_clock );
    vec3  a = imgLod( unfold( q, n_a ) + drift, 0.4 ), b = imgLod( unfold( q, n_b ) + drift, 0.4 );
    vec3  col = mix( b, a, past );
    float crease = exp( -pow( ( 1.0 - fract( front ) - fe ) * 30.0, 2.0 ) ) * smoothstep( 0.0, 0.08, f )
                   * ( 1.0 - smoothstep( 0.92, 1.0, f ) );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * crease * ( 0.7 + 0.28 * clamp( audioKick, 0.0, 1.0 ) ); // (0.4 + 0.8 until
                                                                                                   // 04.12.2026)
    finish( col );
}
