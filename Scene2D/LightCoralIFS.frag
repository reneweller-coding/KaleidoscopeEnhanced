#version 330 core
/*****************************************************************************\
 *                              LightCoralIFS.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT CORAL IFS: corals of light grow from the wall of an unseen tube all round the line of flight and reach in
 *  toward it -- each a branching glow drawn by an iterated function system: a stem, then the space mirrored four
 *  ways, tilted outward, shrunk and moved to the stem's tip, again and again, so every branch carries four smaller
 *  ones.
 *
 *  Seven corals per ring, each ring turned half a step, each coral jittered and of its own size; the eye drifts
 *  down the middle of the reef.  One colour family from the photo, the young tips paler than the old stems.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the branching angle glides with every chord change: the reef opens and closes
 *    audioSwell       -> the number of branching levels (a broken level fades in its tips): loud music grows the
 *                        corals out to their finest twigs
 *    audioAdvance     -> the drift (integrated)
 *
 *  Knobs: spreadP (the base branching angle), lengthP (the stems' length), hueP.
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

uniform float spreadP; ///< Spread knob, 0..1.
uniform float lengthP; ///< Length knob: the stems' length, 0..1.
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

float gLevel = 0.0; ///< the branching level of the nearest twig

/**  A coral's distance: a stem along y, then four branches per level, levels faded in up to a broken count.
 *
 * @param p       The point, base of the coral at the origin. (in)
 * @param ang     The branching angle. (in)
 * @param len     The stem's length. (in)
 * @param levels  How many levels (fractional: the last fades in). (in)
 * @param hc      The coral's own hash (twist). (in)
 *
 * @return
 *   The distance to the nearest twig, those of unfinished levels pushed away.
 **/
float coral( vec3 p, float ang, float len, float levels, float hc )
{
    float d = 1e9, s = 1.0;
    float r = 0.08 * len;
    gLevel = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        float on = clamp( levels - float( i ), 0.0, 1.0 );
        if ( on <= 0.0 )
            break;
        vec3 a = p;
        a.y -= clamp( a.y, 0.0, len );
        float di = length( a ) / s - r * pow( 0.76, float( i ) ) * ( 1.2 - 0.25 * on );
        di += ( 1.0 - on ) * 0.3; // an unfinished level stays faint
        if ( di < d )
        {
            d = di;
            gLevel = float( i );
        }
        p.y -= len;
        p.xz = abs( p.xz );
        p.xz = rot2( 0.6 + 0.4 * hc ) * p.xz;
        p.xy = rot2( -ang ) * p.xy;
        p.zy = rot2( ang ) * p.zy;
        p /= 0.62;
        s /= 0.62;
    }
    return d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float NS = 7.0;  // corals round the wall
    const float Seg = 1.9; // the rings' spacing along the flight
    const float RW = 2.3;  // the wall's radius
    float       h = max( audioHarmAdvance, 0.0 );
    float       ang = 0.35 + 0.25 * clamp( spreadP, 0.0, 1.0 ) + 0.12 * sin( 0.9 * h ) + 0.06 * sin( 0.37 * h + 2.0 );
    float       len = 0.5 + 0.14 * clamp( lengthP, 0.0, 1.0 );
    float       levels = 4.2 + 2.6 * clamp( audioSwell, 0.0, 1.0 );
    float       drift = 0.3 * sceneTime + 1.3 * audioAdvance;
    vec3        ro = vec3( 0.25 * sin( 0.05 * drift ), 0.2 * sin( 0.04 * drift ), drift );
    vec3        rd = normalize( vec3( p, 1.0 ) );
    rd.xz = rot2( 0.25 * sin( 0.024 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.16 * sin( 0.019 * sceneTime + 1.0 ) ) * rd.yz;
    float roll = 0.02 * sceneTime;
    vec3  col = vec3( 0.0 );
    float t = 0.05 + 0.03 * hash21( gl_FragCoord.xy ); // dithered: fewer steps without banding
    for ( int i = 0; i < 72; ++i )
    {
        vec3 x = ro + rd * t;
        // the coral's cell: a ring along the flight and a sector round the wall, every ring turned half a sector;
        // near a border the neighbouring ring and sector are measured too, so no coral is cut there
        float zs = x.z / Seg;
        float seg0 = floor( zs + 0.5 );
        float d = 1e9, lvl = 0.0, hc_best = 0.0;
        for ( int k = 0; k < 4; ++k )
        {
            if ( k >= 2 && abs( zs - seg0 ) < 0.22 )
                continue; // far from the ring's border: its own ring only
            float seg = seg0 + ( k >= 2 ? ( zs > seg0 ? 1.0 : -1.0 ) : 0.0 );
            float th = atan( x.y, x.x ) - roll - 0.5 * seg * 6.2831853 / NS;
            float u = th * NS / 6.2831853;
            if ( ( k & 1 ) == 1 && abs( u - floor( u + 0.5 ) ) < 0.22 )
                continue; // far from the sector's border: its own sector
            float sec = floor( u + 0.5 ) + ( ( k & 1 ) == 1 ? ( u > floor( u + 0.5 ) ? 1.0 : -1.0 ) : 0.0 );
            float hc = fract( sin( seg * 12.9898 + mod( sec, NS ) * 78.233 ) * 43758.5453 );
            float ca = ( sec + 0.3 * ( hc - 0.5 ) ) * 6.2831853 / NS;
            vec2  xy = rot2( ca + roll + 0.5 * seg * 6.2831853 / NS ) * x.xy; // the sector's centre on +x
            // the coral grows from the wall inward: its own y axis points to the line of flight
            vec3 q = vec3( xy.y, RW - xy.x, x.z - ( seg + 0.35 * ( fract( hc * 7.3 ) - 0.5 ) ) * Seg );
            q.xz = rot2( 6.2831853 * fract( hc * 3.1 ) ) * q.xz;
            float dk = coral( q, ang, len * ( 0.75 + 0.45 * fract( hc * 5.7 ) ), levels, hc );
            if ( dk < d )
            {
                d = dk;
                lvl = gLevel;
                hc_best = hc;
            }
        }
        float hc = hc_best;
        float lv = lvl / 6.0;
        float g = 1.0 / ( 1.0 + pow( max( d, 0.0 ) * 18.0, 2.0 ) );
        float fade = exp( -0.08 * t ) * smoothstep( 0.05, 0.5, t );
        col += famLight( fh, 0.2 + 0.6 * hc, 0.1 + 0.5 * lv * lv ) * g * fade * 0.12;
        t += clamp( 0.6 * d, 0.035, 0.3 );
        if ( t > 30.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
