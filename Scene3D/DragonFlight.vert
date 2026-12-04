#version 330 core
/*****************************************************************************\
 *                              DragonFlight.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to DragonFlight.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// DragonFlight.vert — a serpentine particle dragon undulates through the
// night, flying TOWARD the chasing camera: scaled body tube with a belly
// glow, two wing membranes beating IN TIME (locked to the beat phase), and
// a DROP makes it breathe fire.  60k points: 55 % body, 25 % wings,
// 15 % fire breath, 5 % drifting sky embers.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioAdvance;       ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                  ///< backwards).
uniform float     audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float     audioBass;      ///< Bass band level, 0..1.
uniform float     audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioDropSlow;  ///< The drop envelope through two more stages: rises over half a second, 0..1.
uniform float     audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float     audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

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

/**  The dragon's flight path (head at parameter tt).
 *
 * @param tt  The path parameter. (in)
 *
 * @return
 *   The position.
 **/
vec3 leader( float tt )
{
    return vec3( 30.0 * sin( tt * 0.50 ),
                 12.0 * sin( tt * 0.73 + 2.0 ) + 6.0 * sin( tt * 0.31 ),
                 30.0 * cos( tt * 0.41 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    float tp = time * 0.55 + audioAdvance * 0.7;

    vec3  world;
    vec3  col;
    float glow = 1.0;

    if ( r1 < 0.55 )
    {
        // ---- Body: tube along the spine, thick chest, whip-thin tail.
        float s = r1 / 0.55; // 0 head .. 1 tail tip
        vec3  spine = leader( tp - s * 2.6 );
        float prof = 0.6 + 2.6 * sin( 3.14159 * pow( min( s * 1.25, 1.0 ), 0.8 ) );
        prof *= 1.0 + 0.12 * audioBassSlow;
        float th = r2 * 6.2831853;
        vec3  T = normalize( leader( tp - s * 2.6 + 0.05 ) - spine );
        vec3  R = normalize( cross( T, vec3( 0.0, 1.0, 0.0 ) ) );
        vec3  U = cross( R, T );
        world = spine + ( R * cos( th ) + U * sin( th ) ) * prof * ( 0.75 + 0.3 * r3 );

        // Emerald scales, golden belly, hue breathing with the key.
        col = imgPalette( 0.11 * s + 0.10 * smoothstep( -0.6, -1.0, sin( th ) ) ) * 1.3;
        glow = 0.95 + 0.55 * r4;
    }
    else if ( r1 < 0.80 )
    {
        // ---- Wings: two membranes at the shoulders, beating on the beat.
        float side = ( r2 < 0.5 ) ? -1.0 : 1.0;
        float span = 0.15 + 0.85 * r3;            // along the wing
        float chord = ( r4 - 0.35 ) * 4.5 * span; // membrane depth
        float s = 0.22;
        vec3  spine = leader( tp - s * 2.6 );
        vec3  T = normalize( leader( tp - s * 2.6 + 0.05 ) - spine );
        vec3  R = normalize( cross( T, vec3( 0.0, 1.0, 0.0 ) ) );
        vec3  U = cross( R, T );

        // Wingbeat locked to the bar, tip lagging the root.  (Once a bar since 04.12.2026: once a beat, the tips of
        // wings eleven units long swept some four units a frame and crossed a tile of the frame on every beat --
        // blinking tiles on the bench with the event piece, nine of ten on a drum.)
        float flap = sin( 6.2831853 * audioBarPhase - span * 1.8 ) * 0.85
                     - 0.15;
        vec3  wing = R * side * cos( flap ) + U * sin( flap );
        world = spine + wing * span * ( 11.0 + 3.0 * audioSwell )
                + T * chord + U * 0.6;

        col = imgPalette( 0.35 ) * 1.3;
        glow = ( 0.22 + 0.35 * ( 1.0 - span ) )
               * ( 0.8 + 0.3 * sin( 6.2831853 * audioBarPhase ) );
    }
    else if ( r1 < 0.95 )
    {
        // ---- Fire breath: a jet from the jaws, alive on the DROP.
        vec3  head = leader( tp );
        vec3  H = normalize( leader( tp + 0.05 ) - head );
        float d = r2 * r2 * 22.0;
        world = head + H * ( 1.5 + d )
                + ( vec3( r3, r4, fract( r2 * 7.7 ) ) - 0.5 ) * ( 0.5 + d * 0.45 );
        col = mix( vec3( 1.0, 0.95, 0.7 ), vec3( 1.0, 0.35, 0.05 ),
                   smoothstep( 0.0, 16.0, d ) );
        // (the drop eased over half a second and the kick at 40 % of the breath's own light since 04.12.2026: from
        // 0.05 the breath went to three times white in a frame on a drop and to ten times its light on a kick)
        glow = ( 0.05 + 2.0 * audioDropSlow + 0.02 * audioKick )
               * exp( -d * 0.10 );
    }
    else
    {
        // ---- Sky embers drifting in the void.
        world = vec3( ( r2 - 0.5 ) * 130.0,
                      ( r3 - 0.5 ) * 70.0 + sin( time * 0.2 + r4 * 40.0 ) * 3.0,
                      ( r4 - 0.5 ) * 130.0 );
        col = vec3( 0.9, 0.5, 0.25 );
        glow = 0.12 + 0.10 * audioSwell;
    }

    // Chase camera: sits close ahead on the path, the dragon filling the
    // frame as it flies at the viewer.
    vec3 cam_p = leader( tp + 0.9 ) + vec3( 0.0, 4.0, 0.0 );
    vec3 fwd = normalize( leader( tp - 0.3 ) - cam_p );
    vec3 rgt = normalize( cross( fwd, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 up = cross( rgt, fwd );
    vec3 rel = world - cam_p;
    vec3 vp = vec3( dot( rel, rgt ), dot( rel, up ), dot( rel, fwd ) );

    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.05 * gl_Position.w;
    if ( vp.z < 0.4 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );

    float px = resolution.y / 1080.0;
    float dist = max( vp.z, 0.5 );
    gl_PointSize = clamp( 110.0 * ( 0.4 + 0.8 * r4 ) * px / dist, 1.5, 16.0 * px );

    col *= glow * clamp( 1.0 - vp.z / 110.0, 0.0, 1.0 );
    vCol = vec4( col * 2.8, 1.0 );
}
