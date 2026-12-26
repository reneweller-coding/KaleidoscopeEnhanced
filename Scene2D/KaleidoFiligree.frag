#version 330 core
/*****************************************************************************\
 *                              KaleidoFiligree.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO FILIGREE: a chamber full of wire.
 *
 *  The photo's light is a hill country, and fine threads of light run along its heights, on the dark: closed rings
 *  round every bright place, long lines where the country is steep, and where two hills lean against each other the
 *  threads meet, change partners and part. All heights rise slowly, so new rings are born on the bottom of the
 *  valleys and close on the tops.  Three mirrors (or two) make lace, stars and rosettes of it: a thread that
 *  reaches a mirror goes on in its own image, and what was a loose end in the chamber is a closed figure in the
 *  picture.  The threads have the photo's colours; between them enamel can lie, dark and clear, as in cloisonne.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance      -> the heights rise: the threads wander, meet and part (integrated)
 *    audioSpectrumSlow -> every thread is a band of the spectrum: the low ones glow with the bass
 *    audioPhase        -> the photo behind the mirrors turns (integrated)
 *    audioHarmAdvance  -> chord changes carry the chamber on (integrated)
 *    voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                         stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 *  Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo it holds),
 *  linesP (how many threads), broadP (how wide and round their curves are), enamelP (the colour between
 *  them), hueP.  Distinct from TextureContourNeonMap and ContourParallelEchoes (the photo's lines as a map).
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch;      ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                     ///< sounds.
uniform float audioMelodyConf;       ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                     ///< silence).
uniform float audioStereoBal; ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                              ///< second-long average.
uniform float audioBuildUp;          ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;         ///< Position within the current bar, 0..1.

uniform float tubeP;   ///< Tube knob: which mirrors, 0..1.
uniform float cellP;   ///< Cell size knob, 0..1.
uniform float pieceP;  ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float linesP;  ///< Lines knob: how many threads, 0..1.
uniform float broadP;  ///< Broad knob: how wide and round their curves are, 0..1.
uniform float enamelP; ///< Enamel knob: the colour between them, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

uniform float voiceP; ///< Strength of the voices' roles, 0..1 (0: the scene as it was; set by an expr element in the
                      ///< preset).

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

/**  The ray of a place on the screen.
 *
 * @param p  The place (screenP()). (in)
 *
 * @return
 *   The ray: at the place, not grown, no reflection yet.
 **/
vec4 mirrorRay( vec2 p )
{
    return vec4( p, 1.0, 0.0 );
}

/**  Zooms, turns and shifts a ray.
 *
 * @param r  The ray. (in)
 * @param k  The zoom: above 1 the picture becomes smaller. (in)
 * @param a  The turn in radians. (in)
 * @param c  The shift, after the zoom. (in)
 *
 * @return
 *   The ray.
 **/
vec4 mirrorMove( vec4 r, float k, float a, vec2 c )
{
    return vec4( k * ( rot2( a ) * r.xy ) + c, r.z * k, r.w );
}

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

/**  Two mirrors that meet in the origin at a whole fraction of a half turn: a rosette of n petals.
 *
 * @param r  The ray. (in)
 * @param n  The petals, a whole number: the mirrors stand at pi / n. (in)
 *
 * @return
 *   The ray between the mirrors: at an angle of 0 (the one mirror, along +x) .. pi / n (the other one).
 *
 * The angle is folded, never cut: atan() jumps by a whole turn left of the origin, a multiple of the pair of sectors,
 * and the fold gives the same place on both sides of the jump.
 **/
vec4 mirrorWedge( vec4 r, float n )
{
    float a = 3.14159265 / n, u = abs( mod( atan( r.y, r.x ) + a, 2.0 * a ) - a );
    return vec4( length( r.xy ) * vec2( cos( u ), sin( u ) ), r.z, r.w );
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

/**  The photo's light as a smooth hill country at any level between two mip levels, set to the photo's own contrast:
 * 0 at its mean light, +-1 about as far from it as the photo usually goes.
 *
 * @param p  The place on the photo. (in)
 * @param l  The level: how broad the hills are; below 0 counts as 0. (in)
 *
 * @return
 *   x the height, yz its slope per unit of the photo.
 **/
vec3 mirrorHill( vec2 p, float l )
{
    float i = floor( max( l, 0.0 ) ), f = max( l, 0.0 ) - i, m = 0.0, d = 0.0, g[9];
    vec3  h = mirrorSpline( p, i );
    if ( f > 0.0 )
        h = mix( h, mirrorSpline( p, i + 1.0 ), f );
    for ( int k = 0; k < 9; ++k )
    { // the photo's mean light and how far it goes from it, at nine places
        g[k] = mirrorLight( fract( 0.5 + float( k ) * vec2( 0.7548777, 0.5698403 ) ), 5.0 );
        m += g[k] / 9.0;
    }
    for ( int k = 0; k < 9; ++k )
        d += abs( g[k] - m ) / 9.0;
    return vec3( h.x - m, h.yz ) / ( 2.2 * d + 0.035 );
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

/**  The size of a broad field on the photo, a twenty-fifth of the picture's height, as a mip level.
 *
 * @param r  The ray on the photo. (in)
 *
 * @return
 *   The level.
 **/
float mirrorField( vec4 r )
{
    return max( log2( 40.0 * r.z ), 0.0 );
}

/**  A broad white field, held back.
 *
 * @param b     The photo's colour over a broad field round the place (mirrorField()). (in)
 * @param mean  The mean colour the photo is exposed for, as given to mirrorShine(). (in)
 *
 * @return
 *   A factor for the light, 0.45 .. 1.
 *
 * The mirrors repeat what the chamber shows over the whole picture, so a white patch of the photo becomes a white
 * screen, its drawing burnt away and no room left above it for the music.  Such a field comes to rest a little below
 * white, however bright the photo is made; small highlights and bright colours keep their light.
 **/
float mirrorWhite( vec3 b, vec3 mean )
{
    float w = max( min( b.r, min( b.g, b.b ) ) * mirrorGain( mean ) - 0.5, 0.0 );
    return 1.0 / ( 1.0 + 0.6 * w * w / ( w + 0.15 ) );
}

/**  The photo where a ray looks, at the mip level that belongs to the ray's way, its broad white fields held back.
 *
 * @param r     The ray on the photo. (in)
 * @param mean  The mean colour the photo is exposed for, as given to mirrorShine(). (in)
 *
 * @return
 *   The colour.
 **/
vec3 mirrorPhoto( vec4 r, vec3 mean )
{
    return mirrorWhite( mirrorTap( r.xy, mirrorField( r ) ), mean )
           * imgLod( r.xy, max( log2( r.z * 1024.0 / resolution.y ) - 0.4, 0.0 ) );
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

/**  The voices of the music (the roles of voiceRoles()) behind the mirrors: their light lies in the chamber, so every
 * star of the picture shows it and the picture stays its own mirror image while the music plays.
 *
 * @param col   The light at this place. (in)
 * @param r     The ray between the mirrors, before mirrorChamber(). (in)
 * @param axis  The tube's axis and the circle that holds all places between the mirrors: xy, z the radius. (in)
 * @param s     The chamber's radius on the screen (of the picture's height), as for mirrorPiece(). (in)
 *
 * @return
 *   The light with the voices; col itself while voiceP is 0.
 *
 * The kick pulses the bright form, the snare lights a ring round the chamber's middle, the hi-hat fine glints, the
 * melody's height a soft band, the stereo balance the one or the other side, the build-up tightens the light round the
 * middle, and once per bar a beam wanders round it: in the picture the petals open and close in light.
 **/
vec3 mirrorVoices( vec3 col, vec4 r, vec3 axis, float s )
{
    if ( voiceP <= 0.0 )
        return col;
    float k = clamp( voiceP, 0.0, 1.0 );
    vec2  q = ( r.xy - axis.xy ) / axis.z;
    float l = length( q );
    col *= 1.0 + 0.14 * k * clamp( audioKick, 0.0, 1.0 ) * smoothstep( 0.15, 0.7, luma( max( col, 0.0 ) ) );
    float e = l - 0.55 - 0.12 * sin( 0.21 * sceneAdvance + 0.4 );
    col *= 1.0 + 0.32 * k * clamp( audioSnare, 0.0, 1.0 ) * exp( -e * e / 0.045 );
    // glints at round, jittered points, 1/90 of the height apart in the middle of the picture; gone where they get too
    // small
    vec2  g = 90.0 * s * q, c = floor( g ), f = fract( g ) - 0.5 - 0.5 * ( hash22( c ) - 0.5 );
    float glint = step( 0.84, hash21( c + 17.0 ) ) * smoothstep( 0.24, 0.06, length( f ) )
                  * ( 1.0 - smoothstep( 1.2, 2.2, r.z * s / axis.z ) );
    col *= 1.0
           + 0.9 * k * clamp( audioHat, 0.0, 1.0 ) * glint
                 * ( 0.5 + 0.5 * sin( 6.2831853 * hash21( c + 5.0 ) + 0.9 * sceneAdvance ) );
    float h = q.y - mix( -0.7, 0.7, clamp( audioMelodyPitch, 0.0, 1.0 ) );
    col *= 1.0 + 0.20 * k * clamp( audioMelodyConf, 0.0, 1.0 ) * exp( -h * h / 0.05 );
    col *= 1.0 + 0.16 * k * clamp( audioStereoBal, -1.0, 1.0 ) * clamp( q.x, -1.0, 1.0 );
    float b = k * clamp( audioBuildUp, 0.0, 1.0 );
    col = max( mix( vec3( 0.3 ), col, 1.0 + 0.35 * b ), 0.0 ) * ( 1.0 - 0.35 * b * smoothstep( 0.4, 1.1, l ) );
    float beam = pow( 0.5 + 0.5 * cos( atan( q.y, q.x + 1e-6 ) - 6.2831853 * audioBarPhase ), 4.0 )
                 * smoothstep( 0.1, 0.5, l );
    return col * ( 1.0 + 0.24 * k * beam * smoothstep( 0.03, 0.2, audioLevel ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float corner = 0.5 * length( vec2( resolution.x / resolution.y, 1.0 ) ), d = mix( 0.38, 0.60, cellP );
    int   tube = int( min( floor( 6.0 * tubeP ), 5.0 ) );
    vec4  r = mirrorRay( p );
    vec3  axis;
    if ( tube < 3 )
    {
        r = mirrorMove( r, 1.0, 0.009 * sceneTime,
                        0.35 * d * vec2( sin( 0.031 * sceneTime ), cos( 0.023 * sceneTime ) ) );
        r = mirrorTriangle( r, tube, d );
        axis = mirrorAxis( tube, d );
    }
    else
    {
        r = mirrorWedge( mirrorMove( r, 1.0, 0.009 * sceneTime, vec2( 0.0 ) ), tube == 3 ? 6.0 : tube == 4 ? 8.0
                                                                                                           : 10.0 );
        axis = corner * vec3( 0.5, 0.2, 0.56 );
    }
    vec2  wander = vec2( 0.019, 0.0157 ) * sceneTime + 0.30 * audioHarmAdvance + 6.28 * vec2( linesP, pieceP );
    float k = mirrorPiece( axis.z, mix( 0.3, 1.0, pieceP ) );
    vec3  mean = mirrorMean();
    vec4  u = mirrorChamber( r, axis, k, 0.017 * sceneTime + 0.14 * audioPhase, wander );
    // the hills, as broad on the screen whatever the chamber's size, and the thread this place belongs to
    vec3  h = mirrorHill( u.xy, log2( 1024.0 * k / axis.z * mix( 0.024, 0.046, broadP ) ) + 0.6 * gMirrorFine );
    float n = mix( 5.0, 9.0, linesP ), v = n * h.x + 0.045 * sceneTime + 0.35 * audioAdvance, id = floor( v + 0.5 );
    float off = abs( v - id ), e = off / max( n * length( h.yz ) * u.z, 1e-3 ); // the distance to it, on the screen
    float px = 0.75 / resolution.y, band = audioSpectrumSlow[int( mod( 3.0 * id, 24.0 ) )];
    float w = mod( id, 3.0 ) < 0.5 ? 0.0030 : 0.0014;
    float core = 1.0 - smoothstep( max( w - px, 0.0 ), w + px, e );
    float glow = exp( -e / 0.0065 ) * smoothstep( 0.5, 0.25, off );
    vec3  c = mirrorShine( mirrorPhoto( vec4( u.xy, max( u.z, 6.0 * k / axis.z ), u.w ), mean ), mean );
    vec3  own = c / max( max( c.r, max( c.g, c.b ) ), 0.04 );
    vec3  col = c * own * own * mix( 0.12, 0.62, enamelP ) * ( 0.55 + 0.45 * smoothstep( -1.0, 1.0, h.x ) )
                * ( 0.35 + 0.65 * smoothstep( 0.05, 0.4, satOf( c ) ) );
    vec3  wire = mix( own * own, vec3( 1.0 ), 0.25 ) * ( 0.55 + 0.75 * band )
                 * ( 0.65 + 0.35 * smoothstep( -1.2, 1.2, h.x ) );
    // cloisonne: between two threads lies one tone of the photo's colours, so nothing stays empty where the photo is
    // dark or pale
    vec3  cell = mirrorShine( mirrorTap( u.xy, 6.5 ), mean ),
          pool = mix( cell, mirrorShine( mirrorTap( vec2( 0.5 ), 7.0 ), mean ), 0.5 );
    float tone = floor( v ), step_ = 0.5 + 0.5 * sin( 2.4 * tone + 0.7 ), rim = smoothstep( 0.0, 0.5, off );
    pool *= pool / max( max( pool.r, max( pool.g, pool.b ) ), 0.05 );
    col += pool / max( luma( pool ), 0.05 ) * mix( 0.030, 0.115, enamelP ) * ( 0.35 + 1.1 * step_ )
           * ( 0.55 + 0.45 * band ) * ( 1.25 - 0.6 * rim );
    col += wire * ( 1.15 * core + 0.35 * glow );
    finish( mirrorVoices( col, r, axis, axis.z ) );
}
