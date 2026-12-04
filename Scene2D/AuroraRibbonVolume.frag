#version 330 core
/*****************************************************************************\
 *                              AuroraRibbonVolume.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AURORA RIBBON VOLUME: ribbons of light like the polar aurora, waving through an endless dark space in every
 *  direction -- no sky, no ground -- curtain after curtain, each bright along its lower hem and fading upward in
 *  fine rays.
 *
 *  Three families of curtains hang in three tilted directions, stacked without end; each curtain's hem waves. One
 *  colour family from the photo, the hems paler than the veils above them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody[96] -> the hems' wave is the melody itself: the last eight seconds of the tune, smoothed, drawn
 *    along
 *                       the curtains (mirrored, so the curve has no seam), sliding on as the tune goes on
 *    audioSwell      -> the curtains' brightness
 *    audioAdvance    -> the drift and the rays' flicker running along the curtains (integrated)
 *
 *  Knobs: waveP (how far the hems swing), rayP (how fine the rays), hueP.  Distinct from the aurora scenes with sky
 *  and earth.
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
uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (lets a scrolling trace move
                                ///< smoothly).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP; ///< Wave knob.
uniform float rayP;  ///< Ray knob: how fine the rays, 0..1.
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

vec4 gMelA = vec4( 0.5 ); ///< the melody at ages 0..3, smoothed (set per pixel before the march)
vec4 gMelB = vec4( 0.5 ); ///< the melody at ages 4..7

/** The melody at eight ages: triangle-weighted means over the ring, the sounding samples only. */
void melodyControls()
{
    // Each age's window is a triangle over the samples' continuous ages (whole steps plus the step under way), the
    // newest fading in and the oldest out: until 02.12.2026 the samples moved from one window to the next in whole
    // steps, every age jumped every 80 ms, and the ring was read from its write head (docs/engine-internals.md (78)).
    int   hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    float g[8];
    for ( int k = 0; k < 8; ++k )
    {
        float c = 12.0 * float( k ) + 5.5;
        float s = 0.0, w = 0.0;
        for ( int t = 0; t < 13; ++t )
        {
            int j = 12 * k - 1 + t;
            if ( j < 0 )
                continue;
            float a = float( j ) + ph;
            float m = audioMelody[( hi + 95 - j ) % 96];
            float wj = max( 6.5 - abs( a - c ), 0.0 ) * smoothstep( 0.0, 2.0, a )
                       * ( 1.0 - smoothstep( 93.0, 95.0, a ) ) * step( 0.001, m );
            s += wj * m;
            w += wj;
        }
        g[k] = ( s + 0.5 * 2.0 ) / ( w + 2.0 ); // a prior of 5 % of a full window (42) at 0.5
    }
    gMelA = vec4( g[0], g[1], g[2], g[3] );
    gMelB = vec4( g[4], g[5], g[6], g[7] );
}

/**  The smoothed melody at one of the eight ages.
 *
 * @param i  The age's number, 0..7. (in)
 *
 * @return
 *   The pitch.
 **/
float melAge( int i )
{
    vec4 v = i < 4 ? gMelA : gMelB;
    int  j = i < 4 ? i : i - 4;
    return j == 0 ? v.x : j == 1 ? v.y
                      : j == 2   ? v.z
                                 : v.w;
}

/**  The melody curve at a place along the curtain: the eight ages joined smoothly, mirrored so it has no seam.
 *
 * @param u  The place (any value). (in)
 *
 * @return
 *   The pitch, 0..1 (0.5 when none sounds).
 **/
float melodyAt( float u )
{
    float a = abs( fract( u ) * 2.0 - 1.0 ) * 7.0;
    float k = floor( a ), f = smoothstep( 0.0, 1.0, a - k );
    int   i0 = int( k ), i1 = min( i0 + 1, 7 );
    return mix( melAge( i0 ), melAge( i1 ), f );
}

/**  One family of curtains: planes across n, stacked every 5 units, each hanging along v with its hem waving.
 *
 * @param x     The point. (in)
 * @param n     The curtains' normal. (in)
 * @param v     Their hanging direction. (in)
 * @param amp   How far the hems swing. (in)
 * @param rays  The rays' fineness. (in)
 * @param run   The rays' flicker phase. (in)
 * @param seed  The family's own offset. (in)
 * @param hem   Returns how close to the hem (1 at the hem). (out)
 *
 * @return
 *   The curtain's light at the point.
 **/
float curtains( vec3 x, vec3 n, vec3 v, float amp, float rays, float run, float seed, out float hem )
{
    vec3  u = cross( n, v );
    float pu = dot( x, u ), pv = dot( x, v ), pn = dot( x, n );
    float k = floor( pn / 5.0 + 0.5 + seed );
    float sheet = pn - ( k - seed ) * 5.0 + 0.6 * sin( 0.21 * pu + 1.7 * k ) + 0.3 * sin( 0.47 * pu + k );
    // the hem: the melody's curve along the curtain, stacked every 7 units up the hanging direction
    float m = melodyAt( pu / 26.0 + 0.37 * k + seed );
    float edge = pv + amp * ( m - 0.5 ) * 3.0 + 0.5 * sin( 0.13 * pu + 2.3 * k );
    float e = edge - 7.0 * floor( edge / 7.0 ); // height above the hem, 0..7
    hem = exp( -e * 1.4 );
    float veil = smoothstep( 0.0, 0.2, e ) * exp( -e * 0.35 ) * smoothstep( 7.0, 6.0, e );
    float ray = 0.55 + 0.45 * sin( rays * pu + 3.0 * sin( 0.3 * pu + run + k ) );
    return exp( -pow( sheet / 0.3, 2.0 ) ) * veil * ray * ( 0.5 + 2.0 * hem );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    melodyControls();
    float amp = 0.5 + 0.7 * clamp( waveP, 0.0, 1.0 );
    float rays = 3.0 + 4.0 * clamp( rayP, 0.0, 1.0 );
    float bright = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float run = 0.5 * audioAdvance + 0.05 * sceneTime;
    float drift = 0.25 * sceneTime + 1.0 * audioAdvance;
    vec3  ro = vec3( 0.7 * sin( 0.03 * drift ), 0.5 * cos( 0.025 * drift ), drift );
    vec3  rd = normalize( vec3( p, 1.0 ) );
    rd.xz = rot2( 0.5 * sin( 0.017 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.3 * sin( 0.013 * sceneTime + 1.0 ) ) * rd.yz;
    rd.xy = rot2( 0.01 * sceneTime ) * rd.xy;
    const vec3 N1 = vec3( 0.8, 0.0, 0.6 ), V1 = vec3( 0.0, 1.0, 0.0 );
    const vec3 N2 = vec3( -0.36, 0.48, 0.8 ), V2 = vec3( 0.8, 0.6, 0.0 );
    const vec3 N3 = vec3( 0.0, 0.8, -0.6 ), V3 = vec3( 0.0, 0.6, 0.8 );
    vec3       col = vec3( 0.0 );
    float      t = 0.2;
    for ( int i = 0; i < 64; ++i )
    {
        vec3  x = ro + rd * t;
        float h1, h2, h3;
        float c1 = curtains( x, N1, V1, amp, rays, run, 0.0, h1 );
        float c2 = curtains( x, N2, V2, amp, rays, run, 0.33, h2 );
        float c3 = curtains( x, N3, V3, amp, rays, run, 0.71, h3 );
        float fade = exp( -0.11 * t );
        col += ( famLight( fh, 0.2 + 0.3 * h1, 0.5 * h1 ) * c1 + famLight( fh, 0.45 + 0.3 * h2, 0.5 * h2 ) * c2
                 + famLight( fh, 0.7 + 0.3 * h3, 0.5 * h3 ) * c3 )
               * fade * 0.2;
        t += 0.25 + 0.012 * t;
    }
    col *= bright;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
