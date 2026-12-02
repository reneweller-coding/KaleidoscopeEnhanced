#version 330 core
/*****************************************************************************\
 *                              SolarProminenceHelicalMagneticRope.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SolarProminenceHelicalMagneticRope.frag -- see that file's header for this scene's
 *  description.
 *
 *  SCREEN-FILL PASS: the original built ONE flux rope whose "arch" lay flat in the
 *  XZ plane, so it projected to a thin horizontal thread across the middle of an
 *  otherwise black frame (occ 0.08).  The arch now rises in Y as a real prominence
 *  loop, and the engine's 20 ribbons are routed into a whole ACTIVE REGION:
 *    ri  0..15  four helical flux ropes (4 twisted strands each), footpoints
 *               spread along the photospheric limb in frustum coordinates so the
 *               loop field spans the full picture width
 *    ri 16..19  four coronal streamer fans rooted on the same limb, wide and dim,
 *               filling the corona above and beside the loops
 *
 *  @author René Weller
 */

in vec4 attrA; ///< x = t [0,1], y = side (-1/+1), z = 0, w = ribbon index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;         ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vSide;       ///< Which side of a strip (from the vertex stage).
out float vRibbonID;   ///< Ribbon ID (from the vertex stage).
out vec3  vCol;        ///< Colour (from the vertex stage).
out float vFlarePulse; ///< Flare pulse (from the vertex stage).
out float vVeil;       ///< Veil (from the vertex stage).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float archRadiusP;  ///< Arch radius knob, 1..2.5.
uniform float ribbonWidthP; ///< Ribbon width knob, 0.02..0.1.
uniform float ropeTwistP;   ///< Rope twist knob, 2..8.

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

/**  Pseudo-random number 0..1 from two values.
 *
 * @param a  First value. (in)
 * @param b  Second value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hsh( float a, float b )
{
    return fract( sin( a * 71.53 + b * 39.17 ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t_coord = attrA.x;
    float side = attrA.y;
    float r_index = attrA.w;

    vSide = side;
    vRibbonID = r_index;
    vUV = vec2( t_coord, side * 0.5 + 0.5 );

    // Base rate raised from 0.35: the corona's own movers are geared far down off
    // this clock (fan sway 0.23t, ripple 0.9t, camera 0.11t), so the largest part
    // of the picture crawled at under 0.1 rad/s and the scene measured static.
    // Per-activation constant coefficient on `time`, so anti-flicker safe.
    float t = time * 0.52 + audioAdvance * 0.3;

    // Frame extents at the rope's depth (55 deg vertical FOV, see
    // Scene3DShader::draw) -- everything below is laid out against these so the
    // active region covers the picture on any aspect ratio.
    const float TanY = 0.5206;
    const float Depth = 4.5;
    float       aspect = ( resolution.y > 0.5 ) ? resolution.x / resolution.y : 1.7778;
    float       half_h = Depth * TanY;
    float       half_w = half_h * aspect;
    float       limb_y = -half_h * 1.02; // the photospheric limb, just off-frame

    vec3  world_pos;
    float pulse = 0.0;
    float pal_t;

    if ( r_index < 15.5 )
    {
        // ---- HELICAL MAGNETIC FLUX ROPES -----------------------------
        float g = floor( r_index * 0.25 ); // 0..3, which loop
        float k = r_index - g * 4.0;       // 0..3, which strand of that loop
        float h1 = hsh( g, 1.7 ), h2 = hsh( g, 3.3 ), h3 = hsh( g, 5.9 );

        // Footpoint slot in frustum coordinates: the four loops share the limb
        // across the whole width instead of stacking on the view axis.
        float ax = ( ( g + 0.5 ) * 0.25 - 0.5 ) * 2.0 * half_w * 0.78
                   + ( h1 - 0.5 ) * half_w * 0.16;

        float r_arch = ( archRadiusP > 0.01 ? archRadiusP : 1.6 ) * ( 0.72 + 0.52 * h1 );
        float arch_h = r_arch * ( 1.55 + 0.95 * h2 );
        float az_off = ( h3 - 0.5 ) * 1.1;

        float th = t_coord * 3.14159265; // footpoint -> apex -> footpoint
        vec3  base = vec3( ax - cos( th ) * r_arch, limb_y + sin( th ) * arch_h, az_off );

        // Frenet-ish frame of the loop axis; the loop lies in a plane parallel
        // to the screen, so +z is always a valid plane normal (no degenerate
        // cross product at the apex the way an up-vector frame would give).
        vec3 tang = normalize( vec3( sin( th ) * r_arch, cos( th ) * arch_h, 0.0 ) );
        vec3 nrm = vec3( 0.0, 0.0, 1.0 );
        vec3 bin = normalize( cross( tang, nrm ) );

        // Helical twist of the flux strands around the loop axis.
        float n_twist = ( ropeTwistP > 0.01 ? ropeTwistP : 4.0 );
        float strand_angle = t_coord * n_twist * 6.2831853 + k * 1.5707963
                             + g * 0.83 + t * 2.0;
        float rope_r = 0.17 * r_arch * ( 0.80 + 0.55 * h3 ) * ( 1.0 + 0.25 * audioSwell );
        vec3  radial = bin * cos( strand_angle ) + nrm * sin( strand_angle );

        vec3 center_pos = base + radial * rope_r;
        vec3 w_dir = normalize( cross( tang, radial ) ); // ribbon tangent to the tube

        // Only a modest bump on the preset width: at this depth ribbonWidthP's
        // top end (0.1) is already a 23-pixel band on a 1080-line frame, and
        // there are sixteen strands now instead of one rope's worth.  The screen
        // fill comes from the LAYOUT and the streamer fans, not from fat ribbons.
        float width = ( ribbonWidthP > 0.001 ? ribbonWidthP : 0.05 )
                      * 1.15 * ( 1.0 + 0.3 * audioSwell );
        world_pos = center_pos + w_dir * ( side * width );

        // Coronal mass ejection (CME) flare reconnection burst at the apex.
        float at_apex = exp( -pow( t_coord - 0.5, 2.0 ) * 18.0 );
        pulse = at_apex * ( 1.0 + 3.5 * audioKick );
        pal_t = fract( r_index * 0.166 + t_coord * 0.3 + audioCentroid );
        vVeil = 0.0;
    }
    else
    {
        // ---- CORONAL STREAMER FANS -----------------------------------
        // Wide, dim helmet streamers rooted on the same limb: they carry the
        // negative space of the corona instead of leaving it dead black.
        float v = r_index - 16.0; // 0..3
        float hv = hsh( v, 11.3 );
        float ang = ( v - 1.5 ) * 0.86 + ( hv - 0.5 ) * 0.14
                    + 0.17 * sin( t * 0.44 + v * 2.1 );
        vec2  dir = vec2( sin( ang ), cos( ang ) );
        vec2  perp = vec2( cos( ang ), -sin( ang ) );

        float L = t_coord;                   // 0 at the limb, 1 far out
        float rad = 0.30 + L * half_h * 3.1; // runs well past the frame edge
        float fan_w = ( 0.20 + L * 1.20 ) * half_h * 0.60;
        float ripple = sin( L * 6.0 - t * 2.1 + v * 2.0 ) * 0.115 * rad;

        vec2 p2 = vec2( 0.0, limb_y - half_h * 0.06 ) + dir * rad
                  + perp * ( side * fan_w + ripple );
        world_pos = vec3( p2, -1.15 - 0.25 * hv ); // behind the loops
        pal_t = fract( 0.35 + v * 0.11 + L * 0.18 + audioCentroid );
        vVeil = 1.0;
    }

    vFlarePulse = pulse;
    vCol = imgPalette( pal_t );

    // Camera Transform (V3) -- a gentle sway rather than a full turntable, so
    // the active region keeps covering the frame instead of swinging edge-on.
    vec3  vp = world_pos;
    float rot = 0.22 * sin( t * 0.11 );
    float c = cos( rot ), s = sin( rot );
    vp = vec3( vp.x * c - vp.z * s, vp.y, vp.x * s + vp.z * c );
    vp.z += Depth;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
