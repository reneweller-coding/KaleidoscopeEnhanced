#version 330 core
/*****************************************************************************\
 *                              WarpStars.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to WarpStars.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// WarpStars.vert — warp-speed starfield with REAL parallax.  The camera
// races down a star tube; audioAdvance IS the throttle (fast music = warp),
// a drop fires a hyperjump flash.  attrA.w = index, attrB = seeds.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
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
    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    const float L = 240.0;
    float       cam_z = time * 12.0 + audioAdvance * 55.0; // the music is the throttle

    float ang = r1 * 6.2831853;
    float rad = 1.6 + 30.0 * pow( r2, 1.5 ); // clear corridor centre
    float z = mod( r3 * L - cam_z, L );

    vec3 vp = vec3( cos( ang ) * rad, sin( ang ) * rad, z );
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.06 * gl_Position.w;
    if ( z < 1.0 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );

    float px = resolution.y / 1080.0;
    float dist = max( z, 1.0 );
    // the stars' size on the eased drop; their light keeps the drop itself (03.12.2026, rule V7d: the shape on the slow
    // signal, the light on the fast one)
    gl_PointSize = clamp( 175.0 * ( 0.4 + 0.8 * r4 ) * px / dist, 1.0, 28.0 * px )
                   * ( 1.0 + 0.5 * ( audioDropSlow + 0.35 * audioSwell ) );

    // White-blue stars with a scatter of warm/violet ones; the music's key
    // tints the whole field.
    vec3 col = palTint( mix( vec3( 1.0 ), vec3( 0.55, 0.7, 1.0 ), r4 * 0.7 ), 0.30 * r4, 0.20 );
    col = hueRot( col, ( r1 - 0.5 ) * 1.1 );
    float fade_far = clamp( 1.0 - z / L, 0.0, 1.0 );
    // Near the eye a star crosses more than its own size between two frames: the field was all but a new one every
    // frame (the change over two frames 1.12 times that over one on the bench, 04.12.2026).  They fade in from 14 units
    // ahead now.  And the drop's light at 40 % of the rest (2 x hyper tripled the field at every drop).
    float fade_near = smoothstep( 2.0, 14.0, z );
    col *= ( 0.45 + 0.65 * r2 ) * fade_far * fade_near
           * ( 0.8 + 0.5 * audioSwell + 0.4 * audioLevel + 0.4 * audioDrop + 0.7 * audioSwell );
    vCol = vec4( col * 2.4, 1.0 );
}
