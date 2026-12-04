#version 330 core
/*****************************************************************************\
 *                              WormholeTransit.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WORMHOLE TRANSIT: High-speed passage through a spacetime conduit.
 *
 *  The walls of the wormhole are formed by intense gravitational lensing of background galaxies and exotic energy
 *  phenomena.
 *
 *    audioAdvance -> speed of travel through the wormhole
 *    audioKick    -> flashes of exotic matter and energy pulses
 *    audioSwell   -> tunnel expansion and contraction
 *    audioPhase   -> rotation of the tunnel
 *    audioChromaHue-> energy colors follow the musical key
 *
 *  Per-activation variety:
 *    warpP float intensity of the spacetime distortion (0.7..1.5)
 *    glowP float energy pulse brightness (0.6..1.8)
 *    speedP float base travel speed (0.5..1.5)
 *    hueP float palette offset (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float warpP;  ///< Warp knob: intensity of the spacetime distortion (0.7..1.5).
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float wp = ( warpP > 0.01 ? warpP : 1.0 );
    float glw = ( glowP > 0.01 ? glowP : 1.0 );
    float sp_p = ( speedP > 0.01 ? speedP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.5 * sp_p + audioAdvance * 1.5;

    // Polar coordinates
    vec2  p = uv;
    float r = length( p );
    float a = atan( p.y, p.x );

    // Base tunnel distortion.  The denominator can reach exactly zero when
    // r->0 and the sine term hits -1 simultaneously (0.1 - 0.1); a max()
    // floor keeps tunnel_z from spiking to a huge, unstable value at that
    // coincidence -- the measured cause of this scene's one-frame jump=256
    // luma spike.
    float tunnel_z = 1.0 / max( r + 0.1 + 0.1 * sin( t * 0.2 + audioSwell * 0.5 ), 0.06 );

    // Create the twisting effect
    float tw = a + tunnel_z * ( 0.5 * wp ) + audioPhase * 0.5 + t * 0.1;

    // Ray coordinate in the tunnel
    vec2 tu = vec2( tw, tunnel_z - t );

    // Sample "exotic energy" patterns using sine waves and palettes
    float energy = sin( tu.x * 6.0 ) * cos( tu.y * 3.0 );
    energy += sin( tu.x * 12.0 + t ) * cos( tu.y * 5.0 - t * 2.0 ) * 0.5;
    energy += sin( tu.x * 3.0 - t * 0.5 ) * cos( tu.y * 10.0 + t * 3.0 ) * 0.25;

    // Add pulsing kicks
    // A round pulse: exp( -5 fract( .. ) ) had a sharp front, a ring lit from nothing in one frame twice a second
    // (04.12.2026).
    // (the kick at 0.26, 40 % of the tunnel's mean light, since 04.12.2026: at 2.0 every kick tripled the light of
    // the whole frame -- 7 flicker frames on the catalogue bench with the event piece)
    float pulse = pow( 0.5 + 0.5 * cos( 6.2831853 * fract( tu.y * 0.5 - t * 2.0 ) ), 6.0 ) * audioKick * 0.26;

    // Horizon glow
    float horizon = smoothstep( 0.0, 0.4, r ) * smoothstep( 1.0, 0.4, r );

    // Color mapping
    vec3 c1 = imgPalette( 0.1 + audioCentroid * 0.2 );
    vec3 c2 = imgPalette( 0.7 ); // (0.7 + 0.1 kick until 04.12.2026: the colour stepped a tenth round on each kick)

    float intensity = smoothstep( -0.5, 1.5, energy );
    vec3  col = mix( c1, c2, intensity );

    // Apply brightness
    col *= ( 0.3 + 0.7 * intensity + pulse ) * horizon * glw * wp;

    // Center singularity hole
    col *= smoothstep( 0.02, 0.15, r );

    // Add some "stars" or debris flying past
    // At 40 a unit along the tunnel the debris moved more than a radian a frame of 1/30 s with the flight (~0.9 units
    // a second), and toward the throat it was finer than a pixel: 14 along it, and faded to its mean (a twentieth)
    // where it turns faster than a third of a turn a pixel (since 04.12.2026: 14 tile frames on the catalogue bench).
    float debris = sin( tu.x * 40.0 ) * cos( tu.y * 14.0 );
    debris = smoothstep( 0.9, 1.0, debris );
    float deb_fw = max( fwidth( tu.x ) * 40.0, fwidth( tu.y ) * 14.0 );
    debris = mix( debris, 0.05, smoothstep( 1.0, 2.0, deb_fw ) );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench; 0.4 since 04.12.2026, 0.8 until then)
    col += c2 * debris * ( 1.0 + audioKick * 0.4 ) * horizon * glw;

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
