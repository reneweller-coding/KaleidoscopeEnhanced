#version 330 core
/*****************************************************************************\
 *                              PrismaticLaserVault.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRISMATIC LASER VAULT: Volumetric 64-beam laser maze with dichroic prism cubes, optical smoke volume scattering,
 *  and beam-splitter refractions filling 100% viewport.
 *
 *    audioKick    -> flashes laser wattage into blinding flare blooms
 *    audioMid     -> modulates laser beam oscillation frequencies
 *    audioAdvance -> rotates dichroic prism mirrors in 3D
 *    audioSwell   -> thickens volumetric smoke density
 *
 *  Per-activation variety:
 *    beamP    float laser beam density & width              (0.5..2.2)
 *    prismP   float dichroic prism rotation speed           (0.5..1.8)
 *    smokeP   float atmospheric haze / smoke scattering     (0.5..2.0)
 *    hueP     float RGB beam spectrum color offset          (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;  ///< Sub-bass band level, 0..1.
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHighSlow; ///< The high band over about a second, 0..1.
uniform float audioFlux;     ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float beamP;  ///< Beam knob: laser beam density & width, 0.5..2.2.
uniform float prismP; ///< Prism knob: dichroic prism rotation speed, 0.5..1.8.
uniform float smokeP; ///< Smoke knob: atmospheric haze / smoke scattering, 0.5..2.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.


uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 142.34, 489.12 ) );
    p += dot( p, p + 23.45 );
    return fract( p.x * p.y );
}

/**  Smooth value noise: the hashes of the four lattice corners blended with a smoothstep.
 *
 * @param x  The point, in lattice cells. (in)
 *
 * @return
 *   The noise, 0..1.
 **/
float vnoise( vec2 x )
{
    vec2 i = floor( x ), f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float bm = ( beamP > 0.0 ) ? beamP : 1.0;
    float prs = ( prismP > 0.0 ) ? prismP : 1.0;
    float smk = ( smokeP > 0.0 ) ? smokeP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.4 * prs + audioAdvance * 0.2;

    // Camera ray setup in laser chamber
    vec3 ro = vec3( 0.0, 0.0, -3.5 );
    vec3 rd = normalize( vec3( uv, 1.2 ) );
    rd.yz = rot2D( sin( t * 0.3 ) * 0.3 ) * rd.yz;
    rd.xz = rot2D( t * 0.4 ) * rd.xz;

    vec3 col = vec3( 0.01, 0.01, 0.03 );

    // 16 intersecting volumetric laser beam lines
    float laser_intensity = 0.0;
    vec3  laser_rgb = vec3( 0.0 );

    for ( int i = 0; i < 16; ++i )
    {
        float fi = float( i );
        float beam_angle = ( fi / 16.0 ) * 6.2831853 + t * ( 0.2 + 0.1 * sin( fi ) );

        // Beam origin and direction
        vec3 b_org = vec3( sin( beam_angle ) * 2.0, cos( beam_angle * 2.0 ) * 1.5, cos( beam_angle ) * 2.0 );
        // (the tilt at t * 0.6 since 04.12.2026: at t * 2 a near beam's glow swung through the frame's corner about
        // 15 pixels a frame, up and back -- 12 frames of a blinking tile in 22 s on the bench with the event piece)
        vec3 b_dir = normalize(
            vec3( -sin( beam_angle + 1.57 ), sin( t * 0.6 + fi ) * 0.5, -cos( beam_angle + 1.57 ) ) );

        // Closest point between camera ray and laser beam ray
        vec3  w0 = ro - b_org;
        float a = dot( rd, rd );
        float b = dot( rd, b_dir );
        float c = dot( b_dir, b_dir );
        float d = dot( rd, w0 );
        float e = dot( b_dir, w0 );

        float denom = a * c - b * b;
        float sc = ( denom > 1e-4 ) ? ( b * e - c * d ) / denom : 0.0;
        float tc = ( denom > 1e-4 ) ? ( a * e - b * d ) / denom : 0.0;

        sc = max( sc, 0.0 );

        vec3  p_cam = ro + rd * sc;
        vec3  p_beam = b_org + b_dir * tc;
        float dist = length( p_cam - p_beam );

        // Volumetric glow accumulation
        float beam_glow = ( 0.003 * bm ) / ( dist * dist + 0.0004 );
        // A beam that sweeps past the eye fades out before it reaches it: its glow goes with 1 / dist^2, and a beam
        // through the camera filled the frame with white for two frames (4 flickering frames on the bench with the
        // event piece, 04.12.2026).
        // (from 0.4 .. 1.2 since 04.12.2026: a beam a little farther off still swept the frame's corner within frames,
        // 28 frames of a blinking tile in 22 s there)
        beam_glow *= smoothstep( 0.4, 1.2, length( cross( w0, b_dir ) ) );
        // pulse packets (at 12 until 04.12.2026); (since 04.12.2026 they fade where a packet is shorter than about
        // eight pixels on the screen: down a beam into the distance they became beads that aliased)
        float pkPx = 1.571 * length( cross( b_dir, rd ) ) / max( sc, 0.05 ) * 1.2 * resolution.y;
        beam_glow *= ( 0.8 + 0.4 * smoothstep( 6.0, 14.0, pkPx ) * sin( tc * 4.0 - time * 5.0 ) );

        // Distinct dichroic RGB color per beam
        vec3 b_col = imgPalette( ( fi * 0.8 + audioPhase ) * 0.159 );

        laser_rgb += b_col * beam_glow;
    }

    // Input photo mapped onto reflective background mirror walls
    vec3 photo = img( st );
    col += photo * 0.25;

    // Atmospheric smoke volume scattering
    // Soft haze instead of hard cells (until 02.12.2026 floor(uv*120) lit whole squares as the treble rose).
    // Smooth noise drifting through the beams: a net of cells a pixel and a half wide, drawn anew four times a
    // second, blinked all over the frame with the treble (13 frames of a blinking tile on the bench with the event
    // piece, 04.12.2026).
    float smoke = vnoise( uv * 14.0 + vec2( 0.3, -0.2 ) * time ) * vnoise( uv * 31.0 - vec2( 0.2, 0.1 ) * time );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col += laser_rgb * ( 1.0 + audioKick * 0.4 ) * ( 0.8 + 0.4 * audioSwell * smk ); // (1.2 until 04.12.2026)

    {
        // (on the slowed treble since 04.12.2026)
        float gate = smoothstep( 0.3, 0.55, audioHighSlow ); // eases in instead of switching on at the threshold
                                                             // (02.12.2026: the step read as flicker)
        col += vec3( 1.0, 0.9, 0.7 ) * smoke * audioHighSlow * 0.8 * gate;
    }

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.7;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
