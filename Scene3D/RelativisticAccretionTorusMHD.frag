#version 330 core
/*****************************************************************************\
 *                              RelativisticAccretionTorusMHD.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RELATIVISTIC ACCRETION TORUS MHD: Thick geometrically-inflated accretion torus (Polish Donut) around a Kerr
 *  black hole, with the wide spiral-corrugated accretion flow that feeds it flaring out of the tube's inner wall to
 *  the frame edges.
 *
 *  Relativistic Doppler beaming boost, turbulent magnetohydrodynamic spiral ripples, a radial temperature gradient,
 *  event horizon shadow illumination, and photo texturing.
 *
 *    audioAdvance -> drives Keplerian accretion orbital rotation velocity
 *    audioKick    -> flares three drifting magnetic reconnection hot spots on the torus
 *    audioSwell   -> thickens radiation-pressure-supported torus funnel & cross-section
 *    audioCentroid-> shifts synchrotron / bremsstrahlung emission spectra
 *
 *  Per-activation variety:
 *    dopplerBoostP float relativistic Doppler beaming intensity (0.6..2.2)
 *    flareGlowP    float magnetic flare hot-spot luminance     (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;      ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;  ///< Surface normal (from the vertex stage).
in vec3  vCol;     ///< Colour (from the vertex stage).
in float vDoppler; ///< Doppler (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float dopplerBoostP; ///< Doppler boost knob: relativistic Doppler beaming intensity (0.6..2.2).
uniform float flareGlowP;    ///< Flare glow knob: magnetic flare hot-spot luminance, 0.8..2.5.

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
    vec3  light_dir = normalize( vec3( 0.0, 0.7, 0.7 ) );
    float diff = max( 0.0, dot( vNormal, light_dir ) );

    // Relativistic beaming amplification -- clamped: the raw exponential
    // reached ~4x on the approaching limb and, together with the flat
    // flare floor below, pushed the whole torus past the knee into white.
    float boost = clamp( exp( vDoppler * 2.5 * ( dopplerBoostP > 0.01 ? dopplerBoostP : 1.2 ) ), 0.4, 2.2 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.4 + 0.6 * diff ) * boost;

    // Magnetic reconnection flares. These used to be a FLAT full-surface term:
    // every kick lifted the whole structure's brightness in a single frame, so
    // the scene's largest frame-to-frame luma step was ~129x its median one
    // (the JUMP flag) even though nothing about the picture had moved. Real
    // reconnection is local, so the flare now lives in three slowly drifting
    // hot spots -- same audio wiring, a fraction of the global step.
    float hs = 0.0;
    for ( int i = 0; i < 3; ++i )
    {
        float fi = float( i );
        vec2  c = vec2( fract( 0.31 * fi + time * 0.037 ),
                        0.5 + 0.30 * sin( time * 0.11 + fi * 2.1 ) );
        vec2  d = vUV - c;
        d.x -= round( d.x ); // u wraps around the torus
        d *= vec2( 5.5, 3.0 );
        hs += exp( -dot( d, d ) );
    }
    // (03.12.2026: the kick at 0.5 here and 0.08 below, from 1.8 and 0.3.  The spots went from 0.4 to 1.4 in the
    // frame of a hit and the whole flow rose by more than half with them: 50 jumps and 27 flickering frames in
    // 78 s on the review bench with the scene alone.)
    col += vec3( 1.0, 0.95, 0.85 ) * ( 0.12 + 0.5 * audioKick )
           * ( flareGlowP > 0.01 ? flareGlowP : 1.3 ) * 0.4 * min( hs, 1.6 );
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Base shading still saturated past the knee on the full tube -- dim at source.
    col *= 0.60;

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
