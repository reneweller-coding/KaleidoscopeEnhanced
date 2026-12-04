#version 330 core
/*****************************************************************************\
 *                              FlatTorusUnfold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLAT TORUS UNFOLD: the flat torus -- the Clifford torus in the three-sphere, a square with opposite sides glued
 *  and not bent at all -- rocking in four dimensions and seen by stereographic projection: a ring torus that swells
 *  until it fills the frame and shrinks again, once a phrase.
 *
 *  (Until 03.12.2026 it turned all the way round and passed the projection's pole four times a turn, opening to
 *  infinity and closing from the other side: there the whole frame was another one within a few frames, however the
 *  turn was eased.)  The photo lies on it flat and undistorted in its own coordinates, with a square grid that
 *  shows how it is glued.  Near the eye the sheet is glass: a wall that sweeps through the camera thins out as it
 *  comes and fades in as it leaves, so the passage is no cut.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the rocking in four dimensions, to and fro once a phrase (continuous)
 *    audioPhase      -> a second, slower turn (integrated)
 *    audioKick       -> the grid flashes (light)
 *
 *  Knobs: gridP (grid lines per side), thickP (the sheet's thickness), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float gridP;  ///< Grid knob, 0..1.
uniform float thickP; ///< Thick knob: the sheet's thickness, 0..1.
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

vec2 gTh = vec2( 0.0 ); ///< the torus' own angles at the hit

/**  The distance to the projected Clifford torus.
 *
 * @param x    The point in space. (in)
 * @param rot  The two turns in four dimensions. (in)
 * @param th   The sheet's angular half-thickness. (in)
 *
 * @return
 *   The distance estimate (sets gTh).
 **/
float torusD( vec3 x, vec2 rot, float th )
{
    float r2 = dot( x, x );
    vec4  q = vec4( 2.0 * x, 1.0 - r2 ) / ( 1.0 + r2 );
    q.xw = rot2( rot.x ) * q.xw;
    q.yz = rot2( rot.y ) * q.yz;
    float a = atan( length( q.zw ), length( q.xy ) ); // 0 on the circle z2 = 0, pi/2 on z1 = 0
    gTh = vec2( atan( q.y, q.x ), atan( q.w, q.z ) );
    // The exact bound: the largest ball round x inside the image of the three-sphere's ball of angle s round q
    // (stereographic projection maps spheres to spheres; the conformal factor (1 + r2) / 2 alone over-reached where
    // the ray runs along the projection's radius).  With the factor and 0.8, rays that looked along the torus' axis
    // stepped past the thin sheet: whole frames came out empty -- 2.4 s of nothing and then the torus in one frame,
    // on the bench with the event piece, 04.12.2026.
    float s = abs( a - 0.7853982 ) - th;
    float u = tan( 0.5 * s );
    return ( 1.0 + r2 ) * u / ( 1.0 + sqrt( r2 ) * abs( u ) );
}

/**  The sheet's colour where a ray meets it.
 *
 * @param x     The place on the sheet. (in)
 * @param rd    The ray's direction. (in)
 * @param t     The distance along the ray (widens the normal's stencil). (in)
 * @param rot   The two turns in four dimensions. (in)
 * @param th    The sheet's half thickness (as an angle). (in)
 * @param tone  The palette colour of this moment. (in)
 *
 * @return
 *   The lit colour: the photo flat in the torus' own coordinates, the grid over it.
 **/
vec3 sheetColour( vec3 x, vec3 rd, float t, vec2 rot, float th, vec3 tone )
{
    vec2 e = vec2( 0.002 * ( 1.0 + 0.3 * t ), 0.0 );
    vec3 n = normalize( vec3( torusD( x + e.xyy, rot, th ) - torusD( x - e.xyy, rot, th ),
                              torusD( x + e.yxy, rot, th ) - torusD( x - e.yxy, rot, th ),
                              torusD( x + e.yyx, rot, th ) - torusD( x - e.yyx, rot, th ) ) );
    torusD( x, rot, th ); // the angles of the place itself (the stencil above left a neighbour's)
    vec2  ang = gTh;
    vec3  photo = imgLod( mirrorUV( ang / 3.14159265 ), 0.4 );
    float cells = floor( 3.0 + 6.0 * clamp( gridP, 0.0, 1.0 ) );
    vec2  gq = abs( fract( ang * cells / 6.2831853 + 0.5 ) - 0.5 );
    float grid = 1.0 - smoothstep( 0.0, 0.04, min( gq.x, gq.y ) );
    float diff = 0.3 + 0.7 * abs( dot( n, normalize( vec3( 0.4, 0.8, 0.3 ) ) ) );
    float head = abs( dot( n, rd ) );
    vec3  c = mix( tone * 1.2, photo * 1.35, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.5 * diff + 0.5 * head );
    return mix( c, mix( tone, vec3( 1.0 ), 0.5 ) * ( 0.4 + 0.8 * clamp( audioKick, 0.0, 1.0 ) ), grid * 0.6 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    // The turn in four dimensions rocks to and fro, once a phrase, by 0.26 radians each way.  The torus passes the
    // projection's pole where the turn is an eighth of a circle (0.785): there it opens to infinity and its wall
    // sweeps through the eye.  A full turn went through that four times a phrase -- five jumps of up to fifteen
    // times the neighbourhood on the bench with the event piece; eased to a sixth of its pace at the pole, still
    // four of 6.6 times and two flat frames (03.12.2026).  Within 0.26 the torus' far rim moves between 1.8 and 3.6
    // units from the centre: it fills the frame at its widest and stays 1.6 units from the eye.
    vec2  rot = vec2( 0.26 * sin( 6.2831853 * audioPhrasePos ), 0.02 * audioPhase + 0.03 * sceneTime );
    float th = 0.01 + 0.015 * clamp( thickP, 0.0, 1.0 );
    float ya = 0.03 * sceneTime, pa = 0.4 * sin( 0.021 * sceneTime );
    vec3  ro = 5.2 * vec3( cos( pa ) * sin( ya ), sin( pa ), cos( pa ) * cos( ya ) );
    vec3  fw = normalize( -ro ), rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.7 + rt * p.x + up * p.y );
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    vec3  bg = imgLod( p * 0.3 + 0.5, 3.5 ) * 0.14 + tone * 0.04;
    // The torus opens to infinity once a turn, so its wall sweeps through the camera -- every few seconds, and
    // until 02.12.2026 the whole picture changed in that one frame (the wall arrives from behind as often as from
    // ahead).  Now a wall is glass near the eye: its opacity grows with the distance over the first three units, and
    // the ray goes on through it to what lies behind.  A wall coming closer thins out and is gone when it passes; one
    // that has passed fades in as it leaves.  The torus at its usual distance (2.8 units and more) stays solid.
    float side = torusD( ro, rot, th ) < 0.0 ? -1.0 : 1.0; // inside the sheet: the first crossing leads out of it
    float t = 0.0;
    float seen = 0.0; // the opacity gathered along the ray
    vec3  col = vec3( 0.0 );
    for ( int i = 0; i < 150; ++i )
    {
        float eps = 0.0008 * ( 1.0 + t );
        float d = side * torusD( ro + rd * t, rot, th );
        if ( d < eps )
        {
            if ( side > 0.0 )
            { // a face seen from outside
                // solid from three units on; gone before the far cut (it used to end at a quarter of its light)
                float a = smoothstep( 0.0, 3.0, t ) * smoothstep( 30.0, 20.0, t );
                if ( a > 0.002 )
                {
                    vec3 c = sheetColour( ro + rd * t, rd, t, rot, th, tone );
                    c = mix( bg, c, exp( -0.05 * max( t - 2.0, 0.0 ) ) );
                    col += ( 1.0 - seen ) * a * c;
                    seen += ( 1.0 - seen ) * a;
                    if ( seen > 0.995 )
                        break;
                }
            }
            side = -side; // through the face: on inside the wall, or out of it
            t += 2.5 * eps;
            continue;
        }
        t += d;
        if ( t > 30.0 )
            break;
    }
    finish( col + ( 1.0 - seen ) * bg );
}
