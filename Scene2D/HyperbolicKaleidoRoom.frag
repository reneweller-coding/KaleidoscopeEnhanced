#version 330 core
/*****************************************************************************\
 *                              HyperbolicKaleidoRoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC KALEIDO ROOM: a room in hyperbolic space -- the Poincare ball tiled by dodecahedra, five round every
 *  edge ({5,3,5}) -- whose walls are photo kaleidoscopes: every face shows the photo folded five ways, and the
 *  rooms beyond the faces shrink toward the ball's rim without end.
 *
 *  The eye floats inside, drifting from room to room.  A point is folded by the icosahedral mirrors and inverted
 *  through the face sphere while it lies outside the central dodecahedron (the {5,3,5} distance of
 *  HyperbolicDodecahedronFlight); the face hit is coloured by the folded point, shaded by how many faces lie
 *  between it and the eye.  The photo's own colours, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the drift through the rooms (integrated, wrapping after two cells)
 *    audioSwell   -> the faces' kaleidoscope rims glow
 *
 *  Knobs: foldP (how much of the photo a face shows), turnP (how the view turns), hueP.  Distinct from the
 *  hyperbolic
 *  scenes, which are flat discs.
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

uniform float foldP; ///< Fold knob, 0..1.
uniform float turnP; ///< Turn knob: how the view turns, 0..1.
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

float gN = 0.0;         ///< how many faces the point was folded through
vec3  gF = vec3( 0.0 ); ///< the folded point

/**  The {5,3,5} honeycomb's faces in the Poincare ball: fold by the icosahedral mirrors, invert in the face sphere
 * while outside the central dodecahedron, then measure to the face sphere.
 *
 * @param y  The point in the ball. (in)
 *
 * @return
 *   The distance estimate to the nearest face (sets gN, gF).
 **/
float roomD( vec3 y )
{
    const vec3  r2 = vec3( -0.809017, -0.5, 0.309017 );
    const vec3  C = vec3( 0.0, 0.6916863, 1.1191720 );
    const float R2 = 0.7309760;
    float       scale = 1.0, n = 0.0;
    for ( int it = 0; it < 24; ++it )
    {
        for ( int k = 0; k < 6; ++k )
        {
            y.xy = abs( y.xy );
            y -= 2.0 * min( dot( y, r2 ), 0.0 ) * r2;
        }
        vec3  v = y - C;
        float vv = dot( v, v );
        if ( vv >= R2 )
            break;
        y = C + v * ( R2 / vv );
        scale *= R2 / vv;
        n += 1.0;
    }
    gN = n;
    gF = y;
    return ( length( y - C ) - sqrt( R2 ) ) / scale;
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float fold = 0.5 + 0.7 * clamp( foldP, 0.0, 1.0 );
    float rims = 0.15 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    // the drift: a hyperbolic translation along a 5-fold axis, wrapped after two cells (4 inradii)
    const float Rho4 = 3.9855380;
    float       s = Rho4 * fract( 0.012 * sceneTime + 0.05 * audioAdvance );
    vec3        ax = vec3( 0.0, 0.5257311, 0.8506508 );
    vec3        a = tanh( 0.5 * s ) * ax;
    float       tw = ( 0.02 + 0.05 * clamp( turnP, 0.0, 1.0 ) ) * sceneTime;
    vec3        rt0 = normalize( cross( ax, vec3( 1.0, 0.0, 0.0 ) ) ), up0 = cross( rt0, ax );
    vec3        rt = cos( tw ) * rt0 + sin( tw ) * up0, up = -sin( tw ) * rt0 + cos( tw ) * up0;
    vec3        fw = normalize( ax + 0.3 * rt * sin( 0.04 * sceneTime ) + 0.25 * up * cos( 0.03 * sceneTime ) );
    vec3        rd = normalize( fw * 1.0 + rt * p.x + up * p.y );
    // The drift crosses a face every inradius, and the eye went through it: the face filled the frame, one plain
    // colour, and the next room stood there in the frame after (the catalogue bench, 03.12.2026).  A face is glass
    // near the eye now -- its opacity grows over the first half unit of hyperbolic distance, and the ray goes on
    // through it to the faces behind.
    float t = 0.0;
    float aa = dot( a, a );
    vec3  bg = famCol( fh, 0.45 ) * 0.05;
    vec3  col = vec3( 0.0 );
    float seen = 0.0; // the opacity gathered along the ray
    for ( int i = 0; i < 96; ++i )
    {
        vec3  x = rd * t;
        float ax2 = 2.0 * dot( a, x ), xx = dot( x, x );
        vec3  y = ( ( 1.0 + ax2 + xx ) * a + ( 1.0 - aa ) * x ) / ( 1.0 + ax2 + aa * xx );
        float sc = ( 1.0 - dot( y, y ) ) / max( 1.0 - xx, 1e-5 );
        float d = roomD( y ) / max( sc, 1e-5 );
        float eps = 0.0006 * ( 1.0 - xx );
        if ( abs( d ) < eps )
        {
            float hd = 2.0 * atanh( min( t, 0.999 ) );
            float op = smoothstep( 0.08, 0.55, hd );
            if ( op > 0.002 )
            {
                // the face's kaleidoscope: the folded point seen from the face's centre, folded five ways
                const vec3 C = vec3( 0.0, 0.6916863, 1.1191720 );
                vec3       nrm = normalize( C ); // the face's axis (fixed: one frame per face)
                vec3       u1 = normalize( cross( nrm, vec3( 1.0, 0.0, 0.0 ) ) ), u2 = cross( nrm, u1 );
                vec2       q = vec2( dot( gF, u1 ), dot( gF, u2 ) ) * 2.0 / fold;
                float      ang = atan( q.y, q.x ), sec = 6.2831853 / 5.0;
                ang = abs( mod( ang, sec ) - 0.5 * sec );
                vec2  k = length( q ) * vec2( cos( ang ), sin( ang ) );
                vec3  c = tone( imgLod( k * 0.5 + vec2( 0.45, 0.4 ), 0.6 + 0.3 * gN ), fh );
                float rim = exp( -pow( length( q ) * fold - 0.95, 2.0 ) / 0.004 );
                vec3  face = mix( bg, c + famLight( fh, 0.6, 0.5 ) * rim * rims, exp( -0.3 * hd ) );
                col += ( 1.0 - seen ) * op * face;
                seen += ( 1.0 - seen ) * op;
                if ( seen > 0.995 )
                    break;
            }
            t += 4.0 * eps + 0.002; // through the face
            if ( t > 0.995 )
                break;
            continue;
        }
        t += abs( d ) * 0.8;
        if ( t > 0.995 )
            break;
    }
    finish( col + ( 1.0 - seen ) * bg );
}
