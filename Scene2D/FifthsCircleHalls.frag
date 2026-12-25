#version 330 core
/*****************************************************************************\
 *                              FifthsCircleHalls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIFTHS CIRCLE HALLS: twelve glowing halls stand round a rotunda in the order of the circle of fifths; the view
 *  stands at its centre facing the hall of the current key, and when the music modulates it turns and glides to the
 *  neighbouring hall; each hall shows a different stretch of the photo through its arch, lit by how strongly its
 *  note sounds.
 *
 *  The key's direction is the strength-weighted mean of the twelve pitch classes placed on the circle of fifths
 *  (smoothed over a second or two in a small field of the scene's own), so the view turns smoothly; the halls are
 *  arched openings in a panorama round the eye, with pillars between them.  The photo's colours, calmed toward one
 *  family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma[12] -> the key: the view turns to its hall; each hall lights with its own note (smoothed)
 *    audioSwell      -> the halls' light
 *
 *  Knobs: archP (the arches' height), fovP (how wide the view is), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                               ///< 0..1 level.
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values, C .. B), 0..1.
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).

uniform float archP; ///< Arch knob: the arches' height, 0..1.
uniform float fovP;  ///< Fov knob: how wide the view is, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 13 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The state pass: each pitch class's strength smoothed over a second or two (cells 0..11), and in cell 12 the
 * view's heading toward the key on the circle of fifths, unwrapped, turning at most 0.6 rad a second and the less
 * the vaguer the key.
 *
 * @return
 *   This cell's value in r, 0, 0, 1.
 *
 * The heading was atan( v ) of the classes' vector each frame: where no key stood out the vector came near zero, and
 * the whole hall turned in one frame (the recheck of the catalogue bench, 03.12.2026: the frame on the audio, V7d).
 **/
vec4 stateStep()
{
    int k = stCell().x;
    if ( k == 12 )
    {
        vec2 v = vec2( 0.0 );
        for ( int j = 0; j < 12; ++j )
        {
            float c = texelFetch( texState, ivec2( j, 0 ), 0 ).r;
            float fi = mod( float( j ) * 7.0, 12.0 );
            v += c * c * vec2( cos( 6.2831853 * fi / 12.0 ), sin( 6.2831853 * fi / 12.0 ) );
        }
        float target = atan( v.y, v.x + 1e-5 );
        if ( stateFrame < 1.5 )
            return vec4( target, 0.0, 0.0, 1.0 );
        float old = texelFetch( texState, ivec2( 12, 0 ), 0 ).r;
        float d = target - old;
        d -= 6.2831853 * floor( d / 6.2831853 + 0.5 );
        float sure = smoothstep( 0.02, 0.12, length( v ) );
        return vec4( old + clamp( d * 0.03, -0.01, 0.01 ) * sure, 0.0, 0.0, 1.0 );
    }
    float c = clamp( audioChroma[k], 0.0, 1.0 );
    float old = stateFrame < 0.5 ? c : texelFetch( texState, ivec2( k, 0 ), 0 ).r;
    return vec4( mix( old, c, 0.02 ), 0.0, 0.0, 1.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float fh = famHue();
    float arch_h = 0.2 + 0.15 * clamp( archP, 0.0, 1.0 );
    float fov = 0.9 + 0.5 * clamp( fovP, 0.0, 1.0 );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    // the key's direction on the circle of fifths (the state's cell 12, turning slowly)
    float       yaw = texelFetch( texState, ivec2( 12, 0 ), 0 ).r;
    float       a = yaw + p.x * fov;
    const float Sec = 0.5235988;
    float       j = floor( a / Sec + 0.5 );
    float       u = ( a - j * Sec ) / ( 0.5 * Sec );
    int         hall = int( mod( j, 12.0 ) );
    // the hall's pitch class: the inverse of the fifths order (7 x 7 = 49 = 1 mod 12)
    int   pc = int( mod( float( hall ) * 7.0, 12.0 ) );
    float lit = texelFetch( texState, ivec2( pc, 0 ), 0 ).r;
    float top = 0.1 + arch_h * sqrt( max( 1.0 - pow( u / 0.72, 2.0 ), 0.0 ) );
    float opening = smoothstep( 0.74, 0.7, abs( u ) ) * smoothstep( top + 0.01, top - 0.01, p.y )
                    * smoothstep( -0.42, -0.4, p.y );
    vec2  uv = vec2( float( hall ) / 12.0 + u * 0.035, 0.5 + p.y * 0.9 );
    vec3  view = tone( imgLod( uv, 1.0 ), fh ) * ( 0.25 + 1.2 * lit ) * glow;
    vec3  stone = famCol( fh, 0.4 ) * 0.04 * ( 0.7 + 0.3 * valueNoise2( vec2( a * 20.0, p.y * 20.0 ) ) );
    float rim = exp( -pow( ( abs( u ) - 0.72 ) / 0.02, 2.0 ) ) * step( p.y, top ) * step( -0.4, p.y )
                + exp( -pow( ( p.y - top ) / 0.006, 2.0 ) ) * step( abs( u ), 0.72 );
    vec3  col = mix( stone, view, opening );
    col += famLight( fh, 0.5, 0.6 ) * rim * ( 0.15 + 0.6 * lit );
    col += famCol( fh, 0.5 ) * 0.06 * exp( -pow( ( p.y + 0.42 ) / 0.01, 2.0 ) ); // the floor's edge
    finish( famExpose( col, 1.20, 1.00, 0.00, fh ) );
}
