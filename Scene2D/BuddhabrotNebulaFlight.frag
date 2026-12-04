#version 330 core
/*****************************************************************************\
 *                              BuddhabrotNebulaFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BUDDHABROT NEBULA FLIGHT: the Buddhabrot -- the density of all escaping orbits of z <- z^2 + c -- as a nebula in
 *  three dimensions: each orbit point stands as deep as its orbit took to escape, so the short, wild orbits form a
 *  veil in front and the long, patient ones the glowing core behind; the eye circles the nebula slowly.
 *
 *  The density is gathered over time in the state field: every step draws a dozen parameters near the Mandelbrot
 *  set's rim (on the cardioid and the main bulb, where the orbits are long), runs their orbits and adds each
 *  point's light to the cells it falls near, while the old light fades.  Three exposures as three shades, like the
 *  Nebulabrot.  One colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass/Mid/High -> the three exposures' iteration limits (short, middle, long orbits)
 *    audioAdvance       -> the eye's slow circling (integrated)
 *    audioSwell         -> the nebula's glow
 *
 *  Knobs: depthP (how deep the escape time stretches the nebula), glowP (how far each point's light spreads), hueP.
 *  Distinct from BuddhabrotCosmicGhost, which is flat.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float depthP; ///< Depth knob, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 400 225 20
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


// ---- the scene's own field (state pass) ----
/**  An integer hash (Wellons' lowbias32).
 *
 * @param x  The input. (in)
 *
 * @return
 *   A well mixed 32-bit value.
 **/
uint stHashU( uint x )
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}
/**  A random number for this step, the same in every cell (state pass).
 *
 * @param k  Which of the step's random streams. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float stRandStep( int k )
{
    return float( stHashU( uint( stateFrame ) * 8u + uint( k ) + 0x9e3779b9u ) >> 8u ) / 16777216.0;
}
/**  A cell wrapped into the field (the field is a torus).
 *
 * @param ip  The cell, anywhere. (in)
 *
 * @return
 *   The same cell inside 0..stateRes-1.
 *
 * The wrap uses floor, not %: GLSL leaves % undefined for a negative operand, and NVIDIA's -1 % 200 read a cell in
 * the middle of the field (a rotor-router grew four discs from one source).
 **/
ivec2 stWrap( ivec2 ip )
{
    vec2 s = stateRes;
    return ivec2( vec2( ip ) - s * floor( ( vec2( ip ) + 0.5 ) / s ) );
}
/**  The field at a cell, wrapped around.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cell's state from the last step.
 **/
vec4 stAt( ivec2 ip )
{
    return texelFetch( texState, stWrap( ip ), 0 );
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
/**  The field filtered at a coordinate in cells (linear, wrapped).
 *
 * @param c  The coordinate in cells (cell centres at .5). (in)
 *
 * @return
 *   The interpolated state.
 *
 * Outside the state pass it lies between the step before and the newest by the share of the next step already due
 * (stateFrac): the field takes its steps at its own rate, and shown as the newest alone it moved on unevenly -- one
 * step in one frame, two in the next (WaveSpeedPhotoTank, the shimmer measure 0.85 on the catalogue bench, 04.12.2026).
 **/
vec4 stLin( vec2 c )
{
    vec4 now = texture( texState, c / stateRes );
    return statePass == 1 ? now : mix( texture( texStatePrev, c / stateRes ), now, clamp( stateFrac, 0.0, 1.0 ) );
}
/**  The eye and the projection of an orbit point onto the state field.
 *
 * @param z      The orbit point. (in)
 * @param depth  Its depth (from the escape time). (in)
 * @param eye    The eye. (in)
 * @param fw     The view direction. (in)
 * @param rt     The screen's right. (in)
 * @param up     The screen's up. (in)
 *
 * @return
 *   The cell coordinate (xy) and the distance in front of the eye (z).
 **/
vec3 projectB( vec2 z, float depth, vec3 eye, vec3 fw, vec3 rt, vec3 up )
{
    vec3  v = vec3( z.x + 0.4, z.y, depth ) - eye;
    float d = max( dot( v, fw ), 0.05 );
    vec2  s = vec2( dot( v, rt ), dot( v, up ) ) / d * 1.0;
    return vec3( ( s / vec2( stateRes.x / stateRes.y, 1.0 ) + 0.5 ) * stateRes, d );
}

/**  One gathering step for this cell: a dozen fresh orbits splatted (as a gather) into the faded old light.
 *
 * @return
 *   The three exposures' light.
 **/
vec4 stateStep()
{
    vec2  here = vec2( stCell() ) + 0.5;
    float orbit = 0.02 * sceneTime + 0.08 * audioAdvance;
    vec3  eye = vec3( 2.3 * sin( orbit ), 0.6 * sin( 0.6 * orbit ), -2.3 * cos( orbit ) );
    vec3  fw = normalize( vec3( 0.0, 0.0, 0.0 ) - eye );
    vec3  rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up = cross( rt, fw );
    float stretch = 1.2 + 1.6 * clamp( depthP, 0.0, 1.0 );
    float sig = 1.3 + 1.6 * clamp( glowP, 0.0, 1.0 );
    vec3  limits = vec3( 12.0, 26.0, 52.0 )
                   * ( 0.8
                       + 0.4
                             * vec3( clamp( audioBass, 0.0, 1.0 ), clamp( audioMid, 0.0, 1.0 ),
                                     clamp( audioHigh, 0.0, 1.0 ) ) );
    vec3  acc = vec3( 0.0 );
    for ( int k = 0; k < 16; ++k )
    {
        // a parameter near the set's rim: on the cardioid or the period-2 bulb, pushed out a little
        float th = 6.2831853 * stRandStep( k );
        float out_ = 0.004 + 0.08 * stRandStep( k + 20 ) * stRandStep( k + 40 );
        vec2  c = stRandStep( k + 60 ) < 0.7
                      ? ( 0.5 * vec2( cos( th ), sin( th ) ) - 0.25 * vec2( cos( 2.0 * th ), sin( 2.0 * th ) ) )
                            * ( 1.0 + out_ )
                      : vec2( -1.0, 0.0 ) + ( 0.25 + out_ ) * vec2( cos( th ), sin( th ) );
        // its escape time
        vec2  z = vec2( 0.0 );
        float esc = 0.0;
        for ( int i = 0; i < 64; ++i )
        {
            z = vec2( z.x * z.x - z.y * z.y, 2.0 * z.x * z.y ) + c;
            if ( dot( z, z ) > 4.0 )
            {
                esc = float( i + 1 );
                break;
            }
        }
        if ( esc < 3.0 )
            continue;
        float depth = ( esc / 64.0 - 0.3 ) * stretch;
        vec3  band = step( vec3( esc ), limits ); // which exposures this orbit belongs to
        z = vec2( 0.0 );
        for ( int i = 0; i < 64; ++i )
        {
            if ( float( i ) >= esc - 1.0 )
                break;
            z = vec2( z.x * z.x - z.y * z.y, 2.0 * z.x * z.y ) + c;
            vec3 pr = projectB( z, depth, eye, fw, rt, up );
            vec2 d = ( here - pr.xy ) / ( sig * 3.0 / pr.z );
            // (a point at or behind the eye is not drawn: its depth was held at 0.05 and it stood as a blob of fifty
            // times its size and light in the frame it passed the eye -- 03.12.2026)
            acc += band * exp( -dot( d, d ) ) * ( 3.0 / pr.z ) * smoothstep( 0.05, 0.3, pr.z );
        }
    }
    vec4 old = stateFrame < 0.5 ? vec4( 0.0 ) : stAt( stCell() );
    return vec4( old.rgb * 0.985 + acc * 0.12, 1.0 );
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
    vec2  cc = ( p / vec2( stateRes.x / stateRes.y, 1.0 ) + 0.5 ) * stateRes;
    vec3  d = stLin( cc ).rgb;
    vec3  lit = 1.0 - exp( -d * ( 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) );
    vec3  col = famCol( fh, 0.2 ) * lit.r * 0.6 + famCol( fh, 0.55 ) * lit.g * 0.7 + famLight( fh, 0.85, 0.5 ) * lit.b;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
