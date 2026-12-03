#version 330 core
/*****************************************************************************\
 *                              BoySurfaceCrossCapImmersion.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to BoySurfaceCrossCapImmersion.frag -- see that file's header for this scene's
 *  description.
 *
 *  The 220x120 host grid is split into four independent 110x60 sub-meshes by cell
 *  index: three NESTED, counter-rotating Boy-surface shells (hero / mid / outer)
 *  plus one block spent on far-field dust motes distributed in FRUSTUM coordinates,
 *  so the immersion fills the frame instead of floating in an empty field.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Patch UV [0,1], z = 0, w = Cell index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;          ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;      ///< Surface normal (from the vertex stage).
out vec3  vCol;         ///< Colour (from the vertex stage).
out float vTriplePoint; ///< Triple point (from the vertex stage).
out float vDim;         ///< Dim (from the vertex stage).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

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

uniform float boyScaleP; ///< Boy scale knob, 0.8..2.2.
uniform float symmetryP; ///< Symmetry knob, 0.6..1.8.

// Host grid dimensions (Scene3DShader GEOM_GRID) and the shared 55-degree frustum.
/** @{ */
const float Gw = 220.0, GH = 120.0; ///< Gw: Columns of the host's vertex grid; GH: Rows of the host's vertex grid.
/** @} */
const float TanHalfFov = 0.52056705; ///< Tangent of half the vertical field of view (the scene projection's 55
                                     ///< degrees).
const float AspectGuess = 1.7777778; ///< Assumed screen aspect (16:9; this stage does not know the real one).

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
    vec2 guv = attrA.xy;

    // --- split the host grid into four whole-cell blocks -------------------
    float cell = attrA.w;
    float cx = mod( cell, Gw );
    float cy = floor( cell / Gw );
    float bx = step( Gw * 0.5, cx );
    float by = step( GH * 0.5, cy );
    float inst = bx + 2.0 * by; // 0..3

    // Local patch UV inside the block, remapped to the full [0,1] domain.
    vec2 luv = clamp( ( guv - vec2( bx, by ) * 0.5 ) * 2.0, 0.0, 1.0 );
    vUV = luv;

    vec2 uv = luv * 2.0 - 1.0;

    float t = time * 0.35 + audioAdvance * 0.3;

    // Polar coordinates for projective disk
    float r = length( uv ) * 0.95;
    float theta = atan( uv.y, uv.x ) + audioPhase * 0.2;

    // Boy's surface 3-fold symmetry immersion coordinates
    float sym = ( symmetryP > 0.01 ? symmetryP : 1.0 );
    float u = r * cos( theta );
    float v = r * sin( theta );

    // Parametric immersion: Bryant-Kusner / Apery equations
    float d = 1.0 + u * u + v * v;
    float x = ( 2.0 * ( u * u - v * v ) + u * ( u * u + v * v ) * sym ) / ( d * sqrt( 2.0 ) );
    float y = ( 2.0 * u * v - v * ( u * u + v * v ) * sym ) / ( d * sqrt( 2.0 ) );
    float zr = ( u * u + v * v ) / d;
    // Deeper relief than the old near-flat dish: the immersion no longer
    // collapses to a sliver when it turns away from the camera.
    float z = zr * ( 1.25 + 0.50 * audioSwell );

    float scale = 2.2 * ( boyScaleP > 0.01 ? boyScaleP : 1.0 );
    vec3  world_pos = vec3( x, y, z - 0.45 ) * scale;

    // Normal calculation
    vec3 n = normalize( vec3( x * 1.5, y * 1.5, zr * 2.0 - 1.0 ) );
    vNormal = n;

    // Triple self-intersection point indicator (near origin where 3 sheets cross)
    float trip = exp( -length( world_pos ) * 2.5 ) * ( 1.0 + 3.0 * audioKick );
    vTriplePoint = trip;

    vCol = imgPalette( fract( theta * 0.159 * 3.0 + r * 0.4 + audioCentroid ) );

    vec3 vp;

    if ( inst >= 2.5 )
    {
        // --- far-field dust: motes spread across the whole view frustum ----
        float s0 = attrB.x, s1 = attrB.y, s2 = attrB.z, s3 = attrB.w;
        // Depth range tracks the shells' own scale, so the motes stay spread
        // through the volume the immersion occupies at any boyScaleP.
        float dz = 2.2 + scale * ( 0.5 + 4.6 * s0 );
        float hx = TanHalfFov * AspectGuess * dz;
        float hy = TanHalfFov * dz;
        float dph = audioAdvance * 0.05 + audioPhase * 0.15;
        float px = ( s1 * 2.0 - 1.0 ) + 0.06 * sin( dph + s3 * 6.2831853 );
        float py = ( s2 * 2.0 - 1.0 ) + 0.06 * cos( dph * 0.83 + s1 * 6.2831853 );
        // 1.0 fits the frustum exactly; 1.15 keeps the field past all four
        // edges while the preset camera rig rolls, yaws and pitches.
        vec3 c = vec3( px * hx * 1.15, py * hy * 1.15, dz );

        // Cell-local corner in {-1,+1}^2 -> a camera-facing mote quad.
        vec2 cq = clamp( guv * vec2( Gw, GH ) - vec2( cx, cy ), 0.0, 1.0 ) * 2.0 - 1.0;
        // (03.12.2026: the frame follows the slow swell, V7d)
        float msz = 0.0045 * dz * ( 0.6 + 0.7 * s3 ) * ( 1.0 + 0.6 * audioSwell );

        vp = c + vec3( cq * msz, 0.0 );
        vNormal = normalize( vec3( 0.28, 0.36, 0.89 ) );
        vTriplePoint = 0.0;
        vDim = 0.22 + 0.22 * s3;
    }
    else
    {
        // --- three nested, counter-rotating immersion shells ---------------
        // Each shell's camera distance is a MULTIPLE of its own size, so the
        // composition (hero at ~61% of the frame height, mid at ~80%, outer
        // filling it) holds for every boyScaleP, and no shell can swing part of
        // itself behind the lens the way a fixed 4.8 did at the preset maximum.
        float shell_scale = ( inst < 0.5 ) ? 1.00 : ( ( inst < 1.5 ) ? 1.70 : 2.60 );
        float shell_dist = ( inst < 0.5 ) ? 2.85 : ( ( inst < 1.5 ) ? 2.15 : 1.85 );
        float shell_spin = ( inst < 0.5 ) ? 1.00 : ( ( inst < 1.5 ) ? -0.62 : 0.33 );
        vDim = ( inst < 0.5 ) ? 1.00 : ( ( inst < 1.5 ) ? 0.62 : 0.36 );
        float shell_z = shell_dist * scale * shell_scale;

        float a = t * 0.25 * shell_spin;

        // Bounded pitch/yaw (never a full edge-on quarter turn) plus a free
        // roll about the view axis, so every shell stays broad on screen.
        float pit = 0.55 * sin( a * 0.41 + 1.3 );
        float yaw = 1.00 * sin( a * 0.55 );
        float rol = a;

        vec3  p = world_pos * shell_scale;
        float cp = cos( pit ), sp = sin( pit );
        p = vec3( p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp );
        float cyw = cos( yaw ), syw = sin( yaw );
        p = vec3( p.x * cyw + p.z * syw, p.y, -p.x * syw + p.z * cyw );
        float cr = cos( rol ), sr = sin( rol );
        p = vec3( p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z );
        p.z += shell_z;
        vp = p;
    }

    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
