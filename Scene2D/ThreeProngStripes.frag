#version 330 core
/*****************************************************************************\
 *                              ThreeProngStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THREE PRONG STRIPES: broad stripes over the whole plane whose direction field has places where three stripes
 *  meet instead of two, and others where a stripe turns round on itself: the zeros and the poles of a quadratic
 *  differential, whose leaves (the curves along which it is real) are the stripes' directions.
 *
 *  Six such places travel slowly; the stripes have to follow, they bend, are cut off, grow on into gaps, join at
 *  the prongs and part there again, like the ridges of a fingertip that is never finished.  The stripes are a field
 *  of the scene's own: every cell asks its neighbours along the direction to be like it and those half a stripe
 *  across to be its opposite.  The light stripes are windows onto one world, the dark ones onto another, and the
 *  two slide against each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the way of the six places and the worlds' sliding (integrated)
 *    audioHarmAdvance -> all directions turn together (integrated)
 *    audioBassSlow    -> the light stripes grow broader than the dark ones
 *    audioSwell       -> how round the stripes stand
 *
 *  Knobs: wideP (the stripes' width), roamP (how far the places travel), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float wideP; ///< Wide knob: the stripes' width.
uniform float roamP; ///< Roam knob: how far the places travel.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 400 225 90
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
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
uniform vec3 startSeed; ///< Three random numbers of this appearance.
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  The stripes' direction at a place: half the angle of a product of the places' directions.
 *
 * @param z  The place, in field heights from the middle. (in)
 *
 * @return
 *   A unit vector along the stripe (its sign means nothing).
 **/
vec2 leafAt( vec2 z )
{
    float t = 0.07 * sceneTime + 0.2 * audioAdvance, far1 = 0.75 + 0.5 * clamp( roamP, 0.0, 1.0 );
    vec2  f = vec2( 1.0, 0.0 );
    for ( int k = 0; k < 6; ++k )
    {
        float n = float( k ), side = mod( n, 2.0 ) < 0.5 ? 1.0 : -1.0;
        vec2  a = far1
                  * vec2( 0.72 * cos( t * ( 0.6 + 0.09 * n ) * side + 1.05 * n + 6.2831853 * startSeed.x ),
                          0.42 * sin( t * ( 0.75 - 0.07 * n ) + 2.3 * n + 6.2831853 * startSeed.y ) );
        vec2  d = z - a;
        d /= max( length( d ), 1e-4 );
        f = cxMul( f, vec2( d.x, side * d.y ) );
    }
    float an = -0.5 * atan( f.y, f.x ) + 0.35 * audioHarmAdvance + 0.03 * sceneTime + 6.2831853 * startSeed.z;
    return vec2( cos( an ), sin( an ) );
}

/**  One step of the field.
 *
 * @return
 *   The stripes, -1 to 1 (r).
 **/
vec4 stateStep()
{
    vec2  c = vec2( stCell() ) + 0.5;
    float wide = 30.0 + 12.0 * clamp( wideP, 0.0, 1.0 ); // cells from stripe to stripe
    vec2  t = leafAt( ( c - 0.5 * stateRes ) / stateRes.y ), n = vec2( -t.y, t.x );
    if ( stateFrame < 0.5 )
        return vec4( cos( 6.2831853 * dot( c, vec2( 0.6, 0.8 ) ) / wide ), 0.0, 0.0, 1.0 );
    float own = stAt( stCell() ).r, sum = 0.0;
    for ( int i = -1; i <= 1; ++i )
    {
        float s = float( i ) * 0.3 * wide;
        sum -= stLin( c + s * t + 0.5 * wide * n ).r + stLin( c + s * t - 0.5 * wide * n ).r;
        sum += 0.6 * ( stLin( c + s * t + wide * n ).r + stLin( c + s * t - wide * n ).r );
    }
    for ( int i = 1; i <= 3; ++i )
    {
        float s = float( i ) * 0.19 * wide;
        sum += stLin( c + s * t ).r + stLin( c - s * t ).r;
    }
    sum += 0.6 * ( stLin( c + 0.14 * wide * n ).r + stLin( c - 0.14 * wide * n ).r );
    float want = tanh( 0.3 * sum + 0.55 * ( clamp( audioBassSlow, 0.0, 1.0 ) - 0.25 ) );
    return vec4( mix( own, want, 0.055 ), 0.0, 0.0, 1.0 );
}

/**  The stripes' height at a place, by a cubic spline, so that their edges run round.
 *
 * @param c  The place in cells. (in)
 *
 * @return
 *   The height, -1 to 1.
 **/
float ridgeAt( vec2 c )
{
    vec2 q = c - 0.5, k = floor( q ), f = q - k, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * ( 2.0 - f ), w2 = 2.0 / 3.0 - 0.5 * g * g * ( 2.0 - g ),
         w3 = f * f * f / 6.0;
    vec2 a = w0 + w1, b = w2 + w3, at0 = k - 0.5 + w1 / a, at1 = k + 1.5 + w3 / b;
    return a.y * ( a.x * stLin( at0 ).r + b.x * stLin( vec2( at1.x, at0.y ) ).r )
           + b.y * ( a.x * stLin( vec2( at0.x, at1.y ) ).r + b.x * stLin( at1 ).r );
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
    vec2  c = ( 0.84 * p ) * stateRes.y + 0.5 * stateRes;
    float h = ridgeAt( c ), e = 2.5;
    vec2  rise = vec2( ridgeAt( c + vec2( e, 0.0 ) ) - ridgeAt( c - vec2( e, 0.0 ) ),
                       ridgeAt( c + vec2( 0.0, e ) ) - ridgeAt( c - vec2( 0.0, e ) ) )
                 / ( 2.0 * e );
    float steep = max( length( rise ), 1e-3 ), px = 0.84 * stateRes.y / resolution.y;
    float way = h / steep; // cells to the stripe's edge
    float run = 0.03 * sceneTime + 0.08 * audioAdvance, fh = famHue();
    vec2  slide = run * vec2( cos( 6.28 * startSeed.x ), sin( 6.28 * startSeed.x ) );
    float high = 0.6 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    float light = dot( rise, vec2( 0.6, -0.8 ) ) * 7.0;
    vec3  one = richOf( 0.5 + 0.62 * p + slide - 0.12 * rise, 1.8 ),
          two = richOf( 0.2 + 0.62 * rot2( 1.1 ) * p - slide + 0.12 * rise, 1.8 );
    one *= 1.4 / ( 0.45 + luma( one ) ); // the photo's lights stay below white
    float where = 0.5 + 0.5 * sin( 2.1 * p.x + 1.7 * p.y + 5.0 * run );
    vec3  up = mix( one,
                    mix( famCol( fh, 0.2 ), famLight( fract( fh + 0.08 ), 0.6, 0.65 ), smoothstep( 0.3, 0.8, where ) )
                        * ( 0.25 + 1.1 * luma( one ) ),
                    0.58 );
    vec3  low = mix( two,
                     mix( famCol( fract( fh + 0.48 ), 0.4 ), famCol( fract( fh + 0.6 ), 0.6 ),
                          smoothstep( 0.3, 0.8, where ) )
                         * ( 0.12 + 0.9 * luma( two ) ),
                     0.6 )
                * 0.55;
    up *= clamp( 0.85 - high * light + 0.25 * h, 0.3, 1.9 );
    low *= clamp( 0.95 + 0.7 * high * light, 0.3, 1.8 ) * ( 0.45 + 0.55 * smoothstep( 0.0, 5.5, -way ) );
    vec3 col = mix( low, up, smoothstep( -0.8 * px, 0.8 * px, way ) );
    finish( col );
}
