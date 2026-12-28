#version 330 core
/*****************************************************************************\
 *                              BlaschkeDiscs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BLASCHKE DISCS: a map that winds a disc onto itself three times round, and then twice round again.
 *
 *  Such a map (a Blaschke product) has a zero for every time it goes round, and all the plane outside the disc is
 *  its mirror picture.  What is wound up here is a single blossom: petals over petals, born small in its heart,
 *  growing outward until they slip under the disc's rim.  Drawn back through the map there is a blossom at every
 *  zero, each bent to fit its neighbours without a gap, and since the zeros wander, blossoms swell, take petals
 *  from each other, melt together into one and part again.  The whole tumbles slowly like a ball, so that the rim
 *  is sometimes a circle and sometimes a straight line.  The map keeps all angles, so the photo's world on the
 *  petals is never squashed, only made larger and smaller.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the petals' growing and the zeros' wandering (integrated)
 *    audioPhase       -> the blossoms turn (integrated)
 *    audioBassSlow    -> how deep the petals are cut
 *    audioSwell       -> how much the petals curl up at their edges
 *
 *  Knobs: petalsP (how many petals), wideP (how far out the zeros go), layersP (how thick the layers are), hueP.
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

uniform float petalsP; ///< Petals knob: how many petals.
uniform float wideP;   ///< Wide knob: how far out the zeros go.
uniform float layersP; ///< Layers knob: how thick the layers are.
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
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  The quotient of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a divided by b.
 **/
vec2 cxDiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}

/**  One factor of the product: the disc's own map that takes a to the middle; the slope gathers as a sum.
 *
 * @param z      The place. (in)
 * @param a      The zero. (in)
 * @param slope  The derivative of the product's logarithm. (inout) (in,out)
 *
 * @return
 *   The factor.
 **/
vec2 factorAt( vec2 z, vec2 a, inout vec2 slope )
{
    vec2 up = z - a, down = vec2( 1.0, 0.0 ) - cxMul( vec2( a.x, -a.y ), z );
    slope += cxDiv( vec2( 1.0 - dot( a, a ), 0.0 ), cxMul( up, down ) );
    return cxDiv( up, down );
}

/**  A petal's piece of the photo's world.
 *
 * @param own    Where the piece lies in the photo. (in)
 * @param q      The place on the petal. (in)
 * @param unit   A pixel in the measure of q. (in)
 * @param plane  The place in the plane. (in)
 *
 * @return
 *   The colour.
 *
 * It is drawn on the petal and bends with it; where the map magnifies it beyond its own fineness the petal is cut from
 * the picture as it lies in the plane instead, which stays crisp and calm there.
 **/
vec3 petalOf( vec2 own, vec2 q, float unit, vec2 plane )
{
    float broad = max( unit * resolution.y / 720.0 * 1024.0, 1e-5 ); // texels to a pixel of a picture 720 high
    float f = smoothstep( 1.4, 0.45, broad );
    vec3  c = vec3( 0.0 );
    if ( f < 1.0 )
        c = richOf( own + q, clamp( log2( max( unit * 1024.0, 1e-5 ) ), 1.4, 7.5 ) );
    return f > 0.0 ? mix( c, richOf( own + plane, 1.8 ), f ) : c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float run = 0.05 * sceneTime + 0.13 * audioAdvance;
    float wide = 0.42 + 0.3 * clamp( wideP, 0.0, 1.0 );
    // the ball tumbles: a turn of the sphere the plane is wrapped on
    float t1 = 0.037 * sceneTime + 6.2831853 * startSeed.x,
          t2 = 0.75 + 0.55 * sin( 0.029 * sceneTime + 6.2831853 * startSeed.y );
    vec2  al = cos( 0.5 * t2 ) * vec2( cos( t1 ), sin( t1 ) ),
          be = sin( 0.5 * t2 ) * vec2( cos( 0.43 * t1 + 2.0 ), sin( 0.43 * t1 + 2.0 ) );
    vec2  p = screenP() * 1.75;
    vec2  down = cxMul( vec2( -be.x, be.y ), p ) + vec2( al.x, -al.y );
    vec2  z = cxDiv( cxMul( al, p ) + be, down );
    float steep = 1.0 / max( dot( down, down ), 1e-9 );
    vec2  slope = vec2( 0.0 ), w = vec2( 1.0, 0.0 );
    for ( int k = 0; k < 3; ++k )
    {
        float f = float( k ), an = 2.0943951 * f + 0.55 * sin( run * ( 0.7 + 0.19 * f ) + 1.7 * f ) + 0.21 * run;
        w = cxMul( w,
                   factorAt( z,
                             wide * ( 0.8 + 0.35 * sin( run * ( 0.9 - 0.17 * f ) + 2.3 * f + 6.2831853 * startSeed.z ) )
                                 * vec2( cos( an ), sin( an ) ),
                             slope ) );
    }
    steep *= length( w ) * length( slope );
    vec2 z2 = w;
    slope = vec2( 0.0 );
    vec2 far1 = ( 0.3 + 0.35 * clamp( wideP, 0.0, 1.0 ) ) * ( 0.85 + 0.3 * sin( 0.61 * run + 1.0 ) )
                * vec2( cos( 0.33 * run + 1.0 ), sin( 0.33 * run + 1.0 ) );
    w = cxMul( factorAt( z2, far1, slope ), factorAt( z2, -far1, slope ) );
    float turn = 0.06 * sceneTime + 0.12 * audioPhase;
    w = cxMul( w, vec2( cos( turn ), sin( turn ) ) );
    steep *= length( w ) * length( slope );
    float rad = clamp( length( w ), 1e-5, 1e5 );
    float unit = steep / rad * 1.75 / resolution.y; // one pixel in the coordinate log(w)
    // the blossom: layers in log |w|, each with a scalloped edge, half a petal further round than the one before
    float ln = abs( log( rad ) ), an = atan( w.y, w.x );
    float many = 5.0 + floor( 3.99 * clamp( petalsP, 0.0, 1.0 ) ), thick = 0.52 + 0.22 * clamp( layersP, 0.0, 1.0 );
    float cut = 0.42 + 0.1 * clamp( audioBassSlow, 0.0, 1.0 );
    float grown = 1.1 * run;
    float x = ln / thick + grown, k = floor( x ), edge = 0.0, layer = 0.0, below = 0.0;
    // the topmost layer whose edge lies outside this place: the ones nearer the heart lie on top
    for ( int i = 2; i >= -1; --i )
    {
        float n = float( int( k ) + i );
        float s = cos( 0.5 * many * an + 1.5707963 * mod( n, 2.0 ) );
        float reach = cut * ( 1.0 - pow( abs( s ), 0.75 ) ); // the edge lies further in between two petals
        float d = ( x - n - reach ) * thick;                 // above zero: on this layer
        if ( d > 0.0 )
        {
            layer = n;
            edge = d;
            break;
        }
        below = -d; // the edge of the layer above, seen from below
    }
    float half1 = many * an / 6.2831853 + 0.5 * mod( layer, 2.0 ) + ( mod( layer, 2.0 ) < 0.5 ? 0.5 : 0.0 );
    float leaf = floor( half1 ), fy = half1 - leaf - 0.5;
    leaf = mod( leaf, many );
    float kin = hash11( mod( layer, 64.0 ) + 0.7 );
    float calm = smoothstep( 0.45, 0.1, unit );
    float fh = famHue();
    vec2  q = vec2( fy * 6.2831853 / many, edge );
    vec3  photo = petalOf( vec2( kin, fract( kin * 57.1 ) ), 0.42 * vec2( abs( q.x ), q.y ), 0.42 * unit,
                           0.42 * rot2( 6.0 * kin ) * p + 0.02 * vec2( sceneTime, -0.7 * sceneTime ) );
    float side = mod( layer, 3.0 );
    vec3  tint = side < 0.5 ? famCol( fh, 0.3 ) : side < 1.5 ? famLight( fract( fh + 0.44 ), 0.5, 0.35 )
                                                             : famCol( fract( fh + 0.12 ), 0.9 ) * 0.6;
    vec3  col = mix( photo, tint * ( 0.2 + 1.2 * luma( photo ) ), 0.55 );
    float curl = 0.4 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    // a petal: light at its tip, darker toward the heart where the next layer lies on it, a rib along its middle
    col *= mix( 1.0, 0.45 + 0.75 * exp( -edge / 0.35 ) + curl * exp( -edge / 0.07 ), calm );
    col *= mix( 1.0, 0.45 + 0.55 * smoothstep( 0.0, 0.2, below ), calm );
    col *= 1.0 - 0.28 * calm * exp( -abs( fy ) / 0.035 ) * smoothstep( 0.0, 0.12, edge );
    col *= mix( 1.0, 0.35 + 0.65 * smoothstep( 0.0, 0.8 * unit + 0.02, edge ), calm );
    col *= 0.55 + 0.45 * smoothstep( 0.0, 0.12, ln ); // the seam where the blossoms meet their mirror pictures
    finish( col );
}
