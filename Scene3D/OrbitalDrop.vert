#version 330 core
/*****************************************************************************\
 *                              OrbitalDrop.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to OrbitalDrop.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// OrbitalDrop.vert — atmospheric re-entry, looping forever: the fall
// begins among the stars, plasma fire streaks past the view, then a cloud
// deck bursts open and a city of lights rushes up — fade to black, and the
// next drop begins.  A DROP in the music fires a sonic-boom ring.
// Camera looks steeply down; the world rises past it.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float     audioLevel;     ///< Overall loudness, 0..1.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioDropSlow; ///< The drop's envelope with an eased rise (half a second), 0..1: geometry may follow it
                             ///< (rule V7d).

out vec4 vCol; ///< Colour (from the vertex stage).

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

/**  Pseudo-random number 0..1 from two values and a seed.
 *
 * @param a  First value. (in)
 * @param b  Second value. (in)
 * @param s  Seed. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hsh( float a, float b, float s )
{
    return fract( sin( a * 91.73 + b * 47.31 + s ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    // The scene projection: 55 deg vertical FOV (see Scene3DShader::draw).
    const float TanY = 0.5206;
    float       aspect = ( resolution.y > 0.5 ) ? resolution.x / resolution.y : 1.7778;

    // Altitude 1 (orbit) -> 0 (ground), ~35 s per drop; every layer fades
    // around the wrap so the reset is invisible.
    float alt = 1.0 - fract( time * 0.028 + audioAdvance * 0.004 );

    // Initialised: the star branch below leaves `world` unused (it builds its
    // position straight in view space), and reading an undefined vec3 through
    // the shared transform below would be a NaN waiting to happen.
    vec3  world = vec3( 0.0 );
    vec3  col;
    float glow = 1.0;
    // The star field is placed straight in VIEW space (see below), so it skips
    // the fall transform the world layers go through.
    bool  view_space = false;
    vec3  vp_direct = vec3( 0.0 );
    float size_base = 196.9, size_cap = 30.0, size_min = 1.5;

    if ( r1 < 0.20 )
    {
        // ---- Star field / high-air dust ----
        // Was a 150-unit dome: at that distance every star clamped to a 1.5 px
        // speck and lost 80 % of its brightness to the depth fade, so the whole
        // high-altitude half of the loop played out over a black frame.  In
        // FRUSTUM coordinates (x,y scaled by depth) the field stays evenly
        // spread over the picture at every distance, and a speck stays legible.
        float hx = hsh( r2, r3, 0.41 );
        float hy = hsh( r3, r4, 1.83 );
        float hz = hsh( r4, r2, 3.07 );
        float dz = 14.0 + hz * 76.0;
        float ph = r2 * 6.2831853 + time * 0.05 + audioAdvance * 0.04;
        // 2.0 would fit the frustum exactly; 2.25 so the field still reaches
        // past all four edges when the preset camera rig rolls and yaws.
        float open = 2.25;
        vp_direct = vec3( ( hx - 0.5 ) * open * dz * TanY * aspect + 1.8 * cos( ph ),
                          ( hy - 0.5 ) * open * dz * TanY + 1.8 * sin( ph * 0.79 ),
                          dz );
        view_space = true;

        col = vec3( 0.8, 0.85, 1.0 ) * ( 0.35 + 0.6 * r4 );
        // Stars up high; the same specks stay on as a dim ionised-air dust all
        // the way down, so no altitude leaves the frame empty.
        glow = 0.30 + 0.85 * smoothstep( 0.25, 0.62, alt );
        // A speck must stay legible at any distance -- below ~2.5 px an
        // additive sprite averages away to nothing and the field reads black.
        size_base = 157.5;
        size_cap = 16.9;
        size_min = 2.6;
    }
    else if ( r1 < 0.45 )
    {
        // ---- Plasma streaks racing past during the burn window. ----
        float rad = 2.0 + 26.0 * pow( r2, 1.6 );
        float ang = r3 * 6.2831853;
        // ANTI-FLICKER: `time * (60.0 + 30.0 * audioLevel)` multiplied the
        // ABSOLUTE clock by an audio-varying factor, so every change in level
        // remapped several hundred seconds of accumulated phase in a single
        // frame and the whole streak field jumped.  The music's contribution to
        // the streak RATE now rides the host's pre-integrated accumulator
        // instead, which is the same acceleration with no discontinuity.
        // (At 60 units a second the streaks crossed more than their own size from one frame to the next: the frames
        // were all but uncorrelated -- the change over two frames 1.19 times that over one on the bench, 04.12.2026.
        // Half as fast, and they fade where the loop wraps.)
        float z = mod( r4 * 120.0 + time * 30.0 + audioAdvance * 11.0, 120.0 );
        world = vec3( cos( ang ) * rad, -z + 30.0, sin( ang ) * rad );
        world.xz += vec2( sin( z * 0.2 ), cos( z * 0.17 ) ) * 0.8;
        col = imgPalette( 0.25 * r2 ) * 1.5;
        float burn = exp( -pow( ( alt - 0.55 ) * 3.0, 2.0 ) );
        glow = burn * ( 0.7 + 0.5 * audioKick + 0.8 * audioSwell )
               * ( 0.4 + 0.6 * r4 ) * 2.6 * smoothstep( 0.0, 8.0, z ) * smoothstep( 120.0, 112.0, z );
    }
    else if ( r1 < 0.70 )
    {
        // ---- Cloud deck at altitude ~0.30, billowing past. ----
        float spread = 4.0 + 116.0 * r2;
        float ang = r3 * 6.2831853;
        world = vec3( cos( ang ) * spread,
                      ( 0.30 - alt ) * 420.0 + ( r4 - 0.5 ) * 14.0,
                      sin( ang ) * spread );
        col = vec3( 0.75, 0.80, 0.90 );
        // Wider altitude window than the original 6.0: the deck used to snap
        // in and out over a tenth of the fall and left a gap where nothing but
        // the star dust was on screen.
        glow = exp( -pow( ( alt - 0.28 ) * 4.2, 2.0 ) ) * ( 0.25 + 0.45 * r4 );
    }
    else if ( r1 < 0.97 )
    {
        // ---- The city below: a grid of lights rushing up. ----
        vec2 cell = vec2( mod( floor( r2 * 4096.0 ), 64.0 ),
                          floor( r3 * 64.0 ) )
                    - 31.5;
        world = vec3( cell.x * 5.5 + ( r4 - 0.5 ) * 2.0,
                      ( 0.02 - alt ) * 420.0,
                      cell.y * 5.5 + ( fract( r2 * 63.0 ) - 0.5 ) * 2.0 );
        vec3 sodium = vec3( 1.0, 0.65, 0.25 );
        vec3 neon = hueRot( vec3( 0.3, 0.7, 1.0 ), audioChromaHue + r4 * 3.0 );
        col = mix( sodium, neon, step( 0.8, r4 ) );
        glow = smoothstep( 0.45, 0.25, alt )    // appears through clouds
               * smoothstep( 0.015, 0.06, alt ) // fades just before "impact"
               * ( 0.4 + 0.6 * r2 ) * 1.6;
    }
    else
    {
        // ---- Sonic-boom ring on the music's drop. ----
        float ang = r2 * 6.2831853;
        float R = 6.0 + ( 1.0 - audioDropSlow ) * 55.0;
        world = vec3( cos( ang ) * R, -20.0 + ( r3 - 0.5 ) * 3.0, sin( ang ) * R );
        col = vec3( 0.7, 0.9, 1.0 );
        glow = audioDrop * 2.5;
    }

    // Fixed camera pitched steeply down at the fall.
    float pitch = -1.15;
    vec3  vp = vec3( world.x,
                     world.y * cos( pitch ) - world.z * sin( pitch ),
                     world.y * sin( pitch ) + world.z * cos( pitch ) );
    vp.z += 40.0;
    if ( view_space )
        vp = vp_direct;

    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.05 * gl_Position.w;
    if ( vp.z < 0.4 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );

    float px = resolution.y / 1080.0;
    float dist = max( vp.z, 0.5 );
    gl_PointSize = clamp( size_base * ( 0.4 + 0.8 * r4 ) * px / dist,
                          size_min, max( size_cap * px, size_min ) );

    col *= glow * clamp( 1.0 - vp.z / 190.0, 0.0, 1.0 );
    vCol = vec4( col * 2.8, 1.0 );
}
