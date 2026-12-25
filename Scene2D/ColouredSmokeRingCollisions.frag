#version 330 core
/*****************************************************************************\
 *                              ColouredSmokeRingCollisions.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLOURED SMOKE RING COLLISIONS: smoke rings of two colours fly at each other head-on, meet, and in the meeting
 *  spread outward into one wide ring that frays into a wreath of small vortex rings, the two colours mixing round
 *  it; every phrase a new pair collides, at several places and sizes.
 *
 *  The rings travel along the line of sight's side, so they are seen nearly edge-on as ellipses; after the
 *  collision the merged ring grows and its rim breaks into lobes that grow into the wreath; the smoke is noise
 *  along the tube.  Two colours from the photo's colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> every phrase a pair of rings flies in, collides, spreads into a wreath and fades
 *    audioBass      -> the rings' size (softened by the swell)
 *    audioAdvance   -> the smoke stirs (integrated)
 *
 *  Knobs: sizeP (the rings' size), frayP (how many lobes the wreath has), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioBass;      ///< Bass band level (60-150 Hz), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float frayP; ///< Fray knob: how many lobes the wreath has, 0..1.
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

/**  One ring's smoke at a place.
 *
 * @param d      The place relative to the ring's centre. (in)
 * @param R      The ring's radius. (in)
 * @param tilt   How far the ring is turned toward the eye (0 edge-on .. 1 face-on). (in)
 * @param lobes  The fraying's number of lobes. (in)
 * @param fray   How far the rim has frayed. (in)
 * @param stir   The smoke's stir. (in)
 *
 * @return
 *   x the smoke, y the angle round the ring (0..1).
 **/
vec2 ring( vec2 d, float R, float tilt, float lobes, float fray, float stir )
{
    vec2  e = d / vec2( R * ( 0.25 + 0.75 * tilt ), R );
    float r = length( e ), an = atan( e.y, e.x );
    float rim = 1.0 + 0.12 * fray * sin( lobes * an + stir );
    float tube = abs( r - rim ) * R;
    float w = 0.02 + 0.03 * fray;
    float sm = exp( -pow( tube / w, 2.0 ) )
               * ( 0.6 + 0.4 * valueNoise2( e / max( r, 1e-3 ) * ( 6.0 + 3.0 * r ) + vec2( 0.7, 0.7 ) * stir ) );
    sm += fray * 0.6 * exp( -pow( tube / ( 0.6 * w ), 2.0 ) ) * smoothstep( 0.7, 1.0, sin( lobes * an + stir ) );
    return vec2( sm, an / 6.2831853 + 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float R0 = ( 0.18 + 0.08 * clamp( sizeP, 0.0, 1.0 ) )
               * ( 0.85 + 0.3 * mix( sw, clamp( audioBassSlow, 0.0, 1.0 ), 0.4 ) );
    float lobes = floor( 8.0 + 6.0 * clamp( frayP, 0.0, 1.0 ) );
    float stir = 0.2 * sceneTime + 0.8 * audioAdvance;
    vec3  c_a = famLight( fh, 0.2, 0.2 ), c_b = famLight( fh, 0.8, 0.2 );
    vec3  col = famCol( fh, 0.45 ) * 0.02;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float u = fract( audioPhrasePos + 0.33 * fk ); // each pair's own place in the cycle
        float sc = 1.0 - 0.3 * fk;
        vec2  c = vec2( 0.5 * ( fk - 1.0 ), 0.25 * sin( 1.7 * fk + 0.5 ) );
        float R = R0 * sc;
        float life = smoothstep( 0.0, 0.1, u ) * ( 1.0 - smoothstep( 0.85, 1.0, u ) );
        if ( u < 0.5 )
        {
            float x = ( 0.5 - u ) * 2.0 * 0.6 * sc; // the two rings fly in
            vec2  a = ring( p - c + vec2( x, 0.0 ), R, 0.25, lobes, 0.0, stir );
            vec2  b = ring( p - c - vec2( x, 0.0 ), R, 0.25, lobes, 0.0, stir + 2.0 );
            col += ( c_a * a.x + c_b * b.x ) * life;
        }
        else
        {
            float g = ( u - 0.5 ) * 2.0; // merged: growing and fraying
            vec2  m = ring( p - c, R * ( 1.0 + 1.3 * g ), 0.25 + 0.5 * g, lobes, smoothstep( 0.0, 0.6, g ), stir );
            vec3  mixc = mix( c_a, c_b, 0.5 + 0.5 * sin( 6.2831853 * m.y * 3.0 + stir ) * smoothstep( 0.0, 0.3, g ) );
            col += mixc * m.x * life * ( 2.0 - smoothstep( 0.0, 0.4, g ) ); // (it starts as the two rings' sum)
        }
    }
    finish( famExpose( col, 5.31, 0.80, 0.03, fh ) );
}
