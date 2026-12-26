#version 330 core
/*****************************************************************************\
 *                              PigmentNebulaKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIGMENT NEBULA KALEIDO: a flight through clouds of pigment that hang between three mirrors.
 *
 *  The clouds have the photo's own shapes: where the photo is bright there is pigment, in the photo's colour, and
 *  its slopes catch the light of a lamp in the middle; where the photo is dark one sees through to the cloud
 *  behind.  Seven of them hang one behind the other, each with the star in the middle, and come up and pass without
 *  end.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance      -> the flight (integrated)
 *    audioPhase        -> the clouds turn between the mirrors (integrated)
 *    audioSpectrumSlow -> the clouds' light: each listens to a band of its own
 *    audioSwell        -> the lamp
 *
 *  Knobs: foldP (which mirrors), densP (how dense the clouds are), pieceP (how much of the photo is in a cloud),
 *  hueP.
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

uniform float foldP;  ///< Fold knob, 0..1.
uniform float densP;  ///< Density knob, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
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


/**  The photo at a mip level, as imgLod() gives it, read only from the one photo that shows while the two do not
 * cross-fade.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorTap( vec2 p, float l )
{
    if ( interpolation >= 1.0 )
        return textureLod( tex0, p, l ).rgb;
    if ( interpolation <= 0.0 )
        return textureLod( tex1, p, l ).rgb;
    return imgLod( p, l );
}

// ---- exact mirrors: the kaleidoscopes ----
// A ray is a vec4: xy the place it has come to, z how much a small step on the screen has grown on the way, w the
// reflections it took.  Every map here is a reflection, a turn, a shift, a zoom or an inversion in a circle; all of
// them keep angles and shapes, so the one number z gives the photo's mip level exactly (mirrorPhoto()) and no
// derivative has to be taken, which would break at every mirror.  "mirror" stands in every name because the modulation
// of a shader's numbers leaves such functions alone (Source/ShaderModScan.h, helperFunc()): mirrors at moved angles
// close to no pattern. What the library asks the photo as a whole goes through mirrorTap(), which stands in front of
// it: gen.py gives the scenes theirs, kaleido_lib.glsl the pass of the 2D chain lab.

/**  Reflects a place in a line through the origin if it lies behind it.
 *
 * @param p  The place. (in)
 * @param n  The line's normal, of length 1, towards the side that stays. (in)
 *
 * @return
 *   The place in front of the line.
 **/
vec2 mirrorAcross( vec2 p, vec2 n )
{
    return p - 2.0 * min( dot( p, n ), 0.0 ) * n;
}

/**  Three mirrors: the tube whose field has no end.
 *
 * @param r     The ray. (in)
 * @param kind  The triangle, 0..2. (in)
 * @param d     The triangle's height (0) or its short side from the origin (1, 2): the mirrors' distance. (in)
 *
 * @return
 *   The ray in the triangle with a corner in the origin; its reflections are the mirrors between the origin's star
 *   and the place, so they are the same all round the star.
 *
 * The three triangles that close to a pattern of the plane: 0  60-60-60 degrees: three kinds of stars of six 1
 * 45-45-90 degrees: stars of eight and of four 2  30-60-90 degrees: stars of twelve, of six and of four
 **/
vec4 mirrorTriangle( vec4 r, int kind, float d )
{
    vec2 p = r.xy / d;
    if ( kind == 1 )
    {
        float n = floor( abs( p.x ) ) + floor( abs( p.y ) ) + floor( 0.5 * abs( p.x + p.y ) )
                  + floor( 0.5 * abs( p.x - p.y ) );
        p = abs( mod( p + 1.0, 2.0 ) - 1.0 );
        return vec4( d * ( p.y > p.x ? p.yx : p ), r.z, r.w + n );
    }
    vec3  u = abs( vec3( p.x, dot( p, vec2( 0.5, 0.8660254 ) ), dot( p, vec2( -0.5, 0.8660254 ) ) ) );
    float n = floor( u.x ) + floor( u.y ) + floor( u.z );
    // the honeycomb of the shifts: the nearest centre
    const vec2 C = vec2( 2.0, 3.4641016 );
    vec2       a = mod( p + 0.5 * C, C ) - 0.5 * C, b = mod( p, C ) - 0.5 * C;
    p = dot( a, a ) < dot( b, b ) ? a : b;
    p.x = abs( p.x );
    if ( kind == 0 )
    {
        p = mirrorAcross( p, vec2( 0.5, -0.8660254 ) );
        p = mirrorAcross( p, vec2( 0.5, 0.8660254 ) );
        return vec4( d * p, r.z, r.w + n );
    }
    vec3 v = abs( vec3( r.y, dot( r.xy, vec2( 0.8660254, 0.5 ) ), dot( r.xy, vec2( 0.8660254, -0.5 ) ) ) )
             / ( 1.7320508 * d );
    n += floor( v.x ) + floor( v.y ) + floor( v.z );
    p.y = abs( p.y );
    p = mirrorAcross( p, vec2( 0.8660254, -0.5 ) );
    p = mirrorAcross( p, vec2( 0.5, -0.8660254 ) );
    return vec4( d * p, r.z, r.w + n );
}

/**  The tube's axis in a triangle of mirrorTriangle(): the point with the smallest circle round it that holds the
 * triangle.
 *
 * @param kind  The triangle, 0..2. (in)
 * @param d     Its size, as given to mirrorTriangle(). (in)
 *
 * @return
 *   xy the point, z the circle's radius.
 **/
vec3 mirrorAxis( int kind, float d )
{
    return d * ( kind == 0 ? vec3( 0.6666667, 0.0, 0.6666667 ) : kind == 1 ? vec3( 0.5, 0.5, 0.7071068 )
                                                                           : vec3( 0.5, 0.2886751, 0.5773503 ) );
}

/**  The photo's mean colour (both photos while they cross-fade); a scene asks once and hands it on.
 *
 * @return
 *   The colour.
 **/
vec3 mirrorMean()
{
    return mirrorTap( vec2( 0.5 ), 10.0 );
}

/**  The photo's light at a place, blurred to a mip level.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level. (in)
 *
 * @return
 *   The light.
 **/
float mirrorLight( vec2 p, float l )
{
    return dot( mirrorTap( p, l ), vec3( 0.299, 0.587, 0.114 ) );
}

uniform float photoLives;        ///< 1: the photo is a running picture (a scene in the chamber, a video), else 0.
float gMirrorFine = 0.0; ///< How much fine drawing the photo has as a whole, 0..1: mirrorGrain() finds it on its way.
float gMirrorEven = 0.0; ///< How even the photo is, 0 (it has masses of light and shade or a strong drawing) .. 9:
                         ///< mirrorGrain() for mirrorForm().

/**  How coarse the photo's pattern is, as a factor for the size of a piece cut out of it.
 *
 * @return
 *   Below 1 for a photo of many small things, 1 for one in the middle, above 1 for one of few broad masses.
 *
 * A watercolour has one cloud where a heap of splinters has forty: the same chamber would show nothing of the one and
 * noise of the other.  Six places tell: how much of the photo's contrast is left when it is blurred to eight by eight
 * fields.  Sets gMirrorFine for mirrorWiden() and gMirrorEven for mirrorForm().  A running picture is taken for one in
 * the middle: its lights pass over the six places, and the pieces would jump in size (26.12.2026).
 **/
float mirrorGrain()
{
    if ( photoLives > 0.5 )
    {
        gMirrorFine = 0.5;
        gMirrorEven = 0.0;
        return 1.0;
    }
    float all = mirrorLight( vec2( 0.5 ), 10.0 ), broad = 0.0, fine = 0.002;
    for ( int i = 1; i < 7; ++i )
    {
        vec2  p = fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) );
        float l = mirrorLight( p, 7.0 );
        broad += abs( l - all );
        fine += abs( mirrorLight( p, 2.0 ) - l );
    }
    gMirrorFine = smoothstep( 0.10, 0.30, fine / ( 6.0 * all + 0.3 ) );
    vec2 c = vec2( broad, fine ) / ( 6.0 * all + 0.12 );
    gMirrorEven = clamp( 0.30 / ( c.x + 0.004 ) - 1.0, 0.0, 9.0 ) * ( 1.0 - smoothstep( 0.30, 0.45, c.y ) );
    return exp2( 2.6 * ( broad / ( broad + fine ) - 0.39 ) );
}

/**  How much of the photo a chamber shows so that the things in it stay recognisable: about as much as it is large on
 * the screen, less of a photo of small things, more of one of broad masses (mirrorGrain()).
 *
 * @param s  The chamber's radius on the screen (of the picture's height). (in)
 * @param k  A knob, 0 few things and large .. 1 many and small. (in)
 *
 * @return
 *   The chamber's radius on the photo for mirrorChamber().
 *
 * A small chamber with half a photo of splinters in it is noise, whatever the mirrors do.
 **/
float mirrorPiece( float s, float k )
{
    return clamp( s * max( mix( 0.62, 1.20, k ) * mirrorGrain(), mix( 0.55, 0.80, k ) ), 0.09, 0.485 );
}

/**  One mip level of the photo's light as a smooth hill country: a cubic B-spline through the texels, so that a line
 * drawn along a height runs round and not from texel to texel.
 *
 * @param p  The place on the photo. (in)
 * @param l  The mip level, a whole number. (in)
 *
 * @return
 *   x the height, yz its slope per unit of the photo.
 *
 * Twelve bilinear reads give the height and its slope.
 **/
vec3 mirrorSpline( vec2 p, float l )
{
    float n = exp2( 10.0 - l ); // the texels along a side: every photo is 1024 wide and high
    vec2  x = p * n - 0.5, i = floor( x ), f = x - i, e = 1.0 - f;
    vec2  g0 = ( e * e * e + 4.0 - 6.0 * f * f + 3.0 * f * f * f ) / 6.0, g1 = 1.0 - g0; // two texels in one read
    vec2  a0 = ( i - 0.5 + ( 4.0 - 6.0 * f * f + 3.0 * f * f * f ) / ( 6.0 * g0 ) ) / n,
          a1 = ( i + 1.5 + f * f * f / ( 6.0 * g1 ) ) / n;
    vec2  s1 = 0.5 + f - f * f; // the slope's weights: -s1 before the place, s1 behind it
    vec2  b0 = ( i - 0.5 + ( 4.0 * f - 3.0 * f * f ) / ( 2.0 * s1 ) ) / n, b1 = ( i + 1.5 + f * f / ( 2.0 * s1 ) ) / n;
    float h = g0.y * ( g0.x * mirrorLight( vec2( a0.x, a0.y ), l ) + g1.x * mirrorLight( vec2( a1.x, a0.y ), l ) )
              + g1.y * ( g0.x * mirrorLight( vec2( a0.x, a1.y ), l ) + g1.x * mirrorLight( vec2( a1.x, a1.y ), l ) );
    float hx = g0.y * ( mirrorLight( vec2( b1.x, a0.y ), l ) - mirrorLight( vec2( b0.x, a0.y ), l ) )
               + g1.y * ( mirrorLight( vec2( b1.x, a1.y ), l ) - mirrorLight( vec2( b0.x, a1.y ), l ) );
    float hy = g0.x * ( mirrorLight( vec2( a0.x, b1.y ), l ) - mirrorLight( vec2( a0.x, b0.y ), l ) )
               + g1.x * ( mirrorLight( vec2( a1.x, b1.y ), l ) - mirrorLight( vec2( a1.x, b0.y ), l ) );
    return vec3( h, n * s1 * vec2( hx, hy ) );
}

/**  The object chamber at the tube's end: where in the photo a place between the mirrors looks.
 *
 * @param r  The ray between the mirrors. (in)
 * @param c  The tube's axis and the circle that holds all places between the mirrors: xy, z the radius. (in)
 * @param k  The circle's radius on the photo, up to 0.5. (in)
 * @param a  The chamber's turn. (in)
 * @param w  The wandering's two phases: only their sines count. (in)
 *
 * @return
 *   The ray on the photo.
 *
 * The chamber turns round the tube's axis and wanders over the photo, and never reaches the photo's border.
 **/
vec4 mirrorChamber( vec4 r, vec3 c, float k, float a, vec2 w )
{
    float s = k / c.z;
    return vec4( 0.5 + ( 0.495 - k ) * sin( w ) + s * ( rot2( a ) * ( r.xy - c.xy ) ), r.z * s, r.w );
}

/**  How much brighter mirrorShine() makes a photo: a dark one up to 2.6 times, a pale one 0.8 times.
 *
 * @param mean  The mean colour it is exposed for. (in)
 *
 * @return
 *   The factor.
 **/
float mirrorGain( vec3 mean )
{
    return clamp( 0.46 / max( luma( mean ), 0.03 ), 0.8, 2.6 );
}

/**  The photo lit from behind, as in a tube held against a window: its own colours, a little fuller, and the photo's
 * mean light at one place, so that a dark photo glows and a pale one keeps its drawing.
 *
 * @param c     The colour. (in)
 * @param mean  The photo's mean colour (mirrorMean()). (in)
 *
 * @return
 *   The light.
 **/
vec3 mirrorShine( vec3 c, vec3 mean )
{
    c *= mirrorGain( mean );
    float l = luma( c ), g = 0.72 + 0.56 * smoothstep( 0.05, 0.75, l );
    // the brightest tones a little closer together: room above them for the lights a scene adds
    return max( mix( vec3( l ), c, 1.18 ), 0.0 ) * g / ( 1.0 + 0.5 * max( g * l - 0.8, 0.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    const float Clouds = 7.0;
    vec2        p = rot2( 0.012 * sceneTime ) * screenP();
    int         tube = int( min( floor( 3.0 * foldP ), 2.0 ) );
    float       d = 0.62, fly = 0.055 * sceneTime + 0.32 * audioAdvance, st = floor( fly ), fr = fly - st, left = 1.0;
    vec3        axis = mirrorAxis( tube, d ), mean = mirrorMean(), col = vec3( 0.0 );
    float       k = mirrorPiece( axis.z, mix( 0.45, 1.0, pieceP ) );
    for ( int i = 0; i < 7; ++i )
    {
        float f = ( Clouds - 1.0 - float( i ) + fr ) / Clouds, id = st - ( Clouds - 1.0 - float( i ) ),
              h = hash21( vec2( id, 5.1 ) ); // f: 0 far .. 1 at the eye
        float far = exp2( 2.3 * ( 1.0 - f ) - 0.9 ), show = smoothstep( 0.0, 0.20, f ) * smoothstep( 1.0, 0.72, f );
        vec4  r = mirrorTriangle( vec4( p * far, far, 0.0 ), tube, d );
        vec4  u = mirrorChamber( r, axis, k, 6.28 * h + ( h - 0.5 ) * 0.05 * sceneTime + 0.10 * audioPhase,
                                 40.0 * vec2( h, fract( 11.0 * h ) ) + vec2( 0.012, 0.009 ) * sceneTime );
        float l = clamp( log2( 1024.0 * u.z / resolution.y ) + 3.1, 4.0, 7.0 );
        vec3  s = mirrorSpline( u.xy, floor( l ) ), up = mirrorSpline( u.xy, floor( l ) + 1.0 );
        s = mix( s, up, l - floor( l ) );
        float mid = max( luma( mean ), 0.08 ),
              dens = smoothstep( mix( 1.00, 0.72, densP ) * mid, mix( 1.45, 1.15, densP ) * mid, s.x ) * show;
        if ( dens < 0.004 )
            continue;
        // the slope against the lamp in the middle: the photo's own axes, turned back between the mirrors
        vec2  to = normalize( mirrorChamber( vec4( 0.0, 0.0, 1.0, 0.0 ), axis, k,
                                             6.28 * h + ( h - 0.5 ) * 0.05 * sceneTime + 0.10 * audioPhase,
                                             40.0 * vec2( h, fract( 11.0 * h ) ) + vec2( 0.012, 0.009 ) * sceneTime )
                                  .xy
                              - u.xy + 1e-5 );
        float slope = clamp( 0.5 + 0.16 * dot( s.yz, to ) / mid * k, 0.0, 1.0 ),
              band = audioSpectrumSlow[int( floor( 24.0 * fract( 3.3 * h ) ) )];
        vec3  c = mirrorShine( mirrorTap( u.xy, max( l - 3.2, 0.0 ) ), mean );
        c = max( mix( vec3( luma( c ) ), c, 1.35 ), 0.0 ) * ( 0.30 + 1.15 * slope ) * ( 0.75 + 0.7 * band )
            * ( 0.55 + 0.55 * f );
        col += left * dens * c;
        left *= 1.0 - 0.93 * dens;
        if ( left < 0.02 )
            break;
    }
    vec3 warm = mirrorShine( mirrorTap( vec2( 0.5 ), 7.0 ), mean );
    col += left * warm * ( 0.05 + ( 0.35 + 0.5 * audioSwell ) * exp( -length( p ) / 0.10 ) );
    finish( col * 1.12 );
}
