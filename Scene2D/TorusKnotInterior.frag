#version 330 core
/*****************************************************************************\
 *                              TorusKnotInterior.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TORUS KNOT INTERIOR: a ride inside a winding tube whose wall is a lattice of glowing lines -- rings round it and
 *  seams along it -- the tube bending steadily into new directions like the inside of a knotted hose.
 *
 *  The tube's centre line is a sum of slow sines (an epicycle path), the view looks along it and turns with it;
 *  where the wall bends away, its lines stretch, where it bends close, they crowd.  One colour family from the
 *  photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the path's amplitudes ahead glide with every chord change: the coming bends sharpen or
 *                        ease (near the eye the path stays as it is, so the view never turns on the music)
 *    audioAdvance     -> the ride (integrated)
 *    audioSwell       -> the lines' glow widens
 *    audioOnset       -> light runs down the seams
 *
 *  Knobs: lineP (how many seams), bendP (how far the tube bends), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.

uniform float lineP; ///< Line knob: how many seams, 0..1.
uniform float bendP; ///< Bend knob: how far the tube bends, 0..1.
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

vec2  gAmp = vec2( 1.0 ); ///< the path's two amplitude scales ahead (set per frame)
float gRide = 0.0;        ///< where the eye is

/**  The tube's centre line across, at depth z.
 *
 * @param z  The depth. (in)
 *
 * @return
 *   The centre's x and y.
 **/
vec2 pathXY( float z )
{
    // near the eye the path is fixed; the music only reshapes the bends further ahead
    vec2 amp = mix( vec2( 1.0 ), gAmp, smoothstep( gRide + 3.0, gRide + 15.0, z ) );
    return amp
           * vec2( 2.6 * sin( 0.11 * z ) + 0.9 * sin( 0.29 * z + 1.0 ),
                   2.3 * cos( 0.13 * z ) + 0.8 * sin( 0.23 * z + 2.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float bend = 0.6 + 0.6 * clamp( bendP, 0.0, 1.0 );
    gAmp = vec2( 1.0 + 0.35 * sin( 0.8 * h ), 1.0 + 0.35 * cos( 0.55 * h + 1.0 ) );
    float seams = floor( 10.0 + 10.0 * clamp( lineP, 0.0, 1.0 ) );
    float width = 0.018 + 0.016 * clamp( audioSwell, 0.0, 1.0 );
    float ride = 0.6 * sceneTime + 2.6 * audioAdvance;
    gRide = ride;
    vec3        ro = vec3( bend * pathXY( ride ), ride );
    vec3        ahead = vec3( bend * pathXY( ride + 3.0 ), ride + 3.0 );
    vec3        fw = normalize( ahead - ro );
    vec3        rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3        up = cross( rt, fw );
    float       roll = 0.1 * sceneTime;
    vec2        pr = rot2( roll ) * p;
    vec3        rd = normalize( fw * 1.0 + rt * pr.x + up * pr.y );
    const float R = 1.0;
    float       run_l = 0.9 * audioAdvance + 0.05 * sceneTime;
    float       onset = clamp( audioOnset, 0.0, 1.0 );
    vec3        col = vec3( 0.0 );
    float       t = 0.02;
    for ( int i = 0; i < 90; ++i )
    {
        vec3  x = ro + rd * t;
        vec2  o = x.xy - bend * pathXY( x.z );
        float r = length( o );
        float d = R - r;
        // the wall's lines, seen as a glow that grows near the wall
        float a = atan( o.y, o.x ) / 6.2831853 * seams;
        float ring = abs( fract( x.z * 0.8 ) - 0.5 ) * 1.25;
        float seam = abs( fract( a ) - 0.5 ) * 6.2831853 * R / seams;
        float line = min( ring, seam );
        float near = exp( -pow( max( d, 0.0 ) / 0.05, 2.0 ) );
        float g = exp( -pow( line / width, 2.0 ) ) * near;
        float run = pow( 0.5 + 0.5 * cos( 6.2831853 * ( 0.12 * x.z - run_l + 3.0 * floor( a ) / seams ) ), 10.0 );
        float fade = exp( -0.06 * t );
        col += famLight( fh, 0.2 + 0.6 * fract( x.z * 0.031 ), 0.15 + 0.4 * run * onset ) * g
               * ( 1.0 + 2.0 * run * onset ) * fade * 0.4;
        col += famCol( fh, 0.4 ) * near * 0.006 * fade;
        if ( d < 0.002 )
            break;
        t += clamp( 0.5 * d, 0.01, 0.4 );
        if ( t > 40.0 )
            break;
    }
    finish( col );
}
