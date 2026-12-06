#version 330 core
/*****************************************************************************\
 *                              AuroraCoronaRays.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AURORA CORONA RAYS: the aurora's corona seen straight overhead: rays of light run outward from one point high in
 *  the sky in every direction, and round it curtains fold and unfold, their folds following the melody.
 *
 *  The rays are noise that changes fast round the point and slowly along each ray (the angle enters as a point on a
 *  circle, so the rays close without a seam); the curtains are bands at a radius that ripples round the point, lit
 *  from within by the rays and fading outward.  The light is shades of one colour family from the photo, lighter
 *  low and deeper high.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody[96] -> the curtains' folding: deeper folds as the melody rises (smoothed)
 *    audioSwell      -> the light's strength
 *    audioAdvance    -> the rays flow outward and the curtains turn (integrated)
 *
 *  Knobs: rayP (how fine the rays are), curtainP (how many curtains), hueP.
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

uniform float rayP;     ///< Ray knob: how fine the rays are, 0..1.
uniform float curtainP; ///< Curtain knob: how many curtains, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A mean of the melody ring's newest samples that glides: each sample weighs by its continuous age (whole steps
 * plus the step under way, audioMelodyPhase), rising over the first two steps and falling to nothing at the
 * window's end, the sounding samples only, with a small prior at 0.5 so silence eases in and out.
 *
 * @param n  The window in samples, at most 96. (in)
 *
 * @return
 *   The pitch, 0..1 (0.5 when nothing sounds).
 *
 * Until 02.12.2026 the newest sample came in at full weight, so the mean jumped every 80 ms, and some scenes
 * read the ring from its write head -- the oldest sample, the next to be overwritten (docs/engine-internals.md (78)).
 **/
float melodyWindow( float n )
{
    int   hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    float s = 0.0, w = 0.0;
    for ( int j = 0; j < 96; ++j )
    {
        float a = float( j ) + ph;
        if ( a >= n )
            break;
        float m = audioMelody[( hi + 95 - j ) % 96];
        float wj = smoothstep( 0.0, 2.0, a ) * ( n - a ) * step( 0.001, m );
        s += wj * m;
        w += wj;
    }
    float w0 = 0.025 * n * n; // the prior: 5 % of the full window's weight
    return ( s + 0.5 * w0 ) / ( w + w0 );
}

/**  The melody's recent mean: the sounding samples of the ring, triangle-weighted toward the newest.
 *
 * @return
 *   The pitch, 0..1 (0.5 when nothing sounds).
 **/
float melodyMean()
{
    return melodyWindow( 48.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float K = 14.0 + 14.0 * clamp( rayP, 0.0, 1.0 );
    float NC = floor( 2.0 + 2.0 * clamp( curtainP, 0.0, 1.0 ) );
    float run = 0.05 * sceneTime + 0.2 * audioAdvance;
    float fold = 0.04 + 0.12 * melodyMean();
    float glow = 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    vec2  c = vec2( 0.08 * sin( 0.3 * run ), 0.12 + 0.05 * cos( 0.23 * run ) );
    vec2  d = p - c;
    float r = length( d ), th = atan( d.y, d.x );
    vec2  ring = vec2( cos( th ), sin( th ) );
    float rays = valueNoise2( ring * K + vec2( 0.0, 0.3 * log( r + 0.05 ) - 0.5 * run ) );
    rays = pow( smoothstep( 0.3, 0.9, rays ), 1.5 ) * ( 0.6 + 0.4 * valueNoise2( ring * 2.0 * K + 13.0 ) );
    vec3 col = famCol( fh, 0.45 ) * 0.02;
    col += famLight( fh, 0.35, 0.3 ) * rays * exp( -r / 0.6 ) * 0.5 * glow;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        if ( fk >= NC )
            break;
        float rc = 0.22 + 0.22 * fk + fold * sin( 3.0 * th + run + 1.7 * fk )
                   + 0.5 * fold * sin( 7.0 * th - 1.3 * run + fk );
        float x = ( r - rc ) / ( 0.05 + 0.02 * fk );
        float band = exp( -x * x ) * ( 0.4 + 0.6 * rays ) + 0.4 * smoothstep( 0.0, -1.0, x ) * exp( x * 0.8 ) * rays;
        col += famCol( fh, 0.25 + 0.5 * fk / NC ) * band * 0.7 * glow;
    }
    col += famLight( fh, 0.5, 0.8 ) * exp( -r * r / 0.002 ) * 0.4 * glow;
    finish( famExpose( col, 2.20, 0.90, 0.00, fh ) );
}
