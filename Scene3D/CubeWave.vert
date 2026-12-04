#version 330 core
/*****************************************************************************\
 *                              CubeWave.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to CubeWave.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// CubeWave.vert — an endless neon-city flythrough of REAL cubes.
// A 70x70 field of depth-tested cubes repeats forever along the flight path;
// each column's height rides one of the 32 spectrum bands (the whole city IS
// the equalizer), kicks flash the street level, drops light everything up.
//   attrA.xyz = unit-cube corner (-0.5..0.5), attrA.w = cube index
//   attrB     = per-cube seeds
// True stereo: eyeOff shifts the view; convergence re-centres after proj.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float cubeBudget; ///< FPS detail budget gliding 1..0.5: every 2nd cube shrinks with it, gone at 0.5

uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float     audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float     audioCentroid;     ///< Spectral centroid (brightness of the sound), 0..1.
uniform float     audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioDropSlow;     ///< The drop envelope through two more stages: rises over half a second, 0..1.
uniform sampler2D tex0;              ///< The current photo.
uniform sampler2D tex1;              ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;     ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;      ///< Mood valence: 0 dark .. 1 bright.
uniform float     audioBassSlow;     ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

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
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float i = attrA.w;

    // FPS budget (gliding 1 -> 0.5): every 2nd cube shrinks away with it and is not drawn once gone (checkerboard
    // over the field so no visible hole appears).
    float budget_k = ( mod( i, 2.0 ) > 0.5 ) ? smoothstep( 0.5, 1.0, cubeBudget ) : 1.0;
    if ( budget_k <= 0.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    float gx = mod( i, 70.0 ) - 34.5; // column across
    float gz = floor( i / 70.0 );     // row along the flight
    float seed = attrB.x;

    // A free STREET runs down the middle — the camera flies over it, so no
    // tower can ever sit in (or pop up in front of) the lens.
    if ( abs( gx ) < 2.5 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    // The row field repeats forever along the flight direction.
    const float spacing = 3.0;
    const float field_l = 70.0 * spacing;
    float       cam_z = time * 10.0 + audioAdvance * 18.0; // a real flight speed
    float       z = mod( gz * spacing - cam_z, field_l );  // 0..210 ahead

    // NEAR FADE: towers shrink away before they reach the camera plane
    // (recycled cubes used to pop up huge right in front of the lens).
    float near_fade = smoothstep( 2.0, 16.0, z ) * budget_k;

    // Column height = its spectrum band, bass at the street edges.
    int   band = int( clamp( ( abs( gx ) - 2.5 ) / 32.0 * 31.0, 0.0, 31.0 ) );
    float h = ( 0.6 + attrB.y * 1.6 )
              // (8 times the slowed band since 04.12.2026, 14 until then: the band moves up to 0.04 a frame, and the
              // tall towers' tops ran half their base height a frame along the frame's top -- 12 to 13 frames of a
              // blinking tile in 22 s on the catalogue bench with the event piece)
              * ( 1.0 + 8.0 * audioSpectrumSlow[band] ) * ( 1.0 + 0.25 * audioSwell ) * near_fade;

    // Street-level kick flash lifts the near columns a touch.
    float lift = 0.5 * audioBassSlow * exp( -abs( gx ) * 0.10 );

    vec3 world;
    world.x = gx * spacing;
    world.y = attrA.y * h + h * 0.5 + lift - 7.5;
    world.z = z;
    world.x += attrA.x * ( 1.4 + 0.8 * attrB.z ) * near_fade; // cube footprint
    world.z += attrA.z * ( 1.4 + 0.8 * attrB.w ) * near_fade;

    // Camera: flies ABOVE the street with a gentle downward pitch (city
    // overview instead of eye-level wall), light lateral sway.
    vec3  vp = vec3( world.x - sin( time * 0.11 ) * 4.0, world.y, world.z );
    float pitch = 0.14;
    float cp = cos( pitch ), sp2 = sin( pitch );
    vp.yz = vec2( vp.y * cp + vp.z * sp2,
                  vp.z * cp - vp.y * sp2 );

    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    // Colour: height + centroid temperature, key-hue drift; distance fog.
    float h_norm = clamp( h / 16.0, 0.0, 1.0 );
    vec3  col = imgPalette( 0.30 * h_norm ) * 1.4;
    col = mix( col, vec3( 1.0, 0.8, 0.3 ), audioCentroid * 0.4 );
    col = hueRot( col, seed * 0.8 );
    // (the drop eased and the kick at 40 % of the cubes' light since 04.12.2026: a drop took every cube to two and
    // a half times its light in a frame)
    col *= 0.8 + 0.8 * audioDropSlow + 0.32 * audioKick * exp( -abs( gx ) * 0.10 );
    // (the loop's far end comes in from nothing: what wrapped there stood at the end of the run at once -- found in
    // the source on 03.12.2026)
    float fog = exp( -z * 0.014 ) * smoothstep( field_l, field_l - 25.0, z );
    vCol = vec4( col * fog, 1.0 );
    vCorner = attrA.xyz;
}
