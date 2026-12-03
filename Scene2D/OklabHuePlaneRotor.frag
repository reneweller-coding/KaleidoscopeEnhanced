#version 330 core
/*****************************************************************************\
 *                              OklabHuePlaneRotor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OKLAB HUE PLANE ROTOR: the Oklab colour space: a plane of constant lightness on which hue and saturation lie as
 *  a disc; the photo is projected into this plane and circles round the middle, with lightness as the third axis.
 *
 *  Every pixel's colour is turned into Oklab, its hue is rotated by an angle that runs on, its lightness is pulled
 *  towards a plane by a share that swells and fades, and a disc of the hue plane itself stands in the middle.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the lightness plane: how far the photo is flattened into it
 *    audioAdvance -> the hue turns (integrated)
 *
 *  Knobs: sizeP (the size of the disc), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A colour in the Oklab space.
 *
 * @param c  The linear RGB colour. (in)
 *
 * @return
 *   L, a, b.
 **/
vec3 toOklab( vec3 c )
{
    float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
    float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
    float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
    l = pow( max( l, 0.0 ), 1.0 / 3.0 );
    m = pow( max( m, 0.0 ), 1.0 / 3.0 );
    s = pow( max( s, 0.0 ), 1.0 / 3.0 );
    return vec3( 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s );
}
/**  A colour from the Oklab space back to RGB.
 *
 * @param c  The Oklab colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 fromOklab( vec3 c )
{
    float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
    float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
    float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
    l = l * l * l;
    m = m * m * m;
    s = s * s * s;
    return vec3( 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                 -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                 -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  lab = toOklab( c );
    float th = 0.03 * audioAdvance + 0.05 * sceneTime;
    vec2  ab = rot2( th ) * lab.yz * 1.35;
    float plane = 0.55 + 0.25 * sin( 0.04 * sceneTime );
    float w = 0.2 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    float L = mix( lab.x, plane, w );
    vec3  col = clamp( fromOklab( vec3( L, ab ) ), 0.0, 1.0 );
    float rd = 0.15 + 0.1 * clamp( sizeP, 0.0, 1.0 );
    float r = length( p );
    if ( r < rd )
    {
        vec2  q = rot2( th ) * p / rd * 0.32;
        vec3  pl = clamp( fromOklab( vec3( plane, q ) ), 0.0, 1.0 );
        float edge = smoothstep( rd, rd * 0.96, r );
        col = mix( col, pl, edge );
    }
    float ring = exp( -pow( ( r - rd ) / 0.004, 2.0 ) );
    finish( col * 1.05 + vec3( ring ) * 0.5 );
}
