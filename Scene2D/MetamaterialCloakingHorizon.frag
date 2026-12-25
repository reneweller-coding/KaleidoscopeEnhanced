#version 330 core
/*****************************************************************************\
 *                              MetamaterialCloakingHorizon.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  METAMATERIAL CLOAKING HORIZON: Transformation-optics invisibility cloaking shell.
 *
 *  Coordinates are smoothly deformed by an inhomogeneous anisotropic permittivity/permeability tensor, routing
 *  light rays around a central hidden core with compressed boundary caustics.
 *
 *    audioAdvance -> navigates through continuous optical transformation coordinates
 *    audioPhase   -> rotates cloaking anisotropy axes
 *    audioKick    -> flashes metamaterial boundary resonance fringe rings
 *    audioSwell   -> widens invisibility cloaking cavity radius
 *    audioCentroid-> shifts transformation dispersion chromatic aberrations
 *
 *  Per-activation variety:
 *    cloakRadiusP float invisibility cloak core radius        (0.3..1.2)
 *    transScaleP  float coordinate transformation warp factor  (0.8..2.5)
 *    causticP     float compressed boundary caustic brightness (0.8..2.2)
 *    waveDensityP float optical wavefront fringe frequency     (6.0..20.0)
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float cloakRadiusP; ///< Cloak radius knob: invisibility cloak core radius, 0.3..1.2.
uniform float transScaleP;  ///< Trans scale knob: coordinate transformation warp factor, 0.8..2.5.
uniform float causticP;     ///< Caustic knob: compressed boundary caustic brightness (0.8..2.2).
uniform float waveDensityP; ///< Wave density knob: optical wavefront fringe frequency, 6..20.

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
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = ( gl_FragCoord.xy - 0.5 * resolution ) / min( resolution.x, resolution.y );
    float t = time * 0.35 + audioAdvance * 0.3;

    float r = length( uv );
    float theta = atan( uv.y, uv.x ) + audioPhase * 0.3;

    // Transformation optics cloaking parameters (Pendry-Schurig coordinate map)
    float R1 = 0.25 * ( cloakRadiusP > 0.01 ? cloakRadiusP : 1.0 ) * ( 1.0 + 0.3 * audioSwell ); // Inner hidden core
    float R2 = 0.65 * ( transScaleP > 0.01 ? transScaleP : 1.0 );                                // Outer cloaking shell

    vec2  transformed_uv = uv;
    float in_cloak_shell = 0.0;

    if ( r < R2 )
    {
        if ( r > R1 )
        {
            // Transformation map: r' = R1 + r * (R2 - R1) / R2
            float r_prime = R1 + ( r - R1 ) * ( R2 / ( R2 - R1 ) );
            transformed_uv = vec2( cos( theta ), sin( theta ) ) * r_prime;
            in_cloak_shell = 1.0;
        }
        else
        {
            // Inside the hidden core (isolated region)
            transformed_uv = uv * ( R2 / max( R1, 0.01 ) );
        }
    }

    // Wavefront propagation across transformed space
    float wave_freq = ( waveDensityP > 0.01 ? waveDensityP : 12.0 );
    float wavefronts = sin( transformed_uv.x * wave_freq - t * 4.0 ) * 0.5 + 0.5;

    // Compressed boundary caustics (high gradient of transformation at R1 and R2)
    float caustic_r1 = exp( -abs( r - R1 ) * 35.0 ) * ( causticP > 0.01 ? causticP : 1.5 ) * ( 1.0 + 3.0 * audioKick );
    float caustic_r2 = exp( -abs( r - R2 ) * 25.0 ) * ( 0.8 + 0.8 * audioMid );

    // Core concealment shadow & inner resonator modes
    float in_core = smoothstep( R1 + 0.02, R1 - 0.02, r );
    float core_mode = sin( theta * 8.0 + t * 2.0 ) * in_core * ( 0.4 + 1.2 * audioSubBass );

    // Palette assignments
    vec3 col_wave = imgPalette( fract( transformed_uv.x * 0.2 + t * 0.05 + audioCentroid ) );
    vec3 col_r1 = imgPalette( t * 0.1 ) * 2.2;
    vec3 col_r2 = imgPalette( fract( theta * 0.159 + 0.5 ) ) * 1.5;
    vec3 col_core = imgPalette( fract( r * 2.0 + audioPhase ) );

    // Sample background photo with transformation lensing
    vec2 bg_uv = 1.0 - abs( fract( 0.5 * ( transformed_uv * 0.5 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 bg = img( bg_uv );

    vec3 col = bg * 0.55;
    col += col_wave * wavefronts * ( 0.6 + 0.4 * in_cloak_shell );
    col += col_r1 * caustic_r1;
    col += col_r2 * caustic_r2;
    col += col_core * core_mode * 1.5;
    col += imgPalette( audioAdvance * 0.1 ) * ( audioKick * 0.3 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
