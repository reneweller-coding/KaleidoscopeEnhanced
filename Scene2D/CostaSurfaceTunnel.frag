#version 330 core
/*****************************************************************************\
 *                              CostaSurfaceTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COSTA SURFACE TUNNEL: a flight through a world built from Costa-like surfaces -- floors stacked one above the
 *  other, pierced by hourglass tubes, and wherever a tube meets a floor the crossing is resolved Costa's way: the
 *  tube opens alternately up into the floor and down into it, four saddles round each waist, so floors and tubes
 *  are one single surface with tunnels.
 *
 *  The eye glides between the floors and past the tubes; the photo lies on the surface.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated: the music's drive)
 *    audioSwell      -> the saddles open wider
 *    audioKick       -> the surface's sheen flashes (light)
 *
 *  Knobs: waistP (the tubes' waist), handleP (the saddles' base size), photoP (photo share), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float waistP;  ///< Waist knob: the tubes' waist, 0..1.
uniform float handleP; ///< Handle knob: the saddles' base size, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

float gEps = 0.1;   ///< the saddles' size
float gWaist = 0.5; ///< the tubes' waist radius

/**  The Costa-like world's distance estimate: (r - R(y)) sin(pi y / P) - eps cos(2 phi) near each waist, divided by
 * its gradient's length.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The distance estimate.
 **/
float costaD( vec3 x )
{
    const float P = 4.0;
    vec2        cxz = x.xz - P * floor( x.xz / P + 0.5 );
    float       yl = x.y - P * floor( x.y / P + 0.5 );
    float       r = max( length( cxz ), 1e-4 );
    float       w = 6.2831853 / P;
    float       R = gWaist + 0.6 * ( 0.5 - 0.5 * cos( w * yl ) ); // the hourglass tube, narrow at each floor
    float       d_r = 0.6 * 0.5 * w * sin( w * yl );
    float       A = r - R;
    float       B = sin( 0.5 * w * x.y ) / ( 0.5 * w ); // zero on every floor, changing sign from floor to floor
    float       d_b = cos( 0.5 * w * x.y );
    float       phi = atan( cxz.y, cxz.x );
    float       loc = exp( -( ( r - gWaist ) * ( r - gWaist ) + yl * yl ) * 3.0 );
    float       f = A * B - gEps * cos( 2.0 * phi ) * loc;
    vec3        g = vec3( B * cxz.x / r, -B * d_r + A * d_b, B * cxz.y / r );
    return abs( f ) / max( length( g ), 0.15 ) * 0.7 - 0.01;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    gWaist = 0.4 + 0.3 * clamp( waistP, 0.0, 1.0 );
    gEps = ( 0.08 + 0.12 * clamp( handleP, 0.0, 1.0 ) ) * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float s = 0.45 * sceneTime + 1.6 * audioAdvance;
    // the eye between the floors, beside the tube columns, looking about slowly
    vec3  ro = vec3( s, 2.0 + 0.35 * sin( 0.21 * sceneTime ), 2.0 + 0.3 * sin( 0.13 * sceneTime ) );
    float ya = 0.35 * sin( 0.05 * sceneTime ), pa = 0.15 * sin( 0.07 * sceneTime );
    vec3  fw = normalize( vec3( cos( ya ) * cos( pa ), sin( pa ), sin( ya ) * cos( pa ) ) );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.2 + rt * p.x + up * p.y );
    float t = 0.0;
    bool  hit = false;
    for ( int i = 0; i < 110; ++i )
    {
        float d = costaD( ro + rd * t );
        if ( d < 0.001 * ( 1.0 + t ) )
        {
            hit = true;
            break;
        }
        t += max( d, 0.004 );
        if ( t > 24.0 )
            break;
    }
    vec3 tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3 fog = imgLod( p * 0.3 + 0.5, 4.0 ) * 0.25 + tone * 0.08;
    vec3 col = fog;
    if ( hit )
    {
        vec3  x = ro + rd * t;
        vec2  e = vec2( 0.003, 0.0 );
        vec3  n = normalize( vec3( costaD( x + e.xyy ) - costaD( x - e.xyy ), costaD( x + e.yxy ) - costaD( x - e.yxy ),
                                   costaD( x + e.yyx ) - costaD( x - e.yyx ) ) );
        vec2  uv = mirrorUV( vec2( x.x * 0.11 + x.z * 0.04, x.y * 0.11 + x.z * 0.09 ) );
        vec3  photo = imgLod( uv, 0.4 );
        float diff = 0.3 + 0.7 * abs( dot( n, normalize( vec3( 0.3, 0.8, -0.4 ) ) ) );
        float head = abs( dot( n, rd ) );
        float spec = pow( head, 20.0 ) * ( 0.2 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
        float level = fract( x.y / 8.0 ); // floors alternate tint
        vec3  c = mix( imgPalette( 0.2 + 0.4 * step( 0.5, level ) + 0.03 * audioPhase ) * 1.2, photo * 1.3,
                       0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                      * ( 0.4 * diff + 0.6 * head )
                  + spec * 0.4;
        col = mix( fog, c, exp( -0.09 * t ) );
    }
    finish( col );
}
