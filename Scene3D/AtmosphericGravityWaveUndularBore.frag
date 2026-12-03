#version 330 core
/*****************************************************************************\
 *                              AtmosphericGravityWaveUndularBore.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ATMOSPHERIC GRAVITY WAVE UNDULAR BORE: 220x120 heightfield grid of mesospheric undular bore gravity wave
 *  solitons.
 *
 *  Emits emerald hydroxyl airglow emission lines, atmospheric curvature depth, and photo texturing.
 *
 *    audioAdvance -> drives mesospheric gravity wave soliton propagation
 *    audioKick    -> flashes wave crest chemiluminescent airglow surges
 *    audioSwell   -> thickens atmospheric airglow layer & wave amplitude
 *    audioCentroid-> shifts atomic oxygen & hydroxyl emission spectra
 *
 *  Per-activation variety:
 *    boreWaveP float gravity wave soliton frequency          (6.0..18.0)
 *    airglowP  float mesospheric chemiluminescence luminance (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;      ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;  ///< Surface normal (from the vertex stage).
in vec3  vCol;     ///< Colour (from the vertex stage).
in float vAirglow; ///< Airglow (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float airglowP; ///< Airglow knob: mesospheric chemiluminescence luminance (0.8..2.5).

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
    vec3  light_dir = normalize( vec3( 0.0, 0.6, 0.8 ) );
    float diff = max( 0.0, dot( vNormal, light_dir ) );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.5 + 0.5 * photo ) * ( 0.6 + 0.4 * diff );
    col += vCol * vAirglow * ( airglowP > 0.01 ? airglowP : 1.2 ) * 1.6;
    col += vec3( 0.85, 1.0, 0.9 ) * vAirglow * 0.8;
    col *= ( 0.85 + 0.35 * audioSwell );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
