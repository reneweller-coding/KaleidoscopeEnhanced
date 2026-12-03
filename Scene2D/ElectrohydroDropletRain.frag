#version 330 core
/*****************************************************************************\
 *                              ElectrohydroDropletRain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ELECTROHYDRO DROPLET RAIN: drops falling through an electric field -- the field stretches every drop along
 *  itself into a spindle, drops that come near draw each other in and fuse, and a drop stretched too far pinches in
 *  the middle and parts into two.
 *
 *  A slow rain of round drops fills the frame, each a lens on the photo; as the field swells the drops lengthen,
 *  necks form and break, and the rain becomes a falling lace.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the field: drops lengthen, pinch and split
 *    audioAdvance    -> the rain falls (integrated: the music's drive)
 *    audioKick       -> the drops' rims flash (light)
 *
 *  Knobs: densityP (how many drops), sizeP (the drops' size), photoP (photo share), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float sizeP;    ///< Size knob, 0..1.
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
    float E = 0.2 + 1.3 * clamp( audioSwell, 0.0, 1.0 );
    float col_w = 0.09 - 0.04 * clamp( densityP, 0.0, 1.0 );
    float r_base = ( 0.018 + 0.012 * clamp( sizeP, 0.0, 1.0 ) );
    float fall = 0.08 * sceneTime + 0.25 * audioAdvance;
    float F = 0.0;
    vec2  grad_f = vec2( 0.0 );
    float nearest_w = 0.0;
    vec2  nearest_c = vec2( 0.0 );
    float col_idx = floor( p.x / col_w );
    for ( int ci = -1; ci <= 1; ++ci )
    {
        float cx = col_idx + float( ci );
        for ( int k = 0; k < 3; ++k )
        {
            float hk = hash21( vec2( cx, float( k ) * 3.1 ) );
            float r = r_base * ( 0.7 + 0.6 * hk );
            float speed = 0.6 + 0.8 * r / r_base * 0.5;
            float y = 0.75 - mod( fall * speed + hk * 1.7 + float( k ) * 0.57, 1.5 ); // falls through, wraps above the
                                                                                      // frame
            float x = ( cx + 0.3 + 0.4 * hash21( vec2( cx, float( k ) + 9.0 ) ) ) * col_w
                      + 0.01 * sin( 3.0 * y + 6.0 * hk );
            // stretched along the field (vertical); a long drop is two lobes drifting apart
            float st = 1.0 + 0.9 * E * r / r_base;
            float sep = max( st - 1.6, 0.0 ) * r * 1.2;
            for ( int lobe = 0; lobe < 2; ++lobe )
            {
                vec2  c = vec2( x, y + ( lobe == 0 ? sep : -sep ) );
                vec2  d = ( p - c ) * vec2( 1.0, 1.0 / min( st, 1.8 ) );
                float dd = dot( d, d ) + 1e-6;
                float w = r * r * 0.55 / dd;
                F += w;
                grad_f += -2.0 * w / dd * d * vec2( 1.0, 1.0 / min( st, 1.8 ) );
                if ( w > nearest_w )
                {
                    nearest_w = w;
                    nearest_c = c;
                }
            }
        }
    }
    vec3  tone = imgPalette( 0.55 + 0.03 * audioPhase );
    vec3  bg = imgLod( p * 0.5 + 0.5, 2.5 ) * 0.35;
    float inside = smoothstep( 0.9, 1.1, F );
    vec2  nrm2 = -grad_f / max( length( grad_f ), 1e-4 );
    float edge = clamp( 1.0 / max( F, 1e-3 ), 0.0, 1.0 ); // 1 at the rim, smaller toward the middle
    vec2  lens = nrm2 * ( 1.0 - edge ) * 0.04 + ( p - nearest_c ) * 0.8;
    vec3  photo = imgLod( nearest_c * 0.5 + 0.5 + lens, 0.4 );
    vec3 drop = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.7 + 0.5 * ( 1.0 - edge ) );
    float rim = smoothstep( 0.75, 1.0, edge ) * inside;
    drop += mix( tone, vec3( 1.0 ), 0.6 ) * rim * ( 0.3 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    drop += pow( max( dot( nrm2, normalize( vec2( -0.6, 0.8 ) ) ), 0.0 ), 8.0 ) * ( 1.0 - edge ) * 0.35;
    vec3 col = mix( bg, drop, inside );
    finish( col );
}
