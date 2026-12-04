#version 330 core
/*****************************************************************************\
 *                              SilkSpinningLoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SILK SPINNING LOOM: hundreds of silk threads weaving themselves into an endless cloth -- the warp running up the
 *  frame, the weft shooting across it row after row, every crossing over or under by the weave's pattern (plain,
 *  twill, satin), the threads swelling and shading where they bend over each other.
 *
 *  New rows of weft come in as the music goes on and the cloth rolls on; the threads gently undulate, and the photo
 *  dyes them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the cloth rolls on (integrated, about a row a second)
 *    audioSectionId  -> each section changes the weave (plain, twill, satin; crossfaded over four seconds)
 *    audioKick       -> the threads' sheen flashes (light)
 *
 *  Knobs: threadsP (threads across), sheenP (the silk's sheen), photoP (photo share), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float threadsP; ///< Threads knob: threads across, 0..1.
uniform float sheenP;   ///< Sheen knob: the silk's sheen, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 120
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


/**  The state pass: counts the beats (wraps of the beat phase).
 *
 * @return
 *   The beats (r), the last beat phase (g), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, audioBeatPhase, 0.0, 1.0 );
    vec4 c = texelFetch( texState, ivec2( 0, 0 ), 0 );
    return vec4( c.r + ( audioBeatPhase < c.g - 0.5 ? 1.0 : 0.0 ), audioBeatPhase, 0.0, 1.0 );
}

/**  Whether the warp lies over the weft at a crossing, for a weave.
 *
 * @param i     The warp thread. (in)
 * @param j     The weft row. (in)
 * @param kind  0 plain, 1 twill, 2 satin. (in)
 *
 * @return
 *   1 when the warp is on top.
 **/
float warpOver( float i, float j, int kind )
{
    if ( kind == 0 )
        return mod( i + j, 2.0 );
    if ( kind == 1 )
        return step( 1.5, mod( i + j, 4.0 ) );
    return step( mod( i * 2.0 + j, 5.0 ), 0.5 );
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
    // The cloth rolls on the music's advance, about a row a second.  Until 03.12.2026 it rolled a row a beat -- the
    // beats counted on the state pass plus smoothstep( 0, 0.6, audioBeatPhase ): the whole frame moved on the beat's
    // clock (V7d), and where the counted beat and the phase's wrap fell into different frames it stood a row back for
    // a frame -- 31 jumps in 22 s on the calm bench over Ambient, at a place in the music where the tempo turns.
    float beats = 0.5 * sceneTime + 2.5 * audioAdvance;
    float n = floor( 40.0 + 50.0 * clamp( threadsP, 0.0, 1.0 ) );
    float w = 1.0 / n;
    vec2  q = p + vec2( 0.0, beats * w ); // the cloth rolls on
    q += vec2( 0.004 * sin( 6.0 * q.y + 0.7 * sceneTime ), 0.003 * sin( 5.0 * q.x - 0.5 * sceneTime ) ); // undulating
    vec2  g = q / w;
    vec2  cell = floor( g ), f = fract( g ) - 0.5;
    float k = max( audioSectionId, 0.0 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    float over_now = warpOver( cell.x, cell.y, int( mod( k, 3.0 ) ) );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float over_before = warpOver( cell.x, cell.y, int( mod( max( audioSectionPrev, 0.0 ), 3.0 ) ) );
    float over = mix( over_before, over_now, m );
    // the threads' profiles: round across, swelling at the top of each bend
    float warp_h = ( 1.0 - 4.0 * f.x * f.x ) * ( 0.6 + 0.4 * over ) * smoothstep( 0.5, 0.42, abs( f.x ) );
    float weft_h = ( 1.0 - 4.0 * f.y * f.y ) * ( 0.6 + 0.4 * ( 1.0 - over ) ) * smoothstep( 0.5, 0.42, abs( f.y ) );
    bool  warp_top = warp_h * ( 0.5 + over ) > weft_h * ( 1.5 - over );
    float hgt = warp_top ? warp_h : weft_h;
    vec2  nrm = warp_top ? vec2( -8.0 * f.x, 0.0 ) : vec2( 0.0, -8.0 * f.y );
    vec3  nn = normalize( vec3( nrm * 0.25, 1.0 ) );
    float diff = 0.35 + 0.65 * max( dot( nn, normalize( vec3( 0.4, 0.5, 0.75 ) ) ), 0.0 );
    float sheen = pow( max( dot( reflect( vec3( 0.0, 0.0, -1.0 ), nn ), normalize( vec3( 0.4, 0.5, 0.75 ) ) ), 0.0 ),
                       24.0 )
                  * ( 0.2 + 0.8 * clamp( sheenP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    float id = warp_top ? cell.x : cell.y + 1000.0;
    vec3  photo = imgLod( warp_top ? vec2( cell.x * w * 0.5 + 0.5, p.y * 0.5 + 0.5 )
                                   : vec2( p.x * 0.5 + 0.5, cell.y * w * 0.3 + 0.5 ),
                          1.0 );
    vec3  tone = imgPalette( hash11( id * 0.37 ) * 0.3 + ( warp_top ? 0.0 : 0.5 ) + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * diff
                    * ( 0.35 + 0.65 * clamp( hgt, 0.0, 1.0 ) )
                + sheen * 0.5;
    finish( col );
}
