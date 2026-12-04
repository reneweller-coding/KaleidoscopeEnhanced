#version 330 core
/*****************************************************************************\
 *                              SuperconductingLevitationMeissnerPinch.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SuperconductingLevitationMeissnerPinch.frag -- see that file's header for this scene's
 *  description.
 *
 *  SCREEN FILL: one levitation assembly, 1.15 units of disc radius seen from
 *  4.5 units away, covered barely a third of the frame width and left the rest
 *  black (occ 0.17).  The 220 x 120 patch is now split into a 4 x 2 array of
 *  EIGHT independent assemblies -- GEOM_GRID emits each cell as its own pair of
 *  triangles, so a split taken from the CELL INDEX (never from the continuous
 *  uv) cannot stretch a triangle between two blocks -- and each assembly's
 *  profile has gained a wide cryostat cold plate whose rim overlaps its
 *  neighbours', so the array reads as one continuous cold bed rather than eight
 *  islands.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Patch UV [0,1], z = 0, w = Patch index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;           ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;       ///< Surface normal (from the vertex stage).
out vec3  vCol;          ///< Colour (from the vertex stage).
out float vMeissnerGlow; ///< Meissner glow (from the vertex stage).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHighSlow;  ///< The high band over about a second, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float diskScaleP;    ///< Disk scale knob, 0.8..2.2.
uniform float levitateDistP; ///< Levitate dist knob, 0.4..1.5.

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

/**  Profile of the surface of revolution, as (radius, height) against p in [0,1]: p 0.00 .. 0.20   the cryostat cold
 * plate: a shallow bowl from its wide outer rim inward to the YBCO disc's edge p 0.20 .. 0.52   the YBCO disc, rim
 * inward to its centre (slightly domed) p 0.52 .. 0.60   the pinched flux column bridging the levitation gap p 0.60
 * .. 1.00   the levitating magnet, centre outward and over its dome One connected profile, so the patch grid never
 * has to stretch triangles between two disjoint pieces.
 *
 * @param p       Position along the profile, 0..1. (in)
 * @param levGap  Height of the levitation gap. (in)
 *
 * @return
 *   The profile point (radius, height).
 **/
vec2 mpProfile( float p, float levGap )
{
    float mag_part = smoothstep( 0.545, 0.72, p );
    float plate_part = 1.0 - smoothstep( 0.16, 0.24, p );

    float qp = clamp( p / 0.20, 0.0, 1.0 );           // plate rim -> disc edge
    float q = clamp( ( p - 0.20 ) / 0.32, 0.0, 1.0 ); // disc edge -> its centre
    float m = clamp( ( p - 0.60 ) / 0.40, 0.0, 1.0 ); // centre -> top of magnet

    // The bowl (not a flat annulus) is deliberate: neighbouring plates overlap
    // in the array, and two coplanar plates would z-fight.  2.85 (not the disc's
    // own 1.15) is what makes the plates of adjacent assemblies actually meet.
    float r_plate = mix( 2.85, 1.15, qp );
    float h_plate = -0.34 - 0.20 * ( 1.0 - qp ) * ( 1.0 - qp );

    float r_disc = mix( 1.15, 0.07, q );
    float h_disc = -0.34 + 0.10 * q * q;

    float r_mag = 0.52 * sin( m * 2.8902 + 0.12 );
    float h_mag = levGap - 0.18 + 0.46 * m;

    return vec2( mix( mix( r_disc, r_mag, mag_part ), r_plate, plate_part ),
                 mix( mix( h_disc, h_mag, mag_part ), h_plate, plate_part ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // WHICH ASSEMBLY.  Derived from the CELL INDEX, so all six vertices of a
    // cell agree; deriving it from attrA.xy instead would put the two corners
    // of a boundary cell in different blocks and stretch that triangle right
    // across the frame.
    float cell = attrA.w;
    float cx = mod( cell, 220.0 );
    float cy = floor( cell / 220.0 );
    float bx = floor( cx / 55.0 ); // 0..3
    float bz = floor( cy / 60.0 ); // 0..1
    float b = bz * 4.0 + bx;       // 0..7

    // Block-local patch uv.  Exact at the seams: the last cell of a block ends
    // at attrA.x = (bx+1)*0.25, i.e. lu = 1.0, so the revolution closes.
    vec2 luv = vec2( attrA.x * 4.0 - bx, attrA.y * 2.0 - bz );
    vUV = luv;

    float h1 = fract( sin( b * 12.9898 + 4.1 ) * 43758.5453 );
    float h2 = fract( sin( b * 78.2330 + 1.7 ) * 24634.6345 );
    float h3 = fract( sin( b * 39.4250 + 9.3 ) * 15731.7431 );

    // Base rate raised from 0.35: the only mover was a sin(t*2.0) levitation
    // bob of amplitude 0.1, i.e. 0.7 rad/s over a tenth of a unit -- the frame
    // was effectively a still (measured motion 0.0043).
    float t = time * 0.55 + audioAdvance * 0.3;

    float u = ( luv.x * 2.0 - 1.0 ) * 3.14159265; // angle around the axis

    // diskScaleP stays the size knob, but remapped into a narrow band: eight
    // assemblies share the frame now, and its old 0.8..2.2 range would swing
    // between a tiny model and one that clipped through the near plane.
    float dsp = ( diskScaleP > 0.01 ? diskScaleP : 1.3 );
    float scale = ( 0.72 + 0.13 * dsp ) * ( 0.92 + 0.16 * audioSwell ) * ( 0.86 + 0.28 * h3 );

    // Magnetic levitation gap -- each assembly bobs on its own phase.
    float levGap = ( levitateDistP > 0.01 ? levitateDistP : 0.8 )
                   + sin( t * 1.3 + h1 * 6.2831853 ) * 0.12;

    // The patch's SECOND coordinate never entered the geometry: the old position
    // was (r*cos(u), zPos, r*sin(u)) where r and zPos depended only on a step in
    // uv.y, so every row of the grid mapped onto the SAME circle. A 2D patch
    // collapsed into two 1D rings -- there was no disc and no magnet, just a pair
    // of wireframe hoops on a black frame. uv.y is now the profile coordinate
    // and the patch sweeps a real solid of revolution.
    float p = luv.y;
    vec2  pr = mpProfile( p, levGap );
    vec2  pr1 = mpProfile( p + 0.012, levGap );
    vec2  d_p = pr1 - pr;

    // Azimuthal flux-pinning ripple: a rotating 6-fold standing wave. Without it
    // the object is a perfect solid of revolution, so spinning it about its own
    // axis would produce no visible change at all.
    float disc_w = 1.0 - smoothstep( 0.34, 0.52, p );
    float ripple = 0.055 * sin( u * 6.0 + t * 1.5 + h2 * 6.2831853 ) * disc_w;

    // The trapped magnet precesses over its pinning sites -- real motion, not
    // just a brightness pulse.
    float mag_part = smoothstep( 0.545, 0.72, p );
    float pa = t * 0.9 + h1 * 6.2831853;
    vec3  prec = vec3( cos( pa ), 0.0, sin( pa ) ) * 0.09 * mag_part;

    // The eight assemblies sit on a 4 x 2 wall-grid facing the camera (with a
    // little depth jitter), so they span the frame instead of receding into a
    // floor whose horizon leaves the top half empty.  The staggered height is
    // deterministic as well as random: two neighbouring cold plates that landed
    // at the same height would overlap COPLANAR and z-fight.
    float y_stagger = 0.17 * ( mod( bx, 2.0 ) - 0.5 ) + 0.11 * ( mod( bz, 2.0 ) - 0.5 );
    vec3  cell_pos = vec3( ( bx - 1.5 ) * 2.40 + ( h1 - 0.5 ) * 0.30,
                           ( bz - 0.5 ) * 2.60 + ( h3 - 0.5 ) * 0.24 + y_stagger,
                           ( h2 - 0.5 ) * 1.30 );

    vec3 world_pos = cell_pos
                     + ( vec3( pr.x * cos( u ), pr.y + ripple, pr.x * sin( u ) ) + prec ) * scale;

    // Normal of the surface of revolution: cross(dAngle, dProfile) reduces to
    // (-cos*dh, dr, -sin*dh). Varies with BOTH angle and profile position -- the
    // old constant (0, +/-1, 0) made every lit term identical across each half of
    // the object, which is the other half of why the frame was flat.
    vec3 nrm = vec3( -cos( u ) * d_p.y, d_p.x, -sin( u ) * d_p.y );
    // The profile runs rim -> centre, so dP.x is negative over most of it and
    // the raw cross product points INTO the body: the wide cold plate would be
    // lit from underneath and read as a flat dark disc.  These are single-sided
    // decorative surfaces, so simply face them upward.
    if ( nrm.y < 0.0 )
        nrm = -nrm;
    vNormal = normalize( nrm + vec3( 1e-6 ) );

    // Curved magnetic flux expulsion pinch: hottest in the column that bridges
    // the gap, with a second ring on the YBCO disc's rim where the field wraps.
    float pinch = exp( -abs( p - 0.565 ) * 15.0 );
    float rim_glow = exp( -abs( p - 0.210 ) * 24.0 );
    // (the kick 40 % over the glow since 04.12.2026, it was 350 %: the flux column and the rim flashed white in
    // the frame of a hit)
    vMeissnerGlow = ( pinch * 1.15 + rim_glow * 0.75 ) * ( 1.0 + 0.4 * audioKick );

    // (the colour shift on the slowed treble since 04.12.2026: on the spectral centroid every body's colour moved
    // with each note's brightness within a frame -- 3 jumps up to 7.3 on the catalogue bench with the event piece)
    vCol = imgPalette( fract( pr.x * 0.3 + mag_part * 0.5 + h1 * 0.37 + 0.6 * audioHighSlow ) );

    // Camera Transform (V3): tilt BEFORE the translate (after it, the fixed
    // tilt swings the scene centre down by sin(tilt)*4.5).  The sign is
    // NEGATIVE so the camera looks slightly DOWN on the array -- with the old
    // +0.55 the nearer assemblies rode up and the far ones sank, which reads
    // as looking up at the underside of the bed.
    vec3  vp = world_pos;
    float tilt = -0.52;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );
    vp.z += 4.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    if ( vp.z < 0.55 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
}
