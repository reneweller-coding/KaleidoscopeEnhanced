#version 330 core
/*****************************************************************************\
 *                              SunflowerPhotoField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUNFLOWER PHOTO FIELD: a sunflower field: seeds laid out at the golden angle, each wearing the photo's colour at
 *  its place and sized by the photo's brightness there, so the photo appears as a head of seeds of different sizes;
 *  the field turns slowly and zooms in without end, the seeds sliding outward as the angle between them quivers by
 *  a hair around the golden value.
 *
 *  The zoom follows the drive of the music, the quiver the chords.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom (integrated)
 *    audioHarmAdvance -> the angle quivers around the golden value
 *    audioPhase      -> the field turns (integrated)
 *
 *  Knobs: seedP (the size of the seeds), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float seedP; ///< Seed knob: the size of the seeds, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float c = 0.022 * exp( 0.5 * sin( 0.01 * audioAdvance + 0.005 * sceneTime ) );
    float ga = 2.3999632 + 0.004 * sin( 0.45 * audioHarmAdvance );
    float rot = 0.04 * audioPhase + 0.005 * sceneTime;
    vec2  q = rot2( -rot ) * p;
    float r = length( q );
    float k0 = r * r / ( c * c );
    float best = 1e9;
    vec2  bp = vec2( 0.0 );
    for ( int i = -36; i <= 36; ++i )
    {
        float k = floor( k0 ) + float( i );
        if ( k < 0.0 )
            continue;
        float rr = c * sqrt( k );
        float th = k * ga;
        vec2  sp = rr * vec2( cos( th ), sin( th ) );
        float d = length( q - sp );
        if ( d < best )
        {
            best = d;
            bp = sp;
        }
    }
    vec3  col0 = richOf( rot2( rot ) * bp * 0.8 + 0.5, 3.8 );
    float rad = 0.78 * c * ( 0.3 + 0.7 * luma( col0 ) ) * ( 0.7 + 0.5 * clamp( seedP, 0.0, 1.0 ) ) * 1.6;
    float seed = smoothstep( rad, rad * 0.8, best );
    vec3  bg = richOf( p * 0.8 + 0.5, 4.5 ) * 0.2;
    float shade = 0.7 + 0.5 * smoothstep( rad, 0.0, best );
    finish( mix( bg, col0 * shade * 0.7, seed ) );
}
