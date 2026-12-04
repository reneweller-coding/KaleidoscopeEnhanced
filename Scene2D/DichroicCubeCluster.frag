#version 330 core
/*****************************************************************************\
 *                              DichroicCubeCluster.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DICHROIC CUBE CLUSTER: cubes of dichroic glass floating in depth, turning: each reflects one shade and lets the
 *  neighbouring shade through, depending on the angle at which the light meets it -- so every face changes its
 *  colour as the cube turns, and the light behind (the photo) shines through in the other shade.
 *
 *  Optics: a thin-film stack whose reflected band moves toward the short end as the angle grows; here the band is a
 *  shade of the colour family that slides with the cosine of the incidence, the transmitted light the family's
 *  neighbouring shade.  The eye drifts through the cluster.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the cubes turn (integrated) and the eye drifts
 *    audioSwell   -> the light behind the cubes grows
 *    audioKick    -> the cubes' edges flash (light)
 *
 *  Knobs: densityP (how many cubes), sizeP (the cubes' size), hueP.  Distinct from DichroicInfinityPrismVault,
 *  which
 *  is a room.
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
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A rotation about an axis.
 *
 * @param ax  The unit axis. (in)
 * @param a   The angle. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat3 axisRotD( vec3 ax, float a )
{
    float c = cos( a ), s = sin( a );
    return mat3(
        c + ax.x * ax.x * ( 1.0 - c ), ax.y * ax.x * ( 1.0 - c ) + ax.z * s, ax.z * ax.x * ( 1.0 - c ) - ax.y * s,
        ax.x * ax.y * ( 1.0 - c ) - ax.z * s, c + ax.y * ax.y * ( 1.0 - c ), ax.z * ax.y * ( 1.0 - c ) + ax.x * s,
        ax.x * ax.z * ( 1.0 - c ) + ax.y * s, ax.y * ax.z * ( 1.0 - c ) - ax.x * s, c + ax.z * ax.z * ( 1.0 - c ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float Cell = 2.6;
    float       present = 0.35 + 0.5 * clamp( densityP, 0.0, 1.0 );
    float       half_ = 0.32 + 0.22 * clamp( sizeP, 0.0, 1.0 );
    float       spin = 0.06 * sceneTime + 0.3 * audioAdvance;
    float       drift = 0.25 * sceneTime + 1.0 * audioAdvance;
    float       back = 0.6 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    float       kick = clamp( audioKick, 0.0, 1.0 );
    vec3        ro = vec3( 0.4 * sin( 0.04 * drift ), 0.35 * cos( 0.035 * drift ), drift );
    vec3        rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.25 * sin( 0.021 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.18 * sin( 0.017 * sceneTime + 1.0 ) ) * rd.yz;
    // what lies behind everything: the photo, as a glowing backdrop
    vec3  photo_back = imgLod( rd.xy * 0.5 / max( rd.z, 0.3 ) + 0.5, 2.0 );
    vec3  col = famCol( fh, 0.5 ) * ( 0.08 + 0.5 * luma( photo_back ) ) * back;
    float trans = 1.0;
    float t = 0.1;
    for ( int i = 0; i < 90; ++i )
    {
        vec3  x = ro + rd * t;
        vec3  cid = floor( x / Cell + 0.5 );
        vec3  q0 = x - cid * Cell;
        float hc = fract( sin( dot( cid, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        bool  here = fract( hc * 13.7 ) < present && !( cid.x == 0.0 && cid.y == 0.0 );
        mat3  R = axisRotD( normalize( fract( hc * vec3( 3.1, 5.7, 7.3 ) ) - 0.5 + vec3( 0.0, 0.0, 0.01 ) ),
                            spin * ( 0.5 + hc ) + 6.2831853 * hc );
        vec3  q = R * q0;
        vec3  d3 = abs( q ) - half_;
        float d = here ? length( max( d3, 0.0 ) ) + min( max( d3.x, max( d3.y, d3.z ) ), 0.0 ) : 1e3;
        if ( d < 0.002 && trans > 0.02 )
        {
            // the face's normal (in the cube's frame), the angle to the eye
            vec3  a = abs( q );
            vec3  nq = a.x > a.y && a.x > a.z ? vec3( sign( q.x ), 0.0, 0.0 )
                       : a.y > a.z            ? vec3( 0.0, sign( q.y ), 0.0 )
                                              : vec3( 0.0, 0.0, sign( q.z ) );
            vec3  n = nq * R; // back to the world
            float ci = abs( dot( n, rd ) );
            float band = 0.2 + 0.6 * ci; // the reflected shade slides with the angle
            float refl = 0.35 + 0.4 * ( 1.0 - ci );
            vec3  rc = famLight( fh, band, 0.2 ) * refl;
            // an edge: where the middle of the three coordinates also reaches the face
            float mid = a.x + a.y + a.z - max( max( a.x, a.y ), a.z ) - min( min( a.x, a.y ), a.z );
            float edge = exp( -pow( ( half_ - mid ) / 0.01, 2.0 ) );
            col += trans
                   * ( rc * ( 0.6 + 0.6 * luma( photo_back ) )
                       + famLight( fh, 0.7, 0.6 ) * edge * ( 0.2 + 1.2 * kick ) )
                   * exp( -0.05 * t );
            // what passes: the neighbouring shade, dimmed; the ray goes on through the cube
            trans *= 0.55;
            col = mix( col, col * famCol( fh, fract( band + 0.5 ) ) * 1.6, 0.25 * trans );
            t += 2.0 * half_;
            continue;
        }
        vec3 wall = ( 0.5 * Cell - abs( q0 ) ) / max( abs( rd ), 1e-3 );
        t += clamp( 0.8 * d, 0.01, max( min( wall.x, min( wall.y, wall.z ) ), 0.0 ) + 0.02 );
        if ( t > 30.0 )
            break;
    }
    finish( col );
}
