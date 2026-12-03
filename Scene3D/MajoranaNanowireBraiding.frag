#version 330 core
/*****************************************************************************\
 *                              MajoranaNanowireBraiding.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAJORANA NANOWIRE BRAIDING: Topological quantum computing braid worldlines.
 *
 *  1D topological superconductor nanowires undergo non-Abelian braiding permutations in 3D spacetime, carrying
 *  localized Majorana zero modes at wire endpoints with photo texturing.  THREE braided bundles stand side by side
 *  across the frame, over the superconducting vacuum (see the .vert).
 *
 *    audioAdvance -> drives non-Abelian braiding worldline evolution velocity
 *    audioKick    -> flashes Majorana zero mode quantum gate operation bursts, and the
 *                    Andreev fringe in the vacuum behind them
 *    audioSwell   -> thickens topological superconducting gap & ribbon width, and opens
 *                    the braid radius
 *    audioCentroid-> shifts non-Abelian quantum state phase spectra
 *
 *  Per-activation variety:
 *    ribbonWidthP float nanowire ribbon thickness             (0.02..0.1)
 *    braidSpeedP  float non-Abelian braiding worldline speed  (0.6..2.5)
 *    zeroModeGlowP float Majorana zero mode endpoint brightness(0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;               ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in float vSide;             ///< Which side of a strip (from the vertex stage).
in float vRibbonID;         ///< Ribbon ID (from the vertex stage).
in vec3  vCol;              ///< Colour (from the vertex stage).
in float vMajoranaZeroMode; ///< Majorana zero mode (from the vertex stage).
in float vKind;             ///< Element kind (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float zeroModeGlowP; ///< Zero mode glow knob: Majorana zero mode endpoint brightness(0.8..2.5).

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 photo = img( vUV );

    // ---- BACKDROP BAND ------------------------------------------------
    // Flat and soft-edged, not a cored filament: the two wide bands are the
    // superconducting vacuum behind the braids, and they are the only layer
    // covering the whole frame.  Still an additive GL_ONE/GL_ONE pass with no
    // depth test, so it is capped well below 1.
    if ( vKind > 0.5 )
    {
        float band = 1.0 - pow( abs( vSide ), 3.0 ); // soft top/bottom edge
        vec3  bg = vCol * band * ( 0.62 + 0.5 * dot( photo, vec3( 0.3333 ) ) );
        bg += vCol * min( audioKick * 0.30, 0.35 ) * band;
        fragColor = vec4( clamp( bg, 0.0, 0.34 ), 1.0 );
        return;
    }

    float core = pow( 1.0 - abs( vSide ), 2.0 );
    float edge = exp( -abs( abs( vSide ) - 0.9 ) * 14.0 );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * core * 1.3;
    col += vec3( 0.95, 0.95, 1.0 )
           * min( vMajoranaZeroMode * ( zeroModeGlowP > 0.01 ? zeroModeGlowP : 1.4 ) * 2.2, 2.4 );
    col += vCol * edge * 1.5;
    col *= ( 0.85 + 0.35 * audioSwell );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
