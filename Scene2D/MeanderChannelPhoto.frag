#version 330 core
/*****************************************************************************\
 *                              MeanderChannelPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MEANDER CHANNEL PHOTO: the photo flowing through a meandering channel: its coordinates (along, across) lay the
 *  picture in loops, and in the middle it runs faster than at the bank.
 *
 *  The photo is the dye in the flow: every pixel gathers the photo along its own streamline (a line-integral
 *  convolution, the smear's length breathing with the swell), so the flow is seen as silk, flags and marbling of
 *  the photo's own colours over the whole picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the smear's length: the photo runs out into the flow as the music swells
 *    audioAdvance    -> the meander wave travels and the flow runs (integrated); audioSwell sets the bend's depth
 *
 *  Knobs: lengthP (the base smear length), scaleP (the flow's scale), hueP.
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

uniform float lengthP; ///< Length knob: the base smear length, 0..1.
uniform float scaleP;  ///< Scale knob.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The flow: the photo flowing through a meandering channel
 *
 * @param p   The place (screen units, y -0.5..0.5). (in)
 * @param t   The flow clock. (in)
 * @param ch  The channel (unused: all colours follow the same flow). (in)
 *
 * @return
 *   The velocity.
 **/
vec2 licVel( vec2 p, float t, int ch )
{
    vec2 q = p * ( 1.8 + 3.0 * clamp( scaleP, 0.0, 1.0 ) );
    return vec2( 1.0, 0.0 );
}

// ---- the photo smeared along a flow ----
/**  The photo gathered along the streamline through a place (a line-integral convolution): fourteen dithered steps,
 * seven each way, a tapering kernel, the photo read at a coarser level the farther the step.
 *
 * @param p    The place. (in)
 * @param t    The flow clock. (in)
 * @param len  The length of the smear, in screen units. (in)
 * @param ch   The channel, passed on to licVel(). (in)
 *
 * @return
 *   The colour.
 **/
vec3 licSmear( vec2 p, float t, float len, int ch )
{
    float h = len / 7.0;
    vec3  sum = imgLod( p * 0.8 + 0.5, 0.4 );
    float ws = 1.0;
    for ( int sg = 0; sg < 2; ++sg )
    {
        vec2 x = p;
        for ( int i = 1; i <= 7; ++i )
        {
            vec2  v = licVel( x, t, ch );
            float jit = 1.0 + 0.7 * ( hash21( gl_FragCoord.xy + vec2( 17.0 * float( i ), 71.0 * float( sg ) ) ) - 0.5 );
            // the direction keeps its own heading down to a standstill: normalize(v + 1e-4) tipped the smear to 45
            // degrees whenever a whole flow stood still for a moment (WomersleyPulseSheet once a bar, a blurred frame;
            // the jump screening of 02.12.2026)
            x += ( sg == 0 ? 1.0 : -1.0 ) * ( v / max( length( v ), 1e-6 ) ) * h * jit
                 * ( 0.4 + 0.6 * min( length( v ), 1.5 ) );
            float fi = float( i ) / 7.0;
            float w = 1.0 - 0.85 * fi;
            sum += w * imgLod( x * 0.8 + 0.5, 0.5 + 1.5 * fi );
            ws += w;
        }
    }
    return sum / ws;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.3 + 3.0 * audioAdvance;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float len = ( 0.1 + 0.32 * clamp( lengthP, 0.0, 1.0 ) ) * ( 0.5 + 0.9 * sw );
    float bend = 0.12 + 0.12 * sw;
    float yc = bend * sin( 2.6 * p.x - 0.15 * t );
    float n = p.y - yc;
    float u = max( 1.0 - ( n / 0.4 ) * ( n / 0.4 ), 0.0 );
    // The flow carries the photo in two layers that start over in turn, half a period apart, and cross-fade:
    // each runs for six units of the clock at most.  (Carried by the whole clock, the middle had run hundreds of
    // units further than the bank after some minutes: the photo was drawn into streaks, and the meander's travel
    // and the swell's bend moved a place across them by the clock times the change -- a new picture within a
    // frame, worse the longer the scene ran; 03.12.2026.)
    float v = 0.1 * u; // what the middle runs ahead of the bank
    float ph1 = fract( t / 6.0 ), ph2 = fract( t / 6.0 + 0.5 );
    vec3  c1 = licSmear( vec2( p.x - v * 6.0 * ph1 - 0.01 * t, n * 1.2 ), t, len, 0 );
    vec3  c2 = licSmear( vec2( p.x - v * 6.0 * ph2 - 0.01 * t + 0.37, n * 1.2 ), t, len, 0 );
    vec3  col_s = mix( c1, c2, smoothstep( 0.0, 1.0, abs( 2.0 * ph1 - 1.0 ) ) ); // 1 where layer 1 starts over
    finish( col_s * 1.05 );
}
