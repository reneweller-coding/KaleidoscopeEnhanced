#version 330 core
/*****************************************************************************\
 *                              BallLatticeSlice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BALL LATTICE SLICE: a plane that sinks through the closest packing of balls, the greengrocer's heap of oranges
 *  without end.
 *
 *  Wherever it cuts a ball there is a disc, and as the plane sinks, discs open out of a point, grow until they
 *  touch their neighbours, and close again, everywhere at once; while the plane turns, the discs fall into rows,
 *  into squares, into hexagons and out of them again.  In the gaps the eye looks past the cut, down on the caps of
 *  the balls below.  Every ball is made of shells round a core, so each cut shows its rings, the core only if the
 *  plane passes near the middle; the balls come in four colours, no two of one colour touching.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the way down through the heap (integrated)
 *    audioHarmAdvance -> the plane leans over (integrated)
 *    audioBassSlow    -> the size of the cores
 *    audioMidSlow     -> how wide the seams between the shells are
 *
 *  Knobs: sizeP (the balls' size), coreP (the cores), shellP (how many shells), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioMidSlow;     ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float coreP;  ///< Fold core class knob of the 3D chain, 0..1.
uniform float shellP; ///< Shell knob: how many shells.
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/**  The nearest ball's middle: the points with whole coordinates and an even sum are the closest packing.
 *
 * @param x  The place. (in)
 *
 * @return
 *   The middle.
 **/
vec3 ballMiddle( vec3 x )
{
    vec3 c = floor( x + 0.5 ), d = x - c;
    if ( mod( c.x + c.y + c.z, 2.0 ) > 0.5 )
    {
        vec3 a = abs( d );
        if ( a.x >= a.y && a.x >= a.z )
            c.x += d.x < 0.0 ? -1.0 : 1.0;
        else if ( a.y >= a.z )
            c.y += d.y < 0.0 ? -1.0 : 1.0;
        else
            c.z += d.z < 0.0 ? -1.0 : 1.0;
    }
    return c;
}

/**  The colour of a ball at a place on its cut or its skin.
 *
 * @param c     The ball's middle. (in)
 * @param q     The place in the plane, from the ball's middle. (in)
 * @param deep  How far from the middle, 0 to 1 at the skin. (in)
 * @param fh    The family's hue. (in)
 * @param pix   A pixel, in the same measure as deep. (in)
 *
 * @return
 *   The colour.
 **/
vec3 ballColour( vec3 c, vec2 q, float deep, float fh, float pix )
{
    vec3  even = mod( c, 2.0 );
    float kind = even.x + even.y < 0.5 ? 0.0 : even.x + even.z < 0.5 ? 1.0
                                           : even.y + even.z < 0.5   ? 2.0
                                                                     : 3.0;
    float who = hash21( c.xy + 17.0 * c.z + 0.5 );
    float many = 2.0 + floor( 2.99 * clamp( shellP, 0.0, 1.0 ) );
    float core = 0.22 + 0.2 * clamp( coreP, 0.0, 1.0 ) + 0.16 * clamp( audioBassSlow, 0.0, 1.0 );
    float at = ( deep - core ) / ( 1.0 - core ) * many; // below zero: the core; then the shells one after another
    float shell = clamp( floor( at ), -1.0, many - 1.0 );
    float side = kind + 2.0 * mod( shell + 1.0, 2.0 );
    vec3  tint = mod( side, 4.0 ) < 0.5   ? famCol( fh, 0.4 )
                 : mod( side, 4.0 ) < 1.5 ? famLight( fh, 0.2, 0.8 )
                 : mod( side, 4.0 ) < 2.5 ? famCol( fract( fh + 0.45 ), 0.5 )
                                          : famCol( fract( fh + 0.12 ), 0.9 ) * 0.55;
    vec2  own = vec2( fract( who * 17.3 + 0.31 * shell ), fract( who * 91.7 ) );
    vec3  photo = richOf( own + rot2( 6.2831853 * who + 0.7 * shell ) * q * 0.42, 1.8 );
    vec3  col = mix( photo, tint * ( 0.2 + 1.25 * luma( photo ) ), 0.55 );
    // the seams between the shells, and each shell rounded a little toward them
    float scale1 = ( 1.0 - core ) / many, seam = clamp( floor( at + 0.5 ), 0.0, many - 1.0 );
    float off = abs( at - seam ) * scale1, thick = 0.02 + 0.03 * clamp( audioMidSlow, 0.0, 1.0 );
    col *= 0.55 + 0.45 * smoothstep( 0.0, 3.0 * thick, off );
    return col * ( 0.12 + 0.88 * smoothstep( 0.3 * thick, 0.3 * thick + 1.5 * pix, off ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float many = 4.7 - 1.5 * clamp( sizeP, 0.0, 1.0 ); // the lattice's steps over the picture's height
    // the plane's direction wanders between the heap's faces, edges and corners
    float       t = 0.031 * sceneTime + 0.06 * audioHarmAdvance + 6.2831853 * startSeed.x;
    vec3        n = normalize( vec3( 0.62 + 0.42 * sin( t ), 0.55 + 0.45 * sin( 0.77 * t + 2.0 ), 0.9 ) );
    vec3        e1 = normalize( cross( vec3( 0.0, 1.0, 0.13 ), n ) ), e2 = cross( n, e1 );
    float       turn = 0.4 * sin( 0.53 * t + 1.0 ) + 0.018 * sceneTime;
    vec2        u = rot2( turn ) * p * many;
    vec3        way = ( 0.12 * sceneTime + 0.27 * audioAdvance ) * vec3( 0.47, 0.35, 0.81 ) + 7.0 * startSeed;
    vec3        x = way + u.x * e1 + u.y * e2;
    const float Ball = 0.70710678; // so large they touch
    vec3        c = ballMiddle( x ), d = x - c;
    float       fh = famHue(), r = length( d ), px = 1.2 * many / resolution.y;
    vec3        lamp = normalize( e1 * dot( rot2( turn ) * vec2( -0.6, 0.8 ), vec2( 1.0, 0.0 ) )
                                  + e2 * dot( rot2( turn ) * vec2( -0.6, 0.8 ), vec2( 0.0, 1.0 ) ) + 0.9 * n );
    float       high = dot( d, n ), wide = sqrt( max( Ball * Ball - high * high, 1e-6 ) );
    vec2        q = vec2( dot( d, e1 ), dot( d, e2 ) );
    float       in1 = wide - length( q ); // how far inside the disc
    vec3        col = vec3( 0.0 );
    if ( in1 < px )
    {
        // past the cut: down to the caps of the balls below
        float s = max( r - Ball, 0.0 ) + 0.002;
        vec3  y = x, cc = c;
        float hit = 1.0;
        for ( int i = 0; i < 11; ++i )
        {
            y = x - s * n;
            cc = ballMiddle( y );
            hit = length( y - cc ) - Ball;
            s += max( hit, 0.0 );
            if ( hit < 0.004 )
                break;
        }
        vec3  m = ( y - cc ) / Ball;
        float lit = clamp( dot( m, lamp ), 0.0, 1.0 );
        vec3  under = ballColour( cc, vec2( dot( y - cc, e1 ), dot( y - cc, e2 ) ), 0.985, fh, 0.002 );
        col = under * ( 0.1 + 0.8 * lit * lit ) * exp( -0.62 * s ) * smoothstep( -0.02, 0.35, dot( m, n ) );
        col *= 0.45 + 0.55 * smoothstep( 0.0, 0.16, -in1 ); // in the shadow of the cut's edge
    }
    if ( in1 > -px )
    {
        vec3  face = ballColour( c, q, r / Ball, fh, px / Ball * max( length( q ), 0.02 ) / max( r, 0.02 ) );
        float rim = smoothstep( 0.05, 0.0, in1 ); // the edge catches the light
        vec2  up = q / max( length( q ), 1e-3 );
        face *= 1.0 + 0.55 * rim * dot( lamp, up.x * e1 + up.y * e2 );
        face *= 0.92 - 0.25 * dot( q, vec2( dot( lamp, e1 ), dot( lamp, e2 ) ) ) / Ball;
        col = mix( col, face * 1.08, smoothstep( -px, px, in1 ) * smoothstep( 0.0, 0.12, wide ) );
    }
    finish( col );
}
