#version 330 core
/*****************************************************************************\
 *                              PixelSortCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIXEL SORT CASCADE: pixel sorting -- along every line of the picture, each run of pixels whose brightness lies
 *  between two thresholds is sorted from dark to light, so the photo pours out into streams of graded colour
 *  between the parts left standing.
 *
 *  Neighbouring bands of lines sort opposite ways, mirror-wise; the lines' direction turns slowly and the photo
 *  drifts along them, so the streams keep flowing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioLevel      -> the lower threshold (louder: more of the picture melts into streams)
 *    audioRolloff    -> the upper threshold
 *    audioPhase      -> the lines' direction turns (integrated)
 *    audioAdvance    -> the photo drifts along the lines (integrated)
 *
 *  Knobs: spanP (how far a run may reach), bandP (the mirror bands' width), photoP (photo share), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

uniform float spanP;  ///< Span knob: how far a run may reach, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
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
    float th = 0.35 * sin( 0.013 * sceneTime ) + 0.004 * audioPhase;
    mat2  R = rot2( th );
    vec2  q = R * p; // q.x along the lines, q.y across
    float band_w = 0.04 + 0.12 * clamp( bandP, 0.0, 1.0 );
    float band = floor( q.y / band_w );
    float dir = mod( band, 2.0 ) < 0.5 ? 1.0 : -1.0; // neighbouring bands sort opposite ways
    vec2  drift = vec2( 0.02 * sceneTime + 0.03 * audioAdvance, 0.0 ) * dir;
    float lo = 0.04 + 0.18 * ( 1.0 - clamp( audioLevel, 0.0, 1.0 ) );
    float hi = 0.72 + 0.26 * clamp( audioRolloff, 0.0, 1.0 );
    float step_l = 0.006;
    int   reach = int( 16.0 + 32.0 * clamp( spanP, 0.0, 1.0 ) );
    mat2  ri = rot2( -th );
    // the run: how far the band of brightness reaches back and forth along the line
    float s_back = 0.0, s_fwd = 0.0;
    float l0 = luma( imgLod( 0.5 + 0.5 * ( ri * ( q + drift ) ), 1.0 ) );
    bool  in_run = l0 > lo && l0 < hi;
    vec3  col = imgLod( 0.5 + 0.5 * ( ri * ( q + drift ) ), 0.0 );
    if ( in_run )
    {
        for ( int i = 1; i < 48; ++i )
        {
            if ( i > reach )
                break;
            float l = luma( imgLod( 0.5 + 0.5 * ( ri * ( q + drift - vec2( step_l * float( i ), 0.0 ) ) ), 1.0 ) );
            if ( l <= lo || l >= hi )
                break;
            s_back = step_l * float( i );
        }
        for ( int i = 1; i < 48; ++i )
        {
            if ( i > reach )
                break;
            float l = luma( imgLod( 0.5 + 0.5 * ( ri * ( q + drift + vec2( step_l * float( i ), 0.0 ) ) ), 1.0 ) );
            if ( l <= lo || l >= hi )
                break;
            s_fwd = step_l * float( i );
        }
        float len = s_back + s_fwd;
        if ( len > 2.0 * step_l )
        {
            // sample the run, sort the samples by brightness, read the sorted run where this pixel stands
            vec3  cs[12];
            float ls[12];
            for ( int k = 0; k < 12; ++k )
            {
                float s = -s_back + len * ( float( k ) + 0.5 ) / 12.0;
                cs[k] = imgLod( 0.5 + 0.5 * ( ri * ( q + drift + vec2( s, 0.0 ) ) ), 0.5 );
                ls[k] = luma( cs[k] );
            }
            for ( int a = 1; a < 12; ++a )
            {
                for ( int b = a; b > 0; --b )
                {
                    if ( ls[b - 1] <= ls[b] )
                        break;
                    float tl = ls[b];
                    ls[b] = ls[b - 1];
                    ls[b - 1] = tl;
                    vec3 tc = cs[b];
                    cs[b] = cs[b - 1];
                    cs[b - 1] = tc;
                }
            }
            float t = s_back / len;
            if ( dir < 0.0 )
                t = 1.0 - t;
            float fi = clamp( t * 11.0, 0.0, 11.0 );
            int   i0 = int( floor( fi ) );
            int   i1 = min( i0 + 1, 11 );
            col = mix( cs[i0], cs[i1], fract( fi ) );
        }
    }
    vec3 tone = imgPalette( 0.3 + 0.03 * audioPhase );
    col = mix( col * tone * 1.7, col, 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
