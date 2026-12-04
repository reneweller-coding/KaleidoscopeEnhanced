#version 330 core
/*****************************************************************************\
 *                              ArchimedesScrewInterior.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ARCHIMEDES SCREW INTERIOR: inside an Archimedes screw, looking along its axis: the helical blades wind away into
 *  the depth, turning with the music's drive, and light flows down the channels between them; the number of blades
 *  changes with the sections.
 *
 *  Along a ray from the axis the angle stays the same, so the blades it meets lie a fixed step apart in depth: the
 *  first one ahead is found with a single fract, and where it lies beyond the tube's wall the wall shows instead.
 *  A blade is shaded by its slope (steep near the axis, flat at the rim) with grooves round it, and streaks of
 *  light flow along it.  Each section's blade count is cross-faded as light.  The blades are toned by the photo,
 *  calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the screw turns and the view moves along it (integrated)
 *    audioSectionId/Age -> the number of blades: two, three or four by the section (cross-faded over six seconds)
 *    audioSwell         -> the light flowing in the channels
 *
 *  Knobs: pitchP (the blades' pitch), flowP (how bright the flow is), hueP.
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

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float flowP;  ///< Flow knob: how bright the flow is, 0..1.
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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  A blade's light where a ray meets it.
 *
 * @param t      The depth where the ray meets the blade. (in)
 * @param r      The ray's distance from the screen's middle. (in)
 * @param a      The ray's angle. (in)
 * @param blade  The blade's number. (in)
 * @param ns     The number of blades. (in)
 * @param P      The blades' pitch. (in)
 * @param rot    The screw's turning. (in)
 * @param photo  The photo's tone for this angle. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The light.
 **/
vec3 bladeLight( float t, float r, float a, float blade, float ns, float P, float rot, vec3 photo, float fh )
{
    const float R = 0.5;
    float       flow_run = 0.6 * sceneTime + 2.0 * audioAdvance;
    float       rho = r * t / R; // 0 at the axis, 1 at the rim
    float       slope = atan( P / ( 6.2831853 * max( rho * R, 0.02 ) ) );
    float       shade = 0.3 + 0.6 * cos( slope );
    float       groove = 0.85 + 0.15 * sin( rho * 40.0 );
    float       streak = pow(
        0.5 + 0.5 * sin( 6.2831853 * ( rho * 3.0 + mod( blade, ns ) * 0.37 ) + 8.0 * ( a - rot ) - flow_run ), 6.0 );
    return ( photo * shade * groove * 0.7 + famLight( fh, 0.6, 0.5 ) * streak * 0.6 ) * exp( -0.12 * t );
}

/**  The screw seen along a ray.
 *
 * @param p    The place on the screen. (in)
 * @param ns   The number of blades. (in)
 * @param P    The blades' pitch. (in)
 * @param rot  The screw's turning. (in)
 * @param fly  The view's place along the axis. (in)
 * @param fh   The family's hue. (in)
 *
 * @return
 *   The light.
 **/
vec3 screw( vec2 p, float ns, float P, float rot, float fly, float fh )
{
    const float R = 0.5;
    float       r = max( length( p ), 1e-4 ), a = atan( p.y, p.x );
    float       z_wall = R / r;
    float       ph = ( ( a - rot ) / 6.2831853 - fly / P ) * ns;
    float       t = P / ns * fract( ph ); // the first blade ahead (phase falls with depth)
    float       blade = floor( ph );
    vec3        photo = tone( imgLod( vec2( 0.5 + 0.3 * cos( a ), 0.5 + 0.3 * sin( a ) ), 4.0 ), fh );
    // the tube's wall beyond the blades
    float rings = 0.8 + 0.2 * sin( 6.2831853 * ( z_wall + fly ) * 4.0 );
    vec3  wall = photo * 0.35 * rings * exp( -0.12 * z_wall );
    vec3  near_l = t < z_wall ? bladeLight( t, r, a, blade, ns, P, rot, photo, fh ) : wall;
    vec3  next_l = t + P / ns < z_wall ? bladeLight( t + P / ns, r, a, blade - 1.0, ns, P, rot, photo, fh ) : wall;
    // the blade passing the eye fades out over the one behind it, so its edge never cuts the picture
    return mix( next_l, near_l, smoothstep( 0.0, 0.5 * P / ns, t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float P = 0.8 + 0.6 * clamp( pitchP, 0.0, 1.0 );
    float rot = 0.04 * sceneTime + 0.6 * audioAdvance;
    float fly = 0.1 * sceneTime + 0.3 * audioAdvance;
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float n_a = 2.0 + mod( max( audioSectionPrev, 0.0 ), 3.0 ), n_b = 2.0 + mod( max( audioSectionId, 0.0 ), 3.0 );
    vec3  col = m * screw( p, n_b, P, rot, fly, fh );
    if ( m < 0.999 )
        col += ( 1.0 - m ) * screw( p, n_a, P, rot, fly, fh );
    float flow = ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( flowP, 0.0, 1.0 ) );
    col *= flow;
    col += famLight( fh, 0.6, 0.6 ) * exp( -length( p ) * 9.0 ) * 0.4;
    finish( col );
}
