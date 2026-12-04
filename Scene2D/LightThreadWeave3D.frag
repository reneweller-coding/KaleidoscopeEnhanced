#version 330 core
/*****************************************************************************\
 *                              LightThreadWeave3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT THREAD WEAVE 3D: three sets of glowing threads along the three axes, woven into one another in space: each
 *  thread waves over and under its neighbours, the waves of adjacent threads in opposite phase, so the sets
 *  interlock like cloth in three directions; the eye flies through the weave.
 *
 *  Each set is shifted half a mesh against the others, so threads never cross.  One colour family from the photo,
 *  each set its own shade.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the waves run along the threads (integrated): the weave ripples; and the flight
 *    audioSectionId/Age -> every new section changes the weave's density (a second, finer weave fades in or out
 *                          over six seconds)
 *    audioSwell         -> the waves' depth
 *    audioOnset         -> the threads' crossings flash (light)
 *
 *  Knobs: meshP (the mesh's size), threadP (the threads' thickness), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.

uniform float meshP;   ///< Mesh knob: the mesh's size, 0..1.
uniform float threadP; ///< Thread knob: the threads' thickness, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

/**  One set of threads along s, at a square grid across (w), waving across by amp with the phase ph.
 *
 * @param s    The coordinate along the threads. (in)
 * @param w    The coordinates across. (in)
 * @param M    The mesh. (in)
 * @param amp  The waves' depth. (in)
 * @param ph   The waves' phase. (in)
 *
 * @return
 *   The distance to the nearest thread.
 **/
float threadSet( float s, vec2 w, float M, float amp, float ph )
{
    vec2  id = floor( w / M + 0.5 );
    vec2  q = w - id * M;
    float par = mod( id.x + id.y, 2.0 ) * 2.0 - 1.0; // neighbours wave in opposite phase
    float a = 3.14159265 * s / M + ph;
    float off = par * amp * sin( a );
    float slope = par * amp * 3.14159265 / M * cos( a );
    vec2  d = vec2( q.x - off, q.y - 0.5 * off );
    return length( d ) / sqrt( 1.0 + slope * slope );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float M = 1.4 + 0.8 * clamp( meshP, 0.0, 1.0 );
    float th = 0.02 + 0.02 * clamp( threadP, 0.0, 1.0 );
    float amp = M * ( 0.12 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) );
    float ph = 0.8 * audioAdvance + 0.05 * sceneTime;
    float fine = mix( mod( max( audioSectionPrev, 0.0 ), 2.0 ), mod( max( audioSectionId, 0.0 ), 2.0 ),
                      smoothstep( 0.0, 6.0, audioSectionAge ) );
    float flash = clamp( audioOnset, 0.0, 1.0 );
    float fly = 0.3 * sceneTime + 1.3 * audioAdvance;
    vec3  ro = vec3( 0.25 * M + 0.2 * sin( 0.04 * fly ), 0.25 * M + 0.2 * cos( 0.035 * fly ), fly );
    vec3  rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.35 * sin( 0.021 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.25 * sin( 0.017 * sceneTime + 1.0 ) ) * rd.yz;
    rd.xy = rot2( 0.012 * sceneTime ) * rd.xy;
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 110; ++i )
    {
        vec3  x = ro + rd * t;
        float h = 0.5 * M;
        float dx = threadSet( x.x, x.yz, M, amp, ph ) - th;
        float dy = threadSet( x.y, x.zx + h, M, amp, ph + 2.1 ) - th;
        float dz = threadSet( x.z, x.xy + vec2( 0.0, h ), M, amp, ph + 4.2 ) - th;
        float gx = 1.0 / ( 1.0 + pow( max( dx, 0.0 ) * 30.0, 2.0 ) );
        float gy = 1.0 / ( 1.0 + pow( max( dy, 0.0 ) * 30.0, 2.0 ) );
        float gz = 1.0 / ( 1.0 + pow( max( dz, 0.0 ) * 30.0, 2.0 ) );
        // the finer weave: the same at half the mesh, its light cross-faded in by the section
        float M2 = 0.5 * M;
        float ex = threadSet( x.x + 0.3, x.yz + 0.25 * M, M2, 0.5 * amp, ph ) - 0.7 * th;
        float ey = threadSet( x.y + 0.3, x.zx + 0.25 * M + 0.5 * M2, M2, 0.5 * amp, ph + 2.1 ) - 0.7 * th;
        float ez = threadSet( x.z + 0.3, x.xy + vec2( 0.25 * M, 0.25 * M + 0.5 * M2 ), M2, 0.5 * amp, ph + 4.2 )
                   - 0.7 * th;
        float gf = fine
                   * ( 1.0 / ( 1.0 + pow( max( ex, 0.0 ) * 40.0, 2.0 ) )
                       + 1.0 / ( 1.0 + pow( max( ey, 0.0 ) * 40.0, 2.0 ) )
                       + 1.0 / ( 1.0 + pow( max( ez, 0.0 ) * 40.0, 2.0 ) ) );
        float cross_ = gx * gy + gy * gz + gz * gx; // where the sets come close
        float fade = exp( -0.1 * t ) * smoothstep( 0.05, 0.5, t );
        col += ( famLight( fh, 0.2, 0.1 ) * gx + famLight( fh, 0.5, 0.1 ) * gy + famLight( fh, 0.8, 0.1 ) * gz
                 // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
                 + famLight( fh, 0.5, 0.2 ) * gf * 0.6 + famLight( fh, 0.5, 0.7 ) * cross_ * flash * 1.2 )
               * fade * 0.065;
        float d = min( min( dx, dy ), dz );
        d = min( d, fine > 0.01 ? min( min( ex, ey ), ez ) : 1e3 );
        t += clamp( 0.6 * d, 0.015, 0.3 );
        if ( t > 26.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
