#version 330 core
/*****************************************************************************\
 *                              SchwarzschildWormholeTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCHWARZSCHILD WORMHOLE TUNNEL: Raymarched flight through a traversable Morris-Thorne wormhole connecting two
 *  distinct universes (tex0 and tex1).
 *
 *  Relativistic spacetime throat curvature, gravitational lensing arcs, chromatic dispersion, and seamless
 *  topological universe transitions.
 *
 *    audioAdvance -> navigates camera through the wormhole throat
 *    audioKick    -> pulses gravitational metric contraction shockwaves
 *    audioSubBass -> expands throat diameter and event horizon clearance
 *    audioChromaHue-> shifts relativistic Doppler blueshift/redshift
 *
 *  Per-activation variety:
 *    throatP    float wormhole throat radius & length   (0.5..2.2)
 *    curvatureP float spacetime bending strength        (0.5..2.0)
 *    speedP     float hyperspace flight velocity        (0.5..2.0)
 *    hueP       float chromatic dispersion hue offset   (0..6.28)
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float throatP;    ///< Throat knob: wormhole throat radius & length, 0.5..2.2.
uniform float curvatureP; ///< Curvature knob: spacetime bending strength, 0.5..2.
uniform float speedP;     ///< Speed knob, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float thrt = ( throatP > 0.0 ) ? throatP : 1.0;
    float crv = ( curvatureP > 0.0 ) ? curvatureP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.4 * spd + audioAdvance * 0.2;

    // Camera trajectory moving forward along z through the wormhole
    float cam_z = mod( t * 3.0, 20.0 ) - 10.0; // from -10 to +10
    vec3  ro = vec3( sin( t * 0.5 ) * 0.2, cos( t * 0.4 ) * 0.2, cam_z );
    vec3  rd = normalize( vec3( uv, 1.2 ) );

    // Throat radius profile: r(l) = sqrt(r0^2 + l^2)
    float r0 = ( 0.7 + 0.25 * audioSubBass ) * thrt;

    // Ray deflection through wormhole metric
    vec3  p = ro;
    float step_size = 0.12;
    float crossed_throat = 0.0;
    float throat_glow = 0.0;
    vec2  celestial_uv = vec2( 0.0 );

    for ( int i = 0; i < 40; ++i )
    {
        p += rd * step_size;
        float r = length( p.xy );
        float l = p.z; // length along throat

        // Throat surface distance
        float throat_radius = sqrt( r0 * r0 + l * l * 0.35 );
        float dist_to_throat = r - throat_radius;

        // Lensing curvature
        vec2 defl = -normalize( p.xy ) * ( r0 * r0 / max( r * r, 0.05 ) ) * 0.05 * crv;
        rd.xy += defl;
        rd = normalize( rd );

        if ( abs( l ) < 0.5 )
        {
            throat_glow += exp( -abs( dist_to_throat ) * 20.0 ) * 0.15;
        }

        if ( l > 0.0 )
        {
            crossed_throat = 1.0;
        }
    }

    // Map asymptotic ray angles to celestial sphere coordinates
    celestial_uv = fract( vec2( atan( rd.y, rd.x ) * 0.15915 + t * 0.05, rd.z * 0.5 + 0.5 ) );

    // Sample Universe 1 (tex0) or Universe 2 (tex1) depending on throat traversal
    vec3 u1 = texture( tex0, celestial_uv ).rgb;
    vec3 u2 = texture( tex1, celestial_uv ).rgb;

    // Blend across throat transition
    float transition = smoothstep( -1.5, 1.5, p.z );
    vec3  photo = mix( u1, u2, transition );

    // Gravitational lensing photon ring
    float r_screen = length( uv );
    float photon_ring = exp( -abs( r_screen - 0.45 * thrt ) * 35.0 ) * ( 1.2 + audioKick * 3.0 );
    vec3  ring_color = imgPalette( 0.30 * transition ) * 1.5;

    // Combine visualizer
    vec3 col = photo * ( 0.85 + 0.3 * audioLevel );
    col += photon_ring * ring_color * 1.5;
    col += throat_glow * vec3( 1.0, 0.9, 0.6 ) * ( 1.0 + audioKick * 2.0 );

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    // Vignette
    float vig = smoothstep( 1.3, 0.35, r_screen );
    col *= vig;

    fragColor = vec4( col, 1.0 );
}
