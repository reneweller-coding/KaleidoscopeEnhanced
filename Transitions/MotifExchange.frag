#version 330 core
/*****************************************************************************\
 *                             MotifExchange.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION MOTIF EXCHANGE: each part of the old picture flies off and becomes a part of the new one.
 *
 *  Both pictures are cut along their own outlines (Source/FrameParts.h) and their parts paired by their light, the
 *  darkest with the darkest, the lightest with the lightest.  A part lifts off, crosses the picture in a bow and on
 *  the way turns into its partner -- its shape, its size and what it shows -- until that one lies in its place.
 *  Where both are away the ground shows, the two scenes dark and out of focus.
 *
 *    interpolation -> the progress of the fade (1 old scene, 0 new scene)
 *    audioSwell -> a slight breath of the brightness in the middle (light only)
 *
 *  Per-activation variety:
 *    bowP    float how far the way bends (0.4..1.6)
 *    spinP   float how far the parts turn on it (0.0..1.6)
 *    speedP  float clock multiplier (0.5..2.0)
 *    hueP    float hue offset in the middle of the fade (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The outgoing scene.
uniform sampler2D tex1;          ///< The incoming scene (cross-faded in by interpolation).
uniform float     interpolation; ///< Progress of the fade: 1 = tex0 (old scene), 0 = tex1 (new scene).

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness swell: the only envelope allowed to shape geometry.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay): light only.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSpread;    ///< Spectral spread (width of the sound), 0..1.
uniform float audioRolloff;   ///< Spectral rolloff (where the sound's energy ends), 0..1.
uniform float audioPhrasePos; ///< Position inside the musical phrase, 0..1 (periodic).
uniform float audioStereo;    ///< Stereo width of the sound, 0 mono .. 1 wide.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float bowP;   ///< How far the way bends (0.4..1.6).
uniform float spinP;  ///< How far the parts turn on it (0.0..1.6).
uniform float speedP; ///< Speed knob: clock multiplier (0.5..2.0).
uniform float hueP;   ///< Hue knob (radians): turns the colours a little in the middle of the fade.

uniform sampler2D texPartsA; ///< The old scene cut into parts (Source/FrameParts.h).
uniform sampler2D texPartsB; ///< The new scene cut into parts.

const float Pi = 3.14159265358979; ///< Pi.

float gKA;  ///< The value of the first knob (1 when it is unset).
float gKB;  ///< The value of the second knob (1 when it is unset).
float gSpd; ///< The value of the speed knob (1 when it is unset).

/**  The outgoing scene at a place.
 *
 * @param p  The place, 0..1. (in)
 *
 * @return
 *   The colour of tex0.
 **/
vec4 tA( vec2 p )
{
    return texture( tex0, p );
}

/**  The incoming scene at a place.
 *
 * @param p  The place, 0..1. (in)
 *
 * @return
 *   The colour of tex1.
 **/
vec4 tB( vec2 p )
{
    return texture( tex1, p );
}

/**  A place folded back into the frame by mirroring, so that a warp never reads outside.
 *
 * @param p  The place. (in)
 *
 * @return
 *   The place inside 0..1.
 **/
vec2 uvMirror( vec2 p )
{
    return 1.0 - abs( fract( p * 0.5 ) * 2.0 - 1.0 );
}

/**  The outgoing scene at a place that may lie outside the frame (mirrored back).
 *
 * @param p  The place. (in)
 *
 * @return
 *   The colour of tex0.
 **/
vec4 tAm( vec2 p )
{
    return texture( tex0, uvMirror( p ) );
}

/**  The incoming scene at a place that may lie outside the frame (mirrored back).
 *
 * @param p  The place. (in)
 *
 * @return
 *   The colour of tex1.
 **/
vec4 tBm( vec2 p )
{
    return texture( tex1, uvMirror( p ) );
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

/**  Luminance of a colour (Rec. 709 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float trLuma( vec3 c )
{
    return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
}

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The number.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 443.34, 755.21 ) );
    p += dot( p, p + 54.32 );
    return fract( p.x * p.y );
}

/**  Two pseudo-random numbers 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The numbers.
 **/
vec2 hash22( vec2 p )
{
    return vec2( hash21( p ), hash21( p + vec2( 17.17, 31.31 ) ) );
}

/**  Smooth value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p );
    vec2 f = fract( p );
    vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), u.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}

/**  Fractal noise of four octaves.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, about 0..1.
 **/
float fbm2( vec2 p )
{
    float s = 0.0;
    float a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        s += a * valueNoise2( p );
        p = p * 2.03 + vec2( 11.7, 5.3 );
        a *= 0.5;
    }
    return s / 0.9375;
}

/**  A soft threshold wipe: a pixel with the order value f has switched at progress d, and every pixel has switched at
 * d = 1 and none at d = 0, whatever the order values are.
 *
 * @param f  The pixel's order value, 0..1: pixels with small values switch first. (in)
 * @param d  The progress, 0..1. (in)
 * @param s  The softness of the edge, in order units. (in)
 *
 * @return
 *   The weight of the new scene, 0..1.
 **/
float trThresh( float f, float d, float s )
{
    float t = d * ( 1.0 + 2.0 * s ) - s;
    return smoothstep( f - s, f + s, t );
}

/**  The mean brightness of the outgoing scene, estimated from nine fixed points (to centre a brightness order on the
 * picture).
 *
 * @return
 *   The mean luminance, 0..1.
 **/
float trMeanLumaA()
{
    float s = 0.0;
    for ( int j = 0; j < 3; ++j )
        for ( int i = 0; i < 3; ++i )
            s += trLuma( texture( tex0, ( vec2( float( i ), float( j ) ) + 0.5 ) / 3.0 ).rgb );
    return s / 9.0;
}

/**  The envelope of the middle of the transition: 0 at both ends, 1 in the middle.
 *
 * @param d  The progress, 0..1. (in)
 *
 * @return
 *   The envelope.
 **/
float trMid( float d )
{
    return sin( Pi * d );
}

/**  The clock of the transition: seconds, scaled so that the clock alone changes the picture by about 1/255 a frame.
 *
 * @return
 *   The clock.
 **/
float trClock()
{
    return time * 0.1 * gSpd + 0.02 * audioAdvance;
}

/**  A blurred reading of the outgoing scene (nine taps on a disc).
 *
 * @param p  The place. (in)
 * @param r  The radius in pixels. (in)
 *
 * @return
 *   The colour.
 **/
vec4 trBlurA( vec2 p, float r )
{
    vec2 px = r / resolution;
    vec4 s = texture( tex0, p ) * 0.2;
    s += 0.1
         * ( texture( tex0, p + vec2( px.x, 0.0 ) ) + texture( tex0, p - vec2( px.x, 0.0 ) )
             + texture( tex0, p + vec2( 0.0, px.y ) ) + texture( tex0, p - vec2( 0.0, px.y ) ) );
    s += 0.1
         * ( texture( tex0, p + px * 0.7071 ) + texture( tex0, p - px * 0.7071 )
             + texture( tex0, p + px * vec2( 0.7071, -0.7071 ) ) + texture( tex0, p - px * vec2( 0.7071, -0.7071 ) ) );
    return s;
}

/**  A blurred reading of the incoming scene (nine taps on a disc).
 *
 * @param p  The place. (in)
 * @param r  The radius in pixels. (in)
 *
 * @return
 *   The colour.
 **/
vec4 trBlurB( vec2 p, float r )
{
    vec2 px = r / resolution;
    vec4 s = texture( tex1, p ) * 0.2;
    s += 0.1
         * ( texture( tex1, p + vec2( px.x, 0.0 ) ) + texture( tex1, p - vec2( px.x, 0.0 ) )
             + texture( tex1, p + vec2( 0.0, px.y ) ) + texture( tex1, p - vec2( 0.0, px.y ) ) );
    s += 0.1
         * ( texture( tex1, p + px * 0.7071 ) + texture( tex1, p - px * 0.7071 )
             + texture( tex1, p + px * vec2( 0.7071, -0.7071 ) ) + texture( tex1, p - px * vec2( 0.7071, -0.7071 ) ) );
    return s;
}

const float MtReach = 0.25; ///< Distance to the outline that the maps' alpha of 1 stands for, screen heights.
const int   MtTable = 64;   ///< The column of the maps' bottom row where the table of the parts' middles starts.

/** What is true of a whole part: its middle and its size, and how light it is. */
struct MtPart
{
    vec2  mid;   ///< Its middle, 0..1.
    float r;     ///< The distance of its farthest point from the middle, screen heights.
    float light; ///< Its mean lightness, 0..1.
};

/** How a part stands: where it is carried, how it is turned and how large it looks. */
struct MtPose
{
    vec2  off;   ///< The way from its own place, screen heights.
    float turn;  ///< The turn about its middle, radians.
    vec2  size;  ///< Its size along the two axes of the tilt, 1 = its own.
    float tilt;  ///< The direction of the tilt's first axis, radians.
    float lit;   ///< The light on it, 1 = unchanged.
    float solid; ///< How opaque it is, 0..1.
    float high;  ///< How high it floats, 0..1: how far its shadow falls beside it and how soft it is.
};

/**  The screen's width in heights.
 *
 * @return
 *   The aspect ratio.
 **/
float mtAsp()
{
    return resolution.x / resolution.y;
}

/**  A part in its own place, untouched.
 *
 * @return
 *   The resting pose.
 **/
MtPose mtRest()
{
    return MtPose( vec2( 0.0 ), 0.0, vec2( 1.0 ), 0.0, 1.0, 1.0, 0.0 );
}

/**  A texel of a scene's map of parts.
 *
 * @param b  Whether the new scene's map is meant, else the old one's. (in)
 * @param i  The texel. (in)
 *
 * @return
 *   Red and green the middle of the texel's part, blue its number / 255, alpha the distance to the outline.
 **/
vec4 mtTexel( bool b, ivec2 i )
{
    return b ? texelFetch( texPartsB, i, 0 ) : texelFetch( texPartsA, i, 0 );
}

/**  How many parts a scene has.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 *
 * @return
 *   Their number, 2..48.
 **/
int mtCount( bool b )
{
    return int( mtTexel( b, ivec2( MtTable, 0 ) ).b * 255.0 + 0.5 );
}

/**  Reads a part from the table of its map.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 * @param k  The part's number: they are counted from the darkest to the lightest. (in)
 *
 * @return
 *   The part.
 **/
MtPart mtPart( bool b, int k )
{
    vec4 row = mtTexel( b, ivec2( k, 0 ) );
    return MtPart( mtTexel( b, ivec2( MtTable + k, 0 ) ).rg, 1.25 * row.r + 0.01, row.b );
}

/**  The distance of a place to the nearest outline.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 * @param p  The place, 0..1. (in)
 *
 * @return
 *   The distance in screen heights, at most MtReach.
 **/
float mtDist( bool b, vec2 p )
{
    vec2  z = vec2( textureSize( texPartsA, 0 ) );
    vec2  u = clamp( p, 1.5 / z, 1.0 - 0.5 / z );
    float a = b ? textureLod( texPartsB, u, 0.0 ).a : textureLod( texPartsA, u, 0.0 ).a;
    return a * MtReach;
}

/**  How many pixels of the screen one texel of the maps is high: the factor that makes an outline one pixel wide.
 *
 * @return
 *   The factor, at least 1.
 **/
float mtSharp()
{
    return max( 1.0, resolution.y / float( textureSize( texPartsA, 0 ).y ) );
}

/**  The four texels of a map around a place: which parts meet there, and how much of the place each one has.
 *
 * @param b   Whether the new scene is meant, else the old one. (in)
 * @param p   The place, 0..1. (in)
 * @param id  The numbers of the four parts (mostly one and the same). (out)
 * @param w   Their shares, together 1, the border between two parts a pixel or two wide. (out)
 **/
void mtAround( bool b, vec2 p, out ivec4 id, out vec4 w )
{
    ivec2 z = textureSize( texPartsA, 0 );
    vec2  g = clamp( p, vec2( 0.0 ), vec2( 1.0 ) ) * vec2( z ) - 0.5;
    ivec2 i = ivec2( floor( g ) );
    vec2  f = g - vec2( i );
    ivec2 lo = ivec2( 0, 1 ), hi = z - 1; // the bottom row is the table
    vec4  n = vec4( mtTexel( b, clamp( i, lo, hi ) ).b, mtTexel( b, clamp( i + ivec2( 1, 0 ), lo, hi ) ).b,
                    mtTexel( b, clamp( i + ivec2( 0, 1 ), lo, hi ) ).b,
                    mtTexel( b, clamp( i + ivec2( 1, 1 ), lo, hi ) ).b );
    id = ivec4( n * 255.0 + 0.5 );
    w = vec4( ( 1.0 - f.x ) * ( 1.0 - f.y ), f.x * ( 1.0 - f.y ), ( 1.0 - f.x ) * f.y, f.x * f.y );
}

/**  How much of a place a part covers.
 *
 * @param b     Whether the part is one of the new scene, else of the old one. (in)
 * @param k     The part's number. (in)
 * @param p     The place in the scene's own picture, 0..1. (in)
 * @param grow  0 its exact outline .. 1 half a texel more all round: a part that has only just come loose leaves no
 *              seam behind. (in)
 *
 * @return
 *   0 outside, 1 inside, the outline smooth.
 **/
float mtCover( bool b, int k, vec2 p, float grow )
{
    vec2 px = 0.5 / resolution;
    vec2 in_ = smoothstep( -px, px, p ) * smoothstep( -px, px, 1.0 - p );
    if ( in_.x * in_.y <= 0.0 )
        return 0.0;
    ivec4 id;
    vec4  w;
    mtAround( b, p, id, w );
    float m = dot( w, vec4( equal( id, ivec4( k ) ) ) );
    return clamp( ( m - 0.5 ) * mtSharp() + 0.5 + 0.5 * grow, 0.0, 1.0 ) * in_.x * in_.y;
}

/**  The picture of a scene at a place.
 *
 * @param b  Whether the new scene is meant, else the old one. (in)
 * @param p  The place, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec4 mtLook( bool b, vec2 p )
{
    return b ? textureLod( tex1, p, 0.0 ) : textureLod( tex0, p, 0.0 );
}

/**  Where a part's own time stands: the parts start one after another, each takes the same share of the fade.
 *
 * @param d    The progress of the fade, 0..1. (in)
 * @param ord  The part's turn, 0 the first .. 1 the last. (in)
 * @param len  The share of the fade one part takes. (in)
 *
 * @return
 *   0 before its start .. 1 when it is done.
 **/
float mtTime( float d, float ord, float len )
{
    return clamp( ( d - clamp( ord, 0.0, 1.0 ) * ( 1.0 - len ) ) / len, 0.0, 1.0 );
}

/**  A way with a soft start and a soft end.
 *
 * @param t  The time, 0..1. (in)
 *
 * @return
 *   The way, 0..1.
 **/
float mtEase( float t )
{
    return t * t * t * ( t * ( t * 6.0 - 15.0 ) + 10.0 );
}

/**  A number of a part's own.
 *
 * @param k  The part. (in)
 * @param s  Which number. (in)
 *
 * @return
 *   0..1, always the same for the same two.
 **/
float mtHash( int k, float s )
{
    return hash21( vec2( float( k ) * 0.731 + 0.17, s * 1.37 + 0.29 ) );
}

/**  The place in the scene's own picture that a carried part shows at a place of the screen.
 *
 * @param q  The part. (in)
 * @param m  Its pose. (in)
 * @param p  The place on the screen, 0..1. (in)
 *
 * @return
 *   The place in the picture the part was cut from, 0..1.
 **/
vec2 mtSource( MtPart q, MtPose m, vec2 p )
{
    vec2  a = vec2( mtAsp(), 1.0 );
    vec2  s = ( p - q.mid ) * a - m.off;
    float c = cos( m.turn ), n = sin( m.turn );
    s = vec2( c * s.x + n * s.y, c * s.y - n * s.x );
    c = cos( m.tilt );
    n = sin( m.tilt );
    s = vec2( c * s.x + n * s.y, c * s.y - n * s.x ) / max( m.size, vec2( 1e-3 ) );
    s = vec2( c * s.x - n * s.y, c * s.y + n * s.x );
    return q.mid + s / a;
}

/**  Lays a carried part over a picture, its shadow first.
 *
 * @param col  The picture so far. (in,out)
 * @param b    Whether the part is one of the new scene, else of the old one. (in)
 * @param k    The part's number. (in)
 * @param q    The part. (in)
 * @param m    Its pose. (in)
 * @param p    The place on the screen, 0..1. (in)
 **/
void mtLay( inout vec4 col, bool b, int k, MtPart q, MtPose m, vec2 p )
{
    vec2  a = vec2( mtAsp(), 1.0 );
    float big = q.r * max( m.size.x, m.size.y );
    if ( m.solid <= 0.0 || length( ( p - q.mid ) * a - m.off ) > big + 0.08 * m.high + 0.004 )
        return;
    if ( m.high > 0.0 )
    {
        vec2  o = vec2( -0.035, 0.05 ) * m.high; // the light comes from the upper left
        vec2  s = mtSource( q, m, p + o / a );
        float c = mtCover( b, k, s, 0.0 );
        if ( c > 0.0 )
            col.rgb *= 1.0
                       - 0.55 * m.solid * smoothstep( 0.0, 0.25, m.high ) * c
                             * smoothstep( 0.0, 0.012 + 0.05 * m.high, mtDist( b, s ) );
    }
    vec2  s = mtSource( q, m, p );
    float c = mtCover( b, k, s, 1.0 - smoothstep( 0.0, 0.05, m.high ) ) * m.solid;
    if ( c > 0.0 )
        col = mix( col, vec4( mtLook( b, s ).rgb * m.lit, 1.0 ), c );
}

/**  Where the time of one part stands (each transition has its own).
 *
 * @param b  Whether the part is one of the new scene, else of the old one. (in)
 * @param k  The part's number. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   0 before the part starts .. 1 when it is done.
 **/
/// @cond
float mtTimeOf( bool b, int k, float d );
/// @endcond

/**  How much of a place belongs to parts that have not started yet, and how much to parts that are done.
 *
 * @param b  Whether the new scene's parts are meant, else the old one's. (in)
 * @param p  The place, 0..1. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   x: the share that still rests, y: the share that is done; the outlines between them smooth.
 **/
vec2 mtStill( bool b, vec2 p, float d )
{
    ivec4 id;
    vec4  w;
    mtAround( b, p, id, w );
    float t = mtTimeOf( b, id.x, d );
    if ( all( equal( id, ivec4( id.x ) ) ) )
        return vec2( t <= 0.0 ? 1.0 : 0.0, t >= 1.0 ? 1.0 : 0.0 );
    vec4 tt = vec4( t, mtTimeOf( b, id.y, d ), mtTimeOf( b, id.z, d ), mtTimeOf( b, id.w, d ) );
    vec2 s = vec2( dot( w, vec4( lessThanEqual( tt, vec4( 0.0 ) ) ) ),
                   dot( w, vec4( greaterThanEqual( tt, vec4( 1.0 ) ) ) ) );
    return clamp( ( s - 0.5 ) * mtSharp() + 0.5, 0.0, 1.0 );
}

/**  What shows where the parts of both scenes are away: the two scenes out of focus, at half their light.
 *
 * @param p  The place, 0..1. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   The ground.
 **/
vec4 mtGround( vec2 p, float d )
{
    float r = 0.03 * resolution.y;
    return vec4( 0.5 * mix( trBlurA( p, r ).rgb, trBlurB( p, r ).rgb, smoothstep( 0.25, 0.75, d ) ), 1.0 );
}

/**  How many pairs there are: every part of the scene with more parts gets its own.
 *
 * @return
 *   Their number.
 **/
int pairs()
{
    return max( mtCount( false ), mtCount( true ) );
}

/**  Where the time of a pair stands.
 *
 * @param j  The pair. (in)
 * @param n  How many there are. (in)
 * @param d  The progress of the fade, 0..1. (in)
 *
 * @return
 *   0 before it lifts off .. 1 when it has landed.
 **/
float pairTime( int j, int n, float d )
{
    return mtTime( d, 0.75 * float( j ) / float( n - 1 ) + 0.25 * mtHash( j, 1.0 ), 0.55 );
}

float mtTimeOf( bool b, int k, float d )
{
    int   n = pairs(), m = mtCount( b );
    int   j0 = ( k * n + m - 1 ) / m, j1 = ( ( k + 1 ) * n + m - 1 ) / m - 1;
    float lo = 1.0, hi = 0.0;
    for ( int j = j0; j <= j1; ++j )
    {
        float t = pairTime( j, n, d );
        lo = min( lo, t );
        hi = max( hi, t );
    }
    return b ? hi : lo; // an old part stays until its last copy has left, a new one is there with the first
}

/**  The picture at a place and progress.
 *
 * @param p  The place, 0..1. (in)
 * @param d  The progress, 0 (old scene) .. 1 (new scene). (in)
 *
 * @return
 *   The colour.
 **/
vec4 trans( vec2 p, float d )
{
    vec2 a = vec2( mtAsp(), 1.0 );
    vec4 col = mtGround( p, d );
    col = mix( col, tA( p ), mtStill( false, p, d ).x );
    col = mix( col, tB( p ), mtStill( true, p, d ).y );
    int n = pairs(), na = mtCount( false ), nb = mtCount( true );
    for ( int j = 0; j < n; ++j )
    {
        float t = pairTime( j, n, d );
        if ( t <= 0.0 || t >= 1.0 )
            continue;
        int    ka = j * na / n, kb = j * nb / n;
        MtPart qa = mtPart( false, ka ), qb = mtPart( true, kb );
        MtPose m = mtRest();
        float  e = mtEase( t ), mid = sin( Pi * e ), h = mtHash( j, 2.0 ) - 0.5;
        vec2   from = qa.mid * a, to = qb.mid * a, way = to - from;
        vec2   at = mix( from, to, e ) + mid * gKA * h * ( 0.7 * vec2( -way.y, way.x ) + 0.25 * vec2( 1.0, h ) );
        float  ratio = clamp( qb.r / qa.r, 0.35, 2.8 ), s = smoothstep( 0.2, 0.8, e );
        m.turn = 2.2 * gKB * h * mid;
        m.high = mid;
        // the old part first, the new one over it: it fades in while the old one is still whole
        m.off = at - from;
        m.size = vec2( mix( 1.0, ratio, s ) );
        m.solid = 1.0 - smoothstep( 0.55, 0.8, e );
        mtLay( col, false, ka, qa, m, p );
        m.off = at - to;
        m.size = vec2( mix( 1.0 / ratio, 1.0, s ) );
        m.solid = smoothstep( 0.2, 0.55, e );
        mtLay( col, true, kb, qb, m, p );
    }
    return col;
}

/**  The progress, re-timed so that the change is spread evenly over the fade (knots measured by
 * Tools/transition_warp.py; a monotone cubic through them, identity at 0 and 1).
 *
 * @param d  The progress, 0..1. (in)
 *
 * @return
 *   The re-timed progress, 0..1.
 **/
float evenProgress( float d )
{
    const float K[17] = float[17]( 0.0000, 0.1375, 0.2610, 0.3380, 0.4028, 0.4564, 0.5045, 0.5490, 0.5867, 0.6225,
                                   0.6582, 0.6943, 0.7293, 0.7665, 0.8086, 0.8625, 1.0000 );
    float       x = clamp( d, 0.0, 1.0 ) * 16.0;
    int         i = int( min( floor( x ), 15.0 ) );
    float       f = x - float( i );
    float       p0 = K[i];
    float       p1 = K[i + 1];
    float       pm = K[max( i - 1, 0 )];
    float       pn = K[min( i + 2, 16 )];
    float       dl = p1 - p0;
    // Tangents limited to three times the flatter neighbouring slope: the curve never runs backwards.  At both ends
    // no slope (04.12.2026): the first and the last stretch often skip, at five times the mean pace, a part where
    // the transition shows nothing -- and the change set off at that pace in the first frames of the fade and
    // stopped from it in the last (SpinodalDecomposition, WaveFunctionCollapseTiles on the bench).
    float m0 = ( i == 0 ) ? 0.0 : min( 0.5 * ( p1 - pm ), 3.0 * min( dl, p0 - pm ) );
    float m1 = ( i == 15 ) ? 0.0 : min( 0.5 * ( pn - p0 ), 3.0 * min( dl, pn - p1 ) );
    float f2 = f * f;
    float f3 = f2 * f;
    return ( 2.0 * f3 - 3.0 * f2 + 1.0 ) * p0 + ( f3 - 2.0 * f2 + f ) * m0 + ( 3.0 * f2 - 2.0 * f3 ) * p1
           + ( f3 - f2 ) * m1;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    gKA = ( bowP > 0.0 ) ? bowP : 1.0;
    gKB = ( spinP > 0.0 ) ? spinP : 1.0;
    gSpd = ( speedP > 0.0 ) ? speedP : 1.0;
    vec2  p = gl_FragCoord.xy / resolution;
    float d = evenProgress( clamp( 1.0 - interpolation, 0.0, 1.0 ) );
    if ( d <= 0.0 )
    {
        fragColor = tA( p );
        return;
    }
    if ( d >= 1.0 )
    {
        fragColor = tB( p );
        return;
    }
    vec4 col = trans( p, d );
    col.rgb *= 1.0 + 0.05 * audioSwell * trMid( d );
    if ( hueP > 0.001 )
        col.rgb = hueRot( col.rgb, hueP * 0.0 * trMid( d ) );
    fragColor = col;
}
