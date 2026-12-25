#version 330 core
/*****************************************************************************\
 *                              TextureGemCut.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GEM CUT: a brilliant seen from above, so close that its facets fill the picture: the table in the
 *  middle, the star and kite facets round it, the girdle facets at the rim, each mirroring its own shard of the
 *  photo with a little fire at its edges; the stone turns with the music's phase, the fire follows the brightness
 *  of the sound, and every section brings another cut.
 *
 *  The cut is built in one folded sector: the distance from the middle and the angle to the nearest sector line
 *  decide the facet; each facet has its tilt, mirrors the photo at a shard that moves with the turn, and splits its
 *  colour channels a little for the fire.  A section's cut (eight, ten or twelve sectors) is cross-faded over six
 *  seconds.  The shards are the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase         -> the stone turns (integrated)
 *    audioRolloff       -> the fire: how far the colour channels split
 *    audioSectionId/Age -> every section brings another cut (cross-faded over six seconds)
 *    audioSwell         -> the facets' brightness
 *
 *  Knobs: sizeP (the stone's size), fireP (how much fire), hueP.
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
uniform float audioRolloff;     ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float fireP; ///< Fire knob: how much fire, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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

/**  The brilliant at a place, for one cut.
 *
 * @param p     The place (the stone's radius 1). (in)
 * @param n     The cut's sectors. (in)
 * @param turn  The stone's turn. (in)
 * @param fire  How far the channels split. (in)
 * @param px    A pixel. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   The light.
 **/
vec3 brilliant( vec2 p, float n, float turn, float fire, float px, float fh )
{
    float r = length( p ), a = atan( p.y, p.x ) - turn;
    float sec = 6.2831853 / n;
    float si = floor( a / sec + 0.5 );
    float u = a - si * sec;                              // the angle from the sector's line
    float au = abs( u ) / ( 0.5 * sec );                 // 0 on the line, 1 at the sector's edge
    float rt = 0.42 / cos( min( abs( u ), 0.5 * sec ) ); // the table's polygon
    float facet, edge_d;
    if ( r < rt )
    {
        facet = 0.0;
        edge_d = rt - r;
    }
    else if ( r < 0.62 + 0.08 * ( 1.0 - au ) )
    {
        facet = au < 0.5 ? 1.0 : 2.0;
        edge_d = min( r - rt, abs( au - 0.5 ) * r * 0.5 * sec );
    }
    else
    {
        facet = u < 0.0 ? 3.0 : 4.0;
        edge_d = min( abs( u ) * r, abs( r - 0.62 - 0.08 * ( 1.0 - au ) ) );
    }
    float fid = mod( si, n ) * 5.0 + facet;
    float tilt = facet * 0.35;
    vec2  nrm = vec2( cos( si * sec + turn + ( u < 0.0 ? -0.2 : 0.2 ) ),
                      sin( si * sec + turn + ( u < 0.0 ? -0.2 : 0.2 ) ) )
                * tilt;
    vec2  shard = vec2( 0.5 ) + 0.3 * vec2( hash11( fid ), hash11( fid + 7.0 ) ) - 0.15 + p * 0.25 + nrm * 0.4;
    vec3  c;
    c.r = tone( imgLod( 1.0 - abs( fract( 0.5 * ( shard + nrm * fire ) ) * 2.0 - 1.0 ), 1.0 ), fh ).r;
    c.g = tone( imgLod( 1.0 - abs( fract( 0.5 * ( shard ) ) * 2.0 - 1.0 ), 1.0 ), fh ).g;
    c.b = tone( imgLod( 1.0 - abs( fract( 0.5 * ( shard - nrm * fire ) ) * 2.0 - 1.0 ), 1.0 ), fh ).b;
    float bright = 0.55 + 0.5 * hash11( fid * 3.1 + 1.0 );
    c *= bright;
    c += famLight( fh, 0.6, 0.8 ) * exp( -pow( edge_d / ( 1.5 * px + 0.003 ), 2.0 ) ) * 0.45;
    return c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float size = 1.0 + 0.4 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / ( 0.5 * size );
    float turn = 0.02 * sceneTime + 0.3 * audioPhase;
    float fire = ( 0.01 + 0.04 * clamp( fireP, 0.0, 1.0 ) ) * ( 0.4 + 1.2 * clamp( audioRolloff, 0.0, 1.0 ) );
    float px = 1.0 / ( 0.5 * size * resolution.y );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float n_a = 8.0 + 2.0 * mod( max( audioSectionPrev, 0.0 ), 3.0 ),
          n_b = 8.0 + 2.0 * mod( max( audioSectionId, 0.0 ), 3.0 );
    vec3  col = m * brilliant( q, n_b, turn, fire, px, fh );
    if ( m < 0.999 )
        col += ( 1.0 - m ) * brilliant( q, n_a, turn, fire, px, fh );
    col *= 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    finish( col );
}
