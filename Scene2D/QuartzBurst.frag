#version 330 core
/*****************************************************************************\
 *                              QuartzBurst.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A druse of coloured quartz grows straight at the viewer: from one point six-sided prisms with pointed ends shoot
 *  out to all sides, small as needles in the heart and as large as the picture at its rim, and never stop growing;
 *  every moment another one shoots up out of the crowd to nearly twice its length.
 *
 *  Why it works: every crystal is a true solid of six sides, six roof planes and a foot; the look goes in through
 *  the plane
 *  it meets first, is broken there, runs on to the far planes, is thrown back by them or leaves, and so brings its
 *  light
 *  from another side for every facet.  A plane that has grown large is cut with a broad frame, and inside a large
 *  crystal stand its phantom and its
 *  growth zones, pointed bands of deeper and clearer stone: each is the place where its point once stood, so they
 *  keep still while the
 *  point grows on beyond them.  The larger a crystal, the slimmer it is, so no plane fills the picture.  They are
 *  born at the golden angle, each a little larger than the next younger one,
 *  so the druse can grow for ever without changing its order; and a slow roll lets the light jump from plane to
 *  plane.
 *
 *  The music: the beat's energy makes them grow (integrated); the swell clears the stone, the slow bass lets the
 *  light in
 *  its depth shine.
 *
 *  Knobs: manyP how many crystals, slimP how slim, schemeP the palette.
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float manyP;   ///< Many knob, 0..1.
uniform float slimP;   ///< Slim knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
// ---- materials and palettes (29.12.2026) ----
/**  One colour of the scene's palette.
 *
 * @param role  0 the dark ground, 1 the main colour, 2 the second (always of another hue than the main one, so that
 *              no picture is of one colour), 3 the accent (use little of it), 4 the light one; between two whole
 *              numbers their mixture. (in)
 *
 * @return
 *   The colour, linear enough to be multiplied by a light.
 *
 * Fifteen palettes of five colours each, made to go together; the knob schemeP chooses one for as long as the scene
 * runs.  The harmony turns all of them a little (at most 0.016 of the circle).
 **/
vec3 palOf( float role )
{
    const vec3 P[75] = vec3[75](
        vec3( 0.02, 0.04, 0.10 ), vec3( 0.05, 0.22, 0.52 ), vec3( 0.86, 0.62, 0.22 ), vec3( 0.80, 0.16, 0.12 ),
        vec3( 0.96, 0.90, 0.76 ), vec3( 0.03, 0.09, 0.10 ), vec3( 0.02, 0.45, 0.47 ), vec3( 0.95, 0.42, 0.30 ),
        vec3( 0.99, 0.78, 0.30 ), vec3( 0.97, 0.93, 0.84 ), vec3( 0.07, 0.02, 0.12 ), vec3( 0.32, 0.08, 0.50 ),
        vec3( 0.88, 0.16, 0.46 ), vec3( 1.00, 0.68, 0.20 ), vec3( 0.98, 0.86, 0.80 ), vec3( 0.06, 0.03, 0.03 ),
        vec3( 0.62, 0.13, 0.08 ), vec3( 0.10, 0.56, 0.60 ), vec3( 0.97, 0.55, 0.18 ), vec3( 0.97, 0.90, 0.76 ),
        vec3( 0.02, 0.04, 0.09 ), vec3( 0.01, 0.40, 0.36 ), vec3( 0.58, 0.24, 0.82 ), vec3( 1.00, 0.70, 0.34 ),
        vec3( 0.96, 0.95, 0.86 ), vec3( 0.03, 0.03, 0.10 ), vec3( 0.10, 0.14, 0.46 ), vec3( 0.96, 0.26, 0.12 ),
        vec3( 0.12, 0.70, 0.72 ), vec3( 0.97, 0.96, 0.92 ), vec3( 0.04, 0.03, 0.12 ), vec3( 0.14, 0.17, 0.62 ),
        vec3( 0.98, 0.44, 0.62 ), vec3( 0.18, 0.66, 0.86 ), vec3( 0.92, 0.95, 1.00 ), vec3( 0.10, 0.03, 0.04 ),
        vec3( 0.58, 0.05, 0.14 ), vec3( 0.13, 0.30, 0.42 ), vec3( 0.93, 0.55, 0.50 ), vec3( 0.98, 0.90, 0.84 ),
        vec3( 0.07, 0.02, 0.05 ), vec3( 0.66, 0.16, 0.24 ), vec3( 0.28, 0.68, 0.70 ), vec3( 1.00, 0.78, 0.26 ),
        vec3( 0.97, 0.94, 0.88 ), vec3( 0.02, 0.05, 0.14 ), vec3( 0.10, 0.36, 0.66 ), vec3( 0.98, 0.56, 0.18 ),
        vec3( 0.99, 0.84, 0.40 ), vec3( 0.90, 0.95, 0.96 ), vec3( 0.06, 0.02, 0.07 ), vec3( 0.46, 0.10, 0.34 ),
        vec3( 0.24, 0.62, 0.60 ), vec3( 0.98, 0.76, 0.34 ), vec3( 0.95, 0.90, 0.92 ), vec3( 0.04, 0.02, 0.09 ),
        vec3( 0.22, 0.15, 0.48 ), vec3( 0.95, 0.68, 0.24 ), vec3( 0.14, 0.72, 0.70 ), vec3( 0.98, 0.94, 0.86 ),
        vec3( 0.02, 0.08, 0.12 ), vec3( 0.08, 0.42, 0.56 ), vec3( 0.96, 0.36, 0.22 ), vec3( 0.62, 0.86, 0.80 ),
        vec3( 0.96, 0.98, 0.94 ), vec3( 0.01, 0.06, 0.06 ), vec3( 0.02, 0.37, 0.29 ), vec3( 0.97, 0.68, 0.24 ),
        vec3( 0.18, 0.36, 0.92 ), vec3( 0.98, 0.95, 0.84 ), vec3( 0.03, 0.05, 0.08 ), vec3( 0.09, 0.37, 0.50 ),
        vec3( 0.90, 0.48, 0.22 ), vec3( 0.46, 0.82, 0.96 ), vec3( 0.95, 0.92, 0.86 ) );
    int   s = clamp( int( schemeP * 14.999 ), 0, 14 ) * 5;
    float r = clamp( role, 0.0, 3.9999 );
    int   k = int( r );
    vec3  c = mix( P[s + k], P[s + k + 1], r - float( k ) );
    // the harmony's turn: round the grey axis, small, so that the palette stays itself
    float a = 0.10 * sin( hueP ), ca = cos( a ), sa = sin( a );
    vec3  g = vec3( 0.57735027 );
    return max( c * ca + cross( g, c ) * sa + g * dot( g, c ) * ( 1.0 - ca ), 0.0 );
}

/**  A base colour drawn through with the photo: its light and shade as a calm grain, a breath of its hues; clean
 * where richOf() makes blotches.
 *
 * @param base  The material's colour. (in)
 * @param uv    The place in the photo: give every piece its own, carried along with it. (in)
 * @param lod   The level: 2 fine drawing, 4 soft clouds. (in)
 * @param k     How much of it, 0..1: 0.3 a finish, 0.6 a figured stone. (in)
 *
 * @return
 *   The colour.
 **/
vec3 matGrain( vec3 base, vec2 uv, float lod, float k )
{
    vec3  c = mix( imgLod( uv, lod ), imgLod( uv, lod + 2.0 ), 0.4 );
    float l = luma( c ), m = max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.05 );
    float x = ( l - m ) / ( l + m ); // -1..1, 0 at the photo's mean
    vec3  hue = c / max( l, 0.03 );
    return base * ( 1.0 + 1.1 * k * x ) * mix( vec3( 1.0 ), clamp( hue, 0.4, 1.8 ), 0.45 * k );
}

/**  What a shining surface reflects: a room of the photo's own soft light and two long windows, upper left and right.
 *
 * @param n      The normal. (in)
 * @param rough  0 a mirror, 1 a dull sheen. (in)
 *
 * @return
 *   The light.
 **/
vec3 matRoom( vec3 n, float rough )
{
    vec3 r = reflect( vec3( 0.0, 0.0, -1.0 ), n );
    vec3 c = imgLod( 0.5 + 0.42 * r.xy, 5.5 + 1.5 * rough );
    c = mix( vec3( luma( c ) ), c, 0.65 ); // a passing red patch must not tint every white
    float up = 0.5 + 0.5 * dot( r.xy, vec2( -0.5, 0.86 ) );
    vec2  q = rot2( 0.42 ) * r.xy;
    float w = 0.05 + 0.3 * rough;
    float win = smoothstep( 0.15 + w, 0.15 - w * 0.5, abs( q.x + 0.42 ) )
                * smoothstep( 0.62 + w, 0.62 - w, abs( q.y - 0.22 ) );
    float low = smoothstep( 0.07 + w, 0.07 - w * 0.5, abs( q.x - 0.66 ) )
                * smoothstep( 0.5 + w, 0.5 - w, abs( q.y + 0.1 ) );
    return c * ( 0.25 + 0.6 * up ) + vec3( 1.0, 0.97, 0.92 ) * ( 1.5 * win + 0.45 * low ) / ( 1.0 + 1.6 * rough );
}

/**  Lacquer, glaze, polished stone: the colour under a clear shining coat.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param rough  0 lacquer, 0.4 china, 1 matt paint. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matGloss( vec3 base, vec3 n, float rough )
{
    float dif = max( dot( n, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    float f = 0.16 + 0.84 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 3.0 );
    return base * ( 0.30 + 1.05 * dif ) + matRoom( n, rough ) * f * ( 1.0 - 0.75 * rough ) * 1.5;
}

/**  A pale thing's shade takes the colour of what stands round it: ivory lit, blue or rose where the lamp does not
 * reach, never the grey of a dirty white.
 *
 * @param col  The lit colour. (in)
 *
 * @return
 *   The colour.
 *
 * And the shade of gold and yellow goes to orange and copper, as a painter has it, not to a muddy olive.  Other colours
 * and full light are left as they are.
 **/
vec3 matShade( vec3 col )
{
    float hi = max( col.r, max( col.g, col.b ) ),
          pale = 1.0 - smoothstep( 0.14, 0.40, ( hi - min( col.r, min( col.g, col.b ) ) ) / max( hi, 1e-3 ) );
    vec3  round1 = palOf( 1.0 );
    float gold = smoothstep( 0.52, 0.68, col.g / max( col.r, 1e-3 ) )
                 * ( 1.0 - smoothstep( 0.98, 1.10, col.g / max( col.r, 1e-3 ) ) )
                 * smoothstep( 0.30, 0.60, ( col.r - col.b ) / max( col.r, 1e-3 ) );
    col *= mix( vec3( 1.0 ), vec3( 1.10, 0.80, 0.86 ), gold * ( 1.0 - smoothstep( 0.22, 0.78, hi ) ) );
    return col
           * mix( vec3( 1.0 ), min( round1 / max( luma( round1 ), 0.02 ), 2.6 ),
                  0.34 * pale * smoothstep( 0.02, 0.16, hi ) * ( 1.0 - smoothstep( 0.42, 0.82, hi ) ) );
}

/**  The last step of a scene of materials: like finish(), but light colours stay light (white comes out at 0.9, not
 * at 0.74).
 *
 * @param col  The picture. (in)
 **/
void matFinish( vec3 col )
{
    vec3 t = matShade( max( col, 0.0 ) * ( 0.94 + 0.1 * audioLevel ) );
    t /= 1.0 + 0.12 * max( t.r, max( t.g, t.b ) );
    float over = max( max( t.r, max( t.g, t.b ) ) - 0.8, 0.0 );
    t = mix( t, vec3( luma( t ) ), 0.35 * over / ( 0.3 + over ) );
    fragColor = vec4( clamp( t / ( 1.0 + 0.4 * over ), 0.0, 1.0 ), 1.0 );
}

uniform vec3 startSeed; ///< Three random numbers of this appearance.

const float Tau = 6.2831853;             ///< A turn.
const vec2  Roof = vec2( 0.788, 0.616 ); ///< A roof plane's normal: across the axis and along it.

/**  One plane of a crystal, in the crystal's own axes: across, up toward the viewer, along to the point.
 *
 * @param k     Its number: 0..5 the sides, 6..11 the roof. (in)
 * @param roll  How far the crystal is rolled about its axis. (in)
 * @param w     Half its width. (in)
 * @param tip   How far the point lies. (in)
 * @param own   The crystal's number, for roofs of unequal planes. (in)
 *
 * @return
 *   The normal outward, and the plane's distance.
 **/
vec4 planeOf( int k, float roll, float w, float tip, float own )
{
    bool  roofed = k > 5;
    float a = roll + 1.04719755 * float( roofed ? k - 6 : k ), c = cos( a ), s = sin( a );
    if ( !roofed )
        return vec4( c, s, 0.0, w );
    return vec4( Roof.x * c, Roof.x * s, Roof.y, Roof.y * tip - 0.34 * w * fract( own * 7.3 + 0.37 * float( k ) ) );
}

/**  The light that comes to a crystal from one side: a tall window, a coloured one from below, a dim room between
 * them.
 *
 * @param d    The direction on the screen, z toward the viewer. (in)
 * @param low  The colour of the lower light. (in)
 *
 * @return
 *   The light.
 **/
vec3 skyOf( vec3 d, vec3 low )
{
    vec2  q = rot2( 0.42 ) * d.xy;
    float a = smoothstep( 0.34, 0.16, abs( q.x + 0.46 ) ) * smoothstep( 0.80, 0.55, abs( q.y - 0.12 ) ),
          b = smoothstep( 0.22, 0.08, abs( q.x - 0.52 ) ) * smoothstep( 0.55, 0.30, abs( q.y + 0.22 ) ),
          c = smoothstep( 0.16, 0.05, abs( q.x - 0.06 ) ) * smoothstep( 0.7, 0.4, abs( q.y ) );
    vec3  room = imgLod( 0.5 + 0.4 * d.xy, 6.5 ); // very soft: the photo's world moves, and a patch of it would step in
                                                  // every crystal at once
    room = mix( vec3( luma( room ) ), room, 0.6 );
    return vec3( 1.0, 0.98, 0.94 ) * ( 2.1 * a + 0.35 * c ) + mix( low, vec3( 1.0 ), 0.45 ) * 1.1 * b
           + ( 0.28 * room + 0.11 ) * ( 0.6 + 0.6 * d.y ) + 0.05;
}

/**  A palette's colour made fit for a large area: a pale one grows deeper and fuller, the others stay as they are.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour for an area.
 **/
vec3 fullOf( vec3 c )
{
    return c
           * mix( vec3( 1.0 ), 0.80 * c / max( max( c.r, max( c.g, c.b ) ), 0.01 ),
                  smoothstep( 0.42, 0.76, luma( c ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float px = 1.0 / resolution.y, T = 0.070 * sceneTime + 0.085 * audioAdvance, swell = clamp( audioSwell, 0.0, 1.0 ),
          bass = clamp( audioBassSlow, 0.0, 1.0 );
    float g = 0.058 + 0.009 * floor( 3.99 * ( 1.0 - manyP ) ), born = T / g + 60.0 + 200.0 * startSeed.z;
    vec2  eye = vec2( 0.34 * cos( 0.039 * sceneTime + Tau * startSeed.x ),
                      0.16 * sin( 0.052 * sceneTime + Tau * startSeed.y ) ),
          p = screenP() - eye;
    float r = max( length( p ), 1e-4 ), th = atan( p.y, p.x ) - 0.035 * sceneTime;
    vec3  T0 = palOf( 0.0 ), T1 = fullOf( palOf( 1.0 ) ), T2 = fullOf( palOf( 2.0 ) ), T3 = fullOf( palOf( 3.0 ) ),
          T4 = palOf( 4.0 );
    // from the youngest that can reach this place to the older ones below it
    float first = floor( born - ( log( r ) - 0.29 ) / g ) + 3.0, soft = 1.0, line = 1.0, R = 1.0, w = 0.2, who = 0.0,
          num = 0.0, roll = 0.0, cf = 1.0, sf = 0.0, tip = 1.0, up1 = 0.0, up2 = 0.0, down = 0.0;
    vec2  u = vec2( 1.0, 0.0 ), at = vec2( 0.0 );
    vec3  n1 = vec3( 0.0, 1.0, 0.0 ), n2 = n1;
    bool  hit = false;
    for ( int k = 0; k < 34; ++k )
    {
        num = first - float( k );
        who = hash11( num + 0.31 );
        // each pushes out and draws back a little, and once in its life, at a size of its own, it shoots up
        float age = born - num,
              shoot = smoothstep( 0.0, 1.0, ( age - log( mix( 0.10, 0.55, fract( who * 91.3 ) ) ) / g ) / 4.5 );
        R = exp( g * age ) * mix( 0.80, 1.25, fract( who * 13.7 ) )
            * ( 1.0 + 0.06 * sin( 0.60 * sceneTime + Tau * fract( who * 53.0 ) ) ) * mix( 0.54, 1.0, shoot );
        float a = Tau * fract( num * 0.38196601 ), d = th - a;
        vec2  q = r / R * vec2( cos( d ), sin( d ) );
        w = mix( 0.110, 0.215, fract( who * 29.3 ) * fract( who * 29.3 ) ) * mix( 1.18, 0.82, slimP )
            * mix( 0.9, 1.2, ( g - 0.058 ) / 0.027 ) * mix( 1.0, 0.64, smoothstep( 0.45, 1.70, R ) );
        if ( abs( q.y ) < 1.16 * w && q.x < 1.01 && q.x > 0.05 )
        {
            float lean = mix( 0.42, 0.80, fract( who * 47.1 ) ); // how far it stands up toward the viewer
            cf = cos( lean );
            sf = sin( lean );
            tip = 1.0 / cf;
            roll = Tau * fract( who * 71.9 )
                   + ( 0.12 + 0.13 * fract( who * 5.0 ) ) * sceneTime * ( fract( who * 3.0 ) < 0.5 ? -1.0 : 1.0 );
            vec3 O = vec3( q.y, -sf * q.x, cf * q.x ), V = vec3( 0.0, cf, sf );
            up1 = 1e3;
            up2 = 1e3;
            down = -1e3;
            for ( int j = 0; j < 12; ++j )
            {
                vec4  P = planeOf( j, roll, w, tip, who );
                float den = dot( P.xyz, V ),
                      s = ( P.w - dot( P.xyz, O ) ) / ( den > 0.0 ? max( den, 1e-4 ) : min( den, -1e-4 ) ); // the sign
                                                                                                            // must
                                                                                                            // stay,
                                                                                                            // else the
                                                                                                            // whole
                                                                                                            // crystal
                                                                                                            // is missed
                                                                                                            // for a
                                                                                                            // frame
                if ( den > 0.0 )
                {
                    if ( s < up1 )
                    {
                        up2 = up1;
                        n2 = n1;
                        up1 = s;
                        n1 = P.xyz;
                    }
                    else if ( s < up2 )
                    {
                        up2 = s;
                        n2 = P.xyz;
                    }
                }
                else
                    down = max( down, s );
            }
            if ( up1 > down )
            {
                hit = true;
                at = q;
                u = vec2( cos( a + 0.035 * sceneTime ), sin( a + 0.035 * sceneTime ) );
                break;
            }
        }
        // it lies above this place's crystal: its shadow falls down to the lower right
        float ca = cos( a + 0.035 * sceneTime ), sa = sin( a + 0.035 * sceneTime );
        float keen = min( 1.0, 0.42 / R ); // a shadow's edge is never broader than on a middling crystal
        vec2  far = p + vec2( -0.075, 0.100 ) * min( R, 0.80 ) * 0.75,
              f = vec2( dot( far, vec2( ca, sa ) ), dot( far, vec2( -sa, ca ) ) ) / R;
        float over = f.x > 0.0 ? max( abs( f.y ) - w, ( f.x - 1.0 ) * 0.62 + abs( f.y ) * 0.78 ) : 1.0;
        soft = min( soft, mix( 0.38, 1.0, smoothstep( -0.07 * keen, 0.07 * keen, over ) ) );
        float here = q.x > 0.0 ? max( abs( q.y ) - w, ( q.x - 1.0 ) * 0.62 + abs( q.y ) * 0.78 ) : 1.0;
        line = min( line, mix( 0.52, 1.0, smoothstep( 0.0, 0.09 * keen, here ) ) );
    }
    vec3 col = mix( T0, T1, 0.5 ) * 0.6 * soft;
    if ( hit )
    {
        // the picture's axes seen from the crystal
        vec3  B = vec3( -u.y, u.x, 0.0 ), C = vec3( -sf * u, cf ), A = vec3( cf * u, sf ),
              O = vec3( at.y, -sf * at.x, cf * at.x ), V = vec3( 0.0, cf, sf );
        float arm = mod( num, 8.0 ), thick = up1 - down;
        // eight arms: the main colour in every second one, between them by turns the second and the accent
        vec3  own = arm < 0.5 ? T1 : arm < 1.5 ? mix( T2, T4, 0.10 )
                                 : arm < 2.5   ? mix( T1, T0, 0.25 )
                                 : arm < 3.5   ? T3
                                 : arm < 4.5   ? T1
                                 : arm < 5.5   ? T3
                                 : arm < 6.5   ? T1
                                               : T2;
        float q1 = px / R, big = smoothstep( 10.0, 30.0, 1.0 / q1 * w ), edge;
        vec3  H = O + V * up1;
        // how wide the bevel is on the screen: narrow on a steep plane, but never less than a line that holds together
        float face = dot( n1, V );
        vec2  g1 = vec2( n1.x, cf * n1.z - sf * n1.y ) / max( face, 1e-3 );
        edge = 1e3;
        for ( int j = 0; j < 12; ++j )
        {
            vec4 P = planeOf( j, roll, w, tip, who );
            if ( dot( P.xyz, n1 ) > 0.999 )
                continue;
            float den = dot( P.xyz, V );
            den = den > 0.0 ? max( den, 1e-3 ) : min( den, -1e-3 );
            float far = abs( ( P.w - dot( P.xyz, O ) ) / den - up1 )
                        / max( length( g1 - vec2( P.x, cf * P.z - sf * P.y ) / den ), 0.02 );
            if ( far < edge )
            {
                edge = far;
                n2 = P.xyz;
            }
        }
        // a large plane has a broad cut frame round its table; a small one stays whole
        float flat1 = w * mix( 0.30, 1.0, smoothstep( 0.05, 0.75, face ) ), x = edge / flat1,
              ax = 1.2 * q1 / flat1 + 0.012, cut = smoothstep( 0.045, 0.130, w * R );
        float fine1 = 0.020 * flat1 + 0.8 * q1,
              bevel = mix( smoothstep( 0.050 * flat1 + 1.6 * q1, 0.0, edge ),
                           smoothstep( fine1 + 0.8 * q1, fine1 - 0.8 * q1, edge ), 0.70 * cut ),
              tilt = 0.36 * smoothstep( 0.23 + ax, 0.23 - ax, x );
        vec3  n = normalize( mix( n1, n2, tilt * cut ) );
        n = normalize( mix( n, n1 + n2, 0.75 * bevel ) );
        vec3 ns = n.x * B + n.y * C + n.z * A, nr = ns;
        // in through the first plane, broken, and on from wall to wall
        vec3  d = refract( -V, n1, 0.66 ), seen = vec3( 0.0 ), at3 = H;
        float path = 0.0, left = 1.0, dye = 0.20 * ( 1.05 - 0.16 * swell ) / w;
        vec3  ink_of = log( max( own, 0.03 ) );
        for ( int b = 0; b < 3; ++b )
        {
            float t1 = 1e3;
            vec3  m1 = n1;
            for ( int j = 0; j < 12; ++j )
            {
                vec4  P = planeOf( j, roll, w, tip, who );
                float den = dot( P.xyz, d );
                if ( den < 1e-3 )
                    continue;
                float s = ( P.w - dot( P.xyz, at3 ) ) / den;
                if ( s > 1e-4 && s < t1 )
                {
                    t1 = s;
                    m1 = P.xyz;
                }
            }
            t1 = min( t1, 6.0 * w );
            path += t1;
            at3 += d * t1;
            // the steeper it meets the wall the less gets out, down to nothing at the critical angle; so no facet
            // switches
            float cd = dot( d, m1 ), out2 = 1.0 - 2.25 * ( 1.0 - cd * cd ),
                  through = 0.88 * smoothstep( 0.0, 0.40, out2 );
            vec3  o = d * 1.5 + m1 * ( sqrt( max( out2, 0.0 ) ) - 1.5 * cd ),
                  v = b == 2 ? mix( d, o, smoothstep( 0.0, 0.40, out2 ) ) : o,
                  here = ( at3 - vec3( 0.0, 0.0, 0.8 * tip ) ) / w;
            v = v.x * B + v.y * C + v.z * A;
            here = here.x * B + here.y * C + here.z * 0.35 * A;
            // every share of the light is coloured by its own way through the stone, so a share that fades takes its
            // colour along
            seen += left * ( b == 2 ? 1.0 : through ) * skyOf( normalize( v + 0.26 * here ), T2 )
                    * exp( ink_of * clamp( dye * path, 0.36, 1.2 ) );
            left *= 1.0 - through;
            left *= smoothstep( 0.02, 0.16, left ); // what is given up is dark by then, else a facet jumps
            d = reflect( d, m1 );
            if ( left < 0.004 )
                break;
        }
        // the phantom: the same solid once more, slimmer and shorter, seen along the broken ray; it fades out where it
        // is thin
        vec3  d_in = refract( -V, n1, 0.66 ), n_in = n1;
        float in1 = -1e3, in2 = -1e3, out1 = 1e3;
        for ( int j = 0; j < 12; ++j )
        {
            vec4  P = planeOf( j, roll, w, tip, who );
            float den = dot( P.xyz, d_in ), s = ( P.w - ( j < 6 ? 0.46 : 0.62 ) * w - dot( P.xyz, H ) )
                                                / ( den > 0.0 ? max( den, 1e-4 ) : min( den, -1e-4 ) );
            if ( den > 0.0 )
                out1 = min( out1, s );
            else if ( s > in1 )
            {
                in2 = in1;
                in1 = s;
                n_in = P.xyz;
            }
            else
                in2 = max( in2, s );
        }
        n_in = n_in.x * B + n_in.y * C + n_in.z * A;
        float ghost = smoothstep( 0.02, 0.30, ( out1 - max( in1, 0.0 ) ) / w ),
              ghost_lit = 0.30 + 0.95 * max( dot( n_in, normalize( vec3( -0.45, 0.6, 0.66 ) ) ), 0.0 )
                          + 0.55 * smoothstep( 0.10, 0.0, ( in1 - in2 ) / w );
        vec3  glass = seen * mix( 1.25, 1.08, cut ) + own * ( 0.24 + 0.08 * bass );
        glass = mix( glass, mix( own, T4, 0.12 ) * ghost_lit, 0.50 * ghost * cut );
        // the growth zones: where the broken ray passes the axis, how far under the point's planes is that, and how
        // large was the crystal then
        vec3  mid = H + d_in * clamp( -dot( H.xy, d_in.xy ) / max( dot( d_in.xy, d_in.xy ), 1e-3 ), 0.0, 2.2 * w );
        float under = -1e3;
        for ( int j = 6; j < 12; ++j )
        {
            vec4 P = planeOf( j, roll, w, tip, who );
            under = max( under, 1.0 + ( dot( P.xyz, mid ) - P.w ) / ( Roof.y * tip ) );
        }
        const float Zone = 0.190;
        under = max( under, 0.06 );
        float zone = log( under * R ) / Zone;
        zone += 0.36 * sin( 2.4 * zone + 40.0 * who ); // broad and narrow bands, always in one order
        float zn = floor( zone ), zf = zone - zn, zw = 2.8 * q1 / ( under * Zone ),
              zsee = cut * smoothstep( 0.35, 0.12, zw );
        // two neighbouring bands never have one tone
        float tone = 0.5 * hash11( zn + 91.0 * who ) + 0.5 * mod( zn, 2.0 ),
              before = 0.5 * hash11( zn - 1.0 + 91.0 * who ) + 0.5 * mod( zn + 1.0, 2.0 );
        // a veil: deepest where it begins, and it clears toward the point; the edge between two is keen
        tone = mix( 0.55 * before + 0.45, 0.55 * tone + 0.45 * zf, smoothstep( 0.0, 1.2 * zw, zf ) );
        glass *= mix( 1.0, 0.56 + 0.84 * tone, 0.90 * zsee );
        glass = mix( glass,
                     mix( own, T4, 0.35 )
                         * ( 0.55 + 0.75 * max( dot( n_in, normalize( vec3( -0.45, 0.6, 0.66 ) ) ), 0.0 ) ),
                     0.24 * zsee * smoothstep( 0.020 + 1.3 * zw, 0.020, 1.0 - zf ) );
        // toward its foot the stone is milky
        float milk = smoothstep( 0.55, 0.20, H.z / tip ) * mix( 0.75, 0.28, cut );
        vec3  stone = matGloss( matGrain( mix( own, T4, 0.12 ), 0.5 + 0.8 * H.xz + who, 5.0, 0.06 ), ns, 0.35 );
        glass = mix( glass, stone, milk );
        float fr = 0.07 + 0.68 * pow( 1.0 - clamp( ns.z, 0.0, 1.0 ), 5.0 );
        // the room is near, so its window wanders over a plane instead of filling it at once; a plane seen from its
        // edge keeps still
        vec3  off = vec3( H.xy, H.z - 0.8 * tip ) / w;
        float flat_on = smoothstep( 0.02, 0.22, dot( n1, V ) );
        fr *= flat_on;
        glass = glass * ( 1.0 - fr ) * mix( 0.55, 1.0, flat_on )
                + matRoom( normalize( nr + 0.24 * ( off.x * B + off.y * C + 0.4 * off.z * A ) ), 0.42 ) * fr * 1.8;
        glass *= mix( 1.0, 0.46 + 0.96 * max( dot( ns, normalize( vec3( -0.45, 0.6, 0.66 ) ) ), 0.0 ),
                      0.90 * cut ); // every plane and every side of its frame takes the lamp in its own way, so a large
                                    // crystal reads as a solid
        glass += mix( T4, own, 0.35 ) * bevel
                 * ( 0.06 + 0.70 * pow( max( dot( ns, vec3( -0.45, 0.6, 0.66 ) ), 0.0 ), 3.0 ) );
        glass *= mix( 0.35, 1.0, smoothstep( 0.0, 0.22, thick / w ) )
                 * mix( 0.55, 1.0, smoothstep( 0.10, 0.60, at.x ) );
        // the oldest lie deepest: they sink into the dark behind the others
        col = mix( own * 0.45, glass, big ) * soft * line * mix( 1.0, 0.70, smoothstep( 0.90, 2.20, R ) );
    }
    col = mix( col, mix( T4, T2, 0.3 ) * 1.1, 0.7 * exp( -r * r / 0.0005 ) )
          + mix( T4, T2, 0.4 ) * 0.30 * exp( -r / 0.040 );
    col = max( mix( vec3( luma( col ) ), col, 1.20 ), 0.0 );
    matFinish( 1.35 * col );
}
