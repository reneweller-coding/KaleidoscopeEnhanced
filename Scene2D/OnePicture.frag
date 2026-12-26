#version 330 core
/*****************************************************************************\
 *                              OnePicture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ONE PICTURE: a single picture that comes into being for as long as the scene is on.
 *
 *  Every section of the music plants a patch of its own on the canvas, grown from the photo of its time in the
 *  manner of its section -- a pane of glass, agate, crystals, scales, brush strokes, an engraving, a mosaic, a
 *  weave.  A patch begins where the last one grows (or beside its section's first patch, when that section returns)
 *  and spreads until the next one comes; every great hit leaves a ring in it, as a year does in a tree.  What has
 *  grown stays, the photos go on changing only on the bare ground around it.  The camera keeps near the edge that
 *  grows and goes back, again and again, to the whole.  When the canvas is full the oldest patches are grown over;
 *  a silence of three seconds ends the picture, and the next piece begins with a clean canvas.
 *
 *  The field (EffectShader::stepState(), 60 steps a second of the scene's clock) holds two tiles of
 *  1280 x 720 cells -- how far and when the front came to a cell, in which patch, after how many hits; the
 *  photo's colour of that moment and the way to the border -- and one row of numbers: the patch at work, its
 *  front, how much of the canvas is covered, the camera, the patches so far.  The manners are drawn from the
 *  way the front has gone, at the frame's own resolution.  A scene that is alone in its preset is never set
 *  back, so there this is one picture for a whole piece; everywhere else it is one for a visit.
 *  Everything shows the photos' own colours (PHOTO_ONLY).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> a new section plants a new patch; its number is the patch's manner, so a section that
 *                       comes back looks as it did
 *    audioKick       -> a great hit (at least 1.1 s apart; without hits a clock of its own) leaves a ring in the
 *                       patch and sets a bud before its front
 *    audioSwell      -> how fast the front goes
 *    audioChromaHue  -> the chord says in which direction the next patch lies
 *    audioLevel      -> silence: the camera shows the whole; after it a clean canvas
 *    voiceP          -> the voices' roles (voiceRoles()): kick, snare, hi-hat, melody, stereo, build-up and bar
 *                       phase each light a part of the picture of their own; 0 = none
 *
 *  Knobs: seedP (places, manners, sizes), paceP (0 a canvas for a visit of some minutes .. 1 one for a long
 *  piece), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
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

uniform float seedP; ///< Seed knob: places, manners, sizes, 0..1.
uniform float paceP; ///< Pace knob: 0 a canvas for a visit of some minutes .. 1 one for a long piece, 0..0.65.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1280 1441 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


// ---- the field: two tiles of 1280 x 720 cells and a row of numbers above them ----

const ivec2 Canvas = ivec2( 1280, 720 );     ///< the cells of the canvas
const vec2  CanvasF = vec2( 1280.0, 720.0 ); ///< the same as numbers
const int   CtlRow = 1440;                   ///< the row of the numbers
const float Dt = 1.0 / 60.0;                 ///< a step in seconds
const float Never = 1e6;                     ///< a way no front has gone
const float Search = 30.0;                   ///< the steps that look for the next patch's place

/// Where the control row keeps the sections' first places (xy, z how often) and the patches (x manner, + 8 if it may
/// grow over old ones; y how far its front has come, z when it was planted, w a number of its own).  Before them: 0 the
/// patch at work, its section, its beginning, the how-manieth of its section; 1 its place, how good it is, steps since;
/// 2 the front: how far, how fast, the share covered, the hits; 3 time, the kick before, the time since a hit, the
/// canvas' beginning; 4 and 5 the camera and its pace; 6 where it grows, how much, the silence; 7 the last bud, the
/// time since, the number of hits.
/** @{ */
const int CFirst = 8, CPatch = 16;
/** @} */
const int Patches = 1024; ///< patches that are remembered

/**  A number of the control row (as the last step left it).
 *
 * @param i  Its place in the row. (in)
 *
 * @return
 *   The number.
 **/
vec4 ctl( int i )
{
    return texelFetch( texState, ivec2( i, CtlRow ), 0 );
}

/**  How far the picture stands between the last two steps, 0..1; right after the seed there is no step before.
 *
 * @return
 *   The share of the newest step.
 **/
float between()
{
    return ctl( 3 ).x < 0.5 * Dt ? 1.0 : clamp( stateFrac, 0.0, 1.0 );
}

/**  The same between the last two steps, for the picture.
 *
 * @param i  Its place in the row. (in)
 *
 * @return
 *   The number.
 **/
vec4 ctlSoft( int i )
{
    return mix( texelFetch( texStatePrev, ivec2( i, CtlRow ), 0 ), ctl( i ), between() );
}

/**  A cell of the canvas; beyond it its border goes on.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   x how far the front has come to it, y the hits before it, z when, w the patch (0: bare ground).
 **/
vec4 grown( ivec2 c )
{
    return texelFetch( texState, clamp( c, ivec2( 0 ), Canvas - 1 ), 0 );
}

/**  What was painted at a place between the cells.
 *
 * @param c  The place, in cells. (in)
 *
 * @return
 *   The colour; w the way to the border of its patch, in cells.
 **/
vec4 paintAt( vec2 c )
{
    return texture( texState, ( clamp( c, vec2( 0.5 ), CanvasF - 0.5 ) + vec2( 0.0, 720.0 ) ) / stateRes );
}

/**  Where the control row keeps a patch.
 *
 * @param n  The patch. (in)
 *
 * @return
 *   Its place in the row.
 **/
int slotOf( float n )
{
    return CPatch + int( mod( n, float( Patches ) ) + 0.5 );
}

/**  The manner of a patch.
 *
 * @param n  The patch. (in)
 *
 * @return
 *   0 glass, 1 agate, 2 crystals, 3 scales, 4 brush strokes, 5 an engraving, 6 a mosaic, 7 a weave.
 **/
int mannerOf( float n )
{
    return int( mod( ctl( slotOf( n ) ).x, 8.0 ) + 0.5 );
}

/**  Whether patch n may grow over a cell: nothing is there, or, if it was planted on a full canvas, an old patch --
 * the whole of it at once, by the time that one was planted, so that there is room to spread.
 *
 * @param g  The cell (grown()). (in)
 * @param n  The patch. (in)
 *
 * @return
 *   True if it may.
 **/
bool freeFor( vec4 g, float n )
{
    return g.w < 0.5
           || ( ctl( slotOf( n ) ).x > 7.5 && g.w != n
                && ctl( 3 ).x - ctl( slotOf( g.w ) ).z > mix( 120.0, 600.0, paceP ) );
}

// ---- the canvas, step by step ----

/**  How fast a front goes over a place, about 1: slower and faster in wide and in small spots, faster where the photo
 * is bright; crystals face by face.
 *
 * @param P  The place, in cells. (in)
 * @param n  The patch. (in)
 *
 * @return
 *   The speed.
 **/
float speedAt( vec2 P, float n )
{
    float wide = valueNoise2( P * 0.011 + 17.0 * n ), fine = valueNoise2( P * 0.045 + 5.0 * n ),
          s = mix( 0.45, 1.5, wide ) * mix( 0.75, 1.25, fine );
    s *= mix( 0.8, 1.25, luma( imgLod( P / CanvasF, 4.0 ) ) );
    if ( mannerOf( n ) == 2 )
        s *= mix( 0.4, 1.7, hash21( floor( P / 26.0 + 0.8 * hash22( floor( P / 26.0 ) ) ) + n ) );
    return s;
}

/**  How far the front has come: the way from the seed and the buds, cell by cell (the eikonal equation, upwind), for
 * the cells the front reaches in this step.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   What the cell holds after this step (grown()).
 **/
vec4 growStep( ivec2 c )
{
    vec4 g = grown( c ), at = ctl( 1 ), front = ctl( 2 ), clock = ctl( 3 ), bud = ctl( 7 ),
         bare = vec4( Never, 0.0, 0.0, 0.0 );
    vec2 P = vec2( c ) + 0.5;
    if ( stateFrame < 0.5 )
        return bare;
    float n = ctl( 0 ).x, wash = clock.x - clock.w, way = Never;
    if ( clock.w > 0.0 && wash < 7.0 && g.z < clock.w
         && wash * 0.22 > 0.7 * valueNoise2( P * 0.012 ) + 0.3 * valueNoise2( P * 0.07 ) )
        return bare; // another piece: a clean canvas
    if ( !freeFor( g, n ) )
        return g;
    if ( at.w >= Search && at.w < Search + 1.5 && length( P - at.xy ) < 3.0 )
        way = length( P - at.xy );
    if ( at.w > Search + 1.5 && bud.z < 1.5 * Dt && length( P - bud.xy ) < 2.6 )
        way = front.x - 2.6 + length( P - bud.xy );
    if ( at.w > Search + 0.5 )
    {
        vec4  l = grown( c + ivec2( -1, 0 ) ), r = grown( c + ivec2( 1, 0 ) ), d = grown( c + ivec2( 0, -1 ) ),
              u = grown( c + ivec2( 0, 1 ) );
        float a = min( l.w == n ? l.x : Never, r.w == n ? r.x : Never ),
              b = min( d.w == n ? d.x : Never, u.w == n ? u.x : Never );
        if ( min( a, b ) < 0.5 * Never )
        {
            float s = 1.0 / speedAt( P, n );
            way = min( way, abs( a - b ) >= s
                                ? min( a, b ) + s
                                : 0.5 * ( a + b + sqrt( max( 2.0 * s * s - ( a - b ) * ( a - b ), 0.0 ) ) ) );
        }
    }
    return way <= max( front.x, 3.0 ) ? vec4( way, front.w, clock.x, n ) : g;
}

/**  The colour of a cell: bare ground follows the photo, the front makes it stay; and the way to the border of its
 * patch, passed on from cell to cell.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   What the cell holds after this step (paintAt()).
 **/
vec4 paintStep( ivec2 c )
{
    vec4 p = texelFetch( texState, c + ivec2( 0, 720 ), 0 ), g = grown( c );
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 40.0 );
    if ( g.w < 0.5 || ctl( 3 ).x - g.z < 1.5 * Dt )
        p.rgb = imgLod( ( vec2( c ) + 0.5 ) / CanvasF, 0.3 );
    p.w = 40.0;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            ivec2 k = c + ivec2( x, y );
            if ( ( x == 0 && y == 0 ) || any( lessThan( k, ivec2( 0 ) ) ) || any( greaterThanEqual( k, Canvas ) ) )
                continue;
            float w = x == 0 || y == 0 ? 1.0 : 1.41421;
            p.w = min( p.w, grown( k ).w == g.w ? texelFetch( texState, k + ivec2( 0, 720 ), 0 ).w + w : 0.5 * w );
        }
    return p;
}

// ---- the numbers, step by step ----

/**  One of the places the control row looks at in this step to learn how the canvas stands.
 *
 * @param i  Its number, 0..39. (in)
 *
 * @return
 *   The place, in cells.
 **/
vec2 probe( int i )
{
    return CanvasF * hash22( vec2( mod( stateFrame, 8192.0 ) * 0.731 + 3.0, float( i ) * 1.7 + 0.3 ) );
}

/**  Where the next patch begins: free ground with room around it, as near the wished place as it can be.
 *
 * @param at    The best place so far, how good it is, the steps since the search began. (in)
 * @param n     The patch. (in)
 * @param mine  The section's first place; z is 0 if it is new. (in)
 *
 * @return
 *   The same after this step.
 *
 * That is beside the first patch of a section that has come back, else some way from the last one, in the chord's
 * direction; on a full canvas the oldest patch there is.
 **/
vec4 placeStep( vec4 at, float n, vec4 mine )
{
    float an = audioChromaHue + 2.4 * n + 6.28 * seedP;
    vec2  wish = clamp( ctl( 6 ).xy + 260.0 * vec2( cos( an ), 0.7 * sin( an ) ), vec2( 60.0 ), CanvasF - 60.0 );
    if ( mine.z > 0.5 )
        wish = mine.xy;
    if ( n < 1.5 )
        wish = CanvasF * ( 0.3 + 0.4 * hash22( vec2( seedP * 91.0, 4.0 ) ) );
    for ( int i = 0; i < 20; ++i )
    {
        vec2 h = hash22( vec2( mod( stateFrame, 8192.0 ) + 0.37, float( i ) * 3.1 + 0.7 ) );
        vec2 c = i < 10 ? mix( vec2( 20.0 ), CanvasF - 20.0, h )
                        : clamp( wish + 240.0 * ( h - 0.5 ), vec2( 12.0 ), CanvasF - 12.0 );
        if ( !freeFor( grown( ivec2( c ) ), n ) )
            continue;
        float room = 0.0;
        for ( int k = 0; k < 8; ++k )
        {
            float a = 0.7853982 * float( k );
            vec2  q = c + 44.0 * vec2( cos( a ), sin( a ) );
            if ( all( greaterThan( q, vec2( 0.0 ) ) ) && all( lessThan( q, CanvasF ) )
                 && freeFor( grown( ivec2( q ) ), n ) )
                room += 0.125;
        }
        float under = grown( ivec2( c ) ).w, good = 1.6 * room - length( c - wish ) / 330.0;
        if ( under > 0.5 )
            good += 3.0 * ( ctl( 3 ).x - ctl( slotOf( under ) ).z ) / ( ctl( 3 ).x - ctl( 3 ).w );
        if ( good > at.z )
            at.xyz = vec3( c, good );
    }
    return vec4( at.xyz, at.w + 1.0 );
}

/**  Where a hit sets a bud: on free ground with the front some twenty cells away.
 *
 * @param n    The patch. (in)
 * @param hit  The number of the hit. (in)
 *
 * @return
 *   The place, in cells; beyond the canvas if there is none.
 **/
vec2 budPlace( float n, float hit )
{
    vec2 mid = ctl( 6 ).xy;
    for ( int i = 0; i < 40; ++i )
    {
        vec2 h = hash22( vec2( hit * 1.3 + 0.7, float( i ) * 2.3 ) ),
             c = mid + 330.0 * sqrt( h.x ) * vec2( cos( 6.2831853 * h.y ), sin( 6.2831853 * h.y ) );
        if ( any( lessThan( c, vec2( 8.0 ) ) ) || any( greaterThan( c, CanvasF - 8.0 ) )
             || !freeFor( grown( ivec2( c ) ), n ) )
            continue;
        for ( int k = 0; k < 8; ++k )
        {
            float a = 0.7853982 * float( k );
            if ( grown( ivec2( c + 24.0 * vec2( cos( a ), sin( a ) ) ) ).w == n )
                return c;
        }
    }
    return vec2( -99.0 );
}

/**  The front: how far it has come, how fast it goes -- as fast as it takes to fill the canvas in the time the knob
 * gives, but no patch stays a dot and none tears along --, the share that is covered, the hits as a soft count.
 *
 * @param front  The same before. (in)
 * @param span   How long a patch grows, in seconds. (in)
 * @param rest   True while the next patch looks for its place. (in)
 *
 * @return
 *   The same after this step.
 **/
vec4 frontStep( vec4 front, float span, bool rest )
{
    float part = 0.0, old = stateFrame * Dt - ctl( 3 ).w;
    for ( int i = 0; i < 40; ++i )
        part += grown( ivec2( probe( i ) ) ).w > 0.5 ? 0.025 : 0.0;
    float aim = 1.0 - exp( -( old + 8.0 ) / mix( 70.0, 420.0, paceP ) );
    float pace = clamp( 260.0 * ( aim - front.z ), ( ctl( slotOf( ctl( 0 ).x ) ).x > 7.5 ? 230.0 : 130.0 ) / span,
                        34.0 )
                 * mix( 0.6, 1.35, clamp( audioSwell, 0.0, 1.0 ) );
    return vec4( rest ? 0.0 : front.x + front.y * Dt, mix( front.y, pace, Dt / 0.8 ), mix( front.z, part, Dt / 1.5 ),
                 min( front.w + Dt / 0.18, ctl( 7 ).w ) );
}

/**  The camera on springs: near the edge that grows, every 46 s and in silence back to the whole.
 *
 * @param x      4 its place and zoom, 5 their paces. (in)
 * @param fresh  True in the seed step. (in)
 *
 * @return
 *   The number after this step.
 **/
vec4 cameraStep( int x, bool fresh )
{
    vec4  cam = ctl( 4 ), pace = ctl( 5 ), seen = ctl( 6 ), most = vec4( 40.0, 40.0, 0.1, 0.1 );
    float t = stateFrame * Dt, turn = mod( t, 46.0 );
    float near = smoothstep( 8.0, 9.0, turn ) * ( 1.0 - smoothstep( 33.0, 34.0, turn ) )
                 * ( 1.0 - smoothstep( 0.8, 1.5, seen.w ) );
    vec4  want = vec4( mix( 0.5 * CanvasF, seen.xy, near ), near * ( 0.75 + 0.3 * hash11( floor( t / 46.0 ) + 0.5 ) ),
                       0.0 );
    if ( fresh )
        return x == 4 ? vec4( 0.5 * CanvasF, 0.0, 0.0 ) : vec4( 0.0 );
    vec4 to = clamp( pace + Dt * ( 0.25 * ( want - cam ) - pace ), -most, most );
    return x == 4 ? cam + Dt * to : to;
}

/**  Where it grows (the middle of the young cells among probes all over the canvas and around the last place), how
 * many of them there are in a step, and how long the music has been silent.
 *
 * @param seen  The same before. (in)
 * @param n     The patch. (in)
 *
 * @return
 *   The same after this step.
 **/
vec4 seenStep( vec4 seen, float n )
{
    vec3 s = vec3( 0.0 );
    for ( int i = 0; i < 40; ++i )
    {
        vec2 h = probe( i ),
             c = i < 20 ? h : clamp( seen.xy + 0.35 * ( h - 0.5 * CanvasF ), vec2( 0.0 ), CanvasF - 1.0 );
        vec4 g = grown( ivec2( c ) );
        if ( g.w == n && stateFrame * Dt - g.z < 1.5 )
            s += vec3( c, 1.0 );
    }
    if ( s.z > 0.0 )
        seen.xy = mix( seen.xy, s.xy / s.z, min( s.z * 0.03, 0.2 ) );
    if ( ctl( 1 ).w == Search )
        seen.xyz = vec3( ctl( 1 ).xy, 1.0 ); // it is planted
    float still = audioLevel < 0.03 ? seen.w + Dt : audioLevel > 0.06 ? 0.0
                                                                      : seen.w;
    return vec4( seen.xy, mix( seen.z, s.z, Dt / 1.2 ), still );
}

/**  A number of the control row after this step.
 *
 * @param x  Its place in the row. (in)
 *
 * @return
 *   The number.
 **/
vec4 controlStep( int x )
{
    bool fresh = stateFrame < 0.5;
    if ( x == 4 || x == 5 )
        return cameraStep( x, fresh );
    vec4 now = ctl( 0 ), at = ctl( 1 ), front = ctl( 2 ), clock = ctl( 3 ), seen = ctl( 6 ), bud = ctl( 7 );
    if ( fresh )
    {
        now = vec4( 0.0, -9.0, -99.0, 0.0 );
        at = seen = vec4( 0.5 * CanvasF, 0.0, 0.0 );
        front = clock = vec4( 0.0 );
        bud = vec4( 0.0, 0.0, 99.0, 0.0 );
    }
    float t = stateFrame * Dt, n = now.x, key = max( audioSectionId, 0.0 ), span = mix( 24.0, 55.0, paceP );
    bool  other = abs( audioSectionId - now.y ) > 0.5 && audioSectionId > -0.5;
    bool  piece = !fresh && seen.w > 3.0 && audioLevel > 0.06 && t - clock.w > 30.0; // the music comes back after a
                                                                                     // silence
    bool  shut = at.w > Search + 120.0 && seen.z < 0.01;                             // no way on for the front
    bool  next = fresh || ( t - now.z > 9.0 && other ) || t - now.z > span || shut || piece;
    bool  hit = ( audioKick > 0.3 && clock.y <= 0.3 && clock.z > 1.1 ) || clock.z > 2.6 + 2.0 * hash11( bud.w + 0.5 );
    float again = !fresh && !other && !piece ? now.w + 1.0 : 0.0; // the how-manieth patch of this section
    if ( x == 0 )
        return next ? vec4( n + 1.0, audioSectionId, t, again ) : now;
    if ( x == 1 )
        return next ? vec4( at.xy, -1e3, 0.0 ) : at.w >= Search ? vec4( at.xyz, at.w + 1.0 )
                                                                : placeStep( at, n, ctl( CFirst + int( key ) ) );
    if ( x == 2 )
        return fresh ? vec4( 0.0 ) : frontStep( front, span, next || at.w < Search );
    if ( x == 3 )
        return fresh ? vec4( 0.0, 1.0, 0.0, 0.0 ) : vec4( t, audioKick, hit ? 0.0 : clock.z + Dt, piece ? t : clock.w );
    if ( x == 6 )
        return fresh ? seen : seenStep( seen, n );
    if ( x == 7 )
        return !hit ? vec4( bud.xy, bud.z + Dt, bud.w )
                    : vec4( t - now.z < span - 8.0 && front.y > 5.0 ? budPlace( n, bud.w ) : vec2( -99.0 ), 0.0,
                            bud.w + 1.0 );
    if ( x >= CFirst && x < CPatch )
    {
        vec4 q = ctl( x );
        if ( fresh || piece )
            return vec4( 0.0 );
        if ( float( x - CFirst ) == max( now.y, 0.0 ) && at.w >= Search && at.w < Search + 1.5 )
            return q.z > 0.5 ? q + vec4( 0.0, 0.0, 1.0, 0.0 ) : vec4( at.xy, 1.0, 0.0 );
        return q;
    }
    if ( x == slotOf( n + 1.0 ) && next )
    {
        float m = mod( 3.0 * key + floor( 8.0 * hash11( seedP * 57.0 + 1.0 ) ) + 5.0 * again, 8.0 );
        return vec4( front.z > 0.86 && !piece ? m + 8.0 : m, 0.0, t, hash11( n * 1.7 + seedP * 31.0 ) );
    }
    vec4 q = fresh ? vec4( 0.0 ) : ctl( x );
    if ( x == slotOf( n ) )
        q.y = max( front.x, 3.0 );
    return q;
}

/**  The field after this step.
 *
 * @param c  The cell of the texture. (in)
 *
 * @return
 *   What it holds.
 **/
vec4 stateStep( ivec2 c )
{
    return c.y == CtlRow ? controlStep( c.x ) : c.y < 720 ? growStep( c )
                                                          : paintStep( c - ivec2( 0, 720 ) );
}

// ---- what stands at a place ----

/** What the field says about a place between the cells. */
struct Spot
{
    float n;    ///< the patch, 0: bare ground
    float d;    ///< how far the front came
    float k;    ///< the hits before it
    float t;    ///< when it came
    vec2  dir;  ///< the way the front went
    float rim;  ///< 1 inside, 0 on the border
    float edge; ///< the way to the border, in cells
    vec3  own;  ///< the colour that was painted here
    float num;  ///< the patch's own number, 0..1
};

/**  Reads the field at a place, smooth to the second order, from the cells of the one patch that has most of it.
 *
 * @param c   The place, in cells. (in)
 * @param px  The size of a pixel, in cells. (in)
 *
 * @return
 *   What stands there.
 *
 * Between two patches the border lies between their cells; towards bare ground it is the front itself, which goes on
 * smoothly while the cells are reached one by one.
 **/
Spot spotAt( vec2 c, float px )
{
    ivec2 i = ivec2( floor( c ) );
    vec2  f = c - vec2( i ) - 0.5, p = 0.5 - f, q = 0.5 + f, m = 0.75 - f * f;
    vec3  wx = vec3( 0.5 * p.x * p.x, m.x, 0.5 * q.x * q.x ), wy = vec3( 0.5 * p.y * p.y, m.y, 0.5 * q.y * q.y );
    vec4  g[9], paint = paintAt( c );
    float w[9], best = 0.0, bare = 0.0, n = 0.0;
    for ( int k = 0; k < 9; ++k )
    {
        ivec2 o = ivec2( k - 3 * ( k / 3 ), k / 3 );
        g[k] = grown( i + o - 1 );
        w[k] = wx[o.x] * wy[o.y];
    }
    for ( int k = 0; k < 9; ++k )
    {
        float all = 0.0;
        for ( int j = 0; j < 9; ++j )
            if ( g[j].w == g[k].w )
                all += w[j];
        if ( g[k].w < 0.5 )
            bare = all;
        else if ( all > best )
        {
            best = all;
            n = g[k].w;
        }
    }
    Spot none = Spot( 0.0, 0.0, 0.0, 0.0, vec2( 0.0 ), 1.0, paint.w, paint.rgb, 0.0 );
    if ( n < 0.5 )
        return none;
    // a plane through the patch's cells: how far the front came here, and which way it goes
    vec3 s = vec3( 0.0 ), sq = vec3( 0.0 );
    vec2 mid = vec2( 0.0 ), r = vec2( 0.0 );
    for ( int k = 0; k < 9; ++k )
        if ( g[k].w == n )
        {
            vec2 o = vec2( k - 3 * ( k / 3 ), k / 3 ) - 1.0 - f;
            s += w[k] / best * g[k].xyz;
            mid += w[k] / best * o;
            r += w[k] / best * o * g[k].x;
            sq += w[k] / best * vec3( o.x * o.x, o.x * o.y, o.y * o.y );
        }
    sq += vec3( 0.03, 0.0, 0.03 ) - mid.xxy * mid.xyy;
    r += -mid * s.x - 0.03 * mid / max( length( mid ), 1e-3 ); // too few cells: straight on
    vec2  slope = vec2( sq.z * r.x - sq.y * r.y, sq.x * r.y - sq.y * r.x ) / ( sq.x * sq.z - sq.y * sq.y );
    vec4  me = ctlSoft( slotOf( n ) );
    float rim = smoothstep( 0.5, 0.95, best / ( 1.0 - bare ) ), edge = paint.w;
    if ( bare > 0.0 )
    {
        float e = ( me.y - s.x + dot( slope, mid ) ) / max( length( slope ), 0.25 );
        if ( e < -0.5 * px )
            return none;
        rim *= min( 0.5 + e / px, 1.0 );
        edge = mix( e + 0.5, paint.w, smoothstep( 1.5, 3.0, paint.w ) );
    }
    return Spot( n, s.x, s.y, s.z, slope / max( length( slope ), 1e-4 ), rim, edge, paint.rgb, me.w );
}

/**  The colour of the same patch at another place; beyond its border there is none of it, only the colour here, and
 * on the border the cell alone counts, not a mixture with the patch next to it.
 *
 * @param s  What stands here. (in)
 * @param c  The other place, in cells. (in)
 *
 * @return
 *   The colour.
 **/
vec3 paintOf( Spot s, vec2 c )
{
    ivec2 i = clamp( ivec2( c ), ivec2( 0 ), Canvas - 1 );
    vec4  cell = texelFetch( texState, i + ivec2( 0, 720 ), 0 );
    return grown( i ).w != s.n ? s.own : cell.w < 0.8 ? cell.rgb
                                                      : paintAt( c ).rgb;
}

/**  The light on a slope, 1 on the level.
 *
 * @param slope  The slope. (in)
 * @param lamp   The way to the lamp. (in)
 *
 * @return
 *   The light.
 **/
float lit( vec2 slope, vec3 lamp )
{
    return max( dot( normalize( vec3( -slope, 1.0 ) ), lamp ), 0.0 ) / lamp.z;
}

// ---- the manners ----

/**  Cells around scattered points: the middle of the one a place lies in, and the way to its border.
 *
 * @param c      The place, in cells of the canvas. (in)
 * @param size   The size of a cell. (in)
 * @param loose  How far the points stray, 0 a lattice .. 1. (in)
 * @param seed   Which scatter. (in)
 *
 * @return
 *   xy the middle, z the way to the border.
 **/
vec3 tileAt( vec2 c, float size, float loose, float seed )
{
    float d1 = 1e9, d2 = 1e9;
    vec2  q1 = c, q2 = c;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2 id = floor( c / size ) + vec2( x, y ), q = ( id + 0.5 + loose * ( hash22( id + seed ) - 0.5 ) ) * size;
            float d = dot( q - c, q - c );
            if ( d < d1 )
            {
                d2 = d1;
                q2 = q1;
                d1 = d;
                q1 = q;
            }
            else if ( d < d2 )
            {
                d2 = d;
                q2 = q;
            }
        }
    return vec3( q1, 0.5 * ( d2 - d1 ) / max( length( q2 - q1 ), 1e-3 ) );
}

/**  Agate: streaks along the front, and a tone of its own from hit to hit.
 *
 * @param s  What stands here. (in)
 * @param c  The place, in cells. (in)
 *
 * @return
 *   The colour.
 **/
vec3 agate( Spot s, vec2 c )
{
    vec3  col = vec3( 0.0 );
    float a = floor( s.k ) + 7.0 * s.num;
    for ( int i = -3; i <= 3; ++i )
        col += paintOf( s, c + vec2( -s.dir.y, s.dir.x ) * 9.0 * float( i ) ) / 7.0;
    return col
           * mix( mix( 0.66, 1.3, hash11( a ) ), mix( 0.66, 1.3, hash11( a + 1.0 ) ),
                  smoothstep( 0.0, 1.0, fract( s.k ) ) )
           * ( 0.94 + 0.12 * sin( s.d * 1.1 ) );
}

/**  Crystals: a colour for every face and a tilt of its own.
 *
 * @param s     What stands here. (in)
 * @param c     The place, in cells. (in)
 * @param px    The size of a pixel, in cells. (in)
 * @param lamp  The way to the lamp. (in)
 *
 * @return
 *   The colour.
 **/
vec3 crystals( Spot s, vec2 c, float px, vec3 lamp )
{
    vec3 q = tileAt( c, mix( 20.0, 34.0, s.num ), 0.7, 31.0 * s.num ),
         col = mix( paintOf( s, q.xy ), s.own, 0.3 ) * mix( 0.55, 1.0, lit( 1.1 * ( hash22( q.xy ) - 0.5 ), lamp ) );
    return mix( col * 1.55 + 0.03, col, smoothstep( 0.0, 0.6 + px, q.z ) );
}

/**  Scales that point the way the front went, each lying over the next one outward.
 *
 * @param s   What stands here. (in)
 * @param c   The place, in cells. (in)
 * @param px  The size of a pixel, in cells. (in)
 *
 * @return
 *   The colour.
 **/
vec3 scales( Spot s, vec2 c, float px )
{
    float size = mix( 13.0, 22.0, s.num ), top = 1e9;
    vec2  mid = c, across = vec2( -s.dir.y, s.dir.x ), v = vec2( 0.0 );
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2 id = floor( c / size ) + vec2( x, y ), q = ( id + 0.25 + 0.5 * hash22( id + 11.0 * s.num ) ) * size,
                 u = vec2( dot( c - q, s.dir ), dot( c - q, across ) ) / size;
            if ( u.x * u.x * 0.75 + u.y * u.y * ( 1.25 + 0.95 * u.x ) < 1.0 && -u.x < top )
            {
                top = -u.x;
                mid = q;
                v = u;
            }
        }
    float r = sqrt( v.x * v.x * 0.75 + v.y * v.y * ( 1.25 + 0.95 * v.x ) ), rib = sin( 18.0 * atan( v.y, 1.4 + v.x ) );
    vec3  col = mix( paintOf( s, mid ), s.own, 0.35 )
                * mix( 1.3, 0.66, smoothstep( 0.1, 1.0, 0.5 + 0.5 * v.x + 0.3 * r ) ) * ( 1.0 + 0.05 * rib );
    return mix( col, col * 0.45, smoothstep( 1.0 - ( 1.0 + px ) / size, 1.0, r ) );
}

/**  Brush strokes along the front, each with the colour it was dipped in.
 *
 * @param s  What stands here. (in)
 * @param c  The place, in cells. (in)
 *
 * @return
 *   The colour.
 **/
vec3 strokes( Spot s, vec2 c )
{
    vec2 along = vec2( -s.dir.y, s.dir.x ), k = vec2( 0.0 );
    for ( int i = -4; i <= 4; ++i )
    {
        vec2 u = c + along * 3.1 * float( i );
        k += vec2( valueNoise2( u * 0.23 + 9.0 * s.num ), valueNoise2( u * 0.62 + 5.0 ) ) / 9.0;
    }
    k = clamp( 0.5 + vec2( 2.2, 2.6 ) * ( k - 0.5 ), 0.0, 1.0 );
    return paintOf( s, c + along * 34.0 * ( k.x - 0.5 ) + s.dir * 5.0 * ( k.y - 0.5 ) )
           * mix( 0.72, 1.28, dot( k, vec2( 0.55, 0.45 ) ) );
}

/**  An engraving: lines along the front, as thick as the photo is dark.
 *
 * @param s   What stands here. (in)
 * @param c   The place, in cells. (in)
 * @param px  The size of a pixel, in cells. (in)
 *
 * @return
 *   The colour.
 **/
vec3 engraving( Spot s, vec2 c, float px )
{
    vec3 col = s.own;
    for ( int i = 0; i < 4; ++i )
        col += paintOf( s, c + 2.6 * vec2( i < 2 ? 1.0 : -1.0, i % 2 == 0 ? 1.0 : -1.0 ) );
    col *= 0.2;
    float gap = mix( 4.2, 6.4, s.num ), line = abs( fract( s.d / gap ) - 0.5 ) * 2.0,
          l = clamp( luma( col ) * 1.15, 0.0, 1.0 ), w = px / gap * 1.4;
    vec3  hue = col / max( max( col.r, max( col.g, col.b ) ), 0.08 );
    return mix( hue * 0.2, mix( hue, vec3( 1.0 ), 0.25 ) * 0.86, smoothstep( -w, w, l - line * 0.96 ) );
}

/**  A mosaic of small stones.
 *
 * @param s     What stands here. (in)
 * @param c     The place, in cells. (in)
 * @param px    The size of a pixel, in cells. (in)
 * @param lamp  The way to the lamp. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mosaic( Spot s, vec2 c, float px, vec3 lamp )
{
    vec3  q = tileAt( c, mix( 8.0, 12.0, s.num ), 0.28, 3.0 * s.num );
    float stone = mix( 0.8, 1.25, hash21( q.xy ) )
                  * mix( 0.75, 1.0, lit( 0.5 * ( hash22( q.xy + 3.0 ) - 0.5 ), lamp ) );
    return paintOf( s, q.xy ) * mix( 0.22, stone, smoothstep( 0.55 - 0.7 * px, 0.75 + 0.7 * px, q.z ) );
}

/**  A weave of two threads that go over and under each other.
 *
 * @param s  What stands here. (in)
 * @param c  The place, in cells. (in)
 *
 * @return
 *   The colour.
 **/
vec3 weave( Spot s, vec2 c )
{
    float size = mix( 6.0, 9.0, s.num );
    mat2  turn = rot2( 3.0 * s.num );
    vec2  u = c * turn / size, id = floor( u ), f = u - id - 0.5;
    bool  warp = mod( id.x + id.y, 2.0 ) < 0.5;
    vec2  g = abs( warp ? f : f.yx ),
          q = ( warp ? vec2( id.x + 0.5, u.y ) : vec2( u.x, id.y + 0.5 ) ) * size * transpose( turn );
    return paintOf( s, q ) * mix( 1.18, 0.55, smoothstep( 0.25, 0.52, g.x ) )
           * mix( 1.06, 0.72, smoothstep( 0.2, 0.5, g.y ) ) * ( warp ? 1.06 : 0.92 );
}

/**  A place of a patch in the manner of its section, with the rings the hits have left.
 *
 * @param s     What stands here. (in)
 * @param c     The place, in cells. (in)
 * @param px    The size of a pixel, in cells. (in)
 * @param lamp  The way to the lamp. (in)
 *
 * @return
 *   The colour.
 **/
vec3 manner( Spot s, vec2 c, float px, vec3 lamp )
{
    int   m = mannerOf( s.n );
    float f = fract( s.k ), a = 1.3 * floor( s.k ), line = 4.0 * f * ( 1.0 - f );
    vec3  col = m == 0   ? s.own * mix( 0.86, 1.12, smoothstep( 0.0, 16.0, s.edge ) )
                : m == 1 ? agate( s, c )
                : m == 2 ? crystals( s, c, px, lamp )
                : m == 3 ? scales( s, c, px )
                : m == 4 ? strokes( s, c )
                : m == 5 ? engraving( s, c, px )
                : m == 6 ? mosaic( s, c, px, lamp )
                         : weave( s, c );
    if ( m == 0 || m == 1 || m == 4 || m == 5 )
        return mix( col, col * 0.45, 0.65 * smoothstep( 0.1, 0.9, line ) );
    return col
           * mix( mix( 0.82, 1.2, hash11( a ) ), mix( 0.82, 1.2, hash11( a + 1.3 ) ),
                  smoothstep( 0.0, 1.0, f ) ); // no line through stones, a tone
}

/** Either a step of the field (statePass 1) or the picture. */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep( ivec2( gl_FragCoord.xy ) );
        return;
    }
    vec2  p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec4  cam = ctlSoft( 4 );
    float wide = resolution.x / resolution.y, tall = min( 720.0, 1280.0 / wide ) * exp2( -cam.z ),
          px = tall / resolution.y, t = ctlSoft( 3 ).x;
    vec2  room = 0.5 * tall * vec2( wide, 1.0 ), c = clamp( cam.xy, room, CanvasF - room ) + p * tall;
    Spot  s = spotAt( c, px );
    // the bare ground: the photo of now as a pale under-painting; the patches lie on it and throw a shadow
    vec3 ground = mix( imgLod( c / CanvasF, 7.0 ), imgLod( c / CanvasF, 2.5 ), 0.55 )
                  * ( 0.76 + 0.08 * valueNoise2( c * 0.35 ) );
    vec3 col = ground * mix( 0.45, 1.0, smoothstep( 0.0, 14.0, s.edge ) );
    if ( s.n > 0.5 )
    {
        vec3 young = s.own / max( max( s.own.r, max( s.own.g, s.own.b ) ), 0.15 );
        col = manner( s, c, px, normalize( vec3( -0.6 + 0.25 * sin( 0.05 * t ), 0.7, 0.75 ) ) )
              * mix( 0.3, 1.0, smoothstep( 0.6, 2.6, s.edge ) );
        col = mix( ground * 0.42, mix( col, young, 0.75 * exp( -1.6 * ( t - s.t ) ) ), s.rim );
    }
    finish( voiceRoles( max( col, 0.0 ) * 1.2, p ) );
}
