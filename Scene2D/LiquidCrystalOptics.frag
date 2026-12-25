#version 330 core
/*****************************************************************************\
 *                              LiquidCrystalOptics.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIQUID CRYSTAL OPTICS: Polarized optical microscopy of dynamic nematic liquid crystal phases with topological
 *  Schlieren brushes, disclination vortex defects, optical retardation birefringence (Michel-Levy colors),
 *  electro-hydrodynamic convection rolls, and polarized photo texturing.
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float defectP; ///< Defect knob, 0.5..2.
uniform float retardP; ///< Retard knob, 0.5..2.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Michel-Levy birefringence optical retardation color map
 *
 * @param delta  The retardation. (in)
 *
 * @return
 *   The interference colour (RGB).
 **/
vec3 michelLevy( float delta )
{
    // Interference orders under crossed polarizers
    float r = sin( delta * 4.0 - 0.2 ) * 0.5 + 0.5;
    float g = sin( delta * 4.0 - 1.5 ) * 0.5 + 0.5;
    float b = sin( delta * 4.0 - 2.8 ) * 0.5 + 0.5;
    return vec3( r, g, b ) * ( 1.0 + 0.4 * sin( delta * 12.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float def = ( defectP > 0.0 ) ? defectP : 1.0;
    float ret = ( retardP > 0.0 ) ? retardP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.3 * spd + audioAdvance * 0.2;

    // Multi-center topological disclination defects (strength s = +1/2, -1/2, +1)
    vec2 d1 = uv - vec2( sin( t * 0.5 ) * 0.4, cos( t * 0.4 ) * 0.3 );
    vec2 d2 = uv - vec2( cos( t * 0.6 + 2.0 ) * 0.45, sin( t * 0.7 + 1.0 ) * 0.35 );
    vec2 d3 = uv - vec2( sin( t * 0.3 + 4.0 ) * 0.5, cos( t * 0.5 + 3.0 ) * 0.4 );

    float a1 = atan( d1.y, d1.x ) * 0.5;  // s = +1/2
    float a2 = -atan( d2.y, d2.x ) * 0.5; // s = -1/2
    float a3 = atan( d3.y, d3.x ) * 1.0;  // s = +1

    // Combined molecular director angle theta(x, y)
    float theta = a1 + a2 + a3 + uv.x * 2.0 + uv.y * 1.5 + audioPhase * 0.3;
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Electro-hydrodynamic Williams convection rolls
    float rolls = sin( uv.x * 24.0 + sin( uv.y * 12.0 + t ) * 2.0 ) * ( 0.3 + 0.4 * audioBassSlow );
    theta += rolls * def;

    // Cross-polarizer transmission intensity: I = I0 * sin^2(2*theta) * sin^2(pi*delta / lambda)
    float analyzer_angle = time * 0.15 + audioPhase * 0.1;
    float extinction = pow( sin( 2.0 * ( theta - analyzer_angle ) ), 2.0 );

    // Optical path retardation delta.  The director has no head: half a turn on it is the same one, and the angles of
    // the half defects jump by just that, so whatever follows theta repeats after half a turn.
    float delta = ( length( uv ) * 2.5 + sin( theta * 2.0 ) * 0.8 + audioSwell * 0.6 ) * ret;
    vec3  biref_col = michelLevy( delta );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Polarized dual-axis photo sampling (ordinary and extraordinary rays)
    vec2 ord_uv = uv + vec2( cos( 2.0 * theta ), sin( 2.0 * theta ) ) * ( 0.02 + 0.03 * audioSwell );
    // (03.12.2026: the frame follows the slow swell, V7d)
    vec2 ext_uv = uv - vec2( sin( 2.0 * theta ), cos( 2.0 * theta ) ) * ( 0.02 + 0.03 * audioSwell );
    vec3 photo_ord = img( 1.0 - abs( fract( 0.5 * ( ord_uv + 0.5 ) ) * 2.0 - 1.0 ) );
    vec3 photo_ext = img( 1.0 - abs( fract( 0.5 * ( ext_uv + 0.5 ) ) * 2.0 - 1.0 ) );
    vec3 photo_biref = mix( photo_ord, photo_ext, extinction );

    // Topological Schlieren dark brushes where director aligns with polarizers
    vec3 col = photo_biref * biref_col * ( extinction * 1.8 + 0.15 );

    // Defect core bright flashes on kicks
    float core1 = exp( -dot( d1, d1 ) * 40.0 );
    float core2 = exp( -dot( d2, d2 ) * 40.0 );
    float core3 = exp( -dot( d3, d3 ) * 40.0 );
    float defect_glow = ( core1 + core2 + core3 ) * ( 1.0 + 3.0 * audioKick );
    col += vec3( 1.0, 0.9, 0.7 ) * defect_glow * 1.5;

    col = hueRot( col, audioChromaHue + hue );
    col = pow( max( col, 0.0 ), vec3( 0.9 ) ); // Saturation boost
    col += vec3( 0.04, 0.02, 0.06 ) * audioSwell;

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.6;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
