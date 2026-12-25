#version 330 core
/*****************************************************************************\
 *                              GrassField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a field of grass with three materials picked by vKind: a photo-tinted sky gradient, a soil-to-lawn ground
 *  plane, and individual blades shaded mostly by occlusion along their own length (dark base, lit tip) plus backlit
 *  translucency and large-scale patchiness so the sward doesn't read as a flat green mat.
 *
 *  audioLevel brightens a warm sky glow band, audioAmbient lifts soil
 *  brightness and blade backlight translucency, audioHigh brightens the
 *  specular sheen on blade tips, audioKick brightens a band of light that
 *  sweeps across the field, audioChromaHue nudges the overall hue, and
 *  audioBeat/audioSubBass pulse the final brightness.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// GrassField.frag — three materials in one shader, chosen by vKind.
// The blade shading is mostly ambient occlusion along its own length: grass
// reads as grass because the base sits in shadow and only the tips catch the
// sun.  Flat-lit blades look like green plastic straws.

in vec3  vWorld;  ///< World position (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in float vAlong;  ///< Along (from the vertex stage).
in float vTint;   ///< Tint (from the vertex stage).
in float vKind;   ///< Element kind (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float camHP; ///< Camera height knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float skyP;  ///< Sky knob, 0.4..1.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Texture coordinate. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 *
 * (Until 03.12.2026 this scene declared tex0 alone and showed the old photo to the cross-fade's last frame and the new
 * one from the next -- EventHorizon's sky changed in one frame on the catalogue bench.)
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}
/**  The photo at a coordinate and mip level: the cross-fade of tex0 and tex1.
 *
 * @param uv   Texture coordinate. (in)
 * @param lod  Mip level. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Sun kept low so the blades throw long, warm highlights.
    vec3 L = normalize( vec3( 0.42, 0.30, -0.86 ) );
    vec3 sky_lo = vec3( 0.10, 0.13, 0.20 );
    vec3 sky_hi = vec3( 0.26, 0.36, 0.55 ) * ( 0.5 + 1.1 * skyP );
    // One haze colour for BOTH the ground and the blades, reaching full well
    // before the field ends.  Otherwise the last row of blades stops in mid-air
    // and the sward reads as a hedge with a cut edge.
    vec3        haze_col = sky_hi * 0.8;
    const float HazeD = 38.0;
    vec3        col;

    if ( vKind < 0.5 )
    {
        // --- sky: the slideshow photo, heavily softened, over a gradient ---
        vec2 uv = vWorld.xy * 0.5 + 0.5;
        vec3 photo = imgLod(
            1.0 - abs( fract( 0.5 * ( uv * vec2( 1.0, 0.55 ) + vec2( time * 0.004, 0.25 ) ) ) * 2.0 - 1.0 ), 0.0 );
        photo = mix( vec3( dot( photo, vec3( 0.333 ) ) ), photo, 0.65 );
        float g = clamp( uv.y, 0.0, 1.0 );
        col = mix( sky_lo, sky_hi, g );
        col = mix( col, col * 0.7 + photo * 0.35, 0.45 * skyP );
        col += vec3( 1.0, 0.75, 0.45 ) * pow( max( 1.0 - abs( uv.y - 0.42 ) * 3.0, 0.0 ), 3.0 )
               * ( 0.25 + 0.6 * audioLevel );
    }
    else if ( vKind < 1.5 )
    {
        // --- ground: dark soil near, distant lawn beyond the last blade ---
        float d = clamp( vWorld.z / HazeD, 0.0, 1.0 );
        vec3  soil = vec3( 0.030, 0.042, 0.022 ) * ( 1.0 + 0.5 * audioAmbient );
        vec3  lawn = vec3( 0.075, 0.155, 0.055 ); // what a dense sward averages to
        col = mix( soil, lawn, smoothstep( 0.05, 0.5, d ) );
        col = mix( col, haze_col, pow( d, 1.3 ) );
    }
    else
    {
        // --- blade ---
        vec3  n = normalize( vNormal );
        float diff = max( dot( n, L ), 0.0 );
        float wrap = 0.5 + 0.5 * dot( n, L );

        // Occlusion along the blade: the base of a dense sward sees almost no
        // sky.  This single term does most of the work — but the floor has to
        // stay well above zero, or the field turns into one black mat as soon
        // as the camera looks down into it.
        float ao = 0.34 + 0.66 * vAlong * vAlong;

        // Large-scale patchiness.  Real turf is never one flat tone; without
        // this the whole sward reads as felt no matter how good the blades are.
        float patch = 0.72
                      + 0.20 * sin( vWorld.x * 0.21 + vWorld.z * 0.13 )
                      + 0.14 * sin( vWorld.x * 0.07 - vWorld.z * 0.31 + 2.1 );

        vec3 deep = vec3( 0.055, 0.130, 0.048 );
        vec3 lush = vec3( 0.34, 0.68, 0.18 );
        vec3 dry = vec3( 0.68, 0.64, 0.24 );
        vec3 base = mix( deep, mix( lush, dry, vTint * 0.55 + 0.15 * hueP ), vAlong );
        base *= patch;

        col = base * ao * ( 0.30 + 0.95 * diff + 0.50 * wrap * wrap );

        // Sky ambient — a hemisphere term, so upward-facing blades pick up the
        // same light the backdrop is made of and the field sits in its scene.
        col += base * sky_hi * ao * ( 0.45 + 0.55 * max( n.y, 0.0 ) );

        // Translucency: grass is thin enough that the sun shines THROUGH the
        // blades that face away, which is the effect that sells a backlit lawn.
        float back = pow( max( dot( -n, L ), 0.0 ), 2.0 );
        col += vec3( 0.55, 0.85, 0.22 ) * back * ao * ( 0.45 + 0.9 * audioAmbient );

        // Specular sheen on the tips, sharpened by the treble.
        vec3 V = normalize( vec3( 0.0, camHP, 0.0 ) - vWorld );
        vec3 H = normalize( L + V );
        col += vec3( 0.9, 1.0, 0.7 ) * pow( max( dot( n, H ), 0.0 ), 26.0 )
               * vAlong * ( 0.30 + 1.5 * audioHigh );

        // The kick runs a bright band of light across the field.
        float sweep = fract( vWorld.z * 0.035 - time * 0.11 );
        col += lush * pow( max( 1.0 - abs( sweep - 0.5 ) * 5.0, 0.0 ), 3.0 )
               * vAlong * audioKick * 1.1;

        float haze = clamp( vWorld.z / HazeD, 0.0, 1.0 );
        col = mix( col, haze_col, pow( haze, 1.3 ) );
    }

    // Bounded hue nudge — a full turn would take the lawn to magenta.
    float hr = 0.09 * sin( audioChromaHue );
    col.rg = mat2( cos( hr ), -sin( hr ), sin( hr ), cos( hr ) ) * col.rg;

    col *= 1.0 + 0.16 * audioBeat + 0.12 * audioSubBass;
    col = col / ( 1.0 + col * 0.26 );
    fragColor = vec4( col, interpolation );
}
