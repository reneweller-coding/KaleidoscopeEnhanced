#version 330 core
/*****************************************************************************\
 *                              SmokeRingGates.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SMOKE RING GATES: a flight through a procession of smoke rings, each turning about its own core and fraying as
 *  it ages; a new ring is blown into the distance at every bar, a big one at every new phrase, and the rings drift
 *  toward the eye while the flight runs on through them, past a procession of fainter rings standing along the way.
 *
 *  A small field of the scene's own keeps the last sixteen rings -- each its birth, the flight's place then, its
 *  size and its seed -- written into the next slot when the bar phase wraps or a phrase begins.  A ring is a torus
 *  seen from its axis: its density falls off from the core circle, its smoke is noise wound round the core (turning
 *  with the ring), its edge frays and thins with age.  The smoke is lit in shades of one colour family from the
 *  photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase  -> every bar blows a new ring into the distance
 *    audioPhrasePos -> every new phrase blows a big one
 *    audioAdvance   -> the flight through the rings (integrated)
 *    audioSwell     -> the light on the smoke
 *
 *  Knobs: sizeP (the rings' size), frayP (how fast they fray), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float frayP; ///< Fray knob: how fast they fray, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 17 1 60 32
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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The state pass: sixteen ring slots and a seventeenth that remembers the last bar phase, the rings so far and the
 * phrase position.
 *
 * @return
 *   A ring: its birth (s), the flight's place then, its size, its seed; or the bookkeeping: last bar phase, rings
 *   so far, last phrase position, 1.
 **/
vec4 stateStep()
{
    int   j = stCell().x;
    float bp = clamp( audioBarPhase, 0.0, 1.0 ), pp = clamp( audioPhrasePos, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return j == 16 ? vec4( bp, 0.0, pp, 1.0 ) : vec4( -100.0, 0.0, 0.0, 0.0 );
    vec4 book = texelFetch( texState, ivec2( 16, 0 ), 0 );
    bool phrase = pp < book.z - 0.5;
    bool drop = bp < book.x - 0.5 || phrase;
    if ( j == 16 )
        return vec4( bp, drop ? mod( book.y + 1.0, 1600.0 ) : book.y, pp, 1.0 );
    if ( drop && j == int( mod( book.y, 16.0 ) ) )
        return vec4( stateFrame / 60.0, 0.25 * sceneTime + 0.9 * audioAdvance, phrase ? 1.0 : 0.6,
                     fract( book.y * 0.618034 ) );
    return texelFetch( texState, ivec2( j, 0 ), 0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2        p = screenP();
    float       fh = famHue();
    const float F = 1.1, Z0 = 7.0, V = 0.5;
    float       fly = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       now = ( stateFrame - 1.0 + stateFrac ) / 60.0; // the newest step's time carried on
    float       size = 0.65 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    float       fray = 0.5 + 0.8 * clamp( frayP, 0.0, 1.0 );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        col = famCol( fh, 0.4 ) * 0.03;
    // the procession: fainter rings standing every few steps along the way, so the way is never empty
    float k0 = floor( fly / 2.2 ) + 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        float k = k0 + float( i );
        float dz = k * 2.2 - fly;
        vec2  w = p * dz / F;
        float rho = length( w ), d = rho - size * 0.9;
        float smoke = fbm( w / max( rho, 1e-4 ) * 2.5 + vec2( d * 9.0, 0.3 * sceneTime ) + k * 7.0 );
        float dens = exp( -pow( d / 0.07, 2.0 ) ) * ( 0.4 + 0.9 * smoke );
        col += famLight( fh, 0.3 + 0.4 * fract( k * 0.618 ), 0.4 ) * dens * smoothstep( 0.05, 0.6, dz )
               * exp( -0.12 * dz ) * glow * 0.35;
    }
    for ( int j = 0; j < 16; ++j )
    {
        vec4  rg = texelFetch( texState, ivec2( j, 0 ), 0 );
        float age = now - rg.x;
        if ( age < 0.0 || age > 40.0 )
            continue;
        float dz = rg.y + Z0 - V * age - fly; // the ring's depth now
        if ( dz < 0.05 || dz > 14.0 )
            continue;
        vec2  w = p * dz / F;
        float R = size * rg.z * ( 1.0 + 0.04 * age );
        float th0 = 0.05 + 0.025 * age * fray; // the smoke spreads as it ages
        float rho = length( w );
        float d = rho - R;
        vec2  dir = w / max( rho, 1e-4 );
        float spin = 1.5 * age + 6.2831853 * rg.w;
        float smoke = fbm( dir * 2.5 + vec2( d * 9.0 * cos( spin ), d * 9.0 * sin( spin ) ) + rg.w * 11.0 );
        float dens = exp( -pow( d / th0, 2.0 ) ) * ( 0.4 + 0.9 * smoke ) * exp( -0.06 * age * fray );
        float fade = smoothstep( 0.05, 0.6, dz ) * exp( -0.08 * dz ) * smoothstep( 0.0, 1.5, age );
        col += famLight( fh, 0.3 + 0.4 * rg.w, 0.4 ) * dens * fade * glow * 0.9;
    }
    col += famLight( fh, 0.5, 0.6 ) * exp( -length( p ) * 5.0 ) * 0.15;
    finish( col );
}
