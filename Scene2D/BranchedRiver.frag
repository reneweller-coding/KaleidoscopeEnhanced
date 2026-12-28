#version 330 core
/*****************************************************************************\
 *                              BranchedRiver.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRANCHED RIVER: a broad even light runs through a medium that is only slightly uneven -- and yet does not spread
 *  evenly.
 *
 *  Every gentle hollow bends it a little together, and after a while it gathers in branches like a river's arms,
 *  that split and meet and split again (a flow found for electrons, for sea waves and for light in a soap film).  A
 *  field of the scene's own follows the wave from row to row, each row made from the two before it.  The picture is
 *  the map of that light: a sheet for every doubling, one lying on the other like the bands of an agate, each cut
 *  from its own piece of the photo's world.  The medium wanders, the arms sway, tear off and grow together, and the
 *  sheets walk from the arms out over the whole plane.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the medium's way under the light (integrated)
 *    audioMidSlow  -> how strongly the medium bends the light: nearer to its source it begins to branch
 *    audioSwell    -> how high the sheets lie on each other
 *
 *  Knobs: roughP (how large the medium's hollows are), bandP (how many sheets lie on each other), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float roughP; ///< Rough knob: how large the medium's hollows are.
uniform float bandP;  ///< Band knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 256 240 32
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

/**  The medium's thickness: a few long waves in all directions, whole numbers of them across the field.
 *
 * @param c  The place in cells. (in)
 *
 * @return
 *   About -2 to 2.
 **/
float mediumAt( vec2 c )
{
    float t = 0.3 * sceneTime + 0.6 * audioAdvance, v = 0.0;
    float grain = 0.95 - 0.3 * clamp( roughP, 0.0, 1.0 );
    for ( int i = 0; i < 12; ++i )
    {
        float f = float( i ), an = 3.14159265 * ( f + hash11( f + 0.31 ) ) / 12.0;
        float len = ( 0.075 + 0.075 * hash11( f + 5.7 ) ) * grain; // radians to a cell
        float across = floor( len * cos( an ) * 384.0 / 6.2831853 + 0.5 );
        v += sin( 6.2831853 * ( across * c.x / 384.0 + hash11( f + 2.2 + 20.0 * startSeed.y ) ) + len * sin( an ) * c.y
                  - t * ( 0.4 + 0.8 * hash11( f + 9.1 ) ) );
    }
    return 0.41 * v;
}

/**  One step of the field: every row from the two above it (the wave equation for light that runs one way, by a
 * scheme that neither gains nor loses).
 *
 * @return
 *   The wave (rg), the light smoothed over its neighbourhood (b), the medium (a).
 *
 * In a step only every third row moves on, the next one in the next step: so a row always finds the two before it as
 * one and the same wave left them.  All rows at once would mix waves of different ages, and that grows.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float v = mediumAt( vec2( ip ) );
    vec4  old = stAt( ip );
    vec2  w = vec2( 1.0, 0.0 );
    if ( ip.y > 0 && mod( stateFrame - float( ip.y ) + 768.0, 3.0 ) > 0.5 )
        w = old.rg;
    else if ( ip.y > 0 )
    {
        const float Spread = 0.6; // 1 / (2 k): how fast light runs apart sideways
        float       turn = ( 0.1 + 0.05 * clamp( audioMidSlow, 0.0, 1.0 ) ) * v;
        vec2        phase = vec2( cos( turn ), sin( turn ) );
        vec2        l = stAt( ip + ivec2( -1, -1 ) ).rg, r = stAt( ip + ivec2( 1, -1 ) ).rg;
        if ( ip.y == 1 )
            w = cxMul( phase, stAt( ip + ivec2( 0, -1 ) ).rg );
        else
        {
            vec2 b = stAt( ip + ivec2( 0, -2 ) ).rg;
            vec2 sum = cxMul( vec2( 1.0, -2.0 * Spread ), cxMul( phase, b ) )
                       + cxMul( vec2( 0.0, 2.0 * Spread ), l + r );
            w = cxMul( phase, cxMul( sum, vec2( 1.0, -2.0 * Spread ) ) ) / ( 1.0 + 4.0 * Spread * Spread );
        }
        if ( stateFrame < 0.5 )
            w = vec2( 1.0, 0.0 );
        float size = length( w );
        if ( size > 6.0 )
            w *= 6.0 / size;
    }
    float near4 = 0.25
                  * ( stAt( ip + ivec2( 1, 0 ) ).b + stAt( ip + ivec2( -1, 0 ) ).b + stAt( ip + ivec2( 0, 1 ) ).b
                      + stAt( ip + ivec2( 0, -1 ) ).b );
    return vec4( w, stateFrame < 0.5 ? 1.0 : mix( near4, dot( w, w ), 0.045 ), v );
}

/**  The light at a place, by a cubic spline, so that the sheets' borders have no corners.
 *
 * @param c  The place in cells. (in)
 *
 * @return
 *   The light, 1 on the average.
 **/
float lightAt( vec2 c )
{
    vec2 q = c - 0.5, k = floor( q ), f = q - k, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * ( 2.0 - f ), w2 = 2.0 / 3.0 - 0.5 * g * g * ( 2.0 - g ),
         w3 = f * f * f / 6.0;
    vec2 a = w0 + w1, b = w2 + w3, at0 = k - 0.5 + w1 / a, at1 = k + 1.5 + w3 / b;
    return max( a.y * ( a.x * stLin( at0 ).b + b.x * stLin( vec2( at1.x, at0.y ) ).b )
                    + b.y * ( a.x * stLin( vec2( at0.x, at1.y ) ).b + b.x * stLin( at1 ).b ),
                0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    const float Cells = 105.0; // cells to the picture's height
    float       tilt = 0.42 + 0.12 * sin( 0.03 * sceneTime + 6.2831853 * startSeed.x );
    vec2        p = screenP(), u = rot2( tilt ) * p;
    vec2        c = vec2( u.x * Cells + 192.0 + 1.5 * sceneTime, 150.0 - u.y * Cells );
    float       many = 0.7 + 0.4 * clamp( bandP, 0.0, 1.0 ), rise = 0.07 * sceneTime;
    float       h0 = log2( lightAt( c ) + 0.12 ), hx = log2( lightAt( c + vec2( 1.0, 0.0 ) ) + 0.12 ),
                hy = log2( lightAt( c + vec2( 0.0, 1.0 ) ) + 0.12 );
    float       level = many * h0 - rise, id = floor( level ), at = level - id;
    vec2        up = many * vec2( hx - h0, h0 - hy ); // toward the light, a cell's length
    float       steep = max( length( up ), 1e-4 ), px = Cells / resolution.y;
    float       below = at / steep, above = ( 1.0 - at ) / steep; // cells to the border below and to the one above
    vec2        dir = up / steep, lamp = rot2( tilt ) * vec2( -0.6, 0.8 );
    float       fh = famHue(), who = hash11( id + 3.7 ), kind = id - 3.0 * floor( id / 3.0 );
    vec3        photo = richOf( vec2( who, fract( who * 61.7 ) ) + 0.36 * rot2( 2.0 * who ) * u + 0.012 * up, 1.8 );
    photo *= 1.4 / ( 0.45 + luma( photo ) ); // its lights stay below white
    float l = luma( photo );
    vec3  tint = kind < 0.5 ? famCol( fh, 0.3 ) * 0.5 : kind < 1.5 ? famCol( fract( fh + 0.46 ), 0.7 )
                                                                   : famLight( fract( fh + 0.03 ), 0.8, 0.45 ) * 1.15;
    vec3  col = mix( photo, tint * ( 0.25 + 1.05 * l ), 0.72 );
    // the next sheet lies on this one and throws its shadow down from the lamp; this one's own edge is round and lit
    float high = 1.6 + 2.6 * clamp( audioSwell, 0.0, 1.0 );
    float shade = exp( -above / ( high * ( 1.0 + 0.7 * dot( dir, lamp ) ) ) )
                  * ( 1.0 - smoothstep( 0.0, 0.25, -h0 - 2.6 ) );
    col *= 1.0 - 0.72 * shade;
    float brim = exp( -below / 0.9 );
    col *= 1.0 - 1.1 * brim * dot( dir, lamp );
    col *= 0.8 + 0.14 * clamp( h0 + 1.5, 0.0, 4.0 );
    col = mix( col * 0.25, col, smoothstep( 0.0, 1.6 * px, min( below, above ) ) );
    finish( max( col, 0.0 ) );
}
