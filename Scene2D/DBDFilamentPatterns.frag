#version 330 core
/*****************************************************************************\
 *                              DBDFilamentPatterns.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DBD FILAMENT PATTERNS: a dielectric barrier discharge seen through its glass: thousands of tiny glowing
 *  filaments that arrange themselves -- into a hexagonal array at one voltage, into winding stripes at another, and
 *  into rotating spirals when the section turns -- flickering softly, violet.
 *
 *  The filaments sit on a hexagonal lattice; each shows where the active pattern allows it: everywhere for the
 *  array, along the crests of a slowly drifting stripe field for the stripes, along logarithmic spiral arms for the
 *  spirals; the patterns cross-fade.  Each filament's flicker rides slow noise.  The violet is pulled a little
 *  toward the photo's hue.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell         -> the voltage: the array melts into stripes as the music swells
 *    audioSectionId/Age -> every other section the filaments gather into spirals (cross-faded over six seconds)
 *    audioAdvance       -> the stripes drift and the spirals turn (integrated)
 *
 *  Knobs: cellP (the filaments' spacing), glowP (how far their glow spreads), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).

uniform float cellP; ///< Cell size knob, 0..1.
uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2       p = screenP();
    float      fh = famHue();
    float      vh = fract( 0.78 + 0.3 * ( fract( fh - 0.78 + 0.5 ) - 0.5 ) );
    float      S = 0.022 + 0.014 * clamp( cellP, 0.0, 1.0 );
    float      spread = 0.6 + 0.8 * clamp( glowP, 0.0, 1.0 );
    float      volt = smoothstep( 0.3, 0.7, clamp( audioSwell, 0.0, 1.0 ) );
    float      m = smoothstep( 0.0, 6.0, audioSectionAge );
    float      spir = mix( mod( max( audioSectionPrev, 0.0 ), 2.0 ), mod( max( audioSectionId, 0.0 ), 2.0 ), m );
    float      run = 0.05 * sceneTime + 0.2 * audioAdvance;
    vec2       g = p / S;
    const vec2 R = vec2( 1.0, 1.7320508 );
    vec2       qa = mod( g, R ) - 0.5 * R, qb = mod( g - 0.5 * R, R ) - 0.5 * R;
    vec2       q = dot( qa, qa ) < dot( qb, qb ) ? qa : qb;
    vec2       c = ( g - q ) * S; // the filament's place
    float      hf = hash21( floor( ( g - q ) * 2.0 + 0.5 ) );
    // where the patterns allow a filament
    float stripes = smoothstep( 0.55, 0.85,
                                0.5
                                    + 0.5
                                          * sin( 14.0 * ( c.y + 0.25 * fbm( 2.0 * c + vec2( 0.1 * run, 0.0 ) ) )
                                                 + 2.0 * fbm( 1.3 * c - 0.05 * run ) ) );
    float rc = max( length( c ), 1e-3 );
    float arms = smoothstep( 0.5, 0.85, 0.5 + 0.5 * cos( 3.0 * atan( c.y, c.x ) + 9.0 * log( rc ) - 2.0 * run ) );
    float allow = mix( mix( 1.0, stripes, 0.75 + 0.25 * volt ), arms, spir );
    float flick = 0.65 + 0.35 * valueNoise2( vec2( hf * 50.0, 0.6 * sceneTime + 2.0 * run ) );
    float d = length( q ) * S;
    float fil = exp( -pow( d / ( 0.0028 + 0.0012 * hf ), 2.0 ) ) + 0.4 * exp( -d / ( 0.005 * spread ) );
    vec3  col = famCol( vh, 0.45 ) * 0.02 + famLight( vh, 0.3 + 0.4 * hf, 0.45 ) * fil * allow * flick * 1.8;
    finish( famExpose( col, 6.53, 0.80, 0.03, fh ) );
}
