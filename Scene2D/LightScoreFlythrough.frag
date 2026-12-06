#version 330 core
/*****************************************************************************\
 *                              LightScoreFlythrough.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT SCORE FLYTHROUGH: a score laid out in space and coming toward the eye: every note played appears at the
 *  far end of a dark plane, at a lane set by its pitch, and travels toward the viewer as it ages -- long notes
 *  drawn as bands of light, short ones as sparks -- so the last seconds of the melody stream past underfoot, over
 *  the faint staff lines and the bar lines of the plane.
 *
 *  The notes come from the melody's ring of recent pitches, moving on smoothly between its samples: consecutive
 *  samples of nearly the same pitch join into a band, others stand alone as sparks; their depth is their age, their
 *  lane their pitch measured from the melody's recent mean in its recent spread. Distinct from PianoRollWaterfall,
 *  which is flat.  The light is shades of one colour family from the photo, by pitch.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody[96] -> the notes: bands and sparks at their pitches' lanes, streaming toward the eye
 *    audioOnset      -> the far end flashes softly where new notes enter (light)
 *    audioSwell      -> the notes' glow
 *
 *  Knobs: laneP (how wide the lanes spread), heightP (the eye's height over the plane), hueP.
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
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float laneP;   ///< Lane knob: how wide the lanes spread, 0..1.
uniform float heightP; ///< Height knob, 0..1.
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

/**  The melody's recent mean pitch and spread, every sample weighted by a window over its age so that samples enter
 * and leave without a jump.
 *
 * @param hi  The ring's next write index. (in)
 * @param ph  The progress toward the next sample (0..1). (in)
 *
 * @return
 *   x the mean, y the spread (at least 0.03).
 **/
vec2 melodyFrame( int hi, float ph )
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
    return vec2( mean, max( sqrt( max( s2 / max( n, 0.01 ) - mean * mean, 0.0 ) ), 0.03 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    float       spread = 0.9 + 0.6 * clamp( laneP, 0.0, 1.0 );
    float       eye = 0.3 + 0.25 * clamp( heightP, 0.0, 1.0 );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    int         hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float       ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    vec2        mf = melodyFrame( hi, ph );
    const float HZ = 0.05, F = 1.4, DZ = 0.09; // horizon, focal length, depth per sample
    vec3        col = famCol( fh, 0.45 ) * 0.015;
    // the plane's horizon glow, flashing softly as notes enter
    col += famCol( fh, 0.5 ) * exp( -pow( ( p.y - HZ ) / 0.04, 2.0 ) ) * ( 0.06 + 0.2 * clamp( audioOnset, 0.0, 1.0 ) );
    // the plane: five staff lines along the depth and a bar line every second, flowing toward the eye with the notes
    if ( p.y < HZ - 0.002 )
    {
        float z = eye * F / ( HZ - p.y );
        float x = p.x * z / F;
        float pw = 1.5 * z / F / resolution.y;
        float lane = 0.25 * spread;
        float staff = exp( -pow( ( abs( fract( x / lane + 0.5 ) - 0.5 ) * lane ) / pw, 2.0 ) )
                      * step( abs( x ), 2.1 * lane );
        float u = ( z + 12.5 * DZ * sceneTime ) / ( 12.5 * DZ );
        float du = z * z / ( eye * F ) / resolution.y / ( 12.5 * DZ ); // a pixel in u (no fwidth inside the branch)
        float barl = exp( -pow( ( 0.5 - abs( fract( u ) - 0.5 ) ) / ( 1.5 * du ), 2.0 ) )
                     * step( abs( x ), 2.1 * lane );
        col += famCol( fh, 0.5 ) * ( staff * 0.12 + barl * 0.06 ) * smoothstep( 9.0, 3.0, z )
               * smoothstep( 0.3, 1.0, z );
    }
    vec2  prev = vec2( 0.0 );
    float mprev = 0.0;
    for ( int k = 0; k < 96; ++k )
    {
        float age = float( k ) + ph;
        float m = audioMelody[( hi + 95 - k ) % 96];
        float rel = clamp( ( m - mf.x ) / ( 2.0 * mf.y ), -1.2, 1.2 );
        float z = 9.0 - age * DZ; // newest far, oldest near
        vec2  sp = vec2( rel * 0.5 * spread, -eye ) / z * F + vec2( 0.0, HZ );
        float fade = smoothstep( 0.4, 1.2, z ) * smoothstep( 0.0, 1.0, age ) * ( 0.35 + 0.65 * age / 96.0 );
        if ( k > 0 && m > 0.001 && mprev > 0.001 )
        {
            bool  band = abs( m - mprev ) < 0.03;
            vec2  ab = sp - prev, ap = p - prev;
            float d = length( ap - ab * clamp( dot( ap, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 ) );
            float w = 0.012 / z;
            float g = band ? exp( -pow( d / w, 2.0 ) ) + 0.3 * exp( -d / ( 3.0 * w ) ) : 0.0;
            col += famLight( fh, 0.3 + 0.4 * clamp( 0.5 + 0.5 * rel, 0.0, 1.0 ), 0.4 ) * g * fade * glow;
        }
        if ( m > 0.001 && ( mprev < 0.001 || abs( m - mprev ) >= 0.03 ) )
        { // a change of note: a spark
            float d = length( p - sp );
            float w = 0.02 / z;
            col += famLight( fh, 0.3 + 0.4 * clamp( 0.5 + 0.5 * rel, 0.0, 1.0 ), 0.8 )
                   * ( exp( -pow( d / w, 2.0 ) ) * 1.4 + 0.2 * exp( -d / ( 3.0 * w ) ) ) * fade * glow;
        }
        prev = sp;
        mprev = m;
    }
    finish( famExpose( col, 7.00, 0.70, 0.05, fh ) );
}
