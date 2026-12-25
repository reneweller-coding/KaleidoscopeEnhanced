#version 330 core
/*****************************************************************************\
 *                              PapercutArchTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PAPERCUT ARCH TUNNEL: a flight through layer upon layer of papercut arches, lit from behind: every sheet is cut
 *  into an arch with a border of little leaves and rounds, the light shining through the cuts and through the paper
 *  itself, each layer a different colour; the style of the cut changes with the sections of the music.
 *
 *  The sheets stand across the flight a fixed step apart and are drawn from the nearest: a place inside a sheet's
 *  arch looks on to the next; on the paper, the cut-outs of the border glow with the light behind.  A section's cut
 *  -- round, pointed or keel arch, and its border's motif -- is cross-faded as light over six seconds.  The layers
 *  take shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every section cuts the arches in its own style (cross-faded over six seconds)
 *    audioAdvance       -> the flight through the layers (integrated)
 *    audioSwell         -> the light behind the paper
 *
 *  Knobs: gapP (the layers' spacing), lacyP (how many cut-outs the border has), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float gapP;  ///< Gap knob: the layers' spacing, 0..1.
uniform float lacyP; ///< Lacy knob: how many cut-outs the border has, 0..1.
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

/**  How far a place lies inside a sheet's arch, by the section's style.
 *
 * @param w      The place on the sheet. (in)
 * @param style  The style (0 round, 1 pointed, 2 keel). (in)
 *
 * @return
 *   The distance inside (positive) or outside (negative).
 **/
float archIn( vec2 w, float style )
{
    const float W = 0.55, Y0 = 0.05;
    float       ax = abs( w.x ), y = w.y - Y0;
    float       side = W - ax;
    float       top;
    if ( style < 0.5 )
        top = W - length( vec2( ax, max( y, 0.0 ) ) );
    else if ( style < 1.5 )
        top = 0.85 - length( vec2( ax + 0.3, max( y, 0.0 ) / 1.15 ) );
    else
        top = 0.75 - length( vec2( ax + 0.2, max( y, 0.0 ) / 1.0 ) )
              - 0.12 * smoothstep( 0.3, 0.6, y ) * ( 1.0 - ax / W );
    return y < 0.0 ? side : min( side, top );
}

/**  A papercut sheet's light.
 *
 * @param w      The place on the sheet. (in)
 * @param style  The cut's style. (in)
 * @param k      The sheet's number. (in)
 * @param lacy   How many cut-outs the border has. (in)
 * @param px     A pixel on the sheet. (in)
 * @param back   The light behind the paper. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   rgb the light, a 1 where the sheet covers the place.
 **/
vec4 sheet( vec2 w, float style, float k, float lacy, float px, vec3 back, float fh )
{
    float din = archIn( w, style );
    if ( din > 0.0 )
        return vec4( back * exp( -pow( din / ( 3.0 * px + 0.004 ), 2.0 ) ) * 0.8, 0.0 ); // the cut's lit rim
    // the border: a band of cut-outs following the arch, leaves or rounds by the style
    float band = -din;
    float s = atan( w.x, w.y - 0.05 );
    float n = 10.0 + 6.0 * lacy;
    float cs = fract( s / 3.14159265 * n ) - 0.5;
    vec2  lq = vec2( cs * 0.09, band - 0.07 );
    float hole = style < 0.5 ? 0.025 - length( lq ) : 0.022 - length( lq * vec2( 0.8, 1.6 - 0.8 * style ) );
    hole = max( hole, 0.012 - length( vec2( cs * 0.09, band - 0.14 ) ) );
    vec3 paper = famCol( fh, 0.25 + 0.5 * fract( k * 0.37 ) ) * 0.35 * ( 0.5 + 0.5 * luma( back ) );
    vec3 col = paper + back * smoothstep( -px, px, hole ) * 0.9;
    return vec4( col, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float F = 1.1;
    float       D = 0.7 + 0.5 * clamp( gapP, 0.0, 1.0 );
    float       fly = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       m = smoothstep( 0.0, 6.0, audioSectionAge );
    float       s_a = mod( max( audioSectionPrev, 0.0 ), 3.0 ), s_b = mod( max( audioSectionId, 0.0 ), 3.0 );
    float       lacy = clamp( lacyP, 0.0, 1.0 );
    vec3        back = mix( famLight( fh, 0.7, 0.5 ), imgLod( vec2( 0.5 ) + 0.2 * p, 5.0 ), 0.3 )
                       * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3        col = vec3( 0.0 );
    float       cover = 0.0;
    float       k0 = floor( fly / D ) + 1.0;
    for ( int i = 0; i < 10; ++i )
    {
        float k = k0 + float( i );
        float dz = k * D - fly;
        vec2  w = p * dz / F;
        float px = dz / F / resolution.y;
        float far = 1.0 - smoothstep( 9.0, 9.9, dz / D ); // the farthest sheet comes out of the light
        float fade = exp( -0.1 * dz ) * smoothstep( 0.0, 0.3, dz ) * far;
        vec4  sh = ( 1.0 - m ) * sheet( w, s_a, k, lacy, px, back, fh ) + m * sheet( w, s_b, k, lacy, px, back, fh );
        col += ( 1.0 - cover ) * sh.rgb * fade;
        cover += ( 1.0 - cover ) * sh.a * smoothstep( 0.0, 0.3, dz ) * far;
        if ( cover > 0.995 )
            break;
    }
    col += ( 1.0 - cover ) * back * 0.7; // the light at the far end
    finish( col );
}
