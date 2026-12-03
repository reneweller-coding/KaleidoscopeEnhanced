#version 330 core
/*****************************************************************************\
 *                              AcousticLevitationMatrix.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to AcousticLevitationMatrix.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// AcousticLevitationMatrix.vert — 4,900 monolithic levitating voxels
// trapped in an ultrasonic standing wave field creating a volumetric 3D photo display.
//   attrA.xyz = local cube corner (-0.5..0.5), attrA.w = cube index (0..4899)
//   attrB     = four per-cube seeds in [0,1)
//
// The trap is a genuine VOLUME now: 33 x 10 x 14 voxels on eleven nodal planes
// filling the frustum from close range out to depth 34, at a near-constant
// on-screen voxel size, backed by a dim 20 x 14 transducer-panel wall that
// carries the photo across the whole frame.  The old build scattered 4,900
// 4-pixel cubes over one thin slab that sat in the lower half of the picture
// (luma 0.011, occ 0.21), and its floor()ed node height made every voxel snap
// between layers.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioBassSlow; ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHigh;     ///< High band level, 0..1.

uniform float     nodeP;          ///< Node knob, 0.5..2.
uniform float     liftP;          ///< Lift knob, 0.5..2.
uniform float     speedP;         ///< Speed knob, 0..1.
uniform float     hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

out vec4 vCol;    ///< rgb = voxel colour, a = brightness (depth fade / panel dim)
out vec2 vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3 vNormal; ///< Surface normal (from the vertex stage).

// Shared 55-degree frustum (see Scene3DShader::render).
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
    float ci = attrA.w;
    vec3  corner = attrA.xyz;

    float nod = ( nodeP > 0.0 ) ? nodeP : 1.0;
    float lft = ( liftP > 0.0 ) ? liftP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float t = time * 0.4 * spd + audioAdvance * 0.15;

    vec3  rel_p;
    vec3  col;
    float dim;
    float standing_wave = 0.0;

    if ( ci < 4620.0 )
    {
        // ================= levitating voxel volume =========================
        float ix = mod( ci, 33.0 );
        float iy = mod( floor( ci / 33.0 ), 10.0 );
        float iz = floor( ci / 330.0 ); // 0..13

        vec3 gr = vec3( ix / 32.0, iy / 9.0, iz / 13.0 ) - 0.5; // -0.5..0.5

        float x = gr.x * 34.0 + ( attrB.x - 0.5 ) * 0.85;
        float zz = gr.z * 30.0 + ( attrB.y - 0.5 ) * 0.85;

        // Eleven acoustic nodal planes: each voxel is trapped in ITS OWN plane
        // (a per-voxel constant), so the trap is a volume and nothing snaps
        // between layers the way the old floor()ed height field did.
        // Plane spacing only PARTLY follows liftP: at the preset minimum of 0.5
        // a straight multiply squashed the eleven planes back into one thin
        // slab, which is the shape the scene was flagged for in the first place.
        float y = ( iy - 4.5 ) * ( 1.30 * ( 0.65 + 0.35 * lft ) );

        float k = 1.2 * nod;
        standing_wave = sin( x * k ) * cos( zz * k ) * sin( t * 3.0 );
        // (03.12.2026: the frame follows the slow swell, V7d)
        y += standing_wave * 0.55 * lft
             + sin( x * 0.8 + zz * 0.8 + t * 4.0 ) * 0.28 * ( 1.0 + audioBassSlow );
        // (03.12.2026: the frame follows the slow swell, V7d)

        // Kick particle ejection jump — widened so the whole field reacts.
        y += audioSwell * 1.6 * exp( -length( vec2( x, zz ) ) * 0.12 );

        float dep = max( zz + 19.0, 1.2 );

        // Voxel rotation on acoustic torque
        float spin = t * 2.0 + attrB.z * 6.2831853;
        mat3  rot_y = mat3( cos( spin ), 0.0, sin( spin ), 0.0, 1.0, 0.0, -sin( spin ), 0.0, cos( spin ) );
        // (03.12.2026: the frame follows the slow swell, V7d)

        // Near-constant on-screen size: a fixed 0.12 world cube was under four
        // pixels across at this depth, which is why the frame read as black.
        float vs = clamp( 0.024 * dep, 0.16, 0.78 ) * ( 1.0 + 0.30 * audioHighSlow );
        vec3  local_pos = rot_y * ( corner * vec3( vs ) );

        rel_p = vec3( x, y - 0.6, dep ) + local_pos;

        vNormal = rot_y * normalize( corner );
        vUV = clamp( gr.xy + 0.5, 0.0, 1.0 );

        col = imgPalette( 0.30 * ( gr.y + 0.5 ) + 0.12 * ( gr.z + 0.5 ) + 0.10 * audioCentroid ) * 1.25;
        col = mix( col, vec3( 1.0, 0.95, 0.45 ), abs( standing_wave ) * 0.7 );

        // Aerial perspective: the far half of the volume fades, which is both
        // the depth cue and the guard against the dense vanishing point
        // over-exposing.
        dim = mix( 1.0, 0.42, clamp( ( dep - 5.0 ) / 28.0, 0.0, 1.0 ) );
    }
    else
    {
        // ================= transducer panel wall ===========================
        // A dim 20 x 14 array carrying the slideshow photo right across the
        // frame, so the space between the voxels reads as the emitter array of
        // the levitator instead of as dead black.
        float bi = ci - 4620.0; // 0..279
        float bxi = mod( bi, 20.0 );
        float byi = floor( bi / 20.0 ); // 0..13

        float cxr = ( bxi + 0.5 ) / 20.0 * 2.0 - 1.0;
        float cyr = ( byi + 0.5 ) / 14.0 * 2.0 - 1.0;

        // Depth is a per-panel CONSTANT: panels overlap by 6% so the array has
        // no gaps, and if their depths animated past each other that overlap
        // would flip which panel wins the depth test -- a popping seam.
        float D = 42.0 + 3.0 * sin( bxi * 0.7 + byi * 1.1 );
        // 1.0 would fit the frustum exactly; 1.12 keeps the array past all four
        // edges while the preset camera rig rolls, yaws and pitches.
        const float Open = 1.12;
        vec3        pc = vec3( cxr * TanHalfFov * AspectGuess * D * Open,
                               cyr * TanHalfFov * D * Open,
                               D );
        vec3        half_sz = vec3( TanHalfFov * AspectGuess * D * Open / 20.0 * 1.06,
                                    TanHalfFov * D * Open / 14.0 * 1.06,
                                    0.25 );
        rel_p = pc + corner * ( half_sz * 2.0 );

        vNormal = normalize( vec3( 0.0, 0.25, -0.97 ) );
        vUV = clamp( vec2( ( bxi + corner.x + 0.5 ) / 20.0,
                           ( byi + corner.y + 0.5 ) / 14.0 ),
                     0.0, 1.0 );

        float panel_wave = 0.5 + 0.5 * sin( cxr * 4.0 + cyr * 3.0 + t * 2.0 );
        col = imgPalette( 0.20 + 0.30 * ( cyr * 0.5 + 0.5 ) ) * 1.1;
        dim = 0.26 * ( 0.70 + 0.55 * panel_wave * ( 0.5 + 0.9 * audioBass ) + 0.25 * audioSwell );
    }

    rel_p.x -= eyeOff;

    gl_Position = projM * vec4( rel_p.x, rel_p.y, -rel_p.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    vCol = vec4( col, dim );
}
