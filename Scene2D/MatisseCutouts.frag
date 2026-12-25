#version 330 core
/*****************************************************************************\
 *                              MatisseCutouts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MATISSE CUTOUTS: paper cut-outs in the late Matisse manner -- bold, freely cut shapes (seaweed fronds, leaves,
 *  stars, blobs) in flat gouache colours float over large coloured panels, each shape turning and drifting slowly
 *  like something swimming, casting a faint shadow on the paper beneath; the panel colours and some shapes take
 *  their tones from the photograph, the gouache has a dry-brushed grain.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the shapes drift and turn (integrated, jump-free)
 *    audioSpread     -> the shapes grow
 *    audioMode       -> the gouache warms (major) or cools (minor)
 *    audioKick       -> the colours brighten (light)
 *    audioRoughness  -> the cut edges get more ragged
 *    audioSwell      -> the shadows deepen (slow)
 *
 *  Knobs: shapeP (shape density), lobeP (lobes per shape), photoP (photo colours), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float shapeP; ///< Shape knob: shape density, 0..1.
uniform float lobeP;  ///< Lobe knob: lobes per shape, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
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

/**  Matisse's gouache colours; the mode only warms or cools them.
 *
 * @param k     Index (wraps). (in)
 * @param mode  Warm .. cool shift. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 matPal( float k, float mode )
{
    vec3 c[6];
    c[0] = vec3( 0.1, 0.25, 0.65 );
    c[1] = vec3( 0.95, 0.45, 0.15 );
    c[2] = vec3( 0.95, 0.35, 0.5 );
    c[3] = vec3( 0.98, 0.8, 0.2 );
    c[4] = vec3( 0.15, 0.55, 0.4 );
    c[5] = vec3( 0.95, 0.92, 0.85 );
    int  i = int( mod( k, 6.0 ) );
    vec3 r = c[0];
    for ( int n = 1; n < 6; ++n )
        if ( n == i )
            r = c[n];
    return r * mix( vec3( 0.9, 0.95, 1.1 ), vec3( 1.1, 1.0, 0.9 ), mode );
}

/**  Signed distance-ish of a lobed shape in its own frame.
 *
 * @param l      The point in the shape's frame. (in)
 * @param R      Radius. (in)
 * @param lobes  Number of lobes. (in)
 * @param seed   Seed of the shape. (in)
 * @param rough  Roughness of the edge. (in)
 *
 * @return
 *   The distance (negative inside).
 **/
float cutout( vec2 l, float R, float lobes, float seed, float rough )
{
    float a = atan( l.y, l.x );
    vec2  u = vec2( cos( a ), sin( a ) );
    float rr = R * ( 0.65 + 0.35 * cos( lobes * a + seed * 6.28 ) );
    rr *= 0.9 + 0.1 * valueNoise2( u * 3.0 + seed * 11.0 ) + 0.06 * rough * valueNoise2( u * 14.0 + seed * 5.0 );
    return length( l ) - rr;
}

/**  A shape's paper: one of the six colours, but never the one of the panel its centre lies on.
 *
 * @param u     The centre's place on the panels' grid. (in)
 * @param ks    The shape's choice among the five colours left, 0..4. (in)
 * @param mode  Minor 0 .. major 1. (in)
 *
 * @return
 *   The colour.
 *
 * Near a panel's border the choices on both sides fade into each other: the shape changed its colour at one stroke when
 * its centre crossed.
 **/
vec3 paperOn( vec2 u, float ks, float mode )
{
    vec2 at = floor( u - 0.5 ), f = smoothstep( 0.38, 0.62, fract( u - 0.5 ) );
    vec3 sum = vec3( 0.0 );
    for ( int j = 0; j <= 1; ++j )
        for ( int i = 0; i <= 1; ++i )
        {
            float kp = floor( hash21( at + vec2( i, j ) ) * 6.0 );
            float w = ( i == 0 ? 1.0 - f.x : f.x ) * ( j == 0 ? 1.0 - f.y : f.y );
            sum += w * matPal( ks >= kp ? ks + 1.0 : ks, mode );
        }
    return sum;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    // Panels: large soft-edged colour fields.
    vec2 pg = p * 1.2 + vec2( 0.01 * sceneTime, 0.0 );
    vec2 pid = floor( pg );
    vec3 panel = matPal( floor( hash21( pid ) * 6.0 ), mode ) * 0.9;
    panel = mix( panel, glowColour( imgLod( pid * 0.1 + 0.5, 4.0 ), pid, hueP * 0.159 ) * 0.8,
                 0.2 * clamp( photoP, 0.0, 1.0 ) );
    vec3 col = panel;
    // Shapes on a jittered grid (3x3 search, they may reach into neighbours).
    float S = 1.6 + 1.4 * clamp( shapeP, 0.0, 1.0 );
    vec2  g = p * S;
    vec2  gi = floor( g );
    float grow = 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    float pxg = fwidth( g.x ) * 1.2; // derivatives before any branch
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            if ( h > 0.8 )
                continue;
            vec2  c = id + 0.5 + 0.3 * vec2( sin( T * ( 0.6 + h ) + h * 6.28 ), cos( T * ( 0.5 + h ) + h * 9.0 ) );
            float rot = T * ( h - 0.5 ) * 2.0 + h * 6.28;
            vec2  l = rot2( rot ) * ( g - c );
            float lobes = floor( 3.0 + 5.0 * clamp( lobeP, 0.0, 1.0 ) * hash21( id + 3.0 ) );
            float R = ( 0.3 + 0.2 * hash21( id + 4.0 ) ) * grow;
            float d = cutout( l, R, lobes, h, rough );
            // Shadow, offset down-right.
            float ds = cutout( rot2( rot ) * ( g - c - vec2( 0.04, -0.05 ) ), R, lobes, h, rough );
            col *= 1.0 - ( 0.15 + 0.25 * swell ) * smoothstep( 0.05, -0.02, ds );
            float px = pxg;
            float inside = smoothstep( px, -px, d );
            float ks = floor( hash21( id + 7.0 ) * 5.0 );
            vec3  sc = paperOn( ( c / S ) * 1.2 + vec2( 0.01 * sceneTime, 0.0 ), ks, mode );
            sc = mix( sc, glowColour( imgLod( hash22( id + 2.0 ), 4.0 ), id, hueP * 0.159 ),
                      0.3 * clamp( photoP, 0.0, 1.0 ) );
            col = mix( col, sc, inside );
        }
    // Gouache grain.
    col *= 0.93 + 0.07 * valueNoise2( p * vec2( 220.0, 90.0 ) );
    finish( col * ( 1.0 + 0.25 * kick ) );
}
