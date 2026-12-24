#version 330 core
/*****************************************************************************\
 *                              Aperture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The model is used as a hole, not as an object.
 *
 *  Its silhouette is a window: inside it a flat scene plays, outside there is almost nothing. The shape turns, so
 *  the window keeps changing form while what shows through it carries on undisturbed.
 *
 *  This is the one mesh family that composes with the REST of the catalogue
 *  rather than adding to it -- what shows through is built from the same
 *  material every 2D scene uses, the current photographs (tex0/tex1), so the
 *  models and the photo library finally meet. Four interiors, chosen per
 *  instance: a kaleidoscope of the photo, a tunnel receding through the hole,
 *  a spectrum standing in the opening, and a liquid warp of the photo.
 *
 *  Nothing here lights the model or samples its material. The surface detail of
 *  a 150k-triangle hull is invisible by construction; only its outline matters.
 *  That also makes this the cheapest family in the set.
 *
 *    audioAdvance -> interior travel (tunnel depth, kaleidoscope rotation)
 *    audioKick    -> rim flare
 *    audioSwell   -> interior brightness
 *    audioBass/audioHigh -> spectrum interior
 *    audioBassSlow -> the kaleidoscope's fold count (6 to 10, gliding)
 *
 *  Per-instance: sizeP, spinP, patternP (0..3 interior), tintP (rim hue).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2D tex0; ///< The current photo.
uniform sampler2D tex1; ///< The next photo (cross-faded in by interpolation).

uniform vec2 resolution;     ///< viewport size in PIXELS (the C++ side calls
                             // its location member texSizeRcp, but it uploads
                             // width/height, not their reciprocal)
uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioBassSlow; ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP;    ///< Tint knob, 0..1.
uniform float patternP; ///< Pattern knob: 0..3 interior.

in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vLocalPos; ///< Object-space position (from the vertex stage).
in float vBg;       ///< Background flag (from the vertex stage).
in float vWall;     ///< 1 on the wall of a hole in a flat panel (from the vertex stage).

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
    const vec3 k = vec3( 0.57735 );
    float      ca = cos( a );
    return c * ca + cross( k, c ) * sin( a ) + k * dot( k, c ) * ( 1.0 - ca );
}

/**  The two photographs the rest of the catalogue is drawing from, cross-faded exactly as every 2D scene sees them.
 *
 * @param uv  Coordinate in the photo (clamped). (in)
 *
 * @return
 *   The photo colour (RGB).
 **/
vec3 photo( vec2 uv )
{
    uv = clamp( uv, 0.0, 1.0 );
    // interpolation is 1 while tex0 stands alone and runs to 0 as tex1 comes.  (Until 03.12.2026 the weight was
    // 1.0 - interpolation: the scene showed tex1 -- the slot the loader writes the next photo into -- and the photo
    // changed in one frame at every load and every swap; 23 times its neighbourhood on the bench with the event
    // piece.)
    return mix( texture( tex1, uv ).rgb, texture( tex0, uv ).rgb, interpolation );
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
    // Sample the photo along a diagonal: a cheap palette that is guaranteed to
    // be in key with whatever is on screen elsewhere.
    return photo( vec2( fract( t ), fract( t * 0.37 + 0.2 ) ) );
}

/**  The photo folded into a kaleidoscope of a given number of wedges.
 *
 * @param uv     The place on screen, centred. (in)
 * @param sides  The number of wedges (even). (in)
 * @param turn   The kaleidoscope's turn (radians). (in)
 *
 * @return
 *   The colour.
 **/
vec3 kaleido( vec2 uv, float sides, float turn )
{
    float seg = 6.2831853 / sides;
    float a = abs( mod( atan( uv.y, uv.x ) + turn, seg ) - seg * 0.5 );
    return photo( vec2( cos( a ), sin( a ) ) * length( uv ) * 1.15 + 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.01 ? hueP : 0.0 );
    vec3  rim_tint = hueRot( vec3( 1.0, 0.72, 0.35 ), tintP );

    // Screen coordinates, aspect-corrected and centred. The interior is drawn
    // in SCREEN space on purpose: it must feel like a fixed scene behind a
    // moving hole, not like a texture painted on a turning object.
    vec2 res = max( resolution, vec2( 1.0 ) );
    vec2 uv = ( gl_FragCoord.xy - 0.5 * res ) / res.y;

    if ( vBg > 0.5 )
    {
        // Outside the window: almost black, with a slow vignette so the frame
        // has a centre and the silhouette has something to sit against.
        float r = length( uv );
        vec3  col = mix( vec3( 0.030, 0.032, 0.040 ), vec3( 0.004 ), smoothstep( 0.2, 1.1, r ) );
        // The surround answers the kick faintly -- the beat sits outside
        // the window (the hull no longer pulses), so the frame breathes.
        col += imgPalette( 0.5 ) * 0.035 * ( 1.0 + 0.9 * audioKick )
               * ( 1.0 - smoothstep( 0.0, 0.9, r ) );
        fragColor = vec4( col, 1.0 );
        return;
    }

    int  mode = int( clamp( patternP, 0.0, 3.0 ) + 0.5 );
    vec3 col;

    if ( mode == 0 )
    {
        // Kaleidoscope of the photograph: fold the plane into a wedge and let the fold count breathe with the bass
        // -- 6 to 10 wedges on the slow bass, one count cross-faded into the next.  (As 6 + 2 floor( 2 bass ) the
        // whole interior was another picture from one frame to the next whenever the bass crossed a half: eight
        // jumps in twenty seconds on the bench with the event piece, 03.12.2026.)
        float want = 3.0 + 2.0 * clamp( audioBassSlow, 0.0, 1.0 ); // half the count, 3..5
        float half_lo = min( floor( want ), 4.0 );
        float glide = smoothstep( 0.25, 0.75, want - half_lo );
        float turn = time * 0.05 + audioAdvance * 0.03;
        col = mix( kaleido( uv, 2.0 * half_lo, turn ), kaleido( uv, 2.0 * half_lo + 2.0, turn ), glide );
        col *= 0.75 + 0.9 * audioSwell;
    }
    else if ( mode == 1 )
    {
        // A tunnel receding through the opening. Polar coordinates with 1/r
        // depth: the classic, and it reads as real depth behind the hole.
        float r = max( length( uv ), 1e-3 );
        float a = atan( uv.y, uv.x );
        vec2  t = vec2( a / 3.14159265, 0.32 / r + audioAdvance * 0.06 + time * 0.05 );
        // Mirrored, not fract(): the photo does not tile, and its wrap drew a standing cut along the axis where
        // a / pi crosses a whole number (17.10.2026).  The triangle wave has period 2 in a / pi: one turn.
        col = photo( abs( fract( t * vec2( 0.5, 0.25 ) ) * 2.0 - 1.0 ) );
        col *= smoothstep( 0.0, 0.45, r ); // dark at the vanishing point
        col *= 0.7 + 1.0 * audioSwell;
    }
    else if ( mode == 2 )
    {
        // A spectrum standing in the opening, drawn from the photo's palette
        // so it stays in key with the rest of the show.
        float bars = 26.0;
        float x = floor( ( uv.x + 0.9 ) * bars ) / bars;
        float h = 0.10
                  + 0.65 * ( 0.35 * audioBassSlow + 0.4 * audioSwell + 0.45 * audioHighSlow )
                        * ( 0.45 + 0.55 * fract( sin( x * 91.7 ) * 4371.3 ) );
        float on = step( uv.y + 0.45, h ) * step( -0.45, uv.y );
        col = imgPalette( fract( x * 1.7 + 0.15 ) ) * ( 0.35 + 1.5 * on );
        col += rim_tint * on * 0.35;
    }
    else
    {
        // The photograph itself, warped -- slow enough to read as liquid glass
        // rather than as a wobble.
        float w = 0.055 * sin( uv.y * 6.0 + time * 0.5 + audioAdvance * 0.2 );
        float w2 = 0.045 * cos( uv.x * 5.0 - time * 0.42 );
        col = photo( uv * 0.85 + vec2( w, w2 ) + 0.5 );
        col *= 0.8 + 0.8 * audioSwell;
    }

    // The walls of a panel's holes lie in the dark: with the picture on them a thick tracery seen at a slant was one
    // closed disc (24.12.2026).
    col *= 1.0 - 0.82 * smoothstep( 0.2, 0.7, vWall );

    // The rim of the window. Grazing fragments are the outline -- but a broad
    // fresnel (pow 3) also catches every mid-angle facet of a FLAT model, so a
    // blade or panel turning through the grazing range lit up in whole striped
    // bands along its face (reported on the scythe's edge). The window is cut
    // tighter now: only the last stretch before the silhouette counts as rim,
    // and the kick brightens it less, so a passing band cannot flash the face.
    vec3  n = normalize( vNormal );
    vec3  view_dir = normalize( -vPos );
    float rim = smoothstep( 0.62, 0.92, 1.0 - abs( dot( n, view_dir ) ) );
    rim *= 1.0 - 0.6 * vWall;
    col = mix( col, rim_tint, clamp( rim * ( 0.55 + 0.45 * audioKick ), 0.0, 1.0 ) );

    if ( hue > 0.001 )
        col = hueRot( col, 0.14 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
