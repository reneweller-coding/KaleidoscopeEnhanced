#version 330 core
/*****************************************************************************\
 *                              AntoineNecklaceZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ANTOINE NECKLACE ZOOM: Antoine's necklace, zoomed into without end -- a ring of linked tori, flat and upright by
 *  turns; inside each link a smaller ring of links, inside each of those a smaller one, down to a dust of points
 *  that is nowhere connected and yet cannot be pulled out of space.
 *
 *  The view sinks steadily toward one point of the dust: the links it passes into fade away around it while the
 *  chain inside grows to take their place, so the zoom never stops and never jumps.  The photo lies on the links.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the zoom (integrated: the music's drive)
 *    audioSwell      -> the links thicken a little
 *    audioKick       -> the links' sheen flashes (light)
 *
 *  Knobs: linksP (links per ring: 12 to 20), tubeP (the links' thickness), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float linksP; ///< Links knob: links per ring: 12 to 20, 0..1.
uniform float tubeP;  ///< Tube knob: the links' thickness, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

float gLv = 0.0;         ///< the level hit
vec3  gLq = vec3( 0.0 ); ///< the hit in its link's frame
float gLw = 1.0;         ///< how much of the hit link is left (it fades as the view passes into it)

/**  The torus of a link in its own frame: core circle of radius 1 in the xy-plane.
 *
 * @param q  The point in the link's frame. (in)
 * @param r  The tube's radius. (in)
 *
 * @return
 *   The distance.
 **/
float linkT( vec3 q, float r )
{
    return length( vec2( length( q.xy ) - 1.0, q.z ) ) - r;
}

/**  Antoine's necklace from level lv0 down: fold into the nearest link of the ring, draw it (and its two neighbours),
 * descend into it.
 *
 * @param x     The point in the frame of level lv0. (in)
 * @param lv0   The first level (negative: rings round the view). (in)
 * @param N     Links per ring. (in)
 * @param a     A link's size relative to its ring. (in)
 * @param f     The zoom's progress within a level. (in)
 * @param tube  The links' relative thickness. (in)
 *
 * @return
 *   The distance estimate (sets gLv, gLq, gLw).
 **/
float necklaceD( vec3 x, float lv0, float N, float a, float f, float tube )
{
    vec3  q = x;
    float sc = 1.0, d = 1e9;
    float sec = 6.2831853 / N;
    for ( int i = 0; i < 8; ++i )
    {
        float lv = lv0 + float( i );
        float w = smoothstep( -1.0, 0.0, lv - f ); // links fade as the view passes into them
        float k = floor( atan( q.y, q.x ) / sec + 0.5 );
        for ( int j = -1; j <= 1; ++j )
        {
            float kk = k + float( j );
            vec3  r = q;
            r.xy = rot2( -kk * sec ) * r.xy;
            r -= vec3( 1.0, 0.0, 0.0 );
            if ( mod( kk, 2.0 ) > 0.5 )
                r = vec3( r.z, r.y, -r.x ); // the odd links stand upright
            float dl = ( linkT( r / a, tube * w ) * a - 0.002 * ( 1.0 - w ) ) * sc;
            if ( w > 0.01 && dl < d )
            {
                d = dl;
                gLv = lv;
                gLq = r / a;
                gLw = w;
            }
        }
        // into the nearest link: its chain lies on its core circle
        q.xy = rot2( -k * sec ) * q.xy;
        q -= vec3( 1.0, 0.0, 0.0 );
        if ( mod( k, 2.0 ) > 0.5 )
            q = vec3( q.z, q.y, -q.x );
        q /= a;
        sc *= a;
    }
    return d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float N = 2.0 * floor( 6.0 + 4.0 * clamp( linksP, 0.0, 1.0 ) ); // even, so the links alternate round the ring
    float a = 1.15 * 3.14159265 / N;                                // a link's size: neighbours hook through each other
    float tube = ( 0.13 + 0.07 * clamp( tubeP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) );
    float z = 0.055 * sceneTime + 0.15 * audioAdvance;
    float f = fract( z );
    // the zoom: toward the fixed point of "into link 0", q* = (1 / (1 - a), 0, 0); the eye shrinks by a per level
    vec3  qs = vec3( 1.0 / ( 1.0 - a ), 0.0, 0.0 );
    float zs = pow( a, f );
    vec3  off = vec3( 0.25, -0.35, 0.6 );
    vec3  ro = qs + zs * off;
    vec3  fw = normalize( -off + vec3( -0.6, 0.25, 0.0 ) );
    vec3  rt = normalize( cross( vec3( 0.0, 0.0, 1.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.3 + rt * p.x + up * p.y );
    float t = 0.0;
    bool  hit = false;
    for ( int i = 0; i < 120; ++i )
    {
        vec3 x = ro + rd * t;
        // two levels up: the ring round the ring round the view
        vec3  x2 = vec3( 1.0, 0.0, 0.0 ) + a * ( vec3( 1.0, 0.0, 0.0 ) + a * x );
        float d = necklaceD( x2, -2.0, N, a, f, tube ) / ( a * a );
        if ( d < 0.0006 * zs * ( 1.0 + t / zs ) )
        {
            hit = true;
            break;
        }
        t += d * 0.7;
        if ( t > 8.0 * zs )
            break;
    }
    vec3 tone = imgPalette( 0.4 + 0.03 * audioPhase );
    vec3 bg = imgLod( p * 0.3 + 0.5, 3.5 ) * 0.14 + tone * 0.04;
    vec3 col = bg;
    if ( hit )
    {
        float lv = gLv + mod( floor( z ), 2.0 ); // the link's own level: its colour stays its own
        vec3  lq = gLq;
        float ang = atan( lq.y, lq.x ), tub = atan( lq.z, length( lq.xy ) - 1.0 );
        vec3  photo = imgLod( mirrorUV( vec2( ang, tub ) / 3.14159265 ), 0.5 );
        vec3  tl = imgPalette( 0.2 + 0.25 * mod( lv, 2.0 ) + 0.03 * audioPhase );
        float shade = 0.45 + 0.55 * ( 0.5 + 0.5 * sin( tub ) );
        vec3  c = mix( tl * 1.2, photo * 1.35, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * shade;
        c += pow( max( sin( tub + 0.6 ), 0.0 ), 16.0 ) * ( 0.2 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ) * 0.6;
        // A link the view passes into thins to a wire and is dropped at a hundredth of its thickness: its light
        // is gone by then.  (Lit to the end, the wires -- rings across the whole frame -- went out in one frame:
        // the bench with the event piece, 03.12.2026.)
        col = mix( bg, c, exp( -0.4 * t / zs ) * smoothstep( 0.01, 0.3, gLw ) );
    }
    finish( col );
}
