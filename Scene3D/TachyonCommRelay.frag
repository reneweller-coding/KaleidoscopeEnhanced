#version 330 core
/*****************************************************************************\
 *                              TachyonCommRelay.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TACHYON COMM RELAY: A gigantic communication relay with massive rotating rings and a central data spire.
 *
 *  Energy pulses shoot along its length, synchronized with the bass drops.
 *
 *    audioAdvance -> camera travel speed through the rings
 *    audioKick    -> data pulse flashes along the spire and rings
 *    audioSwell   -> ambient illumination of the energy field
 *    audioChromaHue-> energy color palette
 *
 *  Per-activation variety:
 *    ringP float thickness/complexity of the rings (0.5..1.5)
 *    glowP float intensity of the data pulses (0.6..1.8)
 *    hueP float palette offset (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform float time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioLevel;     ///< Overall loudness, 0..1.

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float ringP; ///< Ring knob, 0..1.
uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec4 vCol;    ///< Colour (from the vertex stage).
in vec3 vCorner; ///< Corner (from the vertex stage).
in vec3 vPos;    ///< Position (from the vertex stage).
in vec3 vNormal; ///< Surface normal (from the vertex stage).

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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float rp = ( ringP > 0.01 ? ringP : 1.0 );
    float gp = ( glowP > 0.01 ? glowP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec3  n = normalize( vNormal );
    float is_spire = vCol.w; // 1.0 if spire, 0.0 if ring

    // Light from the central energy field
    vec3  light_dir = normalize( vec3( 0.0, 0.0, vPos.z ) - vPos );
    float dif = max( dot( n, light_dir ), 0.0 );
    float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, 1.0, 0.0 ) );

    vec3 albedo = vec3( 0.15, 0.16, 0.18 ); // Dark tech metal

    // Tech patterning, on the part's own corner coordinates: the face is the axis the corner position is largest on,
    // so the pattern turns with the part.  (Projected by the world normal until 04.12.2026: as the rings turned, a face
    // crossed |n.x| = 0.5 and its whole pattern and light changed in one frame -- 35 frames of a blinking tile on the
    // bench with the event piece.)
    vec3 ac = abs( vCorner );
    vec2 uv = ( ac.x >= max( ac.y, ac.z ) ) ? vCorner.yz : ( ( ac.y >= ac.z ) ? vCorner.xz : vCorner.xy );

    vec2  grid = floor( uv * 6.0 * rp );
    float pat = hash21( grid );
    albedo *= 0.5 + 0.5 * pat;

    vec3 col = albedo * ( 0.12 + dif * 1.3 ) * ( 0.7 + 0.6 * pat );
    col += albedo * fill * 0.22;

    vec3 energy_color = imgPalette( 0.3 + 0.1 * audioKick );

    // Tachyon pulses
    // A pulse every 200 units, running on (the distance modulo the spacing): one pulse that started over stood at
    // the other end of the relay in the frame of its wrap.  The kick at 1.2, from 3.0 (the calm bench over the
    // SpaceAmbient preset, 03.12.2026).
    float pulse_dist = abs( mod( vPos.z - time * 50.0 + 100.0, 200.0 ) - 100.0 );
    float pulse = exp( -pulse_dist * 0.05 ) * audioKick * 0.4; // (1.2 until 04.12.2026)

    // Data stream lines
    float line = step( 0.9, hash21( grid + vCol.xy ) );
    // (the flow along the lines a soft wave at 1.2 a second, not a step at 3: on the spire's end face, seen head-on,
    // uv.x hardly changes, and every line there switched on and off together three times a second -- the recheck of
    // the catalogue bench, 03.12.2026)
    float flow = 0.5 + 0.5 * sin( 6.2831853 * ( uv.x * 0.1 + time * 1.2 ) );

    if ( is_spire > 0.5 )
    {
        // Core spire pulses intensely
        col += energy_color * line * flow * ( 1.0 + pulse ) * gp * 1.5;
        col += energy_color * pulse * 0.5 * gp;
    }
    else
    {
        // Rings emit energy inward
        col += energy_color * line * ( 0.5 + audioSwell ) * gp;
        // Inner face of rings glows intensely
        // (faded in by the facing, not switched at 0.8: as the rings turn, whole faces went on and off within a
        // frame -- 47 frames of a blinking tile on the catalogue bench with the event piece, 04.12.2026)
        col += energy_color * ( 1.0 + pulse ) * gp * smoothstep( 0.65, 0.9, dot( n, -light_dir ) );
    }

    // Central energy beam (volumetric effect, faked by distance to center)
    float dist_to_center = length( vPos.xy );
    float beam = exp( -dist_to_center * 0.05 ) * ( 0.5 + 0.5 * audioSwell + pulse * 0.5 );
    col += energy_color * beam * gp;

    // Depth fog
    float fog = clamp( vPos.z / 150.0, 0.0, 1.0 ); // z ahead is positive since the wrap-sign fix
    col = mix( col, vec3( 0.0 ), fog );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
