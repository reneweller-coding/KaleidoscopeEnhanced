#version 330 core
/*****************************************************************************\
 *                              KaleidoFourthDimension.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO FOURTH DIMENSION: a kaleidoscope that nobody can build.
 *
 *  Its mirrors stand in a space of four dimensions: sixty of them close to the pattern of the 600-cell, one point
 *  between them has 14,400 images, and all of them lie on a sphere without a border.  The picture is a flat cut
 *  through it that turns slowly in all four dimensions, so the stars do not only drift: they well up out of a
 *  point, part, melt into others and are gone.  Every line of the picture is a piece of a circle and every mirror
 *  an exact one.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance     -> the cut turns through the fourth dimension (integrated)
 *    audioHarmAdvance -> chord changes carry the panes on to another part of the photo (integrated)
 *    audioSpectrumSlow -> every order of reflections glows with bands of its own
 *    audioSwell       -> the light in the lines
 *
 *  Knobs: sizeP (how large the stars are), starP (the stars' spikes, from blunt to sharp), depthP (how far the
 *  cut lies from the middle), pieceP (how much of the photo a pane shows), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;            ///< Snare envelope, 0..1.
uniform float audioHat;              ///< Hi-hat / cymbal onset envelope, 0..1.
uniform vec3 startSeed; ///< Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music
                        ///< nor the " "modulation moves them, as they move the knobs.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float starP;  ///< Star knob: the stars' spikes, from blunt to sharp, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float pieceP; ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
uniform sampler2D texEndless0; ///< The photo in tex0 with its surroundings
uniform sampler2D texEndless1; ///< The photo in tex1 with its surroundings
uniform vec4      endlessAmt;  ///< How much of its tile each of the four shows, 0 (mirrored at the edge) .. 1

/**  The photo t at uv, e its tile and on how much of that it shows.
 *
 * @param t    The photo. (in)
 * @param e    Its tile of 2 x 2 photos. (in)
 * @param on   How much of that it shows, 0..1. (in)
 * @param uv   The point. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The colour, and the depth map (w).
 **/
vec4 photoTap( sampler2D t, sampler2D e, float on, vec2 uv, float lod )
{
    float w = on;
    vec4  c = vec4( 0.0 );
    if ( w < 1.0 )
        c = textureLod( t, mirrorUV( uv ), lod ) * ( 1.0 - w );
    if ( w > 0.0 )
        c += textureLod( e, 0.5 * uv, lod ) * w;
    return c;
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
    return ( interpolation * photoTap( tex0, texEndless0, endlessAmt.x, uv, lod )
             + ( 1.0 - interpolation ) * photoTap( tex1, texEndless1, endlessAmt.y, uv, lod ) )
        .rgb;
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
        return photoTap( tex0, texEndless0, endlessAmt.x, p, l ).rgb;
    if ( interpolation <= 0.0 )
        return photoTap( tex1, texEndless1, endlessAmt.y, p, l ).rgb;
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

/**  The way of the chamber: it travels THROUGH the photo, on and on, so that new things keep coming in at one mirror
 * and go out at the other.
 *
 * @param id  Which chamber of the picture, 0..1: every one begins somewhere else and takes a way of its own. (in)
 *
 * @return
 *   Where the chamber's middle is, in photos.
 *
 * The first kaleidoscope of 2015 swept its wedge over the whole photo and had it filled anew within seconds; those of
 * December 2026 swayed by a twentieth of the photo within minutes and seemed to stand still (26.12.2026). The way has
 * no end: beyond its edge the photo goes on with pieces of itself (photoTap()).  It winds a little, so that it comes by
 * the same place at another height each time.  The music sets the pace -- a lively piece carries the chamber three
 * times as fast as a drone, a change of the harmony a step ahead -- and nothing ever carries it back.
 *
 * Where it begins and where it goes belongs to one start of the scene (startSeed) and not to the scene's knobs: the
 * music plays those, and a direction that turns a little is a leap of photos once the way is long.
 **/
vec2 mirrorWay( float id )
{
    float s = 0.018 * sceneTime + 0.30 * sceneAdvance + 0.05 * audioHarmAdvance, a = 6.2831853 * ( id + startSeed.x );
    vec2  d = vec2( cos( a ), sin( a ) );
    return vec2( 4.7 * startSeed.y + 3.1 * id, 5.3 * startSeed.z + 7.7 * id ) + s * d
           + 0.15 * sin( 2.3 * s + 6.0 * startSeed.y ) * vec2( -d.y, d.x );
}

/**  What the music does to the things in the chamber: it changes their form, and through the mirrors the form of
 * every star.
 *
 * @param q  The place in the chamber, a disc of radius 1. (in)
 *
 * @return
 *   The place whose things are seen there.
 *
 * The mirrors stand still, so does the rim: no beat moves the picture as a whole. - the kick brings what lies in the
 * middle nearer, so that the petals swell; - the snare turns the middle against the rim; - the hi-hat frets every edge;
 * - the glass lies in waves, one for each part of the spectrum: long ones by the bass, short ones by the treble; they
 * wander with the music and are gone in silence.
 **/
vec2 mirrorPlay( vec2 q )
{
    float heart = 1.0 - smoothstep( 0.0, 1.3, length( q ) ), t = 0.34 * clamp( audioSnare, 0.0, 1.0 ) * heart;
    q = ( 1.0 - 0.24 * clamp( audioKick, 0.0, 1.0 ) * heart ) * ( cos( t ) * q + sin( t ) * vec2( -q.y, q.x ) );
    for ( int i = 0; i < 4; ++i )
    {
        float k = float( i ), f = 2.4 * exp2( 0.8 * k ), a = 2.4 * k + 0.6;
        vec2  d = vec2( cos( a ), sin( a ) ); // across its way: a wave shears and never zooms
        q += 0.34 / f * clamp( audioSpectrumSlow[2 + 7 * i], 0.0, 1.0 )
             * sin( f * dot( d, q ) + 1.9 * k + 1.6 * sceneAdvance ) * vec2( -d.y, d.x );
    }
    return q + 0.012 * clamp( audioHat, 0.0, 1.0 ) * sin( 26.0 * q.yx + vec2( 0.0, 1.7 ) );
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

/**  The light of one order of reflections: every order glows with bands of the music's spectrum, the star in the
 * middle with the lowest, the farthest images with the highest.
 *
 * @param n  The reflections. (in)
 * @param k  How strongly, 0..1. (in)
 *
 * @return
 *   A factor round 1.
 **/
float mirrorOrder( float n, float k )
{
    int i = int( clamp( 2.0 * n, 0.0, 30.0 ) );
    return 1.0 + k * ( 0.5 * ( audioSpectrumSlow[i] + audioSpectrumSlow[i + 1] ) - 0.4 );
}

/// The walls between which a place of the four-dimensional sphere is folded: the group of the 600-cell, sixty mirrors.
const vec4 MirrorFourWall[4] = vec4[4]( vec4( -0.5, 0.5, -0.5, 0.5 ), vec4( -0.5, 0.5, 0.5, -0.5 ),
                                        vec4( 0.5, -0.8090170, 0.0, 0.3090170 ),
                                        vec4( 0.8090170, 0.3090170, 0.0, -0.5 ) );
/// The corner opposite to each of them.
const vec4 MirrorFourCorner[4] = vec4[4]( vec4( 0.2628656, 0.4253254, 0.5257311, 0.6881910 ),
                                          vec4( 0.2185080, 0.3535534, 0.7071068, 0.5720614 ),
                                          vec4( 0.2886751, 0.2886751, 0.6454972, 0.6454972 ), vec4( 0.5 ) );

/**  The product of two quaternions: a turn of the four-dimensional sphere.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   a times b.
 **/
vec4 mirrorQuat( vec4 a, vec4 b )
{
    return vec4( a.w * b.xyz + b.w * a.xyz + cross( a.xyz, b.xyz ), a.w * b.w - dot( a.xyz, b.xyz ) );
}

/**  A place on the four-dimensional sphere and the two steps to the neighbouring pixels, folded between the four
 * walls.
 *
 * @param x  The place; between the walls afterwards. (in,out)
 * @param a  The step to the right; reflected with it. (in,out)
 * @param b  The step up; reflected with it. (in,out)
 *
 * @return
 *   How many mirrors it took.
 **/
float mirrorFour( inout vec4 x, inout vec4 a, inout vec4 b )
{
    float n = 0.0;
    for ( int i = 0; i < 16; ++i )
    { // the farthest image takes sixty mirrors, fifteen rounds
        float m = n;
        for ( int j = 0; j < 4; ++j )
        {
            vec4  s = MirrorFourWall[j];
            float d = dot( x, s );
            if ( d < 0.0 )
            {
                x -= 2.0 * d * s;
                a -= 2.0 * dot( a, s ) * s;
                b -= 2.0 * dot( b, s ) * s;
                n += 1.0;
            }
        }
        if ( n == m )
            break;
    }
    return n;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float zoom = mix( 0.85, 1.35, sizeP ), go = 0.016 * sceneTime + 0.22 * sceneAdvance;
    // the plane as a sphere (stereographic), the sphere as a cut through the one of four dimensions
    vec2  q = zoom * p;
    float l = dot( q, q ), g = 1.0 / ( 1.0 + l ), h = mix( -0.35, 0.35, depthP ), c = sqrt( 1.0 - h * h );
    vec4  x = vec4( c * vec3( 2.0 * q, l - 1.0 ) * g, h );
    float px = zoom / resolution.y, k = 2.0 * g * g * c * px;
    vec4  a = k * vec4( 1.0 + l - 2.0 * q.x * q.x, -2.0 * q.x * q.y, 2.0 * q.x, 0.0 ),
          b = k * vec4( -2.0 * q.x * q.y, 1.0 + l - 2.0 * q.y * q.y, 2.0 * q.y, 0.0 );
    vec4  u = vec4( sin( go ) * normalize( vec3( 0.31, 0.52, 0.80 ) ), cos( go ) ),
          v = vec4( sin( 0.618 * go + 1.0 ) * normalize( vec3( 0.71, -0.42, 0.33 ) ), cos( 0.618 * go + 1.0 ) );
    x = mirrorQuat( mirrorQuat( u, x ), v );
    a = mirrorQuat( mirrorQuat( u, a ), v );
    b = mirrorQuat( mirrorQuat( u, b ), v );
    float n = mirrorFour( x, a, b );
    // the place between the walls by its distance to each, 1 in the corner opposite
    vec4 w, wa, wb;
    for ( int i = 0; i < 4; ++i )
    {
        vec4  s = MirrorFourWall[i];
        float o = 1.0 / dot( s, MirrorFourCorner[i] );
        w[i] = o * dot( x, s );
        wa[i] = o * dot( a, s );
        wb[i] = o * dot( b, s );
    }
    // three stars, each a plane between the walls: the great one round the corner 3, the small one in it, the one round
    // the corner 1
    float sharp = mix( 0.6, 2.2, starP );
    vec4  e0 = vec4( 0.0, -sharp, -1.2 * sharp, 1.0 ), e1 = vec4( -1.4, -1.4, -1.4, 1.0 ),
          e2 = vec4( -1.1, 1.0, 0.0, -1.1 * sharp );
    float f0 = dot( e0, w ), f1 = dot( e1, w ), f2 = dot( e2, w );
    vec3  s = vec3( length( vec2( dot( e0, wa ), dot( e0, wb ) ) ), length( vec2( dot( e1, wa ), dot( e1, wb ) ) ),
                    length( vec2( dot( e2, wa ), dot( e2, wb ) ) ) );
    vec3  f = vec3( f0, f1, f2 ) / max( s, 1e-6 ); // in pixels
    // each star its own piece of the photo
    int  part = f1 > 0.0 ? 0 : f0 > 0.0 ? 1
                           : f2 > 0.0   ? 2
                                        : 3;
    vec3 mean = mirrorMean(), col = vec3( 0.0 );
    vec2 wander = mirrorWay( 0.27 * float( part ) );
    vec4 o = MirrorFourCorner[( part < 2 ? 3 : part == 2 ? 1
                                                         : 0 )];
    vec4 e = normalize( MirrorFourCorner[( part < 2 ? 0 : 3 )] - dot( o, MirrorFourCorner[( part < 2 ? 0 : 3 )] ) * o );
    vec4 t = MirrorFourCorner[2];
    t = normalize( t - dot( t, o ) * o - dot( t, e ) * e );
    float big = mix( 0.25, 0.6, pieceP ) / 0.45;
    mat2  m = rot2( 0.02 * sceneTime + 1.3 * float( part ) );
    vec2  uv = 0.5 + wander + 0.45 * big * ( m * mirrorPlay( vec2( dot( x, e ), dot( x, t ) ) / 0.45 ) ),
          ua = big * m * vec2( dot( a, e ), dot( a, t ) ), ub = big * m * vec2( dot( b, e ), dot( b, t ) );
    vec3  pic = imgLod( uv, max( log2( 1024.0 * max( length( ua ), length( ub ) ) ) - 0.5, 0.0 ) );
    col = mirrorShine( pic, mean ) * ( part == 0 ? 1.15 : part == 1 ? 0.9
                                                      : part == 2   ? 0.75
                                                                    : 0.45 );
    float line = min( abs( f.y ), f1 > 0.0 ? 1e6 : min( abs( f.x ), f0 > 0.0 ? 1e6 : abs( f.z ) ) ) / resolution.y;
    float gold = 1.0 - smoothstep( 0.0012, 0.0012 + 1.5 / resolution.y, line );
    col = mix( col, vec3( 1.0, 0.82, 0.5 ) * ( 0.7 + 0.5 * audioSwell ), gold );
    finish( col * mirrorOrder( 0.12 * n, 0.5 ) );
}
