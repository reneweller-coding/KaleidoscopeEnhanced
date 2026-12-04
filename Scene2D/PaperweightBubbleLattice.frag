#version 330 core
/*****************************************************************************\
 *                              PaperweightBubbleLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PAPERWEIGHT BUBBLE LATTICE: inside a glass paperweight: rows of tiny air bubbles and twisted colour canes lie on
 *  nested spheres round the eye, and the glass bends everything into a round world.
 *
 *  Three shells of bubbles surround the centre, each a lattice of latitude rows turning at its own pace; behind
 *  them the outermost shell carries the canes as twisted ribbons along its meridians.  The view is bent by a strong
 *  fish-eye (the glass' curve); the bubbles are bright-rimmed rings with dark middles, the canes shades of one
 *  colour family from the photo with white threads.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the sphere turns (integrated)
 *    audioSectionId/Age -> every new section changes the canes' pattern (cross-faded over six seconds)
 *    audioSwell         -> the bubbles' glow
 *
 *  Knobs: bubbleP (how dense the bubble rows are), caneP (how many canes), hueP.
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

uniform float bubbleP; ///< Bubble knob: how dense the bubble rows are, 0..1.
uniform float caneP;   ///< Cane knob: how many canes, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A cane's pattern: how white the cane is at a place on it.
 *
 * @param x     Across the cane, -0.5..0.5. (in)
 * @param s     Along the cane (the latitude). (in)
 * @param kind  0 twisted threads, 1 bands, 2 fine spiral. (in)
 *
 * @return
 *   0 coloured glass .. 1 white thread.
 **/
float canePat( float x, float s, float kind )
{
    if ( kind < 0.5 )
        return smoothstep( 0.3, 0.42, abs( fract( 4.0 * s + 1.5 * x ) - 0.5 ) );
    if ( kind < 1.5 )
        return smoothstep( 0.15, 0.3, abs( fract( 2.0 * s ) - 0.5 ) ) * smoothstep( 0.3, 0.2, abs( x ) );
    return smoothstep( 0.38, 0.46, abs( fract( 9.0 * s - 3.0 * x ) - 0.5 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float turn = 0.03 * sceneTime + 0.12 * audioAdvance;
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float k_a = mod( max( audioSectionPrev, 0.0 ), 3.0 ), k_b = mod( max( audioSectionId, 0.0 ), 3.0 );
    float glow_b = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    // the glass' curve: a strong fish-eye
    float rr = length( p );
    vec3  d0 = normalize( vec3( p * ( 1.0 + 0.9 * rr * rr ), 0.9 ) );
    // the outermost shell: canes along the meridians
    vec3 dc = d0;
    dc.xz = rot2( turn ) * dc.xz;
    dc.yz = rot2( 0.3 * sin( 0.4 * turn ) ) * dc.yz;
    float lat = asin( clamp( dc.y, -1.0, 1.0 ) ), lon = atan( dc.z, dc.x );
    float n_c = floor( 8.0 + 8.0 * clamp( caneP, 0.0, 1.0 ) );
    float ci = floor( lon / 6.2831853 * n_c );
    float cx = fract( lon / 6.2831853 * n_c ) - 0.5;
    float wc = ( 1.0 - m ) * canePat( cx, lat, k_a ) + m * canePat( cx, lat, k_b );
    vec3  cc = mix( famCol( fh, fract( ci / n_c * 0.7 ) ),
                    tone( imgLod( vec2( ci / n_c, 0.5 + 0.3 * sin( lat ) ), 3.0 ), fh ), 0.4 );
    float cane_in = smoothstep( 0.5, 0.42, abs( cx ) ) * smoothstep( 1.45, 1.2, abs( lat ) );
    vec3  col = mix( famCol( fh, 0.5 ) * 0.18, mix( cc * 0.7, famLight( fh, 0.5, 0.85 ), wc ), cane_in );
    // three shells of bubbles in front, each turning at its own pace
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        vec3  d = d0;
        d.xz = rot2( turn * ( 1.0 + 0.45 * fk ) + 1.7 * fk ) * d.xz;
        d.xy = rot2( 0.2 * fk ) * d.xy;
        float la = asin( clamp( d.y, -1.0, 1.0 ) ), lo = atan( d.z, d.x );
        float n_row = floor( ( 9.0 + 5.0 * clamp( bubbleP, 0.0, 1.0 ) ) * ( 1.0 + 0.5 * fk ) );
        float sp = 3.14159265 / n_row;
        float row = floor( la / sp + 0.5 );
        float row_lat = row * sp;
        float n_lon = max( floor( 2.0 * n_row * cos( row_lat ) ), 1.0 );
        float lc = ( floor( lo / 6.2831853 * n_lon ) + 0.5 ) / n_lon * 6.2831853;
        vec2  off = vec2( ( lo - lc ) * cos( la ), la - row_lat );
        float br = sp * ( 0.28 - 0.05 * fk ) * ( 0.8 + 0.4 * hash21( vec2( row, lc * 10.0 ) + fk ) );
        float bd = length( off );
        float ring = exp( -pow( ( bd - br ) / ( 0.22 * br ), 2.0 ) ) + 0.15 * smoothstep( br, 0.0, bd );
        col *= 1.0 - 0.35 * smoothstep( br * 1.1, br * 0.6, bd ); // the bubble hides what lies behind it
        col += famLight( fh, 0.5 + 0.15 * fk, 0.8 ) * ring * glow_b * ( 0.55 - 0.12 * fk );
    }
    // the dome's edge mirrors the light
    col += famLight( fh, 0.5, 0.7 ) * exp( -pow( ( rr - 0.95 ) / 0.08, 2.0 ) ) * 0.15;
    finish( col );
}
