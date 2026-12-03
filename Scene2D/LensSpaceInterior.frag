#version 330 core
/*****************************************************************************\
 *                              LensSpaceInterior.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LENS SPACE INTERIOR: inside a lens space -- the three-sphere wrapped p times around itself, every point
 *  identified with its turn by 1/p round one great circle and q/p round the linked one.
 *
 *  The light runs along great circles, so the eye sees the few things in the space again and again: six balls, each
 *  strung into a spiral chain of p copies winding round the two core circles, which are glowing tubes, the copies
 *  shrinking with distance and growing again behind the eye.  The photo fills every copy.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony changes the space: p and q (crossfaded)
 *    audioAdvance    -> the eye's flight along a great circle (integrated)
 *    audioKick       -> the core tubes flash (light)
 *
 *  Knobs: ballP (the balls' size), coreP (the core tubes' thickness), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float ballP;  ///< Ball knob: the balls' size, 0..1.
uniform float coreP;  ///< Fold core class knob of the 3D chain, 0..1.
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

float gId = 0.0;        ///< what was hit: 0, 1 the core tubes, 2 .. 7 the balls
vec4  gQ = vec4( 0.0 ); ///< the hit, folded into the fundamental domain

/**  Turns a complex number by an angle.
 *
 * @param z  The number. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   z e^{i a}.
 **/
vec2 cturn( vec2 z, float a )
{
    return vec2( z.x * cos( a ) - z.y * sin( a ), z.x * sin( a ) + z.y * cos( a ) );
}

/**  The angular distance to the lens space's contents, folded by the action (z1, z2) -> (w z1, w^q z2).
 *
 * @param x   The point on the three-sphere. (in)
 * @param pq  p and q. (in)
 * @param rb  The balls' angular radius. (in)
 * @param rc  The core tubes' angular radius. (in)
 *
 * @return
 *   The distance (sets gId, gQ).
 **/
float lensD( vec4 x, vec2 pq, float rb, float rc )
{
    float a1 = atan( x.y, x.x );
    float k = floor( a1 * pq.x / 6.2831853 + 0.5 );
    float best = 1e9;
    vec4  best_q = x;
    float best_id = 0.0;
    // the two core circles: invariant, no folding needed
    float d_a = asin( clamp( length( x.xy ), 0.0, 1.0 ) ) - rc; // the circle z1 = 0
    float d_b = asin( clamp( length( x.zw ), 0.0, 1.0 ) ) - rc; // the circle z2 = 0
    if ( d_a < best )
    {
        best = d_a;
        best_id = 0.0;
    }
    if ( d_b < best )
    {
        best = d_b;
        best_id = 1.0;
    }
    for ( int j = -1; j <= 1; ++j )
    {
        float kk = k + float( j );
        float ang = -6.2831853 * kk / pq.x;
        vec4  f = vec4( cturn( x.xy, ang ), cturn( x.zw, ang * pq.y ) );
        for ( int b = 0; b < 6; ++b )
        {
            // six balls in the fundamental domain (z1 real): z1 = cos(al), z2 = sin(al) e^(i ga)
            float al = 0.45 + 0.17 * float( b ), ga = 1.0471976 * float( b ) + 0.4;
            vec4  c = vec4( cos( al ), 0.0, sin( al ) * cos( ga ), sin( al ) * sin( ga ) );
            float db = acos( clamp( dot( f, c ), -1.0, 1.0 ) ) - rb * ( 0.6 + 0.09 * float( b ) );
            if ( db < best )
            {
                best = db;
                best_id = 2.0 + float( b );
                best_q = f;
            }
        }
    }
    gId = best_id;
    gQ = best_q;
    return best;
}

/**  p and q of the lens space for one step of the harmony.
 *
 * @param i  The step. (in)
 *
 * @return
 *   (p, q).
 **/
vec2 lensPQ( int i )
{
    if ( i == 0 )
        return vec2( 5.0, 2.0 );
    if ( i == 1 )
        return vec2( 7.0, 3.0 );
    if ( i == 2 )
        return vec2( 8.0, 3.0 );
    if ( i == 3 )
        return vec2( 9.0, 2.0 );
    if ( i == 4 )
        return vec2( 10.0, 3.0 );
    return vec2( 12.0, 5.0 );
}

/**  Renders the lens space from one eye.
 *
 * @param c   The eye on the three-sphere. (in)
 * @param d   The view direction (unit, tangent at c). (in)
 * @param pq  p and q. (in)
 * @param rb  The balls' angular radius. (in)
 * @param rc  The core tubes' angular radius. (in)
 *
 * @return
 *   The colour.
 **/
vec3 renderLens( vec4 c, vec4 d, vec2 pq, float rb, float rc )
{
    float t = 0.002, glow = 0.0;
    bool  hit = false;
    float side = lensD( c, pq, rb, rc ) < 0.0 ? -1.0 : 1.0; // inside a ball or a tube: march to its inner wall
    for ( int i = 0; i < 100; ++i )
    {
        vec4  x = cos( t ) * c + sin( t ) * d; // the light runs along a great circle
        float dd = side * lensD( x, pq, rb, rc );
        glow += 0.02 * exp( -25.0 * max( dd, 0.0 ) ) * exp( -0.3 * t );
        if ( dd < 0.0006 )
        {
            hit = true;
            break;
        }
        t += dd * 0.85;
        if ( t > 6.2 )
            break;
    }
    vec3 tone0 = imgPalette( 0.4 + 0.03 * audioPhase );
    vec3 bg = tone0 * ( 0.08 + 1.5 * glow );
    if ( !hit )
        return bg;
    vec4  x = cos( t ) * c + sin( t ) * d;
    float id = gId;
    vec4  q = gQ;
    // the light: the ray's own direction against the surface's slope along it
    float e = 0.002;
    float slope = side
                  * ( lensD( cos( t - e ) * c + sin( t - e ) * d, pq, rb, rc )
                      - lensD( cos( t + e ) * c + sin( t + e ) * d, pq, rb, rc ) )
                  / ( 2.0 * e );
    float diff = 0.5 + 0.6 * clamp( slope, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.15 + 0.13 * id + 0.03 * audioPhase );
    vec3  c2;
    if ( id < 1.5 )
    {
        vec3 photo = imgLod( mirrorUV( ( id < 0.5 ? x.zw : x.xy ) * 0.8 + 0.5 ), 1.0 );
        c2 = mix( tone * 1.3, photo, 0.3 ) * ( 0.7 + 0.8 * clamp( audioKick, 0.0, 1.0 ) ) * diff;
    }
    else
    {
        vec3 photo = imgLod( q.xy * 0.6 + q.zw * 0.4 + 0.3, 0.4 );
        c2 = mix( tone * 1.4, photo * 1.6, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * diff;
    }
    return mix( bg, c2, exp( -0.2 * t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float rb = 0.1 + 0.08 * clamp( ballP, 0.0, 1.0 );
    float rc = 0.02 + 0.03 * clamp( coreP, 0.0, 1.0 );
    // the eye flies along a great circle that keeps clear of both cores (|z1| = |z2| throughout), turning slowly
    float a = 0.05 * sceneTime + 0.25 * audioAdvance, b = 0.031 * sceneTime;
    vec4  u = vec4( 0.7071068, 0.0, 0.7071068, 0.0 ), v = vec4( 0.0, 0.7071068, 0.0, 0.7071068 );
    vec4  w1 = vec4( 0.7071068, 0.0, -0.7071068, 0.0 ), w2 = vec4( 0.0, 0.7071068, 0.0, -0.7071068 );
    vec4  c = cos( a ) * u + sin( a ) * v, e3 = -sin( a ) * u + cos( a ) * v;
    vec4  e1 = cos( b ) * w1 + sin( b ) * w2, e2 = -sin( b ) * w1 + cos( b ) * w2;
    vec4  d = normalize( e3 * 1.3 + e1 * p.x + e2 * p.y );
    float h = max( audioHarmAdvance, 0.0 );
    int   i_a = int( mod( floor( h ), 6.0 ) ), i_b = int( mod( floor( h ) + 1.0, 6.0 ) );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    vec3  col = vec3( 0.0 );
    if ( g < 0.999 )
        col += ( 1.0 - g ) * renderLens( c, d, lensPQ( i_a ), rb, rc );
    if ( g > 0.001 )
        col += g * renderLens( c, d, lensPQ( i_b ), rb, rc );
    finish( col );
}
