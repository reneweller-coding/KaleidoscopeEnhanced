#version 330 core
/*****************************************************************************\
 *                              WaterRippleProjector.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WATER RIPPLE PROJECTOR: the theatre's water-ripple effect: two discs of rippled glass turn against each other in
 *  front of a lamp and throw a wandering net of water light over the whole wall.
 *
 *  Each disc focuses the lamp into a net of caustic lines (where its ripples' curvature bends the light together);
 *  the two nets, turning opposite ways, multiply into the familiar slowly drifting play of light on a ceiling over
 *  water.  The caustic of a ripple field h is 1 / |det(I + d Hess h)|, computed from the ripples' second
 *  derivatives.  The light is shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the discs turn: the music carries the turn (integrated)
 *    audioKick    -> the net of light flares (light only)
 *    audioSwell   -> the ripples' depth: the net sharpens
 *
 *  Knobs: rippleP (the ripples' scale), lightP (the light's brightness), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float rippleP; ///< Ripple knob: the ripples' scale, 0..1.
uniform float lightP;  ///< Light knob: the light's brightness, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * It glides with the photos' cross-fade and never jumps.
 **/
float famHue()
{
    vec3 b = imgLod(
        vec2( 0.5 ) + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ), 7.0 );
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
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
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7, 1.0 ) );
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

/**  The caustic brightness of one rippled disc.
 *
 * @param p      The point on the wall (the disc's frame). (in)
 * @param scale  The ripples' scale. (in)
 * @param depth  The ripples' depth. (in)
 * @param seed   The disc's own pattern. (in)
 *
 * @return
 *   The brightness (1 is flat).
 **/
float caustic( vec2 p, float scale, float depth, float seed )
{
    mat2 hess = mat2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i ) + seed;
        vec2  k = vec2( cos( 2.4 * fi + seed ), sin( 2.4 * fi + seed ) ) * scale * ( 1.0 + 0.37 * float( i ) );
        float c = -cos( dot( p, k ) + 1.7 * fi ) * depth / ( 1.0 + 0.5 * float( i ) );
        hess += c * mat2( k.x * k.x, k.x * k.y, k.x * k.y, k.y * k.y );
    }
    mat2  J = mat2( 1.0 ) + hess / ( scale * scale );
    float det = abs( J[0][0] * J[1][1] - J[0][1] * J[1][0] );
    return min( 1.0 / max( det, 0.04 ), 12.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float scale = 6.0 + 6.0 * clamp( rippleP, 0.0, 1.0 );
    float depth = 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float turn = 0.025 * sceneTime + 0.7 * sceneAdvance;
    float a = caustic( rot2( turn ) * p, scale, depth, 0.0 );
    float b = caustic( rot2( -0.8 * turn ) * p + 0.3, scale * 0.8, depth, 1.3 );
    float light = sqrt( a * b ) * ( 0.5 + 0.6 * clamp( lightP, 0.0, 1.0 ) )
                  * ( 1.0 + 0.3 * clamp( audioKick, 0.0, 1.0 ) );
    vec3  col = famLight( fh, 0.3 + 0.03 * light, 0.2 * smoothstep( 2.0, 6.0, light ) ) * light * 0.22;
    col *= smoothstep( 1.4, 0.4, length( p ) ); // the lamp's beam fades toward the edges
    finish( col );
}
