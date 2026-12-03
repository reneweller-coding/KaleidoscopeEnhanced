#version 330 core
/*****************************************************************************\
 *                              ArnoldTonguesField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ARNOLD TONGUES FIELD: the circle map theta -> theta + Omega - K / (2 pi) sin(2 pi theta) over the plane of its
 *  two parameters -- the mode-locking tongues: wedges of rational winding numbers (1/2, 1/3, 2/5 ...) rising from
 *  the axis, widening, overlapping into chaos above K = 1.
 *
 *  The window wanders slowly through the tongues, so the wedges sweep past like the teeth of a vast comb; each
 *  winding number reads its own tile of the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how high into the coupling the window reaches (loud: into the chaos above K = 1)
 *    audioAdvance    -> the window wanders along Omega (integrated)
 *    audioKick       -> the tongues' edges flash (light)
 *
 *  Knobs: widthP (how wide a range of Omega the frame shows), itersP (iterations: sharper tongues), photoP (photo
 *  share), hueP.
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

uniform float widthP; ///< Width knob, 0..1.
uniform float itersP; ///< Iters knob: iterations: sharper tongues, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  q = vec2( p.x, abs( p.y ) ); // mirrored about the middle: tongues from both edges
    float width = 0.25 + 0.3 * clamp( widthP, 0.0, 1.0 );
    float om0 = 0.08 + 0.35 * ( 0.5 + 0.5 * sin( 0.02 * sceneTime + 0.004 * audioAdvance ) ); // away from the big 0/1
                                                                                              // tongue
    float omega = om0 + q.x / 1.7777778 * width;
    float kmax = 0.75 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float K = ( 0.5 - q.y ) * 2.0 * kmax;
    int   n = 60 + int( 80.0 * clamp( itersP, 0.0, 1.0 ) );
    float th = 0.0, tot = 0.0;
    for ( int i = 0; i < 140; ++i )
    {
        if ( i >= n )
            break;
        float d = omega - K / 6.2831853 * sin( 6.2831853 * th );
        th += d;
        tot += d;
    }
    float wnum = tot / float( n ); // the winding number
    // the nearest simple fraction (denominator up to 8): a tongue, or the quasi-periodic gaps between them
    float best_err = 1.0, best_q = 9.0, best_p = 0.0;
    for ( int qd = 1; qd <= 8; ++qd )
    {
        float fq = float( qd );
        float pn = floor( wnum * fq + 0.5 );
        float err = abs( wnum - pn / fq );
        if ( err < best_err - 1e-4 )
        {
            best_err = err;
            best_q = fq;
            best_p = pn;
        }
    }
    float locked = 1.0 - smoothstep( 0.0005, 0.004, best_err );
    vec2  tile = vec2( mod( best_p, best_q ), best_q );
    vec2  uv = p * 0.5 + 0.5 + tile * vec2( 0.13, 0.21 );
    vec3  photo = imgLod( uv, 0.6 );
    vec3  tone = imgPalette( best_p / best_q + 0.03 * audioPhase );
    vec3 col = mix( imgLod( p * 0.7 + 0.5, 2.5 ) * 0.25 + tone * 0.15 * fract( wnum * 7.0 ),
                    mix( tone * 1.2, photo, 0.3 + 0.6 * clamp( photoP, 0.0, 1.0 ) ) * ( 1.2 - 0.08 * best_q ), locked );
    float edge = abs( dFdx( locked ) ) + abs( dFdy( locked ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * min( edge * 2.0, 1.0 ) * ( 0.25 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
