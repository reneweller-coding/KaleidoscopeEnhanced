#version 330 core
/*****************************************************************************\
 *                              SpaceFillingBearing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPACE FILLING BEARING: a ball bearing without a gap -- round discs of every size fill the plane, each touching
 *  its neighbours, and all of them roll on each other without slipping, for ever.
 *
 *  That needs a packing in which every closed chain of touching discs has an even number of links, so that
 *  neighbours can always turn opposite ways: here the packing that grows out of the eight corners of a cube by
 *  mirroring in its six faces.  The eye sinks into it along a spiral that leads the packing into itself, so the way
 *  in never ends; every disc turns by its curvature on the screen, which is exactly the rolling that belongs to the
 *  sinking.  Each disc carries a piece of the photo's world, its neighbours the same world in turned colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance          -> the way in, and with it every disc's rolling (integrated)
 *    audioSpectrumSlow     -> the hubs: the large discs' open with the bass, the small ones' with the highs
 *    audioSwell            -> how deep the discs are dished
 *
 *  Knobs: rollP (how fast the rims run), spokeP (how many spokes), rimP (the rims' width), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).

uniform float rollP;  ///< Roll knob: how fast the rims run, 0..1.
uniform float spokeP; ///< Spoke knob: how many spokes, 0..1.
uniform float rimP;   ///< Rim knob: the rims' width, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

uniform vec3 startSeed;            ///< Three random numbers of this appearance.
const float  SelfLog = 5.1067475;  ///< The packing repeats itself at e^this times the size ...
const float  SelfTurn = 2.1763524; ///< ... turned by this angle.
/// From the plane (as points of the light cone) into the cube's own space.
const mat4  Frame = mat4( 0.8880738, 0.3250576, 0.9751728, 0.9194017, 0.0, -0.9610283, 0.2797782, -0.0430252,
                          1.3448400, -0.0478021, -0.3106893, 0.9525793, 1.2638314, 0.1775466, 0.3546344, 1.6596861 );
const float Root2 = 1.4142136; ///< The square root of two.

/**  Mirrors a vector in one of the cube's faces.
 *
 * @param v  The vector: a point of the light cone or a disc. (in)
 * @param k  The face: twice the axis, plus one for its negative side. (in)
 *
 * @return
 *   The mirrored vector.
 **/
vec4 faceMirror( vec4 v, int k )
{
    vec4 c = vec4( 0.0, 0.0, 0.0, 1.0 );
    c[k / 2] = ( k & 1 ) == 0 ? Root2 : -Root2;
    return v - 2.0 * ( dot( v.xyz, c.xyz ) - v.w * c.w ) * c;
}

/**  A piece of the photo's world on a disc: on a large one finer copies take over, by whole octaves.
 *
 * @param own   Where the piece lies in the photo. (in)
 * @param q     The place in the piece. (in)
 * @param unit  A pixel in the measure of q. (in)
 * @param soft  How much softer than that it is read, in mip levels. (in)
 *
 * @return
 *   The colour.
 **/
vec3 sharpOf( vec2 own, vec2 q, float unit, float soft )
{
    float oct = max( 0.4 - log2( max( unit * resolution.y / 720.0 * 1024.0, 1e-5 ) ), 0.0 ), k = floor( oct ),
          f = smoothstep( 0.0, 1.0, oct - k );
    float lod = clamp( log2( max( unit * 1024.0, 1e-5 ) ) + k + soft, 0.8, 7.5 );
    vec3  c = richOf( own + exp2( k ) * q, lod );
    return f > 0.0 ? mix( c, richOf( own + 2.0 * exp2( k ) * q, lod + 1.0 ), f ) : c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() + vec2( 0.13, -0.08 ); // the spiral's eye lies beside the middle
    float way = 0.05 * sceneTime + 0.14 * audioAdvance + SelfLog * startSeed.x;
    float turn = 0.035 * sceneTime + 0.05 * audioPhase;
    float lap = floor( way / SelfLog );
    float zoom = 12.85 * exp( lap * SelfLog - way );
    float at = SelfTurn * lap - turn;
    vec2  z = rot2( -at ) * p * zoom;
    vec4  x = Frame * vec4( 2.0 * z, dot( z, z ) - 1.0, dot( z, z ) + 1.0 );
    int   path[16];
    int   steps = 0;
    bool  found = false;
    for ( int i = 0; i < 15; ++i )
    {
        vec3 a = abs( x.xyz );
        if ( a.x + a.y + a.z > Root2 * x.w )
        {
            found = true;
            break;
        } // in one of the corners' discs
        int axis = a.x > a.y ? ( a.x > a.z ? 0 : 2 ) : ( a.y > a.z ? 1 : 2 );
        if ( a[axis] * Root2 <= x.w )
            break; // in the gap between them
        int k = 2 * axis + ( x[axis] < 0.0 ? 1 : 0 );
        x = faceMirror( x, k );
        path[steps] = k;
        ++steps;
    }
    float fh = famHue();
    vec3  col = famCol( fh, 0.2 ) * 0.05;
    if ( found )
    {
        vec3 corner = vec3( x.x < 0.0 ? -1.0 : 1.0, x.y < 0.0 ? -1.0 : 1.0, x.z < 0.0 ? -1.0 : 1.0 );
        vec4 v = vec4( corner, Root2 );
        for ( int i = steps - 1; i >= 0; --i )
            v = faceMirror( v, path[i] );
        // back into the plane: the inverse of a Lorentz frame is its transpose with the signs of time turned round
        vec4  u = vec4( dot( v.xyz, Frame[0].xyz ) - v.w * Frame[0].w, dot( v.xyz, Frame[1].xyz ) - v.w * Frame[1].w,
                        dot( v.xyz, Frame[2].xyz ) - v.w * Frame[2].w, v.w * Frame[3].w - dot( v.xyz, Frame[3].xyz ) );
        float bend = u.w - u.z; // the disc's curvature
        vec2  q = rot2( at ) * ( z - u.xy / bend ) * abs( bend );
        float size = zoom > 0.0 ? 1.0 / ( abs( bend ) * zoom ) : 1.0; // its radius on the screen
        float odd = corner.x * corner.y * corner.z;
        float id = dot( corner, vec3( 1.0, 2.0, 4.0 ) ) * 0.5 + 3.5;
        vec2  s = rot2( odd * ( 0.6 + 0.6 * clamp( rollP, 0.0, 1.0 ) ) * bend * zoom - turn ) * q;
        float r = length( q ), px = 1.5 / ( resolution.y * size );
        float band = clamp( log2( 0.42 / size ) / 4.5, 0.0, 1.0 ); // large: bass, small: highs
        float loud = clamp( audioSpectrumSlow[int( 1.0 + 24.0 * band )], 0.0, 1.0 );
        float hub = 0.2 + 0.42 * loud;
        float rim = 1.0 - 0.05 - 0.07 * clamp( rimP, 0.0, 1.0 );
        float slow = smoothstep( 0.022, 0.085, size ); // a small one spins too fast for detail
        float pix = 1.0 / ( resolution.y * size ), soft = 0.8 + 4.0 * ( 1.0 - slow );
        vec2  own = vec2( hash11( id + 0.3 ), hash11( id + 7.9 ) );
        vec3  plate = sharpOf( own, 0.31 * s, 0.31 * pix, soft );
        vec3  core = sharpOf( own.yx, 0.45 * rot2( 1.3 ) * s, 0.45 * pix, soft );
        if ( odd < 0.0 )
        {
            plate = plate.brg;
            core = core.gbr;
        }
        // the spokes, softly raised, so that the eye sees the wheel turn
        float n = 3.0 + floor( 4.99 * fract( clamp( spokeP, 0.0, 1.0 ) * 0.99 + 0.31 * id ) );
        float ang = atan( s.y, s.x );
        float wave = cos( n * ang ) * smoothstep( 0.0, 0.25, r ) * slow;
        vec2  lamp = vec2( -0.6, 0.8 );
        float dish = dot( q, lamp ) * ( 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) );
        vec3  c = plate * ( 0.95 + 0.42 * wave - dish );
        float in_hub = smoothstep( hub + px, hub - px, r );
        c = mix( c, core * ( 1.15 + 1.4 * dish * r / hub ), in_hub );
        c *= 1.0 - 0.75 * exp( -abs( r - hub ) / ( 0.02 + px ) );
        float in_rim = smoothstep( rim - px, rim + px, r );
        vec3  metal = mix( famLight( fh, odd > 0.0 ? 0.1 : 0.9, 0.35 ), plate, 0.35 );
        c = mix( c, metal * ( 0.55 + 0.75 * smoothstep( -0.9, 0.9, dot( q, lamp ) / max( r, 1e-3 ) ) ), in_rim );
        c *= 1.0 - 0.6 * exp( -abs( r - rim ) / ( 0.012 + px ) );
        col = mix( col, c, smoothstep( 1.0, 1.0 - 2.0 * px, r ) );
    }
    finish( col );
}
