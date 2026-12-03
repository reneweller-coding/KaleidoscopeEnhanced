#version 330 core
/*****************************************************************************\
 *                              ChromaticAberrationVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHROMATIC ABERRATION VORTEX: a field of vortices that twist the photo -- but not all of its colours alike: red
 *  is turned least, green more, blue most, so wherever the picture is twisted it splits into its own rainbow,
 *  coloured fringes spiralling round every vortex.
 *
 *  The vortices drift and turn; nothing in the picture is added, it is all the photo, pulled apart by colour.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far the colours part (slow: loud passages split the rainbow wider)
 *    audioPhase      -> the vortices turn (integrated)
 *    audioKick       -> the cores flash (light)
 *
 *  Knobs: vorticesP (how many vortices), twistP (the base twist), spreadP (how far apart the channels turn), hueP.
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

uniform float vorticesP; ///< Vortices knob: how many vortices, 0..1.
uniform float twistP;    ///< Twist knob, 0..1.
uniform float spreadP;   ///< Spread knob, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  The photo coordinate after the vortex field's twist, scaled for one colour channel.
 *
 * @param p  The screen point. (in)
 * @param s  The channel's twist factor. (in)
 *
 * @return
 *   The twisted photo coordinate.
 **/
vec2 twisted( vec2 p, float s )
{
    int   n = 3 + int( 5.0 * clamp( vorticesP, 0.0, 1.0 ) );
    float tw = ( 1.0 + 2.5 * clamp( twistP, 0.0, 1.0 ) ) * s;
    vec2  q = p;
    for ( int i = 0; i < 8; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        vec2  c = vec2( 0.75 * sin( 0.03 * sceneTime + fi * 2.3 ), 0.42 * cos( 0.025 * sceneTime + fi * 1.7 ) );
        vec2  d = q - c;
        float r = length( d );
        float sgn = mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float ang = sgn * tw * exp( -r * r * 12.0 ) * ( 1.0 + 0.3 * sin( 0.04 * audioPhase + fi ) );
        q = c + rot2( ang ) * d;
    }
    return q * 0.75 + 0.5;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sp = ( 0.08 + 0.25 * clamp( spreadP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float r = imgLod( twisted( p, 1.0 - sp ), 0.4 ).r;
    float g = imgLod( twisted( p, 1.0 ), 0.4 ).g;
    float b = imgLod( twisted( p, 1.0 + sp ), 0.4 ).b;
    vec3  col = vec3( r, g, b ) * 1.1;
    // the cores: where the field turns fastest (the twist's own strength)
    float core = 0.0;
    int   n = 3 + int( 5.0 * clamp( vorticesP, 0.0, 1.0 ) );
    for ( int i = 0; i < 8; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        vec2  c = vec2( 0.75 * sin( 0.03 * sceneTime + fi * 2.3 ), 0.42 * cos( 0.025 * sceneTime + fi * 1.7 ) );
        core = max( core, exp( -dot( p - c, p - c ) * 300.0 ) );
    }
    col += mix( imgPalette( 0.5 + 0.03 * audioPhase ), vec3( 1.0 ), 0.6 ) * core * 0.4
           * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
