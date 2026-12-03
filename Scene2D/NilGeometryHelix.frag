#version 330 core
/*****************************************************************************\
 *                              NilGeometryHelix.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NIL GEOMETRY HELIX: inside a Nil manifold -- the Heisenberg group's lattice, where stepping once along x shears
 *  every height by the y you stand at -- seen by light that runs along Nil's geodesics, which are helices: every
 *  ray curls round the vertical as it climbs or falls.
 *
 *  The lattice's bars and balls twist into screw-shaped corridors, the floors tilt as you look across them, and
 *  straight ahead the view coils like a spiral stair.  The photo colours the lattice.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the eye glides and turns (integrated)
 *    audioSwell      -> the balls swell a little
 *    audioKick       -> the bars' sheen flashes (light)
 *
 *  Knobs: curlP (how strongly the light curls), barP (the bars' thickness), photoP (photo share), hueP.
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

uniform float curlP;  ///< Curl knob: how strongly the light curls, 0..1.
uniform float barP;   ///< Bar knob: the bars' thickness, 0..1.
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

float gMat = 0.0; ///< 0 the bars, 1 the balls

/**  The Nil lattice's contents, folded into the unit cell by the Heisenberg group's left action: (x, y, z) ~ (x + 1,
 * y, z + y) ~ (x, y + 1, z) ~ (x, y, z + 1).
 *
 * @param x   The point. (in)
 * @param rb  The bars' radius. (in)
 * @param rs  The balls' radius. (in)
 *
 * @return
 *   The distance (sets gMat).
 **/
float nilD( vec3 x, float rb, float rs )
{
    float n = floor( x.x );
    x.x -= n;
    x.z -= n * x.y; // the shear: one step along x lifts by y
    x.y = fract( x.y );
    x.z = fract( x.z );
    vec3  e = min( x, 1.0 - x );
    float bar_x = length( e.yz );                   // along x on the cell's y and z faces
    float bar_z = length( e.xy );                   // upright on the x and y faces (unsheared lines)
    float bar_y = length( vec2( x.x - 0.5, e.z ) ); // along y through the middle (clear of the x faces)
    float bars = min( min( bar_x, bar_z ), bar_y ) - rb;
    float ball = length( x - 0.5 ) - rs;
    gMat = ball < bars ? 1.0 : 0.0;
    return min( bars, ball );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kap = 0.4 + 0.8 * clamp( curlP, 0.0, 1.0 );
    float rb = 0.03 + 0.03 * clamp( barP, 0.0, 1.0 );
    float rs = ( 0.13 + 0.05 * clamp( audioSwell, 0.0, 1.0 ) );
    float s = 0.12 * sceneTime + 0.02 * audioPhase;
    vec3  ro = vec3( 0.5 + 0.3 * sin( 0.7 * s ), 0.5 + s * 0.8, 0.5 + s * 0.35 ); // x-steps shear: keep x near the
                                                                                  // origin
    float ya = 1.5707963 + 0.6 * sin( 0.21 * s ) + 0.3 * sin( 0.03 * sceneTime ), pa = 0.25 * sin( 0.05 * sceneTime );
    vec3  fw = normalize( vec3( cos( pa ) * cos( ya ), cos( pa ) * sin( ya ), sin( pa ) ) );
    vec3  rt = normalize( cross( vec3( 0.0, 0.0, 1.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.2 + rt * p.x + up * p.y );
    vec3  x = ro;
    float t = 0.0;
    bool  hit = false;
    float side = nilD( ro, rb, rs ) < 0.0 ? -1.0 : 1.0; // inside a bar or a ball: march to its inner wall
    for ( int i = 0; i < 150; ++i )
    {
        float d = side * nilD( x, rb, rs );
        if ( d < 0.0006 * ( 1.0 + t ) )
        {
            hit = true;
            break;
        }
        float h = clamp( d * 0.8, 0.004, 0.12 );
        x += rd * h;
        t += h;
        rd.xy = rot2( kap * rd.z * h ) * rd.xy; // the geodesic curls about the vertical
        if ( t > 9.0 )
            break;
    }
    vec3 tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3 fog = imgLod( p * 0.3 + 0.5, 4.0 ) * 0.2 + tone * 0.05;
    vec3 col = fog;
    if ( hit )
    {
        float mat = gMat;
        vec2  e = vec2( 0.0015, 0.0 );
        vec3  n = normalize( vec3( nilD( x + e.xyy, rb, rs ) - nilD( x - e.xyy, rb, rs ),
                                   nilD( x + e.yxy, rb, rs ) - nilD( x - e.yxy, rb, rs ),
                                   nilD( x + e.yyx, rb, rs ) - nilD( x - e.yyx, rb, rs ) ) );
        vec3  photo = imgLod( mirrorUV( vec2( x.x * 0.17 + x.z * 0.06, x.y * 0.17 - x.z * 0.08 ) ), 0.5 );
        vec3  tm = imgPalette( 0.2 + 0.35 * mat + 0.03 * audioPhase );
        float head = max( -side * dot( n, rd ), 0.0 );
        float spec = pow( head, 24.0 ) * ( 0.2 + 0.7 * clamp( audioKick, 0.0, 1.0 ) );
        vec3  c = mix( tm * 1.2, photo * 1.35, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.3 + 0.7 * head )
                  + spec * 0.4;
        col = mix( fog, c, exp( -0.22 * t ) );
    }
    finish( col );
}
