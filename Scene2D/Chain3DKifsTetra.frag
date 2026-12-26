#version 330 core
/*****************************************************************************\
 *                              Chain3DKifsTetra.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAIN3DKIFSTETRA: a raymarched world built from a chain of continuous 3D space transforms -- a
 *  Sierpinski-tetrahedron fractal: tetrahedral mirror folds, a turning axis and a doubling scale, repeated three
 *  times, the photo laid over the whole structure (17.10.2026: four rounds and a texture per block were restless).
 *
 *  We fly slowly through it; the surfaces are textured with the photograph read through a 2D transform chain of its
 *  own (triplanar), lit and fogged. Every stage is continuous, so the structure morphs without jumps. Endless,
 *  mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the folds turn (integrated)
 *    audioSwell      -> the bodies thicken (slow; the spread until 04.12.2026)
 *    audioKick       -> the rims flare (light)
 *    audioMode       -> the light: cool in minor, warm in major
 *    audioSwell      -> the fog glow, the colour saturation and the width of the flight tube (slow)
 *    audioPhase      -> the surface colours wander (integrated, jump-free)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: styleP (photo surface / glowing rims), speedP (flight speed), detailP (texture sharpness), paletteP
 *  (photo colours / a colour field
 *  following the 2D chain), camP (the first gaze: ahead, ahead-right or -left, slanted down or up,
 *  floating, ahead-right and up -- the scene pans on every few minutes), hueP.
 *  ChainPhotoOnly (chain_classes.PHOTO_ONLY, set since 17.10.2026): only the photo -- styleP and paletteP have no
 *  effect.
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
uniform float audioSpread;      ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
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

uniform float styleP;   ///< Look knob, 0..1.
uniform float speedP;   ///< Speed knob, 0..1.
uniform float detailP;  ///< Detail knob, 0..1.
uniform float paletteP; ///< Palette knob: photo colours .. colour field, 0..1.
uniform float camP;     ///< Camera knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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


// ---- the voices of the music: one role each (plan 26.11.2026) ----
uniform float voiceP; ///< Strength of the voices' roles, 0..1 (0: the scene as it was; set by an expr element in the
                      ///< preset).

/**  The voices of the music as light on parts of the picture, one role each, the same in every scene: the kick pulses
 * the bright form, the snare lights a ring of the picture, the hi-hat a fine glitter on its light parts, the
 * melody's height a soft band across it, the stereo balance the weight of left against right, the build-up the
 * tension (contrast up, the light closing in), the bar phase a beam that wanders once round per bar.
 *
 * @param col  The scene's colour before the house finish. (in)
 * @param p    The centred screen position (screenP()). (in)
 *
 * @return
 *   The colour with the voices' light; col itself while voiceP is 0.
 *
 * Every role scales the picture's own colours -- no colour, line or edge of its own -- so the chain labs stay "only the
 * photo" (the user's decision of 17.10.2026, chain_classes.PHOTO_ONLY).
 **/
vec3 voiceRoles( vec3 col, vec2 p )
{
    if ( voiceP <= 0.0 )
        return col;
    float k = clamp( voiceP, 0.0, 1.0 );
    float l = luma( max( col, 0.0 ) );
    float r = length( p );
    // kick: the bright form pulses (the highlights more than the shadows)
    col *= 1.0 + 0.12 * k * clamp( audioKick, 0.0, 1.0 ) * smoothstep( 0.15, 0.7, l );
    // snare: a ring of the picture lights up in its own colours; the ring wanders slowly with the music's advance. Wide
    // and soft since 24.12.2026 (0.035 of the height at 55 % until then): in calm music, where audioSnare follows the
    // notes that begin and stands for seconds, the narrow one lay on the picture like a drawn circle.
    float rr = 0.27 + 0.05 * sin( 0.21 * sceneAdvance + 0.4 );
    float ring = exp( -( r - rr ) * ( r - rr ) / ( 0.11 * 0.11 ) );
    col *= 1.0 + 0.30 * k * clamp( audioSnare, 0.0, 1.0 ) * ring;
    // hi-hat: a fine glitter -- the picture glints at round, jittered points (cells of 1/90 of the height), so it
    // sparkles where it is light; every point with a weight of its own that changes slowly, the field drifting with
    // the music's advance
    vec2  g = p * 90.0 + vec2( 0.37, 0.11 ) * sceneAdvance;
    vec2  gc = floor( g );
    vec2  gf = fract( g ) - 0.5 - 0.5 * ( hash22( gc ) - 0.5 );
    float pt = step( 0.84, hash21( gc + 17.0 ) ) * smoothstep( 0.24, 0.06, length( gf ) );
    float tw = 0.5 + 0.5 * sin( 6.2831853 * hash21( gc + 5.0 ) + 0.9 * sceneAdvance );
    col *= 1.0 + 0.9 * k * clamp( audioHat, 0.0, 1.0 ) * pt * tw;
    // melody: a soft band of light whose height follows the melody (high notes high), while a melody sounds
    float by = mix( -0.32, 0.32, clamp( audioMelodyPitch, 0.0, 1.0 ) );
    float band = exp( -( p.y - by ) * ( p.y - by ) / ( 0.09 * 0.09 ) );
    col *= 1.0 + 0.16 * k * clamp( audioMelodyConf, 0.0, 1.0 ) * band;
    // stereo: the side the sound leans to is the heavier, brighter side (the balance is a second-long average)
    float sx = clamp( p.x / ( 0.5 * resolution.x / resolution.y ), -1.0, 1.0 );
    col *= 1.0 + 0.14 * k * clamp( audioStereoBal, -1.0, 1.0 ) * sx;
    // build-up: the tension rises towards the drop -- more contrast, and the light closes in on the middle
    float bu = k * clamp( audioBuildUp, 0.0, 1.0 );
    col = max( mix( vec3( 0.3 ), col, 1.0 + 0.35 * bu ), 0.0 ) * ( 1.0 - 0.3 * bu * smoothstep( 0.2, 0.75, r ) );
    // bar phase: a beam of light wanders once round the middle per bar (only while music plays)
    float beam = pow( 0.5 + 0.5 * cos( atan( p.y, p.x + 1e-6 ) - 6.2831853 * audioBarPhase ), 8.0 )
                 * smoothstep( 0.05, 0.35, r );
    col *= 1.0 + 0.12 * k * beam * smoothstep( 0.03, 0.2, audioLevel );
    return col;
}


// ---- composable continuous transforms (photo space, centre 0.5) ----
/**  Every stage may be followed by mirrorUV: it is continuous and periodic with the photo's mirror period 2, so
 * stages whose output jumps by whole periods (log-polar at the atan cut) stay seamless, in any order and any
 * number.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the transform. (in)
 * @param sides  Number of mirror wedges. (in)
 * @param rot    Turn of the folded angle (radians). (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tKaleido( vec2 uv, vec2 c, float sides, float rot )
{
    vec2  d = uv - c;
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec ) + rot;
    return c + length( d ) * vec2( cos( a ), sin( a ) );
}
/**  Log-polar spiral about c (arms, scale; zoom runs it inward): an endless zoom.
 *
 * @param uv     The coordinate. (in)
 * @param c      Centre of the spiral. (in)
 * @param arms   Spiral arms (even: seamless when mirrored). (in)
 * @param scale  Scale of the log radius. (in)
 * @param zoom   Zoom phase; running it moves inward. (in)
 *
 * @return
 *   The transformed coordinate.
 **/
vec2 tSpiral( vec2 uv, vec2 c, float arms, float scale, float zoom )
{
    vec2  d = uv - c;
    float a = atan( d.y, d.x );
    // both outputs jump by even integers at the cut (arms even) -> seamless after mirrorUV
    return vec2( log( max( length( d ), 1e-5 ) ) * scale - zoom + a / 3.14159265, a / 3.14159265 * arms * 0.5 );
}
// ---- round 7 (23.10.2026): forty more transforms for the flat chain labs ----
// ---- variants (24.10.2026): a hundred looks for every class of this round ----
/** The variant of the class in use: -1 for variant 0 (the original look), else a hash of its number, 0..1 (set by the
 * stage through chainSetVar() before it calls a class). */
float gVar = 0.0;
/** The variant's first four pseudo-random numbers, 0..1 (all 0.5 for variant 0). */
vec4 gVa = vec4( 0.5 );
/** The variant's last four pseudo-random numbers, 0..1 (all 0.5 for variant 0). */
vec4 gVb = vec4( 0.5 );
/// @cond
vec2 chain( vec2 p );
/// @endcond
/** @{ */
vec2 gChainM, gChainDx, gChainDy; ///< mirrored chain coordinate of this pixel and its derivatives per pixel
/** @} */
const bool ChainPhotoOnly = true; ///< only the photos' own textures: no line looks, no colour field
                                  ///< (chain_classes.PHOTO_ONLY)

// ---- composable continuous 3D space transforms (for raymarched fields) ----
// Each stage is continuous; stages that scale space multiply gDR so the
// distance estimate stays conservative.  gP keeps the final folded point
// (used to texture the surface with the kaleidoscoped photo).
float gDR = 1.0;        ///< Running scale factor of the folds (divides the distance estimate).
vec3  gP = vec3( 0.0 ); ///< The point the distance field was last evaluated at (scaled; textures the surface).
/**  Rotation of p about an axis.
 *
 * @param p     The point. (in)
 * @param axis  The axis (normalised here). (in)
 * @param a     The angle in radians. (in)
 *
 * @return
 *   The rotated point.
 **/
vec3 fRot( vec3 p, vec3 axis, float a )
{
    axis = normalize( axis );
    float c = cos( a ), s = sin( a );
    return p * c + cross( axis, p ) * s + axis * dot( axis, p ) * ( 1.0 - c );
}
/**  Tetrahedral mirror symmetry.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fTetra( vec3 p )
{
    if ( p.x + p.y < 0.0 )
        p.xy = -p.yx;
    if ( p.x + p.z < 0.0 )
        p.xz = -p.zx;
    if ( p.y + p.z < 0.0 )
        p.zy = -p.yz;
    return p;
}
/**  Scale and offset step of a fold (tracks the distance derivative gDR).
 *
 * @param p       The point. (in)
 * @param s       Scale factor. (in)
 * @param offset  Offset subtracted after scaling. (in)
 *
 * @return
 *   The scaled point (gDR scaled along).
 **/
vec3 fScale( vec3 p, float s, vec3 offset )
{
    gDR *= abs( s );
    return p * s - offset;
}
/**  Mirrored repetition (triangle wave: continuous), period 4c per axis.
 *
 * @param p  The point. (in)
 * @param c  Half the period per axis. (in)
 *
 * @return
 *   The transformed point (gDR tracks the scale).
 **/
vec3 fRepeat( vec3 p, vec3 c )
{
    return c * ( abs( mod( p / c - 1.0, 4.0 ) - 2.0 ) - 1.0 );
}
/**  Signed distance to a box of half size b.
 *
 * @param p  The point. (in)
 * @param b  Half size of the box. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdBox3( vec3 p, vec3 b )
{
    vec3 q = abs( p ) - b;
    return length( max( q, 0.0 ) ) + min( max( q.x, max( q.y, q.z ) ), 0.0 );
}
/// @cond
float field3( vec3 p );
/// @endcond
vec3 gCam = vec3( 0.0 ); ///< The camera position this frame.
// Collision-free flight: the camera follows a winding path through the field, and a
// tube around that path is carved out of every body (soft edges, so the cut faces
// read as sculpted walls).  The path depends only on z, so the carve is stateless.
float gPathAmp = 1.0; ///< how far the path winds (a scene may shrink it)
float gTube = 0.45;   ///< tube radius
float gSide = 0.0;    ///< how far the gaze looks out of a side window (0 ahead .. 1): see gazeDir
float gWorldK = 1.0;  ///< the world's scale: the field's structures 1/gWorldK as large around the same camera
float gThin = 0.0;    ///< how far the matter is thinned on the flight path (fading out over 1.4 units)
/**  The camera path's x/y offset at depth z.
 *
 * @param z  Depth along the flight. (in)
 *
 * @return
 *   The path's x/y offset.
 **/
vec2 camPathXY( float z )
{
    return gPathAmp
           * vec2( 1.1 * sin( z * 0.11 ) + 0.4 * sin( z * 0.23 + 1.3 ),
                   0.8 * sin( z * 0.083 + 0.7 ) + 0.3 * cos( z * 0.19 ) );
}
/**  Smooth maximum of two distances (blend width k).
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth maximum.
 **/
float smaxK( float a, float b, float k )
{
    float h = clamp( 0.5 - 0.5 * ( b - a ) / k, 0.0, 1.0 );
    return mix( b, a, h ) + k * h * ( 1.0 - h );
}
/**  The world's distance field with the flight tube carved out.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float fieldD( vec3 p )
{
    gDR = 1.0;
    // The field at gWorldK times the position: its structures 1/gWorldK as large while the camera's tube, near
    // carve and flight keep their size -- the camera keeps its distance to more, smaller structures.
    float d = field3( p * gWorldK ) / gWorldK;
    float r = length( p.xy - camPathXY( p.z ) );
    // Thinning: toward the flight path the matter is eroded (its surface moved inward by up to gThin), so bodies
    // near the camera become slender and open the view into the depth instead of being cut into broad, alike faces
    // by the tube (17.10.2026).  Slope at most 1.5 * gThin / 1.4: with gThin 0.25 the distance stays conservative
    // enough under the march's 0.8.  It ends within 1.4: the worlds round the flight axis (helix, polar ring, roll)
    // keep their rings.  Looking out of a side window it fades along the flight like the tube.
    float thin = gThin * ( 1.0 - smoothstep( 0.0, 1.4, r ) );
    if ( gSide > 0.0 )
        thin *= 1.0 - gSide * smoothstep( 3.0, 6.0, abs( p.z - gCam.z ) );
    d += thin;
    float tube = max( gTube - r, -1.0 );
    // Looking out of a side window the tube is carved only around the camera
    // (it fades out 3..6 along the flight): carved along the whole path it
    // showed from the side as a dark channel winding off.  The fade is gentle
    // (slope below 0.5, tube clamped at -1), so the distance stays conservative.
    if ( gSide > 0.0 )
        tube = mix( tube, -1.0, gSide * smoothstep( 3.0, 6.0, abs( p.z - gCam.z ) ) );
    return max( smaxK( d, 0.8 * tube, 0.15 ), 0.3 - length( p - gCam ) );
}
/**  The camera frame at depth z: on the path, looking at the path ahead.
 *
 * @param z   Depth along the flight. (in)
 * @param ro  Receives the camera position. (out)
 *
 * @return
 *   The camera frame (right, up, forward), banked into the curves.
 **/
mat3 camFrame( float z, out vec3 ro )
{
    ro = vec3( camPathXY( z ), z );
    vec3 ta = vec3( camPathXY( z + 2.0 ), z + 2.0 );
    vec3 fw = normalize( ta - ro );
    // Bank into the curves: the roll follows the path's sideways curvature at
    // this depth -- a function of position only, like a road, never of loudness.
    vec2  curv = camPathXY( z + 1.5 ) - 2.0 * camPathXY( z ) + camPathXY( z - 1.5 );
    float roll = clamp( -curv.x * 1.6, -0.3, 0.3 );
    vec3  up = vec3( sin( roll ), cos( roll ), 0.0 );
    vec3  rt = normalize( cross( up, fw ) );
    return mat3( rt, cross( fw, rt ), fw );
}
// The gaze: where the camera looks relative to its flight.  Straight ahead
// shows the vanishing point -- a dark opening the eye keeps flying into -- so
// that is only one of seven; the others look diagonally, the vanishing point
// just outside the picture, so the depth of the flight stays in view:
//   0 ahead, 1 ahead-right (the world slides past with parallax),
//   2 slanted down ahead, 3 ahead-left, 4 slanted up, 5 floating (the
//   flight nearly stops, the gaze sways slowly from side to side),
//   6 ahead-right and up.
// The side windows looked across the flight (77 degrees), the slants 45
// degrees down or up, and gaze 6 was orthographic (a cross-section sliding
// past): each filled the picture with one wall of the world (17.10.2026).
// In the app the camera host (camHost) picks the gazes and integrates the
// flight (camZ, slower in some gazes -- EffectShader::stepChainCam keeps the
// speed table); elsewhere (editor renders) the knob picks the first gaze and
// the scene pans on to the next every ~4 minutes.  Time only, never the music:
// the camera does not follow the audio.
uniform float camHost; ///< 1: the app drives the camera (camZ, camGaze)
uniform float camZ;    ///< the flight position along the path
uniform vec3  camGaze; ///< (gaze shown, gaze panned to, pan 0..1)
/**  (yaw, pitch, carve the tube only near the camera)
 *
 * @param k     Gaze variant (taken modulo 7). (in)
 * @param time  The scene's time. (in)
 *
 * @return
 *   Yaw, pitch, orthographic share, and whether to carve the tube only near the camera.
 **/
vec3 gazeAngles( float k, float time )
{
    float i = mod( k, 7.0 );
    // Never along a lattice axis: rays grazing whole rows of bodies take the most march steps.
    if ( i > 5.5 )
        return vec3( 0.6, 0.32, 1.0 );
    if ( i > 4.5 )
        return vec3( 1.0 * sin( 0.017 * time ), 0.25 + 0.15 * sin( 0.019 * time ), 1.0 );
    if ( i > 3.5 )
        return vec3( -0.3, 0.5, 0.0 );
    if ( i > 2.5 )
        return vec3( -0.8, 0.06, 1.0 );
    if ( i > 1.5 )
        return vec3( 0.3, -0.5, 0.0 );
    if ( i > 0.5 )
        return vec3( 0.8, -0.06, 1.0 );
    return vec3( 0.0 );
}
/**  Turns a direction by the gaze angles (yaw, pitch).
 *
 * @param v  The direction. (in)
 * @param a  The gaze angles (yaw, pitch) in radians. (in)
 *
 * @return
 *   The turned direction.
 **/
vec3 gazeTurn( vec3 v, vec2 a )
{
    v.yz = rot2( a.y ) * v.yz;
    v.xz = rot2( -a.x ) * v.xz;
    return v;
}
/**  The camera's flight position (the app's integrated one, or gT).
 *
 * @param gt  The scene's own time (used without a host camera). (in)
 *
 * @return
 *   The camera's position along the flight.
 **/
float camFlight( float gt )
{
    return camHost > 0.5 ? camZ : gt;
}
/**  The ray direction of pixel p.
 *
 * @param p     The pixel's centred coordinate. (in)
 * @param cam   The gaze knob, 0..1 (without a host camera). (in)
 * @param time  The scene's time. (in)
 * @param cf    The camera frame. (in)
 *
 * @return
 *   The ray direction (unit length).
 **/
vec3 gazeDir( vec2 p, float cam, float time, mat3 cf )
{
    float k0, k1, f;
    if ( camHost > 0.5 )
    {
        k0 = camGaze.x;
        k1 = camGaze.y;
        f = smoothstep( 0.0, 1.0, camGaze.z );
    }
    else
    {
        float g = floor( clamp( cam, 0.0, 0.999 ) * 7.0 ) + 0.004 * time;
        k0 = floor( g );
        k1 = k0 + 1.0;
        f = smoothstep( 0.75, 1.0, fract( g ) );
    }
    vec3 a0 = gazeAngles( k0, time ), a1 = gazeAngles( k1, time );
    a1.x += 6.2831853 * floor( ( a0.x - a1.x ) / 6.2831853 + 0.5 ); // pan the shorter way round
    vec3 a = mix( a0, a1, f );
    a.xy += vec2( 0.12 * sin( 0.031 * time ), 0.08 * sin( 0.023 * time + 1.0 ) );
    gSide = a.z;
    return cf * gazeTurn( normalize( vec3( p, 1.1 ) ), a.xy );
}
/**  Surface normal of the world by a tetrahedron of differences.
 *
 * @param p  The surface point. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 normal3( vec3 p )
{
    const vec2 e = vec2( 0.0015, -0.0015 );
    return normalize( e.xyy * fieldD( p + e.xyy ) + e.yyx * fieldD( p + e.yyx ) + e.yxy * fieldD( p + e.yxy )
                      + e.xxx * fieldD( p + e.xxx ) );
}
/** @{ */
float gT, gSpread, gRot; ///< gT: The chain's (or scene's) time this frame; gSpread: The spectral spread this frame,
                         ///< 0..1; gRot: The rotation phase this frame.
/** @} */
/**  The world's distance field (folded lattice of bodies).
 *
 * @param p  The point. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float field3( vec3 p )
{
    p = fScale( p, 0.45, vec3( 0.0 ) );
    p = fRepeat( p, vec3( 1.3 ) );
    vec3 p0 = p;
    for ( int i = 0; i < 3; ++i )
    {
        p = fTetra( p );
        p = fRot( p, vec3( 1.0, 1.0, 0.0 ), gRot );
        p = fScale( p, 2.0, vec3( 1.0 ) );
    }
    gP = p0 * 1.2;
    return sdBox3( p, vec3( 1.1 + 0.3 * gSpread ) ) / gDR;
}
/**  The surface colouring: a 2D chain of its own, applied triplanarly.
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The coordinate after the chain.
 **/
vec2 chain( vec2 uv )
{
    uv = tSpiral( uv, vec2( 0.5 ), 4.0, 1.0, gT * 0.3 );
    uv = mirrorUV( uv );
    uv = tKaleido( uv, vec2( 0.5 ), 6.0, gRot );
    return uv;
}
/**  The palette's base hue: the knob, wandering with the music (integrated, jump-free), shifted by the mode.
 *
 * @return
 *   The base hue, in turns (unwrapped).
 **/
float chainHue0()
{
    return hueP * 0.159 + 0.06 * audioPhase + 0.004 * sceneTime + 0.3 * clamp( audioMode, 0.0, 1.0 );
}
/**  A glow colour for the rims and the fog: the surface's own colour (the photo's, at its own saturation) brought up
 * to full brightness, tinted by the base hue where the surface is grey.
 *
 * @param own  The surface's own colour, a little of which the glow keeps. (in)
 * @param dh   Offset from the base hue, in turns. (in)
 *
 * @return
 *   The glow colour (RGB).
 *
 * glowColour() ran an fbm hue field over the screen and cubed the photo's colour into neon; the first calm version
 * (17.10.2026) gave every rim one hue.
 **/
vec3 calmGlow( vec3 own, float dh )
{
    // The chroma over a brightness floor: brought up to full brightness, a dark patch's noise would be a strong hue.
    float mx = max( own.r, max( own.g, own.b ) );
    float s = ( mx - min( own.r, min( own.g, own.b ) ) ) / max( mx, 0.25 );
    vec3  o = mix( vec3( 1.0 ), own / max( mx, 1e-3 ), clamp( s * 2.0, 0.0, 1.0 ) );
    if ( ChainPhotoOnly )
        return o; // the surface's own colour only, grey where it is grey
    vec3 g = hsv2rgb( vec3( fract( chainHue0() + dh ), 0.5 + 0.2 * clamp( audioSwell, 0.0, 1.0 ), 1.0 ) );
    return mix( g, o, 0.5 + 0.4 * smoothstep( 0.06, 0.3, s ) );
}
/**  How much of the colour field the surfaces take (none with ChainPhotoOnly: the photos' own textures, 17.10.2026).
 *
 * @return
 *   The colour field's share, 0..0.9.
 **/
float chainPal()
{
    return ChainPhotoOnly ? 0.0 : 0.2 + 0.7 * clamp( paletteP, 0.0, 1.0 );
}
/**  A dark photo lifted (17.10.2026): with only the photo's own colours a dark photo left the whole world dark.
 *
 * @return
 *   The factor on the photo's colour, 1 and more (1 without ChainPhotoOnly).
 *
 * Its mean brightness (the last mip) is brought toward 0.32, at most 2.6 times (1.8 until 26.12.2026).
 **/
float photoGain()
{
    return ChainPhotoOnly ? clamp( 0.32 / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ), 1.0, 2.6 ) : 1.0;
}
/**  One plane: the photo through the chain, plus a colour field that follows the chain's own coordinates (mirrorUV
 * keeps it seamless at the atan cuts).
 *
 * @param uv   The plane coordinate. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 * @param pal  Share of the colour field, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 chainPlane( vec2 uv, float lod, float pal )
{
    vec2 c = chain( uv );
    vec3 ph = imgLod( c, lod );
    vec2 m = mirrorUV( c );
    // The colours wander on their own (integrated music phase, jump-free), the
    // mode shifts the palette, the swell saturates it, the kick lights it.
    // Calm colours, as in the 2D lab (17.10.2026): one base hue and a soft swing of +-0.13 turns over the chain --
    // the hue ran through 0.9 + 0.6 turns per unit of the chain's coordinates plus a quarter turn with the photo's
    // luma, and every cell of a kaleidoscope on every face carried the whole rainbow.
    float h = chainHue0() + 0.13 * ( 0.6 * sin( 6.2831853 * m.x ) + 0.4 * sin( 6.2831853 * m.y + 1.3 ) )
              + 0.03 * luma( ph );
    float sat = 0.38 + 0.22 * clamp( audioSwell, 0.0, 1.0 );
    vec3  fc = hsv2rgb( vec3( fract( h ), sat, 1.0 ) ) * ( 0.35 + 1.3 * luma( ph ) )
               * ( 1.0 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
    return mix( ph, fc, pal );
}
/**  The photo through the chain, projected on three planes (triplanar).
 *
 * @param q    The point on the surface. (in)
 * @param n    Its normal (weights the three planes). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 * @param pal  Share of the colour field, 0..1. (in)
 *
 * @return
 *   The surface colour (RGB).
 **/
vec3 photoChain3( vec3 q, vec3 n, float lod, float pal )
{
    vec3 w = pow( abs( n ), vec3( 4.0 ) );
    w /= ( w.x + w.y + w.z );
    return chainPlane( q.yz * 0.35 + 0.5, lod, pal ) * w.x + chainPlane( q.zx * 0.35 + 0.5, lod, pal ) * w.y
           + chainPlane( q.xy * 0.35 + 0.5, lod, pal ) * w.z;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    gT = ( 0.15 + 0.25 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 1.5 * audioAdvance;
    gRot = 0.02 * sceneTime + 0.2 * audioPhase;
    gSpread = clamp( audioSwell, 0.0, 1.0 ); // the swell (the spectral spread until 04.12.2026: a shape of the whole
                                             // frame on a fast value)
    // The world at 1/2.0 of its size around the camera (17.10.2026): at full size the camera flew a hand's breadth
    // from walls and bodies as large as the view -- a few huge alike faces filled the picture.
    gWorldK = 2.0;
    gPathAmp = 1.0 / gWorldK; // the path winds round the world's axis as before
    gThin = 0.25;             // the matter thins toward the flight path
    vec3 ro;
    mat3 cf = camFrame( camFlight( gT ), ro );
    gCam = ro;
    gTube = 0.4 + 0.15 * swell; // the carved tube breathes with the slow swell
    vec3  rd = gazeDir( p, camP, sceneTime, cf );
    float t = 0.05;
    float d = 1.0;
    bool  hit = false;
    vec3  fp = vec3( 0.0 );
    float fdr = 1.0;
    for ( int i = 0; i < 100; ++i )
    {
        d = fieldD( ro + rd * t );
        if ( abs( d ) < 0.0015 * t )
        {
            hit = true;
            fp = gP;
            fdr = gDR;
            break;
        } // gP of the hit point: no extra evaluation
        t += d * 0.8;
        if ( t > 30.0 )
            break;
    }
    vec3 lc = ChainPhotoOnly ? vec3( 1.0 ) : mix( vec3( 0.7, 0.85, 1.1 ), vec3( 1.15, 0.9, 0.7 ), mode ); // white: the
                                                                                                          // photo's own
                                                                                                          // colours
    // The fog takes the palette's hue (wandering with the music) rather than the photo's cast: a neighbour of the
    // surfaces' hue, not its complement (17.10.2026).
    vec3 fog_pal = hsv2rgb( vec3( fract( chainHue0() + 0.08 ), 0.4, 1.0 ) );
    // A little brighter and denser since the world is smaller (17.10.2026): the depth reads in layers fading into
    // the haze, and a sparse world's void is no longer black.
    vec3 fog_c = mix( calmGlow( imgK( vec2( 0.5 ) + 0.2 * p, 5.0 ), 0.04 ), fog_pal,
                      ChainPhotoOnly ? 0.0 : 0.8 * clamp( paletteP, 0.0, 1.0 ) )
                 * ( 0.12 + 0.1 * swell );
    vec3 col = fog_c;
    if ( hit )
    {
        vec3  q = ro + rd * t;
        vec3  n = normal3( q );
        float lod = clamp( log2( t * gWorldK * 2.0 ) + 1.5 * ( 1.0 - clamp( detailP, 0.0, 1.0 ) ), 0.0, 7.0 );
        vec3  tex = photoChain3( fp, n, lod, chainPal() );
        float tm = luma( tex );
        // Brighter; with ChainPhotoOnly the photo's own colours, and a little more light since the glowing rims and the
        // colour field (which lifted dark photos) are gone: the 3D lab measured a third darker (17.10.2026).
        tex = max( ( tex - tm ) * ( ChainPhotoOnly ? 1.0 : 1.1 ) + tm, 0.0 ) * ( ChainPhotoOnly ? 1.9 : 1.5 )
              * photoGain();
        vec3  L = normalize( vec3( 0.5, 0.7, -0.4 ) );
        float diff = max( dot( n, L ), 0.0 );
        float ao = 0.0;
        for ( int k = 1; k <= 2; ++k )
        {
            float h = 0.06 * float( k );
            ao += ( h - fieldD( q + n * h ) ) / h;
        }
        ao = clamp( 1.0 - 0.4 * ao, 0.2, 1.0 );
        float fres = pow( 1.0 - abs( dot( n, -rd ) ), 3.0 );
        // A lamp at the camera beside the key light, and broad light and shade drifting through the world (a slow
        // wave over its coordinates): near structures stand out against farther ones, and a wall of fine structure
        // is no longer one even tone (17.10.2026).
        float lamp = max( dot( n, -rd ), 0.0 ) / ( 1.0 + 0.15 * t * t );
        float drift = 0.8
                      + 0.4
                            * smoothstep( -0.6, 0.6,
                                          sin( 0.45 * q.x + 0.8 * sin( 0.21 * q.z ) )
                                              * sin( 0.38 * q.y + 0.17 * q.z + 1.3 ) );
        vec3  surf = tex * lc * ( 0.3 + 0.75 * diff + 0.45 * lamp ) * ao * drift;
        vec3  rim_c = calmGlow( tex, 0.05 * sin( fp.x + fp.y ) );
        vec3  rim = rim_c * fres * ( 0.7 + 1.5 * kick ) + surf * 0.4; // lab audit: the glow style was half as bright
        float st = ChainPhotoOnly ? 0.0 : clamp( styleP, 0.0, 1.0 );  // ChainPhotoOnly: no glowing rims
        vec3  sc = mix( surf + rim_c * fres * ( ChainPhotoOnly ? 0.0 : 0.15 + 0.6 * kick ),
                        rim * 1.3 + rim_c * 0.12 * ao, smoothstep( 0.5, 1.0, st ) );
        col = mix( fog_c, sc, exp( -t * ( 0.09 + 0.04 * swell ) ) );
    }
    finish( voiceRoles( col, p ) );
}
