#version 330 core
/*****************************************************************************\
 *                              AsteroidBelt.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to AsteroidBelt.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// AsteroidBelt.vert — drifting through an asteroid belt: 4900 tumbling
// rocks at every scale, sunlight from one side, kicks kick the throttle,
// a drop lights every rock's rim like a solar flare.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float cubeBudget; ///< FPS detail budget gliding 1..0.5: every 2nd cube shrinks with it, gone at 0.5

uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.

out vec4 vCol;    ///< Colour (from the vertex stage).
out vec3 vCorner; ///< Corner (from the vertex stage).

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


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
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
    // FPS budget (gliding 1 -> 0.5): every 2nd rock shrinks away with it and is not drawn once gone.
    float budget_k = ( mod( attrA.w, 2.0 ) > 0.5 ) ? smoothstep( 0.5, 1.0, cubeBudget ) : 1.0;
    if ( budget_k <= 0.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    // Belt slab ahead; every rock loops independently down the flight path.
    float cam_z = time * 5.0 + audioAdvance * 18.0;
    float L = 220.0;
    float z = mod( r3 * L - cam_z, L ) + 2.0;

    vec3 centre = vec3( ( r1 - 0.5 ) * 130.0,
                        ( r2 - 0.5 ) * 55.0,
                        z );

    // CAMERA-SAFE corridor: rocks near the flight axis are pushed radially
    // aside, with the clearance widening as they come close — the belt
    // visibly parts around the ship and nothing ever engulfs the lens.
    {
        float rad = length( centre.xy );
        float safe = 7.0 + 60.0 * exp( -z * 0.05 );
        if ( rad < safe )
            centre.xy *= safe / max( rad, 0.6 );
    }

    // Whole-rock cull outside the visible corridor.
    if ( z < 1.5 || z > 130.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    // Tumble: each rock spins around a seeded axis (two-plane rotation).
    float s = ( r4 < 0.94 ) ? ( 0.4 + 2.2 * r4 * r4 ) : ( 3.5 + 5.0 * ( r4 - 0.94 ) * 16.0 );
    float a1 = time * ( 0.3 + r1 * 0.8 ) + r2 * 6.28;
    float a2 = time * ( 0.2 + r2 * 0.6 ) + r3 * 6.28;
    vec3  c = attrA.xyz;
    c.xy = mat2( cos( a1 ), -sin( a1 ), sin( a1 ), cos( a1 ) ) * c.xy;
    c.yz = mat2( cos( a2 ), -sin( a2 ), sin( a2 ), cos( a2 ) ) * c.yz;
    // Squash into an irregular shard.
    c *= vec3( 1.0, 0.55 + 0.8 * r2, 0.7 + 0.6 * r3 );

    vec3 world = centre + c * s * budget_k;

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.06 * gl_Position.w;

    // Sunlight from the upper right; rocks are grey-brown regolith.
    vec3  n = normalize( c );
    float lit = clamp( dot( n, normalize( vec3( 0.7, 0.5, -0.4 ) ) ), 0.06, 1.0 );
    vec3  col = mix( vec3( 0.38, 0.33, 0.28 ), vec3( 0.55, 0.53, 0.50 ), r4 )
                * lit * ( 1.1 + 0.5 * audioSwell + 0.5 * audioKick );
    // Mineral variety: warm iron-oxide vs cool ice-bearing rocks -- pure
    // grey regolith read as colourless (metric scan: saturation 0.12).
    col *= mix( vec3( 1.12, 0.94, 0.80 ), vec3( 0.82, 0.95, 1.14 ), r4 );
    col = palTint( col, 0.30 * r4, 0.15 );
    col = col;
    col *= 1.0 + 1.6 * audioDrop;
    float far_k = clamp( 1.0 - z / 130.0, 0.0, 1.0 );
    col *= far_k * 1.5;

    vCol = vec4( col, far_k ); // a: the distance fade, for the fragment stage's edge light
    vCorner = attrA.xyz;
}
