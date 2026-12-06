#version 330 core
/*****************************************************************************\
 *                              GroupOrbitTracer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GROUP ORBIT TRACER: a single wandering point and all its images under a symmetry group draw glowing trails -- a
 *  rosette of comets tracing mirrored curves round the centre -- and with each section the group changes (three-,
 *  four-, five-, six- or eight-fold with mirrors), the old figure fading as the new one appears.
 *
 *  For a mirror group the distance from a place to the nearest image of a curve equals the distance between both
 *  folded into one mirror sector, so the trail is drawn there once: its last sixty-four positions, joined, fading
 *  with age, the head bright. The trails are shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section changes the symmetry group (cross-faded over six seconds)
 *    audioAdvance       -> the point wanders (integrated)
 *    audioSwell         -> the trails' glow
 *
 *  Knobs: trailP (how long the trails are), sizeP (the figure's size), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float trailP; ///< Trail knob: how long the trails are, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A place folded into one mirror sector of the dihedral group with n rotations.
 *
 * @param q  The place. (in)
 * @param n  The order of the rotations. (in)
 *
 * @return
 *   The folded place.
 **/
vec2 foldD( vec2 q, float n )
{
    float sec = 6.2831853 / n;
    float a = abs( mod( atan( q.y, q.x ), sec ) - 0.5 * sec );
    return length( q ) * vec2( cos( a ), sin( a ) );
}

/**  The wandering point's place at a time.
 *
 * @param t     The time along its path. (in)
 * @param size  The figure's size. (in)
 *
 * @return
 *   The place.
 **/
vec2 wander( float t, float size )
{
    return size
           * ( vec2( 0.55 * sin( 1.3 * t + 0.4 ), 0.42 * sin( 1.7 * t ) )
               + 0.15 * vec2( sin( 3.1 * t ), cos( 2.3 * t ) ) );
}

/**  The trail's light at a place, for one group.
 *
 * @param p     The place. (in)
 * @param n     The group's rotation order. (in)
 * @param t0    The point's time now. (in)
 * @param span  The trail's length in time. (in)
 * @param size  The figure's size. (in)
 *
 * @return
 *   The light.
 **/
float trail( vec2 p, float n, float t0, float span, float size )
{
    vec2  q = foldD( p, n );
    float best = 9.0, age = 1.0;
    vec2  prev = foldD( wander( t0, size ), n );
    for ( int i = 1; i <= 64; ++i )
    {
        float u = float( i ) / 64.0;
        vec2  pt = foldD( wander( t0 - span * u, size ), n );
        vec2  ab = pt - prev, ap = q - prev;
        // A long segment is a chord the folded path does not take; it fades out between 0.08 and 0.12 (since
        // 04.12.2026: cut off at 0.1, the segments of a trail switched on and off as its pace went over and under the
        // bound -- 14 frames of a blinking tile in 22 s at the centre on the bench with the event piece).
        float hh = clamp( dot( ap, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 );
        float d = length( ap - ab * hh ) + 0.2 * smoothstep( 0.0064, 0.0144, dot( ab, ab ) );
        if ( d < best )
        {
            best = d;
            age = u;
        }
        prev = pt;
    }
    // the head: the way it goes in a thirtieth of a second (some 0.007 of its time), not a point -- as a point of
    // radius 0.009 it jumped twice its size a frame and blinked (04.12.2026)
    vec2  h0 = foldD( wander( t0, size ), n ), h1 = foldD( wander( t0 - 0.007, size ), n );
    vec2  hb = h0 - h1, hp = q - h1;
    vec2  hd = hp - hb * clamp( dot( hp, hb ) / max( dot( hb, hb ), 1e-8 ), 0.0, 1.0 );
    float head = exp( -dot( hd, hd ) / 0.00008 );
    return ( exp( -pow( best / 0.003, 2.0 ) ) + 0.25 * exp( -best / 0.02 ) ) * ( 1.0 - 0.75 * age ) + head * 1.5;
}

/**  A group from the list.
 *
 * @param k  Which (any whole number; the list repeats). (in)
 *
 * @return
 *   Its rotation order.
 **/
float groupN( float k )
{
    float j = mod( k, 5.0 );
    return j < 0.5 ? 3.0 : j < 1.5 ? 4.0
                       : j < 2.5   ? 5.0
                       : j < 3.5   ? 6.0
                                   : 8.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float span = 5.0 + 4.0 * clamp( trailP, 0.0, 1.0 );
    float size = 0.9 + 0.4 * clamp( sizeP, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float n_a = groupN( max( audioSectionPrev, 0.0 ) ), n_b = groupN( max( audioSectionId, 0.0 ) );
    float t0 = 0.15 * sceneTime + 0.6 * audioAdvance;
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float l = ( 1.0 - m ) * trail( p, n_a, t0, span, size ) + m * trail( p, n_b, t0, span, size );
    vec3  col = famCol( fh, 0.45 ) * 0.015 + famLight( fh, 0.5, 0.5 ) * l * glow;
    finish( famExpose( col, 6.11, 0.90, 0.00, fh ) );
}
