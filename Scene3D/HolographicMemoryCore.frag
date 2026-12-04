#version 330 core
/*****************************************************************************\
 *                              HolographicMemoryCore.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a hexagonal holographic memory-crystal wafer: a hard hex-boundary cutout, a rim glow at its edge, the
 *  current slideshow photo as its stored imagery with scanning optical data-track lines, an iridescent per-tier
 *  photo-arc tint (imgPalette), and a cyan laser pulse that reads across it.
 *
 *  audioKick boosts the laser read pulse (vReadLaser) by up to 4x, and
 *  audioSwell brightens the blend of stored photo and iridescent tint. The
 *  iridescent tint's arc position follows audioChromaHue with a slow
 *  audioAdvance drift and audioValence-controlled saturation. glowP and
 *  laserP scale overall brightness and laser strength, and hueP applies a
 *  final hue rotation.
 *
 *  @author René Weller
 */
in vec3  vPos;       ///< Position (from the vertex stage).
in vec2  vUV;        ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in float vTier;      ///< Tier (from the vertex stage).
in float vReadLaser; ///< Read laser (from the vertex stage).

out vec4 fragColor; ///< The pixel's colour (output).

uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;    ///< Bass band level, 0..1.
uniform float audioMid;     ///< Mid band level, 0..1.
uniform float audioHigh;    ///< High band level, 0..1.
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float laserP; ///< Laser knob, 0.5..2.2.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.


uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float lsr = ( laserP > 0.0 ) ? laserP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Hexagonal crystal wafer boundary
    vec2  p = abs( vUV - vec2( 0.5 ) );
    float hex_dist = max( p.x * 0.866025 + p.y * 0.5, p.y );
    if ( hex_dist > 0.48 )
        discard;

    // Crystal edge rim glow
    float edge = smoothstep( 0.42, 0.48, hex_dist );

    // Stored holographic photo imagery
    vec3 photo = img( vUV );

    // Optical data track scan lines
    float tracks = 0.5 + 0.5 * sin( vUV.y * 80.0 + time * 10.0 );
    photo *= ( 0.7 + 0.3 * tracks );

    // Holographic quartz crystal iridescence
    vec3 irid = imgPalette( vTier + vUV.x * 0.64 );

    // Laser read pulse illumination
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    vec3 laser_col = vec3( 0.0, 1.0, 0.8 ) * vReadLaser * lsr * ( 1.0 + audioKick * 0.4 ); // (1.2 until 04.12.2026)

    // Combine wafer appearance
    vec3 col = mix( photo, irid, 0.35 ) * ( 0.8 + 0.4 * audioSwell );
    col += irid * edge * 2.0;
    col += laser_col;

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    fragColor = vec4( col * glw, 0.9 );
}
