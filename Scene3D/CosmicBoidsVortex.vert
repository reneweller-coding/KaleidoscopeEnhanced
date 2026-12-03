#version 330 core
/*****************************************************************************\
 *                              CosmicBoidsVortex.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to CosmicBoidsVortex.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// CosmicBoidsVortex.vert — Full-screen 3D particle swarm vortex.
// Thousands of particles swirling in a massive 3D vortex surrounding the camera.
//   audioKick       -> the sparks' light (a small lift)
//   audioAdvance    -> vortex spin velocity & Z-drift
//   audioSwell      -> vortex radius expansion, the bulge of the tube's middle, the sparks' size
//   audioChromaHue  -> particle color spectrum shift

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioBeatPhase;     ///< Position within the current beat, 0..1.
uniform float audioBeatDecay;     ///< Beat pulse with a slow decay, 0..1.
uniform float audioKick;          ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;         ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;         ///< Overall loudness, 0..1.
uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    // The vortex is a tube around the VIEW axis, with the camera inside it.
    // It used to be a ring in the XZ plane, radius 5..50, centred 15 units ahead:
    // a particle is only on screen while |x| < 0.93*z, so with x = cos(a)*radius
    // and z = 15 + sin(a)*radius the overwhelming majority of the swarm sat far
    // outside the frustum (and a further ~30% was culled behind the near plane by
    // the vp.z < 0.3 test). What survived was a sparse, dark arc -- measured luma
    // 0.011 on a mostly black frame, which is not the "vortex surrounding the
    // camera" the header describes.
    float radius = ( 1.6 + r1 * r1 * 13.5 ) * ( 1.0 + 0.22 * audioSwell );
    float angle = r2 * 6.2831853 + time * ( 0.30 + r3 * 0.5 ) + audioAdvance * 0.4;

    // The middle of the tube bulges on the slow swell.  Until 03.12.2026 this was the kick ( audioKick * ... * 2.6,
    // "explosive radial impulse"): every particle stood up to 2.6 units further out in the frame after a hit and
    // fell back within a few, grew by four fifths and shone at nearly twice its light -- the whole swarm jerked
    // with the drum (57 flickering frames in 78 s on the review bench; geometry follows the slow swell only).
    float impulse = audioSwell * exp( -abs( r1 - 0.5 ) * 4.0 ) * 1.1;
    radius += impulse;

    // Streaming down the tube. Each particle wraps individually at the far end,
    // where its own alpha has already faded to zero, so no frame-wide jump.
    const float ZLen = 74.0;
    float       z_drift = fract( r4 + time * 0.045 + audioAdvance * 0.05 ) * ZLen + 0.7;

    vec3 world = vec3(
        cos( angle ) * radius,
        sin( angle ) * radius + ( r3 - 0.5 ) * 3.0,
        z_drift );

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    if ( vp.z < 0.3 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
    }

    // Dynamic point size scaling for full-screen coverage
    float px = resolution.y / 1080.0;
    float dist = max( vp.z, 0.5 );
    gl_PointSize = clamp( 180.0 * ( 0.5 + 0.8 * r4 ) * px / dist, 2.0, 24.0 * px )
                   * ( 1.0 + 0.3 * audioSwell );

    // Dynamic particle color spectrum. Depth tint keeps near sparks hot and the
    // far end of the tube cool, so the swarm has real range instead of one tone.
    vec3 base_col = imgPalette( 0.30 * r2 ) * 1.4;
    base_col = hueRot( base_col, audioChromaHue + r3 * 1.5 );
    float near = exp( -vp.z * 0.055 );
    base_col *= 0.40 + 1.25 * near;

    // Fade in at the mouth and out at the far end: the far fade is what hides the
    // per-particle wrap of z_drift.
    float alpha = smoothstep( 0.7, 5.0, vp.z ) // (from 0.7, where a particle starts anew: it comes in from nothing)
                  * clamp( 1.0 - vp.z / ZLen, 0.0, 1.0 )
                  * ( 0.6 + 0.4 * audioLevel );
    vCol = vec4( base_col * ( 2.2 + audioKick * 0.5 ), alpha );
}
