#version 330 core
/*****************************************************************************\
 *                              HyperbolicMetamaterialSpacetime.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC METAMATERIAL SPACETIME: Anisotropic dielectric tensor metamaterial emulating an effective (2+1)D
 *  Minkowski spacetime with hyperbolic dispersion relations.
 *
 *  Light rays trace relativistic null geodesics around artificial singularities, forming nested hyperbolic
 *  resonance cones and chromatic phase-fronts.
 *
 *    audioAdvance -> navigates through anisotropic spacetime layers
 *    audioBass    -> bends dielectric principal tensor axes
 *    audioKick    -> flashes artificial event horizon topological transitions
 *    audioSwell   -> broadens hyperbolic resonance cone width
 *    audioCentroid-> shifts extraordinary-wave dispersion slope
 *
 *  Per-activation variety:
 *    coneSlopeP   float hyperbolic cone opening dispersion      (0.5..2.0)
 *    curvP        float spacetime metric curvature intensity    (0.4..1.8)
 *    densityP     float subwavelength multilayer density        (1.0..3.5)
 *    warpP        float relativistic frame-dragging warp        (0.2..1.5)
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

uniform float coneSlopeP; ///< Cone slope knob: hyperbolic cone opening dispersion, 0.5..2.
uniform float curvP;      ///< Curv knob: spacetime metric curvature intensity, 0.4..1.8.
uniform float densityP;   ///< Density knob, 0..1.
uniform float warpP;      ///< Warp knob: relativistic frame-dragging warp, 0.2..1.5.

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

    // Relativistic coordinate warping
    float r = length( uv );
    float a = atan( uv.y, uv.x );
    float warp = ( warpP > 0.01 ? warpP : 0.8 ) * ( 0.5 + 0.5 * audioSwell );
    a += warp / ( r + 0.25 ) + audioPhase * 0.5;

    vec2 p = vec2( cos( a ), sin( a ) ) * r;

    // Hyperbolic metric tensor: eps_xx * x^2 - eps_yy * y^2 = const
    float slope = ( coneSlopeP > 0.01 ? coneSlopeP : 1.0 ) * ( 0.8 + 0.4 * sin( audioCentroid * 3.14 ) );
    float curv = ( curvP > 0.01 ? curvP : 1.0 );

    float metric_phase = 0.0;
    vec3  acc_col = vec3( 0.0 );
    float total_w = 0.0;

    float layers = 6.0;
    float density = ( densityP > 0.01 ? densityP : 2.0 );

    for ( float i = 1.0; i <= 6.0; i += 1.0 )
    {
        float scale = i * 0.45;
        vec2  q = p * scale;

        // Hyperbolic dispersion relation
        float hyp = q.x * q.x - slope * q.y * q.y;
        float cone = sin( hyp * density * 8.0 - t * ( 1.5 + i * 0.4 ) ) * 0.5 + 0.5;

        // Evanescent decay away from resonance singularity
        float decay = exp( -abs( hyp ) * curv * 2.5 );

        // Sample photo palette at hyperbolic phase coordinates
        float pal_coord = fract( hyp * 0.15 + i * 0.16 + t * 0.05 );
        vec3  pal = imgPalette( pal_coord );

        float w = decay / ( i * 0.7 + 0.3 );
        acc_col += pal * ( cone * 0.7 + 0.3 ) * w;
        total_w += w;
    }

    vec3 col = acc_col / max( total_w, 0.001 );

    // Add central metamaterial core & singularity glow
    float core = exp( -r * 6.0 ) * ( 1.0 + 2.0 * audioKick );
    col += imgPalette( t * 0.1 ) * core * 1.5;

    // Background photo projection with subtle anisotropic warp
    vec2 bg_uv = 1.0
                 - abs(
                     fract( 0.5 * ( gl_FragCoord.xy / resolution + vec2( sin( p.y * 3.0 ), cos( p.x * 3.0 ) ) * 0.02 ) )
                         * 2.0
                     - 1.0 );
    col = mix( img( bg_uv ) * 0.35, col, 0.75 + 0.25 * audioSwell );

    // Kick accent
    col += imgPalette( audioCentroid ) * audioKick * 0.3;

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
