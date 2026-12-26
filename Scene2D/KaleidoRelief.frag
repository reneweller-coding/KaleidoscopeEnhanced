#version 330 core
/*****************************************************************************\
 *                              KaleidoRelief.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO RELIEF: a goldsmith's bowl without a bottom.
 *
 *  Wreath lies round wreath, worked out of the ground: broad petals with a rounded back, pointed leaves with a
 *  sharp ridge, beads, cords and plain fillets, each a whole number of times round the middle, so that two mirrors
 *  would show nothing new.  Every petal and every leaf holds a piece of the photo as enamel, sharp and in its own
 *  colours, mirrored at the petal's rib; beads and fillets are metal in the photo's brightest colour.  The wreaths
 *  grow out of the middle and wander outwards without end, and one low lamp goes round the bowl: it lights the
 *  backs that face it, leaves long shadows behind them and runs along the rims.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance     -> the wreaths wander outwards, the lamp goes round (integrated)
 *    audioPhase       -> the photo turns in its enamel (integrated)
 *    audioSwell       -> the gloss
 *    audioKick, audioSnare -> petals and beads each light up with one of them
 *    voiceP           -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                        stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 *  Knobs: petalsP (how many petals), orderP (how the wreaths follow each other), pieceP (how much of the
 *  photo a petal holds), depthP (how high the forms stand), lampP (where the lamp begins), hueP.  Distinct
 *  from KaleidoPetalBloom (flat petals of light) and ShadedReliefPhoto (the photo itself in relief).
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 (60 .. 1200 Hz, searched above 150); held while none
                                ///< sounds.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float petalsP; ///< Petals knob: how many petals, 0..1.
uniform float orderP;  ///< Order of the chain's four stages (one of 24), 0..1.
uniform float pieceP;  ///< Stage P class knob (the photo taken apart), 0..1; 0: whole.
uniform float depthP;  ///< Depth knob, 0..1.
uniform float lampP;   ///< Lamp knob: where the lamp begins, 0..1.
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

/**  The light the eye gets used to while it looks into a chamber: the mean of what the chamber shows, mixed with the
 * whole photo's.
 *
 * @param mean  The photo's mean colour (mirrorMean()). (in)
 * @param k     The chamber's radius on the photo, as given to mirrorChamber(). (in)
 * @param w     The wandering's two phases, as given to mirrorChamber(). (in)
 *
 * @return
 *   The colour, for mirrorShine() and mirrorShade() in place of the photo's mean.
 *
 * All of the picture is made of the one chamber, so exposing for it (mirrorShine()) is even over the frame and as slow
 * as the wandering; without it a chamber in a dark corner of the photo is a dark screen for half a minute.
 **/
vec3 mirrorSeen( vec3 mean, float k, vec2 w )
{
    vec2  c = 0.5 + ( 0.495 - k ) * sin( w );
    float l = log2( 1024.0 * k ) - 1.0;
    vec3  s = mirrorTap( c, l );
    for ( int i = 0; i < 4; ++i )
    {
        float a = 0.7854 + 1.5707963 * float( i );
        s += mirrorTap( c + 0.42 * k * vec2( cos( a ), sin( a ) ), l );
    }
    return mix( mean, 0.2 * s, 0.7 );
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

/** Half the angle of a petal: the angle between the two mirrors. */
float gHalf = 0.5;
/** How the wreaths follow each other: a turn of their order. */
float gOrder = 0.0;

/**  The form of a wreath: what kind it is and how broad, in the logarithm of the radius, in which every wreath keeps
 * its size while it grows.
 *
 * @param i  The wreath in the row of eight. (in)
 *
 * @return
 *   x the kind (0 petals, 1 leaves, 2 beads, 3 a fillet, 4 a cord), y the breadth in units of a petal's half angle.
 **/
vec2 wreath( int i )
{
    if ( i == 0 )
        return vec2( 0.0, 1.55 );
    if ( i == 1 )
        return vec2( 3.0, 0.16 );
    if ( i == 2 )
        return vec2( 2.0, 0.40 );
    if ( i == 3 )
        return vec2( 3.0, 0.16 );
    if ( i == 4 )
        return vec2( 1.0, 1.45 );
    if ( i == 5 )
        return vec2( 4.0, 0.34 );
    if ( i == 6 )
        return vec2( 0.0, 0.95 );
    return vec2( 2.0, 0.26 );
}

/**  The ground at a place of the bowl.
 *
 * @param q     x the logarithm of the radius plus the way of the wreaths, y the angle. (in)
 * @param cell  Returns the place in its form: xy from the form's middle, along the radius and across, z the form's
 *              breadth, w the wreath's number, which stays with it on its way. (out)
 * @param kind  Returns the wreath's kind. (out)
 *
 * @return
 *   The height in units of a petal's half angle.
 **/
float bowl( vec2 q, out vec4 cell, out float kind )
{
    float all = 0.0, x, y = abs( mod( q.y + gHalf, 2.0 * gHalf ) - gHalf ) / gHalf, id;
    for ( int i = 0; i < 8; ++i )
        all += wreath( i ).y;
    x = q.x / gHalf;
    id = 8.0 * floor( x / all );
    x = mod( x, all );
    vec2 w = vec2( 0.0 );
    for ( int i = 0; i < 8; ++i )
    {
        w = wreath( ( i + int( gOrder ) ) % 8 );
        if ( x < w.y || i == 7 )
        {
            id += float( i );
            break;
        }
        x -= w.y;
    }
    kind = w.x;
    float t = clamp( x / w.y, 0.0, 1.0 ), h = 0.0; // 0 at the wreath's inner edge .. 1 at the outer one
    bool  other = mod( id, 2.0 ) > 0.5;            // every other wreath stands on the other mirror
    if ( other )
        y = 1.0 - y;
    cell = vec4( x - 0.5 * w.y, y, w.y, id );
    if ( kind < 0.5 || ( kind > 0.5 && kind < 1.5 ) )
    {
        // petals and leaves: one row in front, the next one between them and lower
        for ( int k = 0; k < 2; ++k )
        {
            float v = k == 0 ? y : 1.0 - y, s = k == 0 ? t : t - 0.10, b, g;
            if ( kind < 0.5 )
            {
                b = 0.99 * sqrt( max( sin( 3.14159265 * pow( clamp( s, 0.0, 1.0 ), 0.72 ) ), 0.0 ) )
                    * smoothstep( 1.0, 0.93, s );
                g = v < b
                        ? sqrt( 1.0 - v * v / ( b * b ) ) * ( 0.30 + 0.70 * s ) * ( 1.0 - 0.10 * exp( -v * v / 0.004 ) )
                        : 0.0;
            }
            else
            {
                b = 0.97 * pow( clamp( 1.0 - s, 0.0, 1.0 ), 0.62 );
                g = v < b ? ( 1.0 - v / b ) * ( 0.40 + 0.35 * s ) + 0.10 : 0.0;
            }
            g = k == 0 ? ( g > 0.0 ? 0.22 + 0.62 * g : 0.0 ) : 0.45 * g;
            if ( g > h )
            {
                h = g;
                if ( k == 1 )
                    cell = vec4( x - 0.5 * w.y, 1.0 - y, w.y, id + 0.5 );
            }
        }
    }
    else if ( kind < 2.5 )
    {
        float m = floor( 1.0 / w.y + 0.5 ), b = 0.5 / m, z = abs( mod( y + b, 2.0 * b ) - b ); // m beads to a half
                                                                                               // petal
        vec2 d = vec2( x - 0.5 * w.y, z ) / ( 0.5 * w.y * 0.94 );
        h = 0.52 * w.y * sqrt( max( 1.0 - dot( d, d ), 0.0 ) );
    }
    else if ( kind < 3.5 )
    {
        h = 0.62 * w.y * sqrt( max( 1.0 - ( 2.0 * t - 1.0 ) * ( 2.0 * t - 1.0 ), 0.0 ) ) + 0.06;
    }
    else
    {
        float s = 2.0 * t - 1.0, c = abs( fract( y * floor( 2.6 / w.y + 0.5 ) * 0.5 + 0.35 * s ) - 0.5 ) * 2.0;
        h = 0.55 * w.y * sqrt( max( 1.0 - s * s, 0.0 ) )
            * ( 0.72 + 0.28 * sqrt( max( 1.0 - ( 2.0 * c - 1.0 ) * ( 2.0 * c - 1.0 ), 0.0 ) ) );
    }
    return h;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = floor( mix( 6.0, 12.99, petalsP ) ), rho = max( length( p ), 1e-4 ),
          turn = 0.010 * sceneTime + 0.05 * audioPhase;
    gHalf = 3.14159265 / n;
    gOrder = floor( 7.99 * orderP );
    vec2  er = p / rho, et = vec2( -er.y, er.x ),
          q = vec2( log( rho ) - 0.035 * sceneTime - 0.30 * sceneAdvance + 40.0, atan( p.y, p.x ) + turn );
    vec4  cell, none;
    float kind, skip, e = 0.75 / resolution.y / rho * 1.4 + 0.0015, high = mix( 0.55, 1.05, depthP );
    float h = bowl( q, cell, kind );
    vec2  g = vec2( bowl( q + vec2( e, 0.0 ), none, skip ) - bowl( q - vec2( e, 0.0 ), none, skip ),
                    bowl( q + vec2( 0.0, e ), none, skip ) - bowl( q - vec2( 0.0, e ), none, skip ) )
              * gHalf / ( 2.0 * e );
    vec3  nrm = normalize( vec3( -high * ( g.x * er + g.y * et ), 1.0 ) );
    // the lamp goes round the bowl, low; the way to it in the bowl's own measure, in which all wreaths are of one size
    float lamp_turn = 0.05 * sceneTime + 0.9 * sceneAdvance + 6.28 * lampP;
    vec3  lamp = vec3( 0.95 * vec2( cos( lamp_turn ), sin( lamp_turn ) ), 0.50 ),
          dl = normalize( lamp - vec3( p, 0.0 ) );
    vec2  to = vec2( dot( dl.xy, er ), dot( dl.xy, et ) );
    float dark = 0.0, up = high * h * gHalf;
    for ( int i = 1; i < 9; ++i )
    {
        float s = gHalf * 0.075 * float( i ) * ( 1.0 + 0.08 * float( i ) );
        dark = max( dark, ( high * gHalf * bowl( q + to * s, none, skip ) - up - dl.z * s ) / ( 0.006 + 0.10 * s ) );
    }
    float lit = max( dot( nrm, dl ), 0.0 ) * ( 1.0 - 0.85 * smoothstep( 0.0, 1.0, dark ) ),
          swell = clamp( audioSwell, 0.0, 1.0 );
    // the enamel: a piece of the photo of its own for every wreath
    vec3  mean = mirrorMean();
    float k = mirrorPiece( 0.20, pieceP );
    vec2  wander = vec2( 0.013, 0.011 ) * sceneTime + 6.28 * vec2( hash11( cell.w ), hash11( cell.w + 7.3 ) );
    vec4  r = vec4( cell.xy, 1.0 / ( rho * gHalf ), 0.0 );
    vec3  axis = vec3( 0.0, 0.35, 0.95 ), seen = mirrorSeen( mean, k, wander );
    vec3  c = mirrorShine(
        mirrorPhoto( mirrorChamber( r, axis, k, 0.02 * sceneTime + 0.12 * audioPhase + 2.4 * cell.w, wander ), seen ),
        seen );
    vec3 gold = vec3( 0.0 );
    for ( int i = 0; i < 8; ++i )
    {
        vec3 t = mirrorTap( fract( 0.5 + float( i ) * vec2( 0.7548777, 0.5698403 ) ), 6.0 );
        gold += t * dot( t, t ) * exp( 6.0 * ( t.r - t.b ) ); // of all colours the photo has, its brightest warm one
    }
    gold = mix( gold / max( max( gold.r, max( gold.g, gold.b ) ), 1e-6 ), vec3( 1.0 ), 0.12 );
    vec3  back = reflect( vec3( 0.0, 0.0, -1.0 ), nrm );
    float gloss = max( dot( back, dl ), 0.0 ) * ( 1.0 - 0.8 * smoothstep( 0.0, 1.0, dark ) ),
          metal = kind > 1.5 ? 1.0 : 0.0, deep = smoothstep( 0.0, 0.30, h );
    float hit = metal > 0.5 ? clamp( audioSnare, 0.0, 1.0 ) : clamp( audioKick, 0.0, 1.0 );
    vec3  enamel = c * ( 0.20 + 0.25 * deep + 1.05 * lit + 0.18 * hit )
                   + 0.35 * ( 0.6 + 0.6 * swell ) * pow( gloss, 40.0 );
    vec3  plate = gold
                  * ( 0.08 + 0.18 * deep + 0.62 * lit
                      + 0.45 * luma( mirrorShine( mirrorTap( 0.5 + 0.42 * back.xy, 5.0 ), mean ) )
                      + ( 1.1 + 0.8 * swell + 0.5 * hit ) * pow( gloss, 7.0 ) );
    vec3  col = mix( enamel, plate, metal ) * mix( 0.35, 1.0, deep );
    finish( mirrorVoices( col, r, axis, 0.20 ) * smoothstep( 0.0, 0.035, rho ) );
}
