#version 330 core
/*****************************************************************************\
 *                              ChaoticQuiltPatterns.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAOTIC QUILT PATTERNS: Field and Golubitsky's chaotic quilts: a chaotic map on a torus whose attractor has the
 *  symmetry of a wallpaper -- a square tile of veils, knots and lace that repeats without seams over the whole
 *  picture -- reshaping with the chords, its parameter set changing with the sections, the view drifting slowly
 *  over it.
 *
 *  The map is x' = m x + lambda sin 2 pi x + alpha sin 2 pi x cos 2 pi y + beta sin 4 pi x + gamma sin 6 pi x cos 4
 *  pi y (and the same with x and y swapped), wrapped onto the unit square; its density is gathered over time in a
 *  field of the scene's own, one torus tile, which the picture repeats.  The density is shown in shades of one
 *  colour family from the photo, the densest lace near white.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section brings another quilt (cross-faded over six seconds)
 *    audioHarmAdvance   -> the quilt's parameters glide a little with the chords: the lace reshapes
 *    audioAdvance       -> the view drifts over the quilt (integrated)
 *    audioSwell         -> the glow
 *
 *  Knobs: tileP (the tiles' size on screen), glowP (how far the glow spreads), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float tileP; ///< Tile knob: the tiles' size on screen, 0..1.
uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 256 256 20 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
/**  A quilt's parameters.
 *
 * @param k  Which quilt (any whole number; the list repeats). (in)
 * @param p  lambda, alpha, beta, gamma. (out)
 * @param m  The map's integer stretch. (out)
 **/
void quiltParams( float k, out vec4 p, out float m )
{
    float j = mod( k, 4.0 );
    if ( j < 0.5 )
    {
        p = vec4( -0.59, 0.2, 0.1, -0.33 );
        m = 2.0;
    }
    else if ( j < 1.5 )
    {
        p = vec4( -0.2, -0.1, 0.1, -0.25 );
        m = 0.0;
    }
    else if ( j < 2.5 )
    {
        p = vec4( 0.25, -0.3, 0.2, 0.3 );
        m = 1.0;
    }
    else
    {
        p = vec4( -0.253, 0.216, -0.274, 0.252 );
        m = 1.0;
    }
}

/**  One step of the quilt's map, wrapped onto the unit square.
 *
 * @param z  The point. (in)
 * @param p  lambda, alpha, beta, gamma. (in)
 * @param m  The map's integer stretch. (in)
 *
 * @return
 *   The next point.
 **/
vec2 quiltMap( vec2 z, vec4 p, float m )
{
    const float TP = 6.2831853;
    vec2        s1 = sin( TP * z ), c1 = cos( TP * z );
    vec2        s2 = sin( 2.0 * TP * z ), s3 = sin( 3.0 * TP * z ), c2 = cos( 2.0 * TP * z );
    vec2        n = m * z + p.x * s1 + p.y * s1 * c1.yx + p.z * s2 + p.w * s3 * c2.yx;
    return fract( n );
}

/**  The density of one quilt's orbit near a place on the torus: a fresh stretch, gathered.
 *
 * @param x0   The place (in the unit square). (in)
 * @param k    Which quilt. (in)
 * @param sig  The glow's width. (in)
 *
 * @return
 *   The gathered density.
 **/
float gatherQuilt( vec2 x0, float k, float sig )
{
    vec4  p;
    float m;
    quiltParams( k, p, m );
    p.x += 0.03 * sin( 0.6 * max( audioHarmAdvance, 0.0 ) );
    vec2 z = vec2( hash11( stateFrame * 0.731 + 0.1 ), hash11( stateFrame * 0.373 + 0.7 ) );
    for ( int i = 0; i < 16; ++i )
        z = quiltMap( z, p, m );
    float acc = 0.0;
    for ( int i = 0; i < 2000; ++i )
    {
        z = quiltMap( z, p, m );
        vec2 d = ( fract( z - x0 + 0.5 ) - 0.5 ) / sig; // (the torus: the nearest copy)
        acc += exp( -dot( d, d ) );
    }
    return acc;
}

/**  The state pass: the density of one torus tile, with a fresh stretch of the orbit(s) blended in.
 *
 * @return
 *   The density, 0, 0, 1.
 **/
vec4 stateStep()
{
    vec2  x0 = ( vec2( stCell() ) + 0.5 ) / stateRes;
    float sig = ( 1.5 + 1.5 * clamp( glowP, 0.0, 1.0 ) ) / stateRes.y;
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float acc = 0.0;
    if ( m < 0.999 )
        acc += ( 1.0 - m ) * gatherQuilt( x0, max( audioSectionPrev, 0.0 ), sig );
    if ( m > 0.001 )
        acc += m * gatherQuilt( x0, max( audioSectionId, 0.0 ), sig );
    float old = stateFrame < 0.5 ? acc / ( 2000.0 * 3.14159265 * sig * sig ) : stAt( stCell() ).r;
    return vec4( mix( old, acc / ( 2000.0 * 3.14159265 * sig * sig ), 0.03 ), 0.0, 0.0, 1.0 ); // the density relative
                                                                                               // to an even spread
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
    float tile = 0.5 + 0.35 * clamp( tileP, 0.0, 1.0 );
    vec2  drift = vec2( 0.6, 0.25 ) * ( 0.005 * sceneTime + 0.02 * audioAdvance );
    vec2  uv = p / tile + drift;
    float dens = stLin( fract( uv ) * stateRes ).r;
    float lit = clamp( ( log( dens + 0.05 ) - log( 0.3 ) ) / ( log( 6.0 ) - log( 0.3 ) ), 0.0, 1.0 ); // log: the lace
                                                                                                      // shows over the
                                                                                                      // haze
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.2 + 0.6 * lit ) * lit * glow;
    col = mix( col, famLight( fh, 0.6, 0.9 ), smoothstep( 0.75, 1.0, lit ) * 0.6 );
    col += famCol( fh, 0.45 ) * 0.015;
    finish( famExpose( col, 1.20, 1.00, 0.00, fh ) );
}
