#version 330 core
/*****************************************************************************\
 *                              KaleidoDeepSky.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO DEEP SKY: a piece of the night sky between three mirrors.
 *
 *  Behind them drift clouds of gas in the photo's colours, one behind the other, darker lanes of dust before them,
 *  and stars at four depths, round, scattered and of every size.  Where the mirrors meet stands one bright star,
 *  and round every such star the clouds close to a rosette that no telescope has seen: arms, shells and dark petals
 *  that open and drift apart again as the piece of sky turns behind the glass.  The near clouds pass before the far
 *  ones.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance      -> the clouds drift (integrated)
 *    audioPhase        -> the piece of sky turns (integrated)
 *    audioSpectrumSlow -> every depth of clouds and stars glows with a band of the spectrum of its own
 *    audioSwell        -> the light of the star in the middle of each rosette, and of the gas round it
 *    voiceP            -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                         stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 *  Knobs: tubeP (which triangle), cellP (how large a rosette is), gasP (how dense the clouds are), dustP (how
 *  much dust lies before them), starsP (how many stars), hueP.  Distinct from the nebula scenes (a sky as it
 *  is) and KaleidoStarGlass (stars cut out of glass).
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

uniform float tubeP;  ///< Tube knob: which triangle, 0..1.
uniform float cellP;  ///< Cell size knob, 0..1.
uniform float gasP;   ///< Gas knob: how dense the clouds are, 0..1.
uniform float dustP;  ///< Dust knob: how much dust lies before them, 0..1.
uniform float starsP; ///< Stars knob: how many stars, 0..1.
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

uniform float photoLives;        ///< 1: the photo is a running picture (a scene in the chamber, a video), else 0.
float gMirrorFine = 0.0; ///< How much fine drawing the photo has as a whole, 0..1: mirrorGrain() finds it on its way.
float gMirrorEven = 0.0; ///< How even the photo is, 0 (it has masses of light and shade or a strong drawing) .. 9:
                         ///< mirrorGrain() for mirrorForm().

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

/**  Noise in several sizes, each turned against the one before.
 *
 * @param p  The place. (in)
 * @param n  How many sizes. (in)
 *
 * @return
 *   0..1, 0.5 in the mean.
 **/
float cloud( vec2 p, int n )
{
    float v = 0.0, a = 0.5, all = 0.0;
    mat2  m = mat2( 1.6, 1.2, -1.2, 1.6 );
    for ( int i = 0; i < n; ++i )
    {
        v += a * valueNoise2( p );
        all += a;
        p = m * p + 17.3;
        a *= 0.52;
    }
    return v / all;
}

/**  A depth of stars: round, one to a cell at most, anywhere in it.
 *
 * @param p  The place in cells. (in)
 * @param k  The share of cells with a star. (in)
 * @param w  How many cells a pixel covers. (in)
 *
 * @return
 *   x the light, a core and a soft shine round it, y a number of the star's own.
 **/
vec2 starField( vec2 p, float k, float w )
{
    vec2  c = floor( p ), f = fract( p ) - 0.5, h = hash22( c );
    float on = step( h.x, k ), mag = pow( hash21( c + 41.7 ), 5.0 );
    vec2  at = 0.62 * ( hash22( c + 9.1 ) - 0.5 );
    float d = length( f - at ), own = mix( 0.024, 0.070, mag ), r = own + 0.45 * w; // never smaller than a pixel, but
                                                                                    // then fainter
    float core = exp( -d * d / ( r * r ) ) * own * own / ( r * r ),
          glow = mag * exp( -d / 0.055 ) * smoothstep( 0.5, 0.3, max( abs( f.x ), abs( f.y ) ) );
    return vec2( on * ( core * mix( 0.9, 2.4, mag ) + 0.35 * glow ), h.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   tube = int( min( floor( 3.0 * tubeP ), 2.0 ) );
    float d = mix( 0.46, 0.72, cellP ) * ( tube == 1 ? 0.85 : 1.0 ), px = 1.0 / resolution.y;
    vec4  r = mirrorTriangle( mirrorMove( mirrorRay( p ), 1.0, 0.006 * sceneTime,
                                          0.30 * d * vec2( sin( 0.019 * sceneTime ), cos( 0.0137 * sceneTime ) ) ),
                              tube, d );
    vec3  axis = mirrorAxis( tube, d ), mean = mirrorMean(), col = vec3( 0.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 ), heart = length( r.xy );
    float drift = 0.020 * sceneTime + 0.35 * sceneAdvance;
    float near = exp( -heart / ( 0.38 * d ) ); // how close the bright star is
    // from the back to the front: gas that shines, dust that takes light, stars between them
    for ( int i = 0; i < 3; ++i )
    {
        float f = float( i ), s = 1.0 + 0.70 * f,
              turn = ( 0.010 + 0.004 * f ) * sceneTime + ( 0.05 + 0.03 * f ) * audioPhase + 1.7 * f;
        vec2  q = rot2( turn ) * ( r.xy - axis.xy ) / d * s + vec2( 3.7 * f, 9.1 ) + 6.0 * vec2( cellP, gasP )
                  + ( 0.5 + 0.25 * f ) * drift * vec2( 0.8, 0.6 );
        float band = audioSpectrumSlow[2 + 9 * i];
        vec2  stars = starField( q * 9.0 + 31.0 * f, mix( 0.35, 0.80, starsP ), 9.0 * s * px / d * r.z );
        vec3  warm = mirrorShine( mirrorTap( fract( vec2( stars.y, 0.37 + 0.2 * f ) ), 5.0 ), mean );
        col += mix( vec3( 1.0 ), warm / max( max( warm.r, max( warm.g, warm.b ) ), 0.05 ), 0.45 ) * stars.x
               * ( 0.45 + 0.9 * band ) * ( 0.45 + 0.2 * f );
        vec2  bend = vec2( cloud( 1.3 * q + 4.1, 3 ), cloud( 1.3 * q + 27.9, 3 ) ) - 0.5;
        float g = cloud( 1.9 * q + 2.6 * bend, 5 ),
              ridge = 1.0 - abs( 2.0 * cloud( 2.6 * q - 2.2 * bend.yx + 11.0, 3 ) - 1.0 );
        float gas = 0.75 * smoothstep( mix( 0.62, 0.46, gasP ), 0.90, g + 0.12 * near )
                    * ( 0.16 + 1.05 * pow( ridge, 5.0 ) );
        vec3  tint = mirrorShine( imgLod( 0.5 + 0.40 * sin( 0.9 * q.yx + 1.6 * bend + 2.1 * f ), 4.2 ), mean );
        float l = luma( tint );
        tint *= mix( 1.0, 0.45 / max( l, 0.08 ), 0.65 );
        tint *= tint / max( luma( tint ), 0.10 );
        vec3 light = tint * gas * ( 0.65 + 0.8 * band ) * ( 1.0 + ( 0.9 + 0.7 * swell ) * near );
        light /= 1.0 + 0.55 * luma( light );
        float dust = smoothstep( 0.52, 0.80, cloud( 2.2 * q + 3.4 * bend + 51.0, 3 ) ) * dustP * ( 1.0 - 0.6 * near );
        col = col * exp( -vec3( 1.5, 2.0, 2.6 ) * dust * 0.8 - 0.45 * gas ) + light;
    }
    // what the bright star threw off: two shells of gas round it, and the mirrors make a rose of them
    for ( int i = 0; i < 2; ++i )
    {
        float f = float( i ), age = ( i == 0 ? 0.34 : 0.62 ) * d * ( 1.0 + 0.05 * sin( 0.041 * sceneTime + 2.0 * f ) );
        vec2  q = rot2( 0.012 * ( 1.0 - 2.0 * f ) * sceneTime ) * ( r.xy - axis.xy ) / d;
        float lump = cloud( 3.1 * q + 7.0 * f + 0.4 * drift, 4 ),
              wisp = 1.0 - abs( 2.0 * cloud( 6.5 * q + 3.0 * lump + 19.0 * f, 3 ) - 1.0 );
        float away = ( heart - age * ( 0.62 + 0.76 * lump ) ) / d;
        float shell = exp( -away * away / ( away > 0.0 ? 0.0011 : 0.0060 ) ) * ( 0.30 + 1.3 * pow( wisp, 4.0 ) );
        vec3  tint = mirrorShine(
            mirrorTap( 0.5 + 0.38 * vec2( sin( 1.9 + 2.6 * f + 0.02 * sceneTime ), cos( 0.7 + 3.1 * f ) ), 5.0 ),
            mean );
        tint = mix( vec3( luma( tint ) ), tint, 1.5 ) / max( luma( tint ), 0.10 );
        col += max( tint, 0.0 ) * shell * ( i == 0 ? 0.42 : 0.22 ) * ( 0.7 + 0.7 * audioSpectrumSlow[4 + 10 * i] );
    }
    // the star where the mirrors meet, and smaller ones at the other two corners
    vec3 own = mirrorShine( mean, mean );
    own = mix( vec3( 1.0 ), own / max( max( own.r, max( own.g, own.b ) ), 0.05 ), 0.35 );
    float core = 0.0085 + 0.002 * swell;
    float star = 2.2 * exp( -heart * heart / ( core * core ) ) + 0.50 * exp( -heart / 0.016 )
                 + 0.10 * exp( -heart / 0.07 );
    vec2  other = tube == 0 ? d * vec2( 1.0, 0.5773503 ) : tube == 1 ? vec2( d )
                                                                     : vec2( d, 0.5773503 * d );
    float far = min( length( r.xy - other ), length( r.xy - vec2( other.x, tube == 0 ? -other.y : 0.0 ) ) );
    star += 0.55
            * ( 2.0 * exp( -far * far / ( 0.4 * core * core ) ) + 0.45 * exp( -far / 0.009 )
                + 0.05 * exp( -far / 0.045 ) );
    col += own * star * ( 0.9 + 0.5 * swell );
    col *= pow( 0.955, r.w );
    finish( mirrorVoices( col, r, axis, axis.z ) );
}
