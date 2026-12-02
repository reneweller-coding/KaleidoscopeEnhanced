#version 330 core
/*****************************************************************************\
 *                              RelativisticAccretionTorusMHD.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to RelativisticAccretionTorusMHD.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Patch UV [0,1], z = 0, w = Patch index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;      ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;  ///< Surface normal (from the vertex stage).
out vec3  vCol;     ///< Colour (from the vertex stage).
out float vDoppler; ///< Doppler (from the vertex stage).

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

uniform float torusRadiusP; ///< Torus radius knob, 0.8..2.
uniform float torusThickP;  ///< Torus thick knob, 0.3..0.9.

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

/**  Tints a colour toward the house palette at t, keeping its brightness.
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

// ---- Cross-section of the accretion structure ------------------------------
/**  (rho, h) traced as v runs once around the tube.
 *
 * @param v     Angle around the tube (radians, -pi..pi). (in)
 * @param u     Angle around the axis (radians). (in)
 * @param R     Major radius of the torus. (in)
 * @param r     Radius of the tube. (in)
 * @param Rout  Outer radius of the flow. (in)
 * @param t     Time. (in)
 *
 * @return
 *   The cross-section point (rho, h).
 *
 * For |v| < pi/2 this is the plain Polish-donut tube; past that the INNER half of the tube flares smoothly outward into
 * the thin, tapering, spiral-corrugated accretion flow that feeds it.  One continuous surface, so the grid mesh never
 * has to stretch a row of quads between two separate bodies -- and the flow is what carries the picture out to its
 * edges instead of leaving the donut as a small bright ring in the middle of a black frame.
 **/
vec2 crossSection( float v, float u, float R, float r, float Rout, float t )
{
    float s = min( abs( v ) * 0.31830989, 1.0 ); // |v| / pi
    float skirt = smoothstep( 0.50, 1.0, s );
    float ripple = sin( u * 6.0 - v * 4.0 - t * 3.0 ) * 0.12; // MHD turbulence
    float rr = r * ( 1.0 + ripple );
    float rho = R + rr * cos( v ) + skirt * ( Rout - R - rr );
    // sin(v) -> 0 at the seam, so the two skirt sheets close into a tapered
    // outer rim instead of landing on each other and z-fighting.
    float h = rr * sin( v ) * ( 1.0 - 0.82 * skirt );
    // Spiral density waves warp the flow (and give the outer disc the local
    // shading variation that stops it reading as one flat plate).
    h += skirt * 0.05 * rho * sin( u * 3.0 - rho * 2.0 - t * 1.6 );
    return vec2( rho, h );
}

/**  Point of the accretion surface at (u, v).
 *
 * @param u     Angle around the axis (radians). (in)
 * @param v     Angle around the tube (radians, -pi..pi). (in)
 * @param R     Major radius of the torus. (in)
 * @param r     Radius of the tube. (in)
 * @param Rout  Outer radius of the flow. (in)
 * @param t     Time. (in)
 *
 * @return
 *   The point.
 **/
vec3 surfacePos( float u, float v, float R, float r, float Rout, float t )
{
    vec2 c = crossSection( v, u, R, r, Rout, t );
    return vec3( c.x * cos( u ), c.x * sin( u ), c.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Remap patch UV [0,1] to centered [-1,1] domain
    vec2 uv = attrA.xy * 2.0 - 1.0;
    vUV = attrA.xy;

    float t = time * 0.4 + audioAdvance * 0.35;

    // Thick magnetohydrodynamic Polish Donut accretion torus
    float u = uv.x * 3.14159265;
    float v = uv.y * 3.14159265;

    float r_torus = ( torusRadiusP > 0.01 ? torusRadiusP : 1.3 );
    float r_tube = ( torusThickP > 0.01 ? torusThickP : 0.65 ) * ( 0.85 + 0.3 * audioSwell );
    // Outer edge of the accretion flow, sized against the camera distance
    // below so the flow always reaches the left and right frame edges.
    float r_out = 4.6 + 1.6 * r_torus;

    float su = sin( u );

    vec3 world_pos = surfacePos( u, v, r_torus, r_tube, r_out, t );

    // True geometric normal of whatever the cross-section builds (the analytic
    // torus normal is wrong everywhere on the flared skirt).
    const float du = 0.006, dv = 0.006;
    vec3        p_u = surfacePos( u + du, v, r_torus, r_tube, r_out, t );
    vec3        p_v = surfacePos( u, v + dv, r_torus, r_tube, r_out, t );
    vNormal = normalize( cross( p_u - world_pos, p_v - world_pos ) );

    // Relativistic Doppler beaming factor: g = 1 / (gamma * (1 - v/c * cos(theta)))
    // Material moving towards observer on left side is blueshifted & boosted
    float doppler = -su * 0.45;
    vDoppler = doppler;

    // Accretion plasma color, with the radial temperature gradient of a real
    // disc: the inner flow is the hot bright part, the outer flow cools off.
    float rho = length( world_pos.xy );
    float temp = clamp( 1.35 - rho / r_out, 0.0, 1.0 );
    vec3  plasma_col = mix( vec3( 1.0, 0.4, 0.1 ), vec3( 0.3, 0.8, 1.0 ), clamp( doppler + 0.5, 0.0, 1.0 ) )
                       * ( 0.50 + 0.60 * temp );
    vCol = palTint( plasma_col, u * 0.15 + audioCentroid, 0.25 );

    // Camera Transform (V3): tilt BEFORE the translate -- applied after,
    // it swings the scene centre down by sin(tilt)*4.5 and left only the
    // torus rim peeking into the bottom of the frame.
    vec3  vp = world_pos;
    float tilt = 0.65;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );
    // 6.5 rather than 4.5: with the flow now reaching r_out the frame is filled
    // from this distance, and the near rim still stays well in front of the
    // camera (6.5 - r_out*sin(tilt) is about 2 units at the widest preset).
    vp.z += 6.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    if ( vp.z < 0.4 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
}
