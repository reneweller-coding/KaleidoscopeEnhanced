#version 330 core
/*****************************************************************************\
 *                              ParticleFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Two million curl-noise-advected particles (simulated upstream into
 *
 *         texParticles), rendered here as a silky, glowing flow of the photo.
 *
 *  This pass adds a directional smear along a slowly rotating axis (its angle
 *  driven by audioAdvance) so the particle field reads as motion blur without
 *  per-particle history, plus an 8-tap halo whose radius grows with audioBeat
 *  and whose strength is boosted by audioKick. audioLevel widens the smear
 *  length, and audioHigh sparkles the densest filaments white. A very dark,
 *  squared copy of the plain photo (tex0) is added underneath to keep the
 *  gaps between filaments from going fully black.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// The sim (Blend/CfxParticleStep.comp) carries the photo's colours into a
// divergence-free curl-noise flow; this pass adds the silk: an anisotropic
// smear along the local flow direction plus a soft glow.

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D texParticles;  ///< <- requests the particle sim
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioHigh;      ///< High band level, 0..1.

uniform float smearP; ///< preset: streak length
uniform float glowP;  ///< preset: halo strength

uniform sampler2D tex1;          ///< The next photo (the cross-fade's other end).
uniform vec2      photoDepthAmt; ///< Whether the photo in tex0 (x) / tex1 (y) has a depth map in alpha: 1 or 0.
uniform vec4      photoSubject;  ///< Depth threshold and confidence of the subject: xy for tex0, zw for tex1.
uniform vec2      photoMask;     ///< How well depth >= threshold outlines the subject, tex0 (x) / tex1 (y), 0..1.
uniform float     partDepthP;    ///< preset: the photo's depth as the particles' landscape (read by the pipeline
                                 ///< for the simulation; 0 = the old step)
uniform float partOccP;          ///< preset: the photo in front of the particles where it is nearer than its
                                 ///< subject depth, 0 = off .. 1 = fully in front

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    vec3 col = texture( texParticles, uv ).rgb;

    // Directional smear: 5 taps along a slowly rotating axis read as motion
    // blur without needing per-particle history.
    float ang = audioAdvance * 0.13 + 2.4 * texture( texParticles, uv * 0.25 ).r;
    vec2  dir = vec2( cos( ang ), sin( ang ) );
    float len = ( 0.0012 + 0.0028 * smearP ) * ( 1.0 + 0.8 * audioSwell );
    vec3  sm = vec3( 0.0 );
    for ( int i = 1; i <= 5; ++i )
        sm += texture( texParticles, uv + dir * len * float( i ) ).rgb
              * ( 1.0 - float( i ) * 0.15 );
    col = max( col, sm * 0.30 );

    // Halo
    vec3 glow = vec3( 0.0 );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float r = 0.008 + 0.012 * audioSwell;
    for ( int i = 0; i < 8; ++i )
    {
        float t = float( i ) * 0.7854;
        glow += texture( texParticles, uv + vec2( cos( t ), sin( t ) ) * r ).rgb;
    }
    col += glow * ( 0.06 + 0.10 * glowP ) * ( 1.0 + audioKick );

    // Hats sparkle on the densest filaments only.
    float dens = clamp( dot( col, vec3( 0.33 ) ), 0.0, 1.0 );
    col += vec3( 0.9, 0.95, 1.0 ) * pow( dens, 6.0 ) * audioHigh * 0.5;

    col = col / ( 1.0 + col * 0.45 );

    // The sim carries the photo's colours but the per-channel knee above is a
    // divide, so it compresses each filament's bright channel harder than its
    // dark ones and comes out MORE saturated than the picture it started from:
    // 57% of the frame past HSV saturation 0.8. Pulling a fixed fraction back
    // toward the filament's own luminance restores the photo's own colour
    // relationship without touching the flow structure or its brightness.
    float pl = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( pl ), col, 0.66 );

    // A very dark version of the photo underneath keeps the frame from going
    // black in the gaps between filaments — but only just: any more and the
    // slideshow reads as the subject and the particles as an overlay.
    vec3 photo = texture( tex0, uv ).rgb;
    col += photo * photo * 0.022 * ( 1.0 - dens );

    // Plan 27.11. P7, second stage: the particle layer runs BEHIND the photo where the photo is nearer than its
    // subject depth -- only for photos whose mask is good (photoMask over 0.6) and that have a map. Both photo
    // slots are weighed with the cross-fade, so a photo change fades the cut-out instead of switching it.
    if ( partOccP > 0.0 )
    {
        vec4  pa = texture( tex0, uv ), pb = texture( tex1, uv );
        float fa = photoDepthAmt.x * smoothstep( 0.6, 0.7, photoMask.x )
                   * smoothstep( photoSubject.x, photoSubject.x + 0.06, pa.a );
        float fb = photoDepthAmt.y * smoothstep( 0.6, 0.7, photoMask.y )
                   * smoothstep( photoSubject.z, photoSubject.z + 0.06, pb.a );
        float wa = interpolation * fa, wb = ( 1.0 - interpolation ) * fb;
        vec3  front = ( wa * pa.rgb + wb * pb.rgb ) / max( wa + wb, 1e-4 );
        col = mix( col, front, clamp( partOccP, 0.0, 1.0 ) * ( wa + wb ) );
    }

    fragColor = vec4( col, interpolation );
}
