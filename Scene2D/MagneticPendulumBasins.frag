#version 330 core
/*****************************************************************************\
 *                              MagneticPendulumBasins.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAGNETIC PENDULUM BASINS: a pendulum swinging over three to six magnets comes to rest above one of them -- which
 *  one depends on where it was let go, and near the boundaries the answer is fractal: basins interleaved on every
 *  scale, spiral arms of every colour wound round each other.
 *
 *  The magnets wander slowly, so the basins flow and their boundaries churn.  Each basin is its own cut of the
 *  photo, shaded by how long the swing lasted.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony brings one more magnet (three to six and round again; the new one
 *                       grows in)
 *    audioPhase      -> the magnets' slow dance (integrated)
 *    audioSwell      -> the friction (quiet music: longer swings, finer fractal)
 *    audioKick       -> the boundaries flash (light)
 *
 *  Knobs: spanP (how much of the plane the frame shows), pullP (the magnets' strength), photoP (photo share), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float spanP;  ///< Span knob: how much of the plane the frame shows, 0..1.
uniform float pullP;  ///< Pull knob: the magnets' strength, 0..1.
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = max( audioHarmAdvance, 0.0 );
    // The number of magnets climbs from 3 to 6 and comes down again, one growing in or shrinking away while the
    // harmony changes.  As 3 + mod(floor(h), 4.0) it climbed to 7 and fell back to 3 in one frame at every fourth
    // change of the harmony: four magnets gone at once, the others re-spaced, every basin redrawn (02.12.2026).
    float m = 3.0 + 3.0 * ( 1.0 - abs( mod( h, 6.0 ) / 3.0 - 1.0 ) );
    float nm = min( floor( m ), 6.0 );
    float grow = smoothstep( 0.2, 0.8, m - nm );
    int   count = int( nm ) + 1;
    vec2  mag[7];
    float str[7];
    for ( int i = 0; i < 7; ++i )
    {
        float fi = float( i );
        float a = 6.2831853 * fi / max( nm + grow, 1.0 ) + 0.05 * audioPhase + 0.3 * sin( 0.03 * sceneTime + fi );
        mag[i] = 0.55 * vec2( cos( a ), sin( a ) ) * ( 0.8 + 0.2 * sin( 0.05 * sceneTime + 2.0 * fi ) );
        str[i] = i < int( nm ) ? 1.0 : ( i == int( nm ) ? grow : 0.0 );
    }
    float span = 1.2 + 1.6 * clamp( spanP, 0.0, 1.0 );
    vec2  x = p * span, v = vec2( 0.0 );
    float pull = 0.6 + 0.8 * clamp( pullP, 0.0, 1.0 );
    float fric = 0.12 + 0.18 * clamp( audioSwell, 0.0, 1.0 );
    float dt = 0.05;
    int   best = 0;
    float steps = 0.0;
    for ( int s = 0; s < 160; ++s )
    {
        vec2 acc = -0.4 * x - fric * v;
        for ( int i = 0; i < 7; ++i )
        {
            if ( i >= count )
                break;
            vec2  d = mag[i] - x;
            float r2 = dot( d, d ) + 0.04;
            acc += pull * str[i] * d / ( r2 * sqrt( r2 ) );
        }
        v += dt * acc;
        x += dt * v;
        steps += 1.0;
        if ( dot( v, v ) < 0.0004 && s > 20 )
            break;
    }
    float bd = 1e9;
    for ( int i = 0; i < 7; ++i )
    {
        if ( i >= count )
            break;
        float d = length( x - mag[i] );
        if ( d < bd && str[i] > 0.5 )
        {
            bd = d;
            best = i;
        }
    }
    float fb = float( best );
    vec2  uv = rot2( 1.1 * fb ) * p * ( 0.32 + 0.3 * fract( fb * 0.618 ) ) + 0.5 + vec2( 0.31, 0.57 ) * fb;
    vec3  photo = richOf( uv, 0.5 );
    vec3  tone = imgPalette( fb / 7.0 + 0.03 * audioPhase );
    float lasted = steps / 160.0;
    // each basin its own brightness as well as its own cut and tone, so neighbours always part
    float lvl = 0.45 + 0.55 * fract( fb * 0.618 + 0.2 );
    vec3  tn = tone / max( max( tone.r, tone.g ), max( tone.b, 0.05 ) ); // the tone at full brightness
    vec3  col = mix( tn * 0.9, photo * 1.7, 0.65 + 0.3 * clamp( photoP, 0.0, 1.0 ) ) * ( 1.3 * lvl - 0.3 )
                * ( 1.1 - 0.3 * lasted );
    float edge = abs( dFdx( fb ) ) + abs( dFdy( fb ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * min( edge, 1.0 ) * 0.25 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
