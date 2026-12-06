#version 330 core
/*****************************************************************************\
 *                              DinoflagellateWakeField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DINOFLAGELLATE WAKE FIELD: unseen swimmers cross dark water full of dinoflagellates, and every one leaves a
 *  glowing wake -- a bright track along its path and the two arms of a Kelvin wedge opening behind it -- the wakes
 *  crossing one another and fading as the water settles.
 *
 *  Each swimmer's path is the melody: the track behind it rises and falls with the smoothed pitches of the last
 *  moments, so the newest notes are nearest the swimmer.  The wake's arms open at the Kelvin angle (19.5 degrees)
 *  from the track and fade with the time since the swimmer passed.  The glow is shades of one colour family from
 *  the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody[96] -> the swimmers' paths follow the melody (smoothed over eight ages)
 *    audioSwell      -> how many swimmers there are (they fade in and out one by one)
 *    audioAdvance    -> the swimmers swim (integrated)
 *
 *  Knobs: wakeP (how long the wakes last), swimP (how far the melody sways the paths), hueP.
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

uniform float wakeP; ///< Wake knob: how long the wakes last, 0..1.
uniform float swimP; ///< Swim knob: how far the melody sways the paths, 0..1.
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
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

vec4 gMelA = vec4( 0.5 ); ///< the melody at ages 0..3, smoothed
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

/**  The melody along a track: the eight ages joined smoothly.
 *
 * @param u  The place along the track, 0 (now) .. 1 (the oldest age). (in)
 *
 * @return
 *   The pitch, 0..1.
 **/
float melodyAt( float u )
{
    float x = clamp( u, 0.0, 1.0 ) * 7.0;
    int   i = int( min( floor( x ), 6.0 ) );
    return mix( melAge( i ), melAge( i + 1 ), smoothstep( 0.0, 1.0, x - float( i ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    melodyControls();
    float       n = 4.0 + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    float       L = 1.0 + 0.6 * clamp( wakeP, 0.0, 1.0 ); // how far behind the wake still glows
    float       sway = 0.12 + 0.18 * clamp( swimP, 0.0, 1.0 );
    float       swim = 0.05 * sceneTime + 0.2 * audioAdvance;
    const float KT = 0.3541; // tan of the Kelvin angle, 19.5 degrees
    vec3        col = famCol( fh, 0.45 ) * 0.02 * ( 0.6 + 0.8 * fbm( 3.0 * p + 0.05 * swim ) );
    for ( int i = 0; i < 8; ++i )
    {
        float fi = float( i );
        float wi = clamp( n - fi, 0.0, 1.0 );
        if ( wi <= 0.0 )
            break;
        float hi = fract( sin( fi * 12.9898 ) * 43758.5453 );
        float dirn = mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0;
        vec2  q = rot2( 0.5 * ( hi - 0.5 ) ) * p;
        q.x *= dirn;
        // the swimmer crosses, far enough out on both sides that its whole wake has left the screen before it returns
        float span = 2.0 + 2.0 * L;
        float hx = -1.0 - L + mod( swim * ( 0.6 + 0.4 * hi ) + span * hi, span );
        float back = hx - q.x; // how far behind the swimmer
        if ( back < 0.0 || back > L )
            continue;
        float u = back / L;
        float base = 0.6 * ( hi - 0.5 );
        float y = base + sway * ( melodyAt( u ) - 0.5 ) * 2.0;
        float d = q.y - y;
        float fade = exp( -1.6 * u ) * smoothstep( 0.0, 0.02, back );
        float track = exp( -pow( d / 0.004, 2.0 ) ) + 0.3 * exp( -abs( d ) / 0.02 );
        float arm = exp( -pow( ( abs( d ) - KT * back ) / ( 0.006 + 0.02 * u ), 2.0 ) ) * smoothstep( 0.0, 0.1, back );
        col += famLight( fh, 0.3 + 0.4 * hi, 0.5 * ( 1.0 - u ) ) * ( 1.3 * track + arm ) * fade * wi;
    }
    finish( famExpose( col, 3.60, 0.80, 0.03, fh ) );
}
