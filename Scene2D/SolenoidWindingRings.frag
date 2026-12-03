#version 330 core
/*****************************************************************************\
 *                              SolenoidWindingRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOLENOID WINDING RINGS: the Smale solenoid: a solid torus is stretched and wound twice inside itself; the
 *  cross-section shows a Cantor weave of rings into which the photo is laid.
 *
 *  Each ring holds two smaller ones, turned against each other by the winding, and so on six levels deep; the photo
 *  fills the innermost rings, and the whole turns slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the whole turns (integrated)
 *    audioHarmAdvance -> the winding between the levels glides (integrated)
 *
 *  Knobs: sizeP (the size of the outer ring), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float R0 = 0.62 + 0.4 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = rot2( 0.03 * audioAdvance + 0.02 * sceneTime ) * p / R0;
    float wind = 0.8 + 0.5 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.14;
    vec3  col = bg;
    if ( length( q ) < 1.0 )
    {
        col = imgLod( q * 0.5 + 0.5, 1.0 ) * 0.45;
        float bits = 0.0;
        for ( int n = 0; n < 6; ++n )
        {
            float a = wind * float( n ) * 1.2 + 0.3;
            vec2  c0 = 0.52 * vec2( cos( a ), sin( a ) );
            vec2  c1 = -c0;
            float d0 = length( q - c0 );
            float d1 = length( q - c1 );
            float r = 0.42;
            bool  first = d0 < d1;
            float d = first ? d0 : d1;
            if ( d > r )
                break;
            q = ( q - ( first ? c0 : c1 ) ) / r;
            q = rot2( wind * 0.7 ) * q;
            bits = bits * 2.0 + ( first ? 0.0 : 1.0 );
            vec3 c = imgLod( q * 0.42 + 0.5 + 0.07 * vec2( cos( bits ), sin( bits ) ), 0.8 + 0.2 * float( n ) );
            c = mix( vec3( luma( c ) ), c, 1.3 );
            float rim = smoothstep( 1.0, 0.82, length( q ) );
            col = mix( col, c * ( 0.5 + 0.12 * float( n ) ) * 1.3, rim );
        }
    }
    finish( col );
}
