#version 330 core
/*****************************************************************************\
 *                              TwistFoldRosette.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWIST FOLD ROSETTE: a tessellation of origami twist folds in backlit paper: in every cell a hexagon twisted in
 *  its middle, six pleats reaching out from its corners, the light shining through the layers -- bright where the
 *  paper is single, darker where the folds stack it two and three deep -- and over each phrase the folds twist
 *  tighter and open again.
 *
 *  The layer count at a place is one for the sheet, two more inside the twisted hexagon and one more inside each
 *  pleat (a strip leaving a corner, turned by the twist); the light through it falls off with each layer, and the
 *  creases catch a thin line.  The paper takes its colour from the photo, calmed into one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the folds twist tighter over each phrase and open again
 *    audioSwell     -> the light behind the paper
 *    audioAdvance   -> the light wanders slowly (integrated)
 *
 *  Knobs: cellP (the cells' size), pleatP (the pleats' width), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP;  ///< Cell size knob, 0..1.
uniform float pleatP; ///< Pleat knob: the pleats' width, 0..1.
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
    vec2       p = screenP();
    float      fh = famHue();
    float      S = 0.3 + 0.14 * clamp( cellP, 0.0, 1.0 );
    float      pw = 0.05 + 0.04 * clamp( pleatP, 0.0, 1.0 );
    float      open = 0.5 - 0.5 * cos( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    float      tw = 0.12 + 0.5 * open; // the twist
    float      run = 0.02 * sceneTime + 0.08 * audioAdvance;
    vec2       g = p / S;
    const vec2 Rh = vec2( 1.0, 1.7320508 );
    vec2       qa = mod( g, Rh ) - 0.5 * Rh, qb = mod( g - 0.5 * Rh, Rh ) - 0.5 * Rh;
    vec2       q = dot( qa, qa ) < dot( qb, qb ) ? qa : qb;
    // the twisted hexagon in the middle
    const float rc = 0.17;
    vec2        qt = rot2( tw ) * q;
    float       hx = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float ak = 1.0471976 * float( k );
        hx = max( hx, abs( dot( qt, vec2( cos( ak ), sin( ak ) ) ) ) );
    }
    float layers = 1.0 + 2.0 * smoothstep( rc + 0.004, rc - 0.004, hx );
    float crease = exp( -pow( ( hx - rc ) / 0.004, 2.0 ) );
    // the six pleats: strips leaving the hexagon's corners, turned by the twist
    for ( int k = 0; k < 6; ++k )
    {
        float ak = 1.0471976 * float( k ) + 0.5235988 - tw;
        vec2  v = rc / 0.8660254 * vec2( cos( ak ), sin( ak ) ); // the corner
        vec2  dir = vec2( cos( ak + tw ), sin( ak + tw ) );
        vec2  rel = q - v;
        float along = dot( rel, dir ), across = dot( rel, vec2( -dir.y, dir.x ) );
        float in_s = smoothstep( pw + 0.004, pw - 0.004, abs( across - 0.5 * pw ) )
                     * smoothstep( -0.004, 0.004, along );
        layers += in_s;
        crease += exp( -pow( ( abs( across - 0.5 * pw ) - pw ) / 0.003, 2.0 ) ) * smoothstep( 0.0, 0.01, along );
    }
    vec2  lp = vec2( 0.5 * sin( run ), 0.3 * cos( 0.7 * run ) );
    float light = ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 0.7 + 0.5 * exp( -dot( p - lp, p - lp ) / 0.4 ) );
    vec3  paper = mix( vec3( 1.0, 0.95, 0.88 ), tone( imgLod( p * 0.5 + 0.5, 4.0 ), fh ), 0.45 );
    vec3  col = paper * light * exp( -0.55 * ( layers - 1.0 ) ) * 0.85;
    col *= 1.0 - 0.35 * clamp( crease, 0.0, 1.0 );
    finish( col );
}
