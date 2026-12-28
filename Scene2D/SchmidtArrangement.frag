#version 330 core
/*****************************************************************************\
 *                              SchmidtArrangement.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCHMIDT ARRANGEMENT: all the circles that the whole numbers of the complex plane (a + bi) make out of the
 *  straight line by the maps z -> (az + b) / (cz + d).
 *
 *  They stand inside each other and touch, and no two of them ever cross.  Every circle is a bowl let into the bowl
 *  around it, with a piece of the photo's world of its own on its floor, the bowls in turn of one colour and of the
 *  other; the eye sinks into them along a way that leads the whole arrangement into itself, so new bowls open for
 *  ever and the outermost slides out of the picture. A pixel finds its circles by a billiard: a ray falls from a
 *  point high above the picture's middle down to the pixel, through the space above the plane, and is mirrored in
 *  the walls of one small cell; each time it passes the floor plane's own wall it enters the next circle, whose
 *  equation the mirrored coordinates hold ready.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the way in (integrated)
 *    audioSwell    -> how small a bowl may be: more of them open when the music swells
 *    audioMidSlow  -> the floors' pictures are wound up into swirls
 *    audioBassSlow -> the width of the rims
 *
 *  Knobs: sizeP (the smallest bowls), rimP (the rims' width), toneP (how strongly the two colours part), hueP.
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
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float rimP;  ///< Rim knob: the rims' width, 0..1.
uniform float toneP; ///< Tone knob: how strongly the two colours part, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
const float  SelfLog = 5.3895694;  ///< The arrangement repeats itself at e^this times the size ...
const float  SelfTurn = 2.1613113; ///< ... turned by this angle.
const float  High = 3.0;           ///< So high above the picture the rays begin (picture heights).
/// The coordinates (1/h, x/h, y/h, (x^2+y^2+h^2)/h) of the numbers' own plane, each a row over those of the screen's
/// plane.
const mat4 Frame = mat4( 0.3628804, -0.7257609, 0.0000000, 0.3628804, 0.4925366, -0.3378542, -0.7623041, -0.1546824,
                         0.7753153, -0.7883265, 0.6472191, 0.0130112, 2.3250250, 0.3643017, 0.6962963, 0.0664019 );

/**  The floor of a bowl, or of the ground between the outermost ones.
 *
 * @param q      The place from the bowl's middle, its radius as the unit. (in)
 * @param size   The bowl's radius on the screen. (in)
 * @param deep   How far inside its edge the place is, on the screen. (in)
 * @param odd    Which of the two colours, 0 or 1. (in)
 * @param id     A number that belongs to this bowl for good. (in)
 * @param near1  How much of the floor's own picture there is (0: the ground's picture). (in)
 * @param p      The place on the screen. (in)
 *
 * @return
 *   The colour.
 **/
vec3 bowlFloor( vec2 q, float size, float deep, float odd, float id, float near1, vec2 p )
{
    float fh = famHue();
    vec2  own = 0.5 + 0.5 * vec2( sin( 5.1 * id + 1.0 ), cos( 7.3 * id ) );
    vec2  lamp = vec2( -0.6, 0.8 );
    float r = length( q );
    float wind = ( odd > 0.5 ? 1.0 : -1.0 )
                 * ( 0.11 * sceneTime + ( 0.5 + 1.6 * clamp( audioMidSlow, 0.0, 1.0 ) ) * ( 1.0 - min( r * r, 1.0 ) ) );
    vec2  s = rot2( wind ) * q;
    // the floor's picture grows with the bowl, and a finer one takes its place before it blurs
    float oct = max( log2( size / 0.3 ), 0.0 ), k = floor( oct ), f = smoothstep( 0.0, 1.0, fract( oct ) );
    float k1 = float( int( k ) + 1 );
    float lod = clamp( 1.6 + log2( 0.3 / min( size, 0.3 ) ), 1.6, 5.0 );
    vec3  photo = richOf( own + 0.36 * exp2( k ) * s, lod );
    if ( oct > 0.0 )
        photo = mix( photo, richOf( own + 0.36 * exp2( k1 ) * s, lod ), f );
    if ( near1 < 1.0 )
        photo = mix( richOf( 0.5 + 0.9 * p + 0.013 * sceneTime, 1.6 ), photo, near1 );
    float l = luma( photo ), tone = 0.35 + 0.45 * clamp( toneP, 0.0, 1.0 );
    vec3  dim = famCol( fh, 0.2 + 0.6 * fract( id * 0.37 ) ),
          lit = famLight( fract( fh + 0.42 ), 0.5 + 0.4 * sin( 3.0 * id ), 0.25 );
    vec3  c = odd > 0.5 ? mix( photo, lit * ( 0.35 + 1.05 * l ), tone ) * 1.05
                        : mix( photo, dim * ( 0.08 + 0.95 * l ), tone ) * 0.8;
    // a bowl: the side toward the lamp lies in its rim's shadow, the far side catches the light
    float slope = dot( q, lamp ) * smoothstep( 0.1, 1.0, r ) * near1;
    c *= 1.0 - 0.45 * slope;
    float reach = 0.02 + 0.07 * min( size, 0.5 );
    float shade = smoothstep( -0.35 * reach, 1.6 * reach, deep - reach * max( dot( q, lamp ) / max( r, 1e-3 ), 0.0 ) );
    c *= mix( 1.0, 0.25 + 0.75 * shade, clamp( near1 * 1.5, 0.0, 1.0 ) );
    float rim = min( 0.09 * size, 0.022 )
                * ( 0.35 + 0.8 * clamp( rimP, 0.0, 1.0 ) + 0.7 * clamp( audioBassSlow, 0.0, 1.0 ) );
    float px = 1.0 / resolution.y;
    vec3  metal = mix( famLight( fract( fh + ( odd > 0.5 ? 0.42 : 0.0 ) ), 0.5, 0.55 ), photo, 0.25 )
                  * ( 0.75 - 0.5 * dot( q, lamp ) / max( r, 0.2 ) );
    c = mix( c, metal, smoothstep( rim + px, rim - px, deep ) * near1 );
    return c * ( 0.25 + 0.75 * smoothstep( -px, 1.5 * px, deep ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() + vec2( 0.17, -0.09 ); // the way in leads beside the middle
    float way = 0.055 * sceneTime + 0.17 * audioAdvance + 5.39 * startSeed.x;
    float lap = floor( way / SelfLog );
    float zoom = exp( lap * SelfLog - way ); // the plane's units a picture height shows
    vec2  w = rot2( SelfTurn * lap - 0.02 * sceneTime ) * p * zoom;
    vec4  from = vec4( 1.0 / ( High * zoom ), 0.0, 0.0, High * zoom ), to = vec4( 1.0, w, dot( w, w ) );
    mat4  g = Frame;
    float odd = 0.0;
    for ( int i = 0; i < 16; ++i )
    { // the starting point into the cell
        vec4 a = from * g;
        if ( a.z < 0.0 )
        {
            g[2] = -g[2];
            odd = 1.0 - odd;
        }
        else if ( a.z > 0.5 * a.x )
        {
            g[3] += g[0] - 2.0 * g[2];
            g[2] = g[0] - g[2];
        }
        else if ( a.y < 0.0 )
            g[1] = -g[1];
        else if ( a.y > 0.5 * a.x )
        {
            g[3] += g[0] - 2.0 * g[1];
            g[1] = g[0] - g[1];
        }
        else if ( a.w < a.x )
        {
            vec4 t = g[0];
            g[0] = g[3];
            g[3] = t;
        }
        else
            break;
    }
    float least = 0.055 * ( 1.35 - 0.6 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.1 - 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float last = High / ( 0.1225 * least * least * zoom );
    vec2  q = p, q0 = p;
    float size = 1.0, deep = 1.0, id = 0.0, near1 = 0.0, odd0 = odd, size0 = 1.0, deep0 = 1.0, id0 = 0.0, near0 = 0.0;
    for ( int i = 0; i < 46; ++i )
    {
        vec4 a = from * g, b = to * g;
        // how far along the ray the five walls are
        float t0 = b.z < 0.0 ? a.z / -b.z : 1e30, best = t0;
        int   k = 0;
        float h = 0.5 * b.x - b.z, t = h < 0.0 ? ( 0.5 * a.x - a.z ) / -h : 1e30;
        if ( t < best )
        {
            best = t;
            k = 1;
        }
        t = b.y < 0.0 ? a.y / -b.y : 1e30;
        if ( t < best )
        {
            best = t;
            k = 2;
        }
        h = 0.5 * b.x - b.y;
        t = h < 0.0 ? ( 0.5 * a.x - a.y ) / -h : 1e30;
        if ( t < best )
        {
            best = t;
            k = 3;
        }
        h = b.w - b.x;
        t = h < 0.0 ? ( a.w - a.x ) / -h : 1e30;
        if ( t < best )
        {
            best = t;
            k = 4;
        }
        if ( best > last )
            break;
        if ( k == 0 )
        {
            vec4  c = g[2]; // the circle's equation: c.x + c.yz * w + c.w * |w|^2 = 0
            float curve = 2.0 * abs( c.w ), rho = 1.0 / max( curve * zoom, 1e-4 );
            vec2  at = curve * w + ( c.w < 0.0 ? -c.yz : c.yz );
            float wide = smoothstep( least, 2.0 * least, rho ); // a small one opens as it grows
            float in1 = wide < 1.0 ? rho * ( wide - length( at ) ) : -b.z / zoom;
            if ( in1 > 0.0 )
            {
                q0 = q;
                size0 = size;
                deep0 = deep;
                id0 = id;
                near0 = near1;
                odd0 = odd;
                q = at / max( wide, 1e-3 );
                size = rho * wide;
                deep = in1;
                id = length( c.yz );
                odd = 1.0 - odd;
                near1 = smoothstep( 0.0, 0.8, a.z );
            }
            g[2] = -g[2];
        }
        else if ( k == 1 )
        {
            g[3] += g[0] - 2.0 * g[2];
            g[2] = g[0] - g[2];
        }
        else if ( k == 2 )
            g[1] = -g[1];
        else if ( k == 3 )
        {
            g[3] += g[0] - 2.0 * g[1];
            g[1] = g[0] - g[1];
        }
        else
        {
            vec4 v = g[0];
            g[0] = g[3];
            g[3] = v;
        }
    }
    float px = 1.0 / resolution.y;
    vec3  col = bowlFloor( q, size, deep, odd, id, near1, p );
    if ( deep < px )
        col = mix( bowlFloor( q0, size0, deep0, odd0, id0, near0, p ) * 0.5, col, smoothstep( 0.0, px, deep ) );
    finish( col );
}
