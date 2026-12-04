#version 330 core
/*****************************************************************************\
 *                              AuroraTubeFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AURORA TUBE FLIGHT: curtains of aurora close round the flight path into a tube of light: bands of fine rays,
 *  bright at their core and fading at their edges, winding round and along the tube, and the melody makes them wave
 *  -- each curtain's sway at a depth is the melody's pitch of as long ago as that depth.
 *
 *  The curtains lie on the tube's wall at their angles, each a soft band with fine rays along it and a halo; their
 *  sway follows the melody's ring of recent pitches (moving on smoothly between its samples), measured from its
 *  recent mean in its recent spread, with a slow drift of their own.  Two shades of one colour family from the
 *  photo, the core and the edge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody[96] -> the curtains wave with the melody: nearer the newer notes, farther the older
 *    audioAdvance    -> the flight (integrated)
 *    audioSwell      -> the curtains' glow
 *
 *  Knobs: curtainP (how many curtains), swayP (how far they wave), hueP.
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

uniform float curtainP; ///< Curtain knob: how many curtains, 0..1.
uniform float swayP;    ///< Sway knob: how far they wave, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The melody's recent mean pitch and spread, every sample weighted by a window over its age so that samples enter
 * and leave without a jump.
 *
 * @param hi  The ring's next write index. (in)
 * @param ph  The progress toward the next sample (0..1). (in)
 *
 * @return
 *   x the mean, y the spread (at least 0.03), z how far to trust them (0..1, by the weight of the notes heard).
 **/
vec3 melodyFrame( int hi, float ph )
{
    float s = 0.0, s2 = 0.0, n = 0.0;
    for ( int k = 0; k < 96; ++k )
    {
        float m = audioMelody[( hi + 95 - k ) % 96];
        float w = sin( 3.14159265 * clamp( ( float( k ) + ph ) / 96.0, 0.0, 1.0 ) ) * step( 0.001, m );
        s += w * m;
        s2 += w * m * m;
        n += w;
    }
    // (eased in with the weight of the notes heard: switched at a weight of 0.01 the mean went from 0.5 to the first
    // note after a pause in one frame -- 04.12.2026)
    float mean = mix( 0.5, s / max( n, 1e-4 ), smoothstep( 0.0, 0.5, n ) );
    // The trust grows with the weight of the notes in the window: when the first note came after a pause, the mean
    // went from 0.5 to that note and the spread from its floor to the note's distance in one frame, and every
    // curtain swung to the other side of the tube -- two jumps on the catalogue bench with the event piece
    // (04.12.2026).
    return vec3( mean, max( sqrt( max( s2 / max( n, 0.01 ) - mean * mean, 0.0 ) ), 0.03 ), smoothstep( 0.5, 6.0, n ) );
}

/**  The melody's pitch so long ago, relative to its mean (0 where no note sounded).
 *
 * @param age  The age in samples. (in)
 * @param hi   The ring's next write index. (in)
 * @param ph   The progress toward the next sample. (in)
 * @param mf   The mean and spread (and their trust, unused here). (in)
 *
 * @return
 *   The pitch, relative (about -1..1).
 **/
float melodyAt( float age, int hi, float ph, vec3 mf )
{
    // One sample behind the newest (age + 1 - ph): read at its true age, the newest sample stood in the picture at
    // full the frame it arrived -- where a note began or changed, the curtains nearest the eye leapt, every 80 ms
    // anew (three jumps in 77 s on the bench with the event piece, 04.12.2026).  Shifted by one sample the value
    // glides: at the arrival every sample moves up by one and the reading stays where it was.
    float k = clamp( max( age, 0.0 ) + 1.0 - ph, 0.0, 93.99 );
    int   k0 = int( floor( k ) );
    float m0 = audioMelody[( hi + 95 - k0 ) % 96], m1 = audioMelody[( hi + 94 - k0 ) % 96];
    float r0 = m0 > 0.001 ? ( m0 - mf.x ) / ( 2.0 * mf.y ) : 0.0,
          r1 = m1 > 0.001 ? ( m1 - mf.x ) / ( 2.0 * mf.y ) : 0.0;
    return clamp( mix( r0, r1, fract( k ) ), -1.2, 1.2 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       Y = z + fly;
    float       NC = floor( 6.0 + 4.0 * clamp( curtainP, 0.0, 1.0 ) );
    float       sway = 0.2 + 0.3 * clamp( swayP, 0.0, 1.0 );
    int         hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float       ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    vec3        mf = melodyFrame( hi, ph );
    // nearer the newer notes, smoothed over a few samples so the notes' steps become waves
    float mel = 0.0;
    for ( int t = -4; t <= 4; ++t )
        mel += melodyAt( z * 7.0 + 1.5 * float( t ), hi, ph, mf ) * ( 5.0 - abs( float( t ) ) ) / 25.0;
    mel *= ( 1.0 - smoothstep( 6.0, 11.0, z ) ) * mf.z; // far down the curtains hang still
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  core = famLight( fh, 0.3, 0.5 ), edge = famLight( fh, 0.75, 0.5 );
    vec3  col = famCol( fh, 0.4 ) * 0.02;
    float px = 1.0 / ( r * resolution.y );
    for ( int c = 0; c < 10; ++c )
    {
        float fc = float( c );
        if ( fc >= NC )
            break;
        float phi = fc * 6.2831853 / NC + 0.35 * Y + 0.3 * sin( 0.21 * Y + 1.9 * fc + 0.05 * sceneTime )
                    + sway * mel * ( fract( fc * 0.5 ) < 0.25 ? 1.0 : -1.0 );
        float d = abs( mod( a - phi + 3.14159265, 6.2831853 ) - 3.14159265 );
        float w_b = 0.16 + 0.06 * sin( 0.4 * Y + fc );
        float band = exp( -pow( d / w_b, 2.0 ) );
        float rays = 0.55
                     + 0.45 * pow( 0.5 + 0.5 * sin( a * 90.0 + 3.0 * sin( 0.7 * Y + fc ) ), 3.0 )
                           * ( 1.0 - smoothstep( 0.004, 0.02, px ) );
        float t = clamp( d / w_b, 0.0, 1.0 );
        col += mix( core, edge, t ) * band * rays * 0.6 + core * exp( -d / ( 3.0 * w_b ) ) * 0.06;
    }
    col += mix( core, edge, 0.5 ) * 0.05; // the veil between the curtains
    col *= glow * exp( -0.06 * z );
    col += famLight( fh, 0.5, 0.6 ) * exp( -r * 8.0 ) * 0.3;
    finish( col );
}
