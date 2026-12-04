#version 330 core
/*****************************************************************************\
 *                              ConvexMirrorArray.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONVEX MIRROR ARRAY: a field of small convex mirrors, like glass baubles in rows, each showing the room round it
 *  squeezed into a disc -- and in each disc, near its rim, the neighbouring baubles again: reflections in
 *  reflections.
 *
 *  Optics: a sphere's normal at the point seen gives the reflected ray; where that ray runs along the field it
 *  meets the neighbours, which show as smaller, darker discs with the room in them once more; elsewhere it sees the
 *  room (the photo as a panorama).  The baubles swing on their threads.  One colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the baubles swing on their threads (integrated)
 *    audioOnset   -> a row gets a push and swings a little further
 *    audioSwell   -> the room's light in the baubles grows
 *
 *  Knobs: sizeP (the baubles' size), gapP (the gap between them), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float gapP;  ///< Gap knob: the gap between them, 0..1.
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

/**  The room seen in a direction: the photo as a panorama, mirrored round so it has no seam.
 *
 * @param d   The direction. (in)
 * @param fh  The colour family. (in)
 *
 * @return
 *   The light.
 **/
vec3 roomLight( vec3 d, float fh )
{
    vec2 pan = vec2( abs( atan( d.x, -d.z ) ) / 3.14159265, d.y * 0.5 + 0.5 );
    vec3 photo = imgLod( pan, 1.5 );
    return famCol( fh, 0.15 + 0.7 * luma( photo ) ) * ( 0.2 + 1.1 * luma( photo ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.14 + 0.1 * clamp( sizeP, 0.0, 1.0 );         // the cell's size
    float R = S * ( 0.42 - 0.12 * clamp( gapP, 0.0, 1.0 ) ); // the bauble's radius
    float bright = 0.8 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float ph = 0.08 * sceneTime + 0.35 * audioAdvance;
    vec2  cid = floor( p / S + 0.5 );
    float hc = fract( sin( dot( cid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    // the swing: each bauble on its thread, a row pushed further by onsets
    float push = 1.0 + 1.5 * clamp( audioSwell, 0.0, 1.0 ) * step( 0.5, fract( cid.y * 0.5 ) );
    vec2  swing = S * 0.12 * push * vec2( sin( ph + 6.2831853 * hc ), 0.3 * sin( 2.0 * ph + 6.2831853 * hc ) );
    vec2  q = p - cid * S - swing;
    float r = length( q ) / R;
    vec3  col = famCol( fh, 0.5 ) * 0.02; // the dark wall behind the baubles
    if ( r < 1.0 )
    {
        vec3 n = vec3( q / R, sqrt( 1.0 - r * r ) );
        vec3 refl = reflect( vec3( 0.0, 0.0, -1.0 ), n );
        vec3 c = roomLight( refl, fh ) * bright;
        // near the rim the reflected ray runs along the field and meets the neighbours: small dark discs
        float graze = 1.0 - refl.z;
        vec2  dir = normalize( refl.xy + 1e-5 );
        float nb = abs( fract( atan( dir.y, dir.x ) / 1.5707963 + 0.5 ) - 0.5 ); // toward the four neighbours
        float disc = smoothstep( 0.32, 0.22, nb ) * smoothstep( 0.75, 0.95, r );
        vec3  inner = roomLight( vec3( refl.xy, -refl.z ), fh ) * 0.45;
        c = mix( c, inner, disc * 0.8 );
        // a highlight from the light above, the Fresnel brightening at the rim
        c += famLight( fh, 0.6, 0.8 ) * exp( -pow( length( q / R - vec2( -0.3, 0.35 ) ) / 0.12, 2.0 ) ) * 0.6;
        c *= 0.7 + 0.5 * pow( r, 4.0 );
        col = mix( col, c, smoothstep( 1.0, 0.97, r ) );
    }
    // the thread from above
    col += famCol( fh, 0.6 ) * 0.06 * exp( -pow( ( p.x - cid.x * S - swing.x ) / 0.002, 2.0 ) ) * step( R, q.y );
    finish( col );
}
