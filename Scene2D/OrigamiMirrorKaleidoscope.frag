#version 330 core
/*****************************************************************************\
 *                              OrigamiMirrorKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ORIGAMI MIRROR KALEIDOSCOPE: 100% viewport-filling 3D kinetic Miura-ori origami tessellation where every
 *  triangular mirror facet reflects dynamic sections of the photo with angle-dependent chromatic dispersion and
 *  audio-reactive mechanical folding kinematics.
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

uniform float foldP;  ///< Fold knob, 0..1.
uniform float scaleP; ///< Scale knob.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float fld = ( foldP > 0.0 ) ? foldP : 1.0;
    float scl = ( scaleP > 0.0 ) ? scaleP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.3 * spd + audioAdvance * 0.2;

    // Miura-ori origami grid coordinates
    vec2 p = uv * 6.0 * scl + vec2( t * 0.5, t * 0.3 );
    vec2 cell = floor( p );
    vec2 f = fract( p ) - vec2( 0.5 );

    // Diagonal fold lines: alternating triangular facets
    float is_even_row = mod( cell.y, 2.0 );
    float diag = ( is_even_row > 0.5 ) ? ( f.x + f.y ) : ( f.x - f.y );
    float facet_id = ( diag > 0.0 ) ? 1.0 : -1.0;

    // Folding kinematics angle (Miura-ori dihedral angle alpha)
    float fold_angle = ( 0.5 + 0.35 * sin( audioPhase * 0.8 + t ) ) * fld;
    // (03.12.2026: the frame follows the slow swell, V7d)
    fold_angle += audioSwell * 0.4; // Snap fold on kick

    // 3D Surface normal of the folding facet
    float nx = f.x * fold_angle * facet_id;
    float ny = f.y * fold_angle * facet_id;
    float nz = sqrt( max( 1.0 - nx * nx - ny * ny, 0.05 ) );
    vec3  normal = normalize( vec3( nx, ny, nz ) );

    // Reflected ray vector (viewer looks along -Z)
    vec3 view_dir = vec3( 0.0, 0.0, 1.0 );
    vec3 ref = reflect( -view_dir, normal );

    // Photo texture reflection with multi-channel chromatic dispersion
    vec2 base_uv = cell * 0.15 + ref.xy * 0.4;
    vec2 disp_r = base_uv + ref.xy * 0.015;
    vec2 disp_g = base_uv;
    vec2 disp_b = base_uv - ref.xy * 0.015;

    vec3 photo_r = img( fract( disp_r ) );
    vec3 photo_g = img( fract( disp_g ) );
    vec3 photo_b = img( fract( disp_b ) );
    vec3 photo_mirror = vec3( photo_r.r, photo_g.g, photo_b.b );

    // Origami crease shadow and edge glints
    float crease_x = abs( abs( f.x ) - 0.5 );
    float crease_y = abs( abs( f.y ) - 0.5 );
    float crease_diag = abs( diag );
    float crease_line = min( min( crease_x, crease_y ), crease_diag );
    float crease_shadow = smoothstep( 0.0, 0.04, crease_line );

    // Specular highlight on folded mirror facets
    vec3  light_dir = normalize( vec3( 0.5, 0.8, 1.0 ) );
    vec3  half_vec = normalize( light_dir + view_dir );
    float spec = pow( max( dot( normal, half_vec ), 0.0 ), 32.0 );

    // Shading composition
    vec3 mirror_base = photo_mirror * ( 0.8 + 0.5 * audioLevel );
    vec3 col = mirror_base * ( 0.4 + 0.6 * crease_shadow );
    col += vec3( 1.0, 0.95, 0.85 ) * spec * ( 1.2 + 2.0 * audioHigh );

    // Crease laser line on kick
    float laser_crease = exp( -crease_line * 30.0 ) * audioKick * 2.0;
    col += vec3( 0.2, 0.8, 1.0 ) * laser_crease;

    col = hueRot( col, audioChromaHue + hue );
    col = pow( max( col, 0.0 ), vec3( 0.88 ) );

    vec3 cat_tone = ( col ) * 0.6;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
