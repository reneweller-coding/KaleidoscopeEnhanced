#version 330 core
/*****************************************************************************\
 *                              PartitionLab.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARTITION LAB: the whole picture divided into cells -- a quadtree of uneven squares, Voronoi cells, stripes,
 *  rings, honeycomb, triangles, log-spiral sectors, or a brick wall -- and every cell showing the photo in a
 *  mapping of its own: zoomed, turned, mirrored, taken from another place, drifting on its own clock, swirled,
 *  magnified at the middle, or the whole photo shrunk into the cell.
 *
 *  The mapping is picked by the cell's hash, so neighbours differ and the photo is cut into pieces that no longer
 *  fit, yet every piece is a window onto the same picture and the seams are only seams (soft shadows, a bevel, a
 *  matte centre). A fourth stage moves the division itself: drifting, breathing, shearing, swirling. It plays in
 *  acts (labActs()): every act shows another class in every stage and stands in a room of its own -- a plane, a
 *  ground, balls, cloth, panels --, and a new section of the music brings another look. Eight divisions, eight
 *  mappings, four seams, five motions: a thousand and more looks.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the cells' mappings differ more (the slow envelope) and the division breathes
 *    audioPhase      -> the divisions turn and the cells' windows drift (integrated)
 *    audioSpread     -> the seams' depth
 *    audioSectionId/Age -> a new section re-rolls division, mapping, seam and motion
 *
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *    depthLook 4     -> the subject anchor (plan M2, 26.11.2026): each photo is sampled shifted by its own
 *                       subject's offset from the centre (photoFocus; none without a sure subject), so the
 *                       lab's centre shows the subject; 0 = the old look
 *    depthLook 6     -> the anchor and frequency by depth (freqDepth(), plan P3, 27.11.2026): the bass brightens
 *                       the photo's near layer, the mids raise the colour of its middle layer, the highs set
 *                       fine round glints into its far layer; light and colour only; depthVar = its variant
 *  Knobs: seedP (the acts' seed), cellsP (how many cells), mixP (how different the cells' windows are), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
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
uniform float audioBass;        ///< Bass band level (60-150 Hz), 0..1.
uniform float audioMid;         ///< Mid band level (500-2000 Hz), 0..1.
uniform float audioHigh;        ///< High band level (above 6 kHz), 0..1.

uniform float seedP;  ///< Seed knob: the acts' seed, 0..1.
uniform float cellsP; ///< Cells knob: how many cells, 0..1.
uniform float mixP;   ///< Mix knob: how different the cells' windows are, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @depth
uniform vec2 photoDepthAmt; ///< 1 where the photo in tex0 (x) / tex1 (y) carries a depth map in its alpha channel, else
                            ///< 0.
uniform vec2 photoDepthWin; ///< Window depth of the photo's near end (x, depth 1) and far end (y, depth 0), from the
                            ///< host.
uniform vec4 photoFocus;    ///< Subject centre of the photo in tex0 (xy) and tex1 (zw), texture coordinates.
uniform vec4 photoSubject;  ///< Depth threshold (subject = depth >= it) and confidence of the photo in tex0 (xy), tex1
                            ///< (zw).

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


// ---- the photo's depth ----
/**  The photos' depth at a point and mip level: the alpha channel of tex0 and tex1 (the app's photo loader puts the
 * depth map there), each weighted with the cross-fade and with whether its photo has a map at all.
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param lod  The mip level: the colour's, so depth and colour share one footprint. (in)
 *
 * @return
 *   The depth, 0 far .. 1 near; 0 where neither photo has a map.
 **/
float photoDepthLod( vec2 uv, float lod )
{
    return interpolation * photoDepthAmt.x * photoTap( tex0, texEndless0, endlessAmt.x, uv, lod ).a
           + ( 1.0 - interpolation ) * photoDepthAmt.y * photoTap( tex1, texEndless1, endlessAmt.y, uv, lod ).a;
}

/**  Writes the pixel's depth for whatever reads the scene's depth (the depth effects, the 2.5D parallax, the stereo):
 * the photo's depth on the window depths the host hands over (photoDepthWin, x for 1 = near, y for 0 = far; linear
 * in window depth is linear in inverse distance, as the maps are).
 *
 * @param d  The photo's depth there, 0 far .. 1 near (photoDepthLod()). (in)
 *
 * The far plane where neither photo has a map, as a scene without depth leaves it.  Call it on every path: a shader
 * that writes gl_FragDepth anywhere owns it everywhere.
 **/
void photoDepthOut( float d )
{
    float w = interpolation * photoDepthAmt.x + ( 1.0 - interpolation ) * photoDepthAmt.y;
    gl_FragDepth = w > 0.0 ? mix( photoDepthWin.y, photoDepthWin.x, clamp( d, 0.0, 1.0 ) ) : 1.0;
}


// ---- the subject anchor ----
/**  The photos at a point, each shifted by an offset of its own (the subject anchor, plan M2), and their depth.
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param o0   The offset of the photo in tex0. (in)
 * @param o1   The offset of the photo in tex1. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The cross-faded colour (rgb) and the depth, 0 far .. 1 near (w; as photoDepthLod()).
 **/
vec4 imgDepthOff( vec2 uv, vec2 o0, vec2 o1, float lod )
{
    vec4  a = photoTap( tex0, texEndless0, endlessAmt.x, uv + o0, lod ),
          b = photoTap( tex1, texEndless1, endlessAmt.y, uv + o1, lod );
    float w0 = interpolation * photoDepthAmt.x, w1 = ( 1.0 - interpolation ) * photoDepthAmt.y;
    return vec4( ( interpolation * a + ( 1.0 - interpolation ) * b ).rgb, w0 * a.a + w1 * b.a );
}

/**  How far one photo's subject lies from the picture's centre (plan M2): the shift that puts it where the fold's
 * centre samples -- zero without a depth map or a sure measure, so such a photo stays centred.
 *
 * @param f     The photo's subject centre, texture coordinates (photoFocus). (in)
 * @param conf  The confidence of the measure, 0..1 (photoSubject). (in)
 * @param amt   1 where the photo has a depth map (photoDepthAmt). (in)
 *
 * @return
 *   The offset from the picture's centre to the subject.
 **/
vec2 anchorOff( vec2 f, float conf, float amt )
{
    return ( f - 0.5 ) * smoothstep( 0.45, 0.55, conf ) * amt; // the maps trust a centre from conf 0.5 (26.11.)
}


// ---- frequency by depth (plan P3, 27.11.2026) ----
/**  A constant of the frequency-by-depth look, set by its variant inside a range (variant 0: the middle of every
 * range; the rule of the variant round of 23.10.2026).
 *
 * @param vi  The variant, 0..99. (in)
 * @param j   The constant's number. (in)
 * @param lo  The range's low end. (in)
 * @param hi  The range's high end. (in)
 *
 * @return
 *   The constant.
 *
 * The same formula as ChainLab2D's dv().
 **/
float fdVar( int vi, float j, float lo, float hi )
{
    return vi == 0 ? 0.5 * ( lo + hi )
                   : mix( lo, hi, fract( sin( float( vi ) * 12.9898 + j * 78.233 + 3.7 ) * 43758.5453 ) );
}

/**  The layers of frequency by depth: where far turns into middle (x) and middle into near (y), and the softness of
 * both edges (z) -- around the photos' mean depth (the depth map's 1 x 1 mip, cross-faded like the colour).
 *
 * @param vi  The variant, 0..99. (in)
 *
 * @return
 *   The two edges and their half width.
 *
 * Fixed thirds of the depth missed the photos: the maps are stretched between their 2nd and 98th percentile, but a
 * photo that recedes keeps most of its pixels far (the screening photo: mean 0.22 in the chain's view), and the near
 * layer was nearly empty.
 **/
vec3 fdLayers( int vi )
{
    float m = photoDepthLod( vec2( 0.5 ), 12.0 );
    float h = fdVar( vi, 12.0, 0.10, 0.18 );
    return vec3( m - h, m + h, fdVar( vi, 14.0, 0.05, 0.10 ) );
}

/**  Frequency by depth: the photo's depth splits the picture softly into near, middle and far (fdLayers(): around the
 * photo's mean depth); the bass (the kick's hit and the bass line under it) brightens the near layer, the mids
 * raise the colour of the middle one (its chroma around its luma), the highs (the hi-hat and the high band) set
 * fine round glints into the far one -- jittered points in cells of 1/64 .. 1/100 of the height, each with a size
 * and a twinkle of its own, the field drifting with the music's advance (rule V8e: the jitter (+-0.2) and the
 * radius (<= 0.24) keep every point inside its cell).
 *
 * @param col   The colour: the photo's own, at the pixel. (in)
 * @param d     The photo's depth there, 0 far .. 1 near. (in)
 * @param p     The centred screen position (screenP()). (in)
 * @param tint  The photo's broad colour there (a coarse mip). (in)
 * @param vi    The variant, 0..99. (in)
 *
 * @return
 *   The colour with the music in its layers.
 *
 * Every signal is a continuous envelope; nothing moves.  Where neither photo has a depth map the colour stays as it is,
 * and a cross-fade fades the look. The near layer's light and the glints carry the photo's own colour there brought up
 * to full brightness (as the chain lab's glow does): a gain alone left a dark photo dark -- on the screening photo (the
 * chain's picture at 18 of 255) the first version's glints added 0.2 of 255 to the far layer, and the eye saw none.
 * The sizes are those of 27.11.2026 evening (look6labs): the first ones (lift 16..32 %, a quarter of the own colour;
 * cells 1/110..1/170, 20..34 % lit, gain 1.2..2.2, half the own colour) read +2.1 of 255 in the near third and +0.4 in
 * the far one -- right in direction, too small to see.  The same evening the near layer's lift was bound to the room up
 * to white (the user asked for more; a gain on the colour gave a dark photo almost nothing and would have burnt a
 * bright one out): the lift is a gain of 2 and 0.8 of the own colour at full brightness, both times the room up to
 * white, so a dark near layer gains most and a bright one only what is left to white (the first try, gain 1 and 0.6
 * within the room, measured weaker than the old gain: the near layers of the test photos are their bright parts).  The
 * near layer's light follows the kick's envelope (below 3 Hz, a part of the picture), the far layer's only fine points
 * (the hat is too fast for a layer's light: temporal budget).
 **/
vec3 freqDepth( vec3 col, float d, vec2 p, vec3 tint, int vi )
{
    float have = interpolation * photoDepthAmt.x + ( 1.0 - interpolation ) * photoDepthAmt.y;
    vec3  t = fdLayers( vi );
    float w_n = smoothstep( t.y - t.z, t.y + t.z, d ) * have;
    float w_f = ( 1.0 - smoothstep( t.x - t.z, t.x + t.z, d ) ) * have;
    float w_m = max( have - w_n - w_f, 0.0 );
    vec3  own = tint / max( max( tint.r, max( tint.g, tint.b ) ), 0.05 ); // tint is a coarse mip: no grain to lift
    float bn = fdVar( vi, 16.0, 0.45, 0.75 ) * clamp( 0.7 * audioKick + 0.3 * clamp( audioBass, 0.0, 1.0 ), 0.0, 1.0 )
               * w_n;
    float head = 1.0 - clamp( luma( col ), 0.0, 1.0 ); // the room up to white
    col = col * ( 1.0 + 2.0 * bn * head ) + 0.8 * bn * head * own;
    float l = luma( col );
    col = max( l + ( col - l ) * ( 1.0 + fdVar( vi, 17.0, 0.5, 1.1 ) * clamp( audioMid, 0.0, 1.0 ) * w_m ), 0.0 );
    float hi = clamp( 0.8 * audioHat + 0.2 * audioHigh, 0.0, 1.0 );
    vec2  g = p * fdVar( vi, 18.0, 64.0, 100.0 ) + vec2( 0.29, 0.13 ) * sceneAdvance;
    vec2  gc = floor( g );
    vec2  gf = fract( g ) - 0.5 - 0.4 * ( hash22( gc + 3.0 ) - 0.5 );
    float gs = 0.6 + 0.4 * hash21( gc + 11.0 );
    float pt = step( fdVar( vi, 19.0, 0.44, 0.60 ), hash21( gc + 29.0 ) )
               * smoothstep( 0.24 * gs, 0.06 * gs, length( gf ) );
    float tw = 0.55 + 0.45 * sin( 6.2831853 * hash21( gc + 7.0 ) + 1.1 * sceneAdvance );
    float gl = fdVar( vi, 20.0, 2.4, 3.6 ) * hi * pt * tw * w_f;
    return col * ( 1.0 + gl ) + 0.8 * gl * own;
}


// ---- the lab's vocabulary ----
/** Test pin of slot 0: 1 + the class to hold it on (0: the walk decides). */
uniform float labPinA;
/** Test pin of slot 1. */
uniform float labPinB;
/** Test pin of slot 2. */
uniform float labPinC;
/** Test pin of slot 3. */
uniform float labPinD;
/** Test pin of the variants: 1 + the variant 0..99 for every slot, or 1000 * (1 + the slot) + 1 + the variant for that
 * slot alone (the others at variant 0); 0: the walk decides. */
uniform float labPinV;
/** The classes of the four slots, for each of the (up to four) looks in the picture. */
ivec4 gLabK[4];
/** The weights of those looks. */
float gLabW[4];
/** The variants (0..99) of the four slots' classes, for each of those looks: a class is a family of
 * looks, the variant sets its constants (lv(), lk()); variant 0 is the lab's original look. */
ivec4 gLabV[4];

/**  A constant of a lab's look, set by a slot's variant inside a range.
 *
 * @param vi  The slot's variant, 0..99. (in)
 * @param j   The stream: another number for every constant of a look. (in)
 * @param lo  The lower end. (in)
 * @param hi  The upper end; variant 0 gives the middle. (in)
 *
 * @return
 *   The constant.
 **/
float lv( int vi, float j, float lo, float hi )
{
    return vi == 0 ? 0.5 * ( lo + hi )
                   : mix( lo, hi, fract( sin( float( vi ) * 12.9898 + j * 78.233 + 3.7 ) * 43758.5453 ) );
}

/**  A choice of a lab's look, set by a slot's variant.
 *
 * @param vi  The slot's variant, 0..99. (in)
 * @param j   The stream. (in)
 * @param n   The number of choices. (in)
 *
 * @return
 *   0 .. n-1; 0 (the original choice) for variant 0.
 **/
int lk( int vi, float j, int n )
{
    return vi == 0
               ? 0
               : min( int( fract( sin( float( vi ) * 37.719 + j * 51.37 + 1.9 ) * 43758.5453 ) * float( n ) ), n - 1 );
}

/**  A variant of a slot in an epoch: a hash of the slot, the epoch and the walk's seed.
 *
 * @param s     The slot, 0..3. (in)
 * @param e     The epoch (a whole number). (in)
 * @param seed  The walk's seed. (in)
 *
 * @return
 *   The variant, 0..99.
 **/
int labVar( int s, float e, float seed )
{
    return int( min( floor( hash21( vec2( e * 2.9 + seed * 1.3 + 11.0, float( s ) * 7.7 + 3.1 ) ) * 100.0 ), 99.0 ) );
}

/** The kinds of room a look can stand in (labRoom()): the fourth slot of a lab that plays in acts. */
const int LabRooms = 11;
/** How far each of the looks has left the whole photo: 0 the photo as it is .. 1 the look (labActs()). */
float gLabAm[4];
/** Each look's own travel through its room, counted from its act: about -2.3 .. 1.8 (labActs()).
 *  Bounded: a lab turns its plane about points near the middle, and a travel that only grows is a lever that only grows
 * -- the shaft's walls went three times as fast after 25 seconds (TwistLab, BranchLab, 23.12.2026). */
float gLabT[4];
/** The lab's clock as the app runs it (Source/LabActs.h): x the act, y how far into it 0..1, z 1 where there is an app
 * that runs it (the editor's preview has none: labActs() counts by itself), w 1 for a tiny picture out of sight that
 * shows the first look alone. */
uniform vec4 labClock;
/** Where the looks come from: x the section before, y the one now, z how far the looks of the one now have come over
 * the others, 0..1.  A look that shows nothing with a photo gives way like a section: x and y need not be the music's.
 */
uniform vec3 labSection;
/** The roll of each look: the act of the section before, its next act, the act of the one now, its next one.  0: the
 * look as its act and section roll it; else another one, since that one showed nothing with the photos on screen. */
uniform vec4 labRolls;
/** One photo on its way through several labs (Source/LabJourney.h): x how far this lab has gone back to the whole
 * photo, 0 its looks .. 1 the photo alone; y the turn and zw the way of the whole photo on the screen, the same in
 * every lab then. */
uniform vec4 labRest;
/** Each look's act (labActs()). */
int gLabAct[4];
/** The seed each look's classes, variants and room are rolled from (labActs()). */
float gLabSeed[4];
/** The travel of the look that is being drawn: main() sets it before it asks for a look (labRoom() reads it). */
float gLabGo = 0.0;
/** The way a room travels over its plane, one long (labRoom() sets it; 0: a room that stays near the middle by itself).
 */
vec2 gLabWay = vec2( 0.0 );
/** Where the piece of the plane begins that the wall, drum, panel, ball or sheet at this place shows (labRoom()). */
vec2 gLabPiece = vec2( 0.0 );
/** The turn that sets the photo upright again in the room, but for a lean (labRoom() sets it, labUpright() turns by
 * it). */
float gLabUp = 0.0;
/** The shadow that a coming look's edge throws on the look below it (1: none). */
float gLabShade = 1.0;
/** The room of each look, for a lab whose four slots are all its own: x the kind, y the variant (labActs() with rooms).
 */
ivec2 gLabRoom[4];
/** The mip levels that the room of the look being drawn adds to every lookup of the photo (labStand(), labImg()). */
float gLabLod = 0.0;
/** Sets of rooms, a bit for each kind of labRoom(): the nine without mirrors.  The labs that choose from a set were
 *  hardly ever kaleidoscopes before they had rooms (seventeen of twenty in 0 to 8 % of the stills, 23.12.2026), so no
 * room makes them one. */
const int LabRoomsPlain = 2047 - 256 - 512;
/** The rooms in which nothing gets much smaller, for a lab that draws fine lines or dots of its own: the planes, cloth,
 *  panels, sheets. */
const int LabRoomsNear = 1 + 2 + 64 + 128 + 1024;

/**  A number of a variant, evenly spread.
 *
 * @param vi  The variant, 0..99. (in)
 * @param j   The stream: another number for every constant. (in)
 *
 * @return
 *   0..1.
 **/
float labRnd( int vi, float j )
{
    return hash21( vec2( float( vi ) * 0.731 + 3.1, j * 1.37 + 0.7 ) );
}

/**  Where a place on the screen lies in the photo that one lab hands to the next: where the chain labs' whole photo
 * has it (Engine/ChainPass/Rest.frag), to the pixel.
 *
 * @param p  The centred place on the screen (screenP()). (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 labPhotoPlace( vec2 p )
{
    return 0.5 + 0.9 * ( rot2( labRest.y ) * p ) * vec2( resolution.y / resolution.x, 1.0 ) + labRest.zw;
}

/**  Where a place on the screen lies in the photo when the whole photo is shown.
 *
 * @param p  The centred place on the screen (screenP()). (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 labWhole( vec2 p )
{
    vec2 uv = 0.5 + 0.92 * p * vec2( resolution.y / resolution.x, 1.0 );
    return labRest.x > 0.0 ? mix( uv, labPhotoPlace( p ), labRest.x ) : uv;
}

/**  When a place comes under the coming look: 0 first .. 1 last, by one of eight masks, each continuous.
 *
 * @param q  The mask's number: it rolls the mask and its constants. (in)
 * @param p  The place on the screen. (in)
 *
 * @return
 *   0..1.
 **/
float labField( float q, vec2 p )
{
    vec4  h = vec4( hash21( vec2( q, 1.7 ) ), hash21( vec2( q, 5.3 ) ), hash21( vec2( q, 9.1 ) ),
                    hash21( vec2( q, 13.9 ) ) );
    int   k = int( min( floor( hash21( vec2( q, 21.1 ) ) * 8.0 ), 7.0 ) );
    float asp = resolution.x / resolution.y, an = 6.2831853 * h.x, T = 0.02 * sceneTime;
    vec2  dir = vec2( cos( an ), sin( an ) ), nor = vec2( -dir.y, dir.x ), at = ( h.yz - 0.5 ) * vec2( 0.8 * asp, 0.7 );
    float wide = 0.5 * ( abs( dir.x ) * asp + abs( dir.y ) ); // from the middle to the picture's edge along dir
    if ( k == 0 )
        return clamp( length( p - at ) / length( abs( at ) + 0.5 * vec2( asp, 1.0 ) ), 0.0, 1.0 ); // a growing disc
    if ( k == 1 )
        return clamp( 0.5 + 0.5 * ( dot( p, dir ) + 0.06 * sin( 9.0 * dot( p, nor ) + 5.0 * T ) ) / ( wide + 0.06 ),
                      0.0, 1.0 ); // a waving front
    if ( k == 2 )                 // slats, each opening from its middle
        return 0.72 * abs( fract( 0.5 * floor( mix( 4.0, 9.0, h.w ) ) * dot( p, dir ) / wide + h.y ) * 2.0 - 1.0 )
               + 0.28 * clamp( 0.5 + 0.5 * dot( p, nor ) / ( 0.5 * ( abs( nor.x ) * asp + abs( nor.y ) ) ), 0.0, 1.0 );
    if ( k == 3 )
    { // the arms of a spiral
        vec2  z = p - 0.6 * at;
        float r = length( z ), arms = floor( mix( 1.0, 3.99, h.w ) );
        float s = abs(
            fract( arms * atan( z.y, z.x ) / 6.2831853 + ( h.y < 0.5 ? 1.0 : -1.0 ) * ( 2.0 * log( r + 0.12 ) - T ) )
                * 2.0
            - 1.0 );
        return clamp( 0.8 * s + 0.2 * r / asp, 0.0, 1.0 );
    }
    if ( k == 4 )
        return clamp( abs( dot( p, dir ) + 0.3 * at.x ) / ( wide + 0.3 * abs( at.x ) ), 0.0, 1.0 ); // a band
    if ( k == 5 )
    { // drops growing from many places, one after another
        float n = mix( 1.8, 3.6, h.w ), best = 9.0;
        vec2  z = p * n + 40.0 * h.yz, c0 = floor( z );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 c = c0 + vec2( float( i ), float( j ) ), r = hash22( c * 1.31 + 60.0 * h.x );
                best = min( best, 0.6 * r.x + length( z - c - 0.5 - 0.5 * ( r - 0.5 ) ) );
            }
        return clamp( ( best - 0.05 ) / 0.95, 0.0, 1.0 );
    }
    float cloud = smoothstep( 0.12, 0.88,
                              0.7 * valueNoise2( p * mix( 1.6, 3.0, h.y ) + 40.0 * h.z + T )
                                  + 0.3 * valueNoise2( p * 6.0 + 40.0 * h.w - T ) );
    if ( k == 6 )
        return clamp( 0.7 * ( 1.0 - smoothstep( 0.08, 0.7, luma( imgLod( labWhole( p ), 5.0 ) ) ) ) + 0.3 * cloud, 0.0,
                      1.0 ); // the photo's light parts first
    return cloud;            // drifting clouds
}

/**  How much of the coming look a place shows; its edge also throws the shadow gLabShade.
 *
 * @param q  The mask's number (labField()). (in)
 * @param g  How far the look has come, 0..1. (in)
 * @param p  The place on the screen. (in)
 *
 * @return
 *   0..1.
 **/
float labEdge( float q, float g, vec2 p )
{
    if ( g <= 0.0 )
        return 0.0;
    if ( g >= 1.0 )
        return 1.0;
    bool  soft = hash21( vec2( q, 31.7 ) ) < 0.35;
    float ed = soft ? 0.2 : 0.02, d = g * ( 1.0 + ed ) - labField( q, p ), w = smoothstep( 0.0, ed, d );
    if ( !soft )
        gLabShade *= 1.0 - 0.5 * smoothstep( -0.07, 0.0, d ) * ( 1.0 - w ) * smoothstep( 0.0, 0.12, g );
    return w;
}

/**  The class a slot has in an act: the classes in a stride of the section's own, so none returns before all were
 * shown.
 *
 * @param s   The slot, 0..3. (in)
 * @param e   The act. (in)
 * @param sd  The seed of the section. (in)
 * @param n   The number of classes in the slot. (in)
 *
 * @return
 *   The class, 0..n-1.
 **/
int labTurn( int s, int e, float sd, int n )
{
    if ( n <= 1 )
        return 0;
    int h = int( floor( hash21( vec2( sd + 0.37, float( s ) * 7.13 + 1.9 ) ) * 997.0 ) );
    int st = 2 * int( floor( hash21( vec2( sd + 5.1, float( s ) * 3.77 + 8.3 ) ) * 0.5 * float( n ) ) ) + 1; // no
                                                                                                             // common
                                                                                                             // divisor
                                                                                                             // with n
    if ( st >= n || ( n - 3 * ( n / 3 ) == 0 && st - 3 * ( st / 3 ) == 0 )
         || ( n - 5 * ( n / 5 ) == 0 && st - 5 * ( st / 5 ) == 0 ) )
        st = 1;
    int i = h + e * st;
    return i - n * ( i / n );
}

/**  How an act gives way to the next one, a number that is the same whenever it is asked for.
 *
 * @param e   The act. (in)
 * @param sd  The seed of the section. (in)
 *
 * @return
 *   0..1: below LabThrough through the whole photo, below LabTwo with both looks side by side for a while, else at
 *   once.
 **/
float labHow( int e, float sd )
{
    return hash21( vec2( float( e ) * 3.17 + sd, 17.3 ) );
}
/** The share of the changes that go through the whole photo. */
const float LabThrough = 0.34;
/** The share up to which the two looks stand side by side for a while. */
const float LabTwo = 0.66;

/**  The lab in acts: which looks are in the picture at a place, into gLabK, gLabV (classes, variants), gLabW (their
 * weight at this place) and gLabAm (how far each has left the whole photo).
 *
 * @param seed  The walk's seed, rolled once per activation. (in)
 * @param n     The number of classes of each slot (1: the slot is not used). (in)
 * @param p     The place on the screen (screenP()). (in)
 *
 * An act is a look of its own -- all four slots are new -- and lasts about 26 seconds with music, 48 in silence.  The
 * next one never fades in all over the picture: it comes along an edge (labField()), in a third of the changes the edge
 * stops half way and the two looks share the picture for ten seconds, and in another third the look runs together into
 * the whole photo, and the next one breaks out of it.  A new section of the music brings another look along an edge of
 * its own within 4.5 seconds.  The labPin knobs hold a slot on a class (1 + class), for tests.
 *
 * The app looks at every act before it comes, tiny and out of sight, and rolls it again (labRolls) where it shows
 * nothing with the photos of the moment: a long exposure of a finely grained photo is one even grey (24.12.2026).
 **/
void labActs( float seed, ivec4 n, vec2 p )
{
    float run = 0.45 * sceneAdvance + sceneTime / 48.0 + 0.1 + 0.25 * hash11( seed + 0.7 );
    bool  app = labClock.z > 0.5;
    int   e = app ? int( floor( labClock.x + 0.5 ) ) : int( floor( run ) );
    float f = app ? labClock.y : fract( run );
    float clk = float( e ) + f;
    vec3  sec = app ? labSection
                    : vec3( audioSectionPrev, audioSectionId,
                            audioSectionPrev == audioSectionId ? 1.0 : smoothstep( 0.0, 4.5, audioSectionAge ) );
    float ws = labEdge( 100.0 + 1.7 * sec.y + seed, sec.z, p );
    for ( int j = 0; j < 2; ++j )
    {
        float sd = seed + 0.713 * ( j == 0 ? sec.x : sec.y ), wj = j == 0 ? 1.0 - ws : ws;
        float hb = labHow( e - 1, sd ), hn = labHow( e, sd ), w;
        float am = ( hb < LabThrough ? smoothstep( 0.0, 0.2, f ) : 1.0 )
                   * ( hn < LabThrough ? 1.0 - smoothstep( 0.7, 0.88, f ) : 1.0 );
        if ( hn < LabThrough )
            w = smoothstep( 0.9, 0.97, f ); // both are the same photo by now
        else
        {
            float shade = gLabShade;
            w = labEdge( 3.7 * float( e ) + sd,
                         hn < LabTwo ? 0.5 * ( smoothstep( 0.4, 0.52, f ) + smoothstep( 0.88, 1.0, f ) )
                                     : smoothstep( 0.8, 1.0, f ),
                         p );
            gLabShade = mix( shade, gLabShade, wj );
        }
        for ( int i = 2 * j; i < 2 * j + 2; ++i )
        {
            gLabAct[i] = e + i - 2 * j;
            gLabSeed[i] = sd + 17.31 * labRolls[i];
            for ( int s = 0; s < 4; ++s )
            {
                gLabK[i][s] = labTurn( s, gLabAct[i], gLabSeed[i], n[s] );
                gLabV[i][s] = labVar( s, float( gLabAct[i] ), gLabSeed[i] );
            }
        }
        gLabW[2 * j] = wj * ( 1.0 - w );
        gLabW[2 * j + 1] = wj * w;
        gLabT[2 * j] = 2.6 * ( f - 0.3 );
        gLabT[2 * j + 1] = 2.6 * ( f - 1.3 );
        gLabAm[2 * j] = am;
        gLabAm[2 * j + 1] = hn < LabThrough ? 0.0 : 1.0;
    }
    if ( labClock.w > 0.5 )
    { // the first look alone, for the app to look at
        for ( int i = 0; i < 4; ++i )
            gLabW[i] = i == 0 ? 1.0 : 0.0;
        gLabAm[0] = gLabShade = 1.0;
    }
    if ( labPinA + labPinB + labPinC + labPinD > 0.5 )
    {
        for ( int i = 0; i < 4; ++i )
        {
            if ( labPinA > 0.5 )
                gLabK[i].x = min( int( labPinA + 0.5 ) - 1, n.x - 1 );
            if ( labPinB > 0.5 )
                gLabK[i].y = min( int( labPinB + 0.5 ) - 1, n.y - 1 );
            if ( labPinC > 0.5 )
                gLabK[i].z = min( int( labPinC + 0.5 ) - 1, n.z - 1 );
            if ( labPinD > 0.5 )
                gLabK[i].w = min( int( labPinD + 0.5 ) - 1, n.w - 1 );
            gLabW[i] = i == 0 ? 1.0 : 0.0;
            gLabAm[i] = 1.0;
            gLabT[i] = 1.3 * sin( 2.0 * clk ); // a look held for tests outlives its act: to and fro, no jump
        }
        gLabShade = 1.0;
    }
    if ( labPinV > 0.5 )
    {
        int pv = int( labPinV + 0.5 );
        int ps = pv / 1000 - 1;
        int vp = clamp( pv - 1000 * ( pv / 1000 ) - 1, 0, 99 );
        for ( int i = 0; i < 4; ++i )
        {
            if ( ps < 0 )
                gLabV[i] = ivec4( vp );
            else
            {
                gLabV[i] = ivec4( 0 );
                gLabV[i][ps] = vp;
            }
        }
    }
    if ( labRest.x > 0.0 )
    { // back to the whole photo, every look at once
        for ( int i = 0; i < 4; ++i )
            gLabAm[i] *= 1.0 - labRest.x;
        gLabShade = mix( gLabShade, 1.0, labRest.x );
    }
}

/**  The lab in acts for a lab whose four slots are all its own: the room is a fifth choice, into gLabRoom.
 *
 * @param seed   The walk's seed, rolled once per activation. (in)
 * @param n      The number of classes of each slot (1: the slot is not used). (in)
 * @param rooms  The rooms this lab's looks can stand in, a bit for each kind (LabRoomsPlain, LabRoomsNear). (in)
 * @param p      The place on the screen (screenP()). (in)
 *
 * The room changes with the act like the slots do, in a stride of its own.  A look held by the labPin knobs keeps one
 * room, which its classes choose.
 **/
void labActs( float seed, ivec4 n, int rooms, vec2 p )
{
    labActs( seed, n, p );
    int many = 0;
    for ( int k = 0; k < LabRooms; ++k )
        many += ( rooms >> k ) & 1;
    bool held = labPinA + labPinB + labPinC + labPinD > 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        int at = labTurn( 4, gLabAct[i], gLabSeed[i], many );
        if ( held )
        {
            at = int( labPinA + 3.0 * labPinB + 5.0 * labPinC + 7.0 * labPinD + 0.5 );
            at -= many * ( at / many );
        }
        gLabRoom[i] = ivec2(
            0, held ? int( mod( 17.0 * labPinA + 29.0 * labPinB + 41.0 * labPinC + 53.0 * labPinD, 100.0 ) )
                    : labVar( 4, float( gLabAct[i] ), gLabSeed[i] ) );
        for ( int k = 0; k < LabRooms; ++k )
        { // the at-th of the rooms that are allowed
            if ( ( ( rooms >> k ) & 1 ) == 0 )
                continue;
            if ( at == 0 )
                gLabRoom[i].x = k;
            --at;
        }
    }
}

/**  The room a look stands in: where on the look's plane a place on the screen lies.
 *
 * @param kind  The room, 0..10: the open plane, the plane near by, a ground running into the distance, a shaft,
 *              balls, drums, cloth, panels sliding past each other, mirrored wedges, mirrored rectangles, sheets on
 *              a ground. (in)
 * @param vi    The room's variant 0..99: sizes, angles, numbers. (in)
 * @param p     The place on the screen. (in)
 * @param lt    x the light there, y how much of the plane a pixel covers (1: as on the open plane), z how solid it
 *              is (0: beside a ball). (out)
 *
 * @return
 *   The place on the plane, in screen heights.
 *
 * Two of the eleven are mirrors, so a kaleidoscope is one picture among others and not what every look ends in.
 **/
vec2 labRoom( int kind, int vi, vec2 p, out vec3 lt )
{
    float T = gLabGo, asp = resolution.x / resolution.y, px = 1.0 / resolution.y;
    vec4  h = vec4( labRnd( vi, 1.0 ), labRnd( vi, 2.0 ), labRnd( vi, 3.0 ), labRnd( vi, 4.0 ) );
    float sw = h.x < 0.5 ? -1.0 : 1.0, an = 6.2831853 * h.y;
    vec2  u = vec2( cos( an ), sin( an ) ), v = vec2( -u.y, u.x );
    lt = vec3( 1.0 );
    gLabWay = gLabPiece = vec2( 0.0 );
    gLabUp = 0.0;
    float tilt = labRnd( vi, 5.0 ) - 0.5; // the photo leans, up to 29 degrees
    if ( kind == 0 )
    {
        lt.y = mix( 0.85, 1.15, h.z );
        return rot2( 0.4 * ( h.w - 0.5 ) ) * p * lt.y;
    }
    if ( kind == 1 )
    {
        lt.y = mix( 0.38, 0.6, h.z );
        gLabUp = tilt - an;
        return rot2( an + sw * 0.12 * T ) * p * lt.y;
    }
    if ( kind == 2 )
    { // a ground, a ceiling, a wall on either side
        float a = 1.5707963 * floor( 4.0 * h.y ) + 0.35 * ( h.z - 0.5 );
        vec2  d = vec2( cos( a ), sin( a ) );
        float tl = mix( 0.6, 0.76, h.w ) / ( 0.5 * ( abs( d.x ) * asp + abs( d.y ) ) );
        float den = max( 1.0 - tl * dot( p, d ), 0.1 );
        lt.x = clamp( 0.2 + 0.85 * den, 0.0, 1.0 );
        lt.y = pow( den, -1.6 );
        gLabWay = vec2( 0.0, 1.0 );
        gLabUp = tilt + 1.5707963 - a;
        return 0.85 * vec2( dot( p, vec2( d.y, -d.x ) ), dot( p, d ) ) / den + vec2( 0.0, sw * T );
    }
    if ( kind == 3 )
    { // a shaft of three to six walls, dark in its corners and at its end
        float seg = 6.2831853 / ( 3.0 + floor( 3.99 * h.y ) ), n = floor( 6.2831853 / seg + 0.5 );
        vec2  q = p - 0.13 * vec2( sin( 0.7 * T + 6.0 * h.z ), cos( 0.9 * T + 6.0 * h.w ) );
        float r = length( q ), a = atan( q.y, q.x ) + 6.2831853 * h.w + sw * 0.12 * T;
        float i = floor( a / seg + 0.5 );
        float y = max( r * cos( a - i * seg ), 0.02 ), x = r * sin( a - i * seg ), far = 0.42 / y;
        lt.x = mix( 0.15, 1.0, smoothstep( 0.0, 0.08, ( y * tan( 0.5 * seg ) - abs( x ) ) * far ) )
               * smoothstep( 0.02, 0.3, r );
        lt.y = pow( far, 1.6 );
        gLabWay = vec2( 0.0, 1.0 );
        gLabPiece = vec2( 1.7 * mod( i, n ), 0.0 );
        gLabUp = tilt - 1.5707963 - i * seg + 6.2831853 * h.w; // each wall's own
        return vec2( x * far, 0.9 * ( far - 1.2 ) + 1.5 * T ) + gLabPiece;
    }
    if ( kind == 4 )
    { // one great ball, or many
        float R, id = 0.0;
        vec2  c;
        if ( h.z < 0.5 )
        {
            R = mix( 0.36, 0.47, h.w );
            c = vec2( 0.35 * sin( 0.5 * T + an ), 0.05 * cos( 0.6 * T ) );
        }
        else
        {
            float s = mix( 0.45, 0.75, h.w );
            vec2  S = vec2( 1.0, 1.7320508 ), q = p / s + vec2( 0.3, 0.2 ) + 0.2 * T * u, c1 = floor( q / S + 0.5 ) * S,
                  c2 = ( floor( q / S ) + 0.5 ) * S;
            c = dot( q - c1, q - c1 ) < dot( q - c2, q - c2 ) ? c1 : c2;
            id = c.x * 1.7 + c.y * 2.9;
            c = p + ( c - q ) * s;
            R = 0.47 * s;
        }
        vec2  q = ( p - c ) / R;
        float r = min( length( q ), 0.999 ), nz = sqrt( 1.0 - r * r );
        lt = vec3( 0.25 + 0.75 * nz, min( 1.0 / nz, 5.0 ), smoothstep( 0.0, 2.5 * px, R - length( p - c ) ) );
        gLabWay = v;
        gLabPiece = 2.0 * vec2( hash11( id + 0.3 ), hash11( id + 7.1 ) );
        return q / max( length( q ), 1e-4 ) * asin( r ) * R * 1.15 + sw * T * v + gLabPiece;
    }
    if ( kind == 5 )
    { // drums side by side, turning against each other
        float w = mix( 0.22, 0.5, h.z ), x = dot( p, u ) / w + 0.5 * h.w, id = floor( x + 0.5 ), s = 2.0 * ( x - id );
        float c = sqrt( max( 1.0 - s * s, 0.0 ) );
        lt = vec3( 0.2 + 0.8 * c, min( 1.0 / max( c, 1e-3 ), 5.0 ), 1.0 );
        gLabWay = vec2( 1.0, 0.0 );
        gLabPiece = vec2( 2.0 * hash11( id + 0.5 ), 0.0 );
        gLabUp = tilt - an;
        return vec2( 0.6 * w * asin( clamp( s, -1.0, 1.0 ) ) + ( mod( id, 2.0 ) * 2.0 - 1.0 ) * T, dot( p, v ) )
               + gLabPiece;
    }
    if ( kind == 6 )
    { // cloth in long folds
        vec2  k2 = rot2( 1.1 + h.z ) * u;
        float a = 6.5 * dot( p, u ) + 1.7 * T + 6.0 * h.w, b = 5.0 * dot( p, k2 ) - 1.3 * T + 0.8 * sin( a );
        lt = vec3( 0.72 + 0.28 * ( 0.6 * cos( a ) + 0.4 * cos( b ) ), 1.35, 1.0 );
        return p + 0.06 * u * sin( a ) + 0.05 * k2 * sin( b );
    }
    if ( kind == 7 )
    { // panels of uneven width, sliding past each other
        float w = mix( 0.16, 0.42, h.z ), x = dot( p, u ) / w;
        int   i = int( floor( x ) );
        float lo = float( i ) + 0.5 * ( hash11( float( i ) + 0.4 ) - 0.5 ),
              hi = float( i + 1 ) + 0.5 * ( hash11( float( i + 1 ) + 0.4 ) - 0.5 );
        if ( x < lo )
        {
            i -= 1;
            hi = lo;
            lo = float( i ) + 0.5 * ( hash11( float( i ) + 0.4 ) - 0.5 );
        }
        else if ( x >= hi )
        {
            i += 1;
            lo = hi;
            hi = float( i + 1 ) + 0.5 * ( hash11( float( i + 1 ) + 0.4 ) - 0.5 );
        }
        float fi = float( i ), s = mix( 0.7, 1.25, hash11( fi + 3.3 ) );
        lt = vec3( mix( 0.2, 1.0, smoothstep( 0.0, 0.014, min( x - lo, hi - x ) * w ) )
                       * mix( 0.8, 1.0, hash11( fi + 9.2 ) ),
                   s, 1.0 );
        gLabWay = vec2( 0.0, 1.0 );
        gLabPiece = 2.0 * vec2( hash11( fi + 1.9 ), hash11( fi + 8.8 ) );
        gLabUp = tilt - an;
        return vec2( dot( p, u ),
                     dot( p, v ) + ( mod( fi, 2.0 ) * 2.0 - 1.0 ) * ( 0.4 + 0.6 * hash11( fi + 5.7 ) ) * T )
                   * s
               + gLabPiece;
    }
    if ( kind == 8 )
    { // mirrored wedges: a kaleidoscope
        float sec = 6.2831853 / ( 3.0 + floor( 3.99 * h.z ) ), r = length( p ), a = atan( p.y, p.x ) + sw * 0.15 * T;
        a = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec );
        return r * vec2( cos( a ), sin( a ) ) - vec2( mix( 0.1, 0.4, h.w ), 0.05 );
    }
    if ( kind == 9 )
    { // mirrored rectangles
        vec2 room = vec2( mix( 0.65, 1.1, h.z ), mix( 0.5, 0.85, h.w ) );
        return ( mirrorUV( p / room + 0.5 ) - 0.5 ) * room;
    }
    // sheets lying on a ground, each with a place of its own
    int  n = 3 + int( floor( 2.99 * h.z ) );
    vec2 z = 1.3 * p + 0.3 * sw * T * u;
    lt = vec3( 0.45, 1.3, 1.0 );
    for ( int i = 0; i < 5; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i ), r1 = labRnd( vi, 10.0 + fi ), r2 = labRnd( vi, 20.0 + fi ), r3 = labRnd( vi, 30.0 + fi ),
              r4 = labRnd( vi, 40.0 + fi );
        float a6 = 2.3999632 * fi + an;
        vec2  c = vec2( 0.52, 0.26 ) * vec2( cos( a6 ), sin( a6 ) ) * ( 0.6 + 0.6 * r1 )
                  + 0.06 * vec2( sin( 0.8 * T + 6.0 * r2 ), cos( 0.7 * T + 6.0 * r3 ) );
        vec2  s = vec2( mix( 0.22, 0.38, r2 ), mix( 0.16, 0.3, r3 ) ),
              q = rot2( 0.5 * ( r4 - 0.5 ) + 0.08 * sin( 0.6 * T + 6.0 * r1 ) ) * ( p - c );
        vec2  o = abs( q ) - s;
        float d = max( o.x, o.y ), k = mix( 0.6, 1.1, r1 );
        if ( d < 0.0 )
        {
            gLabPiece = 2.0 * vec2( r2, r4 );
            z = q * k + 0.25 * T * vec2( r1 - 0.5, r3 - 0.5 ) + gLabPiece;
            lt = vec3( mix( 0.2, 1.0, smoothstep( 0.0, 3.0 * px, -d ) ), k, 1.0 );
        }
        else
            lt.x *= mix( 0.45, 1.0, smoothstep( 0.0, 0.07, d ) );
    }
    return z;
}

/**  A look's colour in its room: lit as the room is, with the photo out of focus where the room is not solid.
 *
 * @param col  The look's colour. (in)
 * @param lt   The room's light (labRoom()). (in)
 * @param p    The place on the screen. (in)
 * @param am   How far the look has left the whole photo (gLabAm). (in)
 *
 * @return
 *   The colour.
 **/
vec3 labLit( vec3 col, vec3 lt, vec2 p, float am )
{
    return mix( 0.35 * imgLod( labWhole( 0.8 * p ), 6.0 ), col * mix( 1.0, lt.x, am ), mix( 1.0, lt.z, am ) );
}

/**  A look's photo depth in its room: far away where the room is not solid.
 *
 * @param d   The photo's depth where the look took its colour. (in)
 * @param lt  The room's light (labRoom()). (in)
 * @param am  How far the look has left the whole photo (gLabAm). (in)
 *
 * @return
 *   The depth, 0 far .. 1 near.
 *
 * Beside a ball labRoom() goes on with the place on the ball's rim, the same one all along a ray: the colour there is
 * the photo out of focus, but the depth ran on in rays, and the looks by depth drew them (24.12.2026).
 **/
float labDepth( float d, vec3 lt, float am )
{
    return d * mix( 1.0, lt.z, am );
}

/**  A room's place with the photo upright in it, but for a lean.
 *
 * @param q  The place on the plane, from labRoom(). (in)
 *
 * @return
 *   The place, turned about the middle of the plane.
 *
 * A look unfolds out of the whole photo: the places run from their own in the photo to those in the room (gLabAm).  To
 * a room with the photo on its head the way led through a moment where the photo was drawn out into a line, and to one
 * that mirrored it always: the picture was stretched to five times its size and turned over within a second
 * (seen 24.12.2026 where one lab gave way to the next).  No room mirrors it now but those that are mirrors, and none
 * turns it further than a lean.
 *
 * @sideeffects
 *   Reads gLabUp as labRoom() has left it.
 **/
vec2 labUpright( vec2 q )
{
    return gLabUp == 0.0 ? q : rot2( gLabUp ) * q;
}

/**  The way from the whole photo to a room's place, within reach of the middle of the plane, for maps made for the
 * screen.
 *
 * @param q      The place on the plane, straight from labRoom(). (in)
 * @param whole  The place there while the look is still the whole photo. (in)
 * @param go     How far the look has left the whole photo (gLabAm). (in)
 *
 * @return
 *   The place, about 1.3 from the middle at most where the eye is near it.
 *
 * A room travels, and it gives each wall, drum, panel, ball and sheet a piece of the plane of its own: up to nine
 * screen heights from the middle.  The labs' maps were made for the screen, one height across.  A turn of theirs about
 * the middle swept such a wall past at nine times its pace, and a look that left the whole photo had those nine heights
 * to fly in two seconds.  So the pieces lie side by side near the middle here, and only the way of the travel is
 * folded, at the edge where the photo repeats anyway: folded across it as well, every panel would be a small
 * kaleidoscope.
 *
 * It is folded after the way from the whole photo, not before: half of the folded places show the photo mirrored, and a
 * way straight to those drew it out into streaks, over a third to a half of the picture in the rooms that travel
 * (24.12.2026).
 *
 * @sideeffects
 *   Reads gLabWay, gLabPiece and gLabUp as labRoom() has left them.
 **/
vec2 labNear( vec2 q, vec2 whole, float go )
{
    if ( gLabWay == vec2( 0.0 ) && gLabPiece == vec2( 0.0 ) )
        return mix( whole, labUpright( q ), go );
    vec2 r = fract( vec2( 0.7548777, 0.5698403 ) * dot( gLabPiece, vec2( 1.0, 1.37 ) ) ) - 0.5;
    q -= gLabPiece;
    if ( gLabWay == vec2( 0.0 ) )
        return mix( whole, labUpright( q + 0.9 * r ), go );
    vec2 e = vec2( -gLabWay.y, gLabWay.x );
    q = mix( rot2( -gLabUp ) * whole, q + 1.25 * r.y * gLabWay + 0.6 * r.x * e, go );
    float edge = mix( 1.0, 0.625, go ); // the whole photo lies within the first fold, however it leans
    float along = 2.0 * edge * ( 0.5 - abs( fract( 0.25 * dot( q, gLabWay ) / edge + 0.25 ) * 2.0 - 1.0 ) );
    return labUpright( gLabWay * along + e * dot( q, e ) );
}

/**  Where a place on the screen lies on the plane of a look, for a lab whose four slots are all its own.
 *
 * @param i   The look, 0..3. (in)
 * @param p   The place on the screen (screenP()). (in)
 * @param lt  The room's light, cover and solidity (labRoom()), for labShown(). (out)
 *
 * @return
 *   The place on the plane, in screen heights; the whole photo's own while the look has not left it (gLabAm).
 *
 * @sideeffects
 *   Sets gLabGo, gLabLod and what labRoom() sets.
 **/
vec2 labStand( int i, vec2 p, out vec3 lt )
{
    float go = gLabAm[i];
    gLabGo = gLabT[i];
    vec2 q = labNear( labRoom( gLabRoom[i].x, gLabRoom[i].y, p, lt ), ( labWhole( p ) - 0.5 ) / 0.8, go );
    gLabLod = go * log2( max( lt.y, 1.0 ) );
    return q;
}

/**  The photo at a mip level, as coarse as the room makes it there (gLabLod).
 *
 * @param uv   The place in the photo. (in)
 * @param lod  The mip level on the open plane. (in)
 *
 * @return
 *   The colour.
 **/
vec3 labImg( vec2 uv, float lod )
{
    return imgLod( uv, lod + gLabLod );
}

/**  A look as it is shown: growing out of the whole photo, and lit as its room is.
 *
 * @param i    The look, 0..3. (in)
 * @param col  The look's colour at the place that labStand() gave. (in)
 * @param lt   The room's light (labStand()). (in)
 * @param p    The place on the screen. (in)
 *
 * @return
 *   The colour.
 **/
vec3 labShown( int i, vec3 col, vec3 lt, vec2 p )
{
    float am = gLabAm[i];
    return labLit( am < 1.0 ? mix( imgLod( labWhole( p ), 0.5 ), col, smoothstep( 0.0, 0.6, am ) ) : col, lt, p, am );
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

uniform float depthLook;  ///< 4: the subject anchor (plan M2) -- each photo is sampled around its own subject; 6: the
                          ///< anchor and frequency by depth (plan P3); 0: the old look
uniform float depthVar;   ///< the variant of look 6, 0..99: freqDepth()'s constants; 0 = the middle of every range
float         gPhD = 0.0; ///< the photo's depth at the look's photo lookup, 0 far .. 1 near (photoDepthLod)
/**  The cell a place lies in, for one of eight divisions of the plane.
 *
 * @param kind    The division: 0 quadtree, 1 Voronoi, 2 stripes, 3 rings, 4 honeycomb, 5 triangles, 6 spiral
 *                sectors, 7 bricks. (in)
 * @param vi      The division's variant 0..99: its constants (split chance, jitter, angle, centre, scale ...). (in)
 * @param p       The place. (in)
 * @param sc      Cells per unit. (in)
 * @param id      A number that is the same everywhere in the cell and differs between cells. (out)
 * @param centre  The cell's centre (stripes and rings: the nearest point of the cell's axis). (out)
 * @param size    The cell's half size. (out)
 **/
void partCell( int kind, int vi, vec2 p, float sc, out vec2 id, out vec2 centre, out float size )
{
    id = vec2( 0.0 );
    centre = vec2( 0.0 );
    size = 0.5 / sc;
    if ( kind == 0 )
    {
        float cs = lv( vi, 15.0, 1.1, 2.9 ) / sc;
        vec2  c = floor( p / cs );
        for ( int i = 0; i < 3; ++i )
        {
            if ( hash21( c + 17.0 * float( i ) ) < lv( vi, 1.0, 0.3, 0.94 ) )
            {
                cs *= 0.5;
                c = floor( p / cs );
            }
            else
                break;
        }
        centre = ( c + 0.5 ) * cs;
        id = centre;
        size = 0.5 * cs;
    }
    else if ( kind == 1 )
    {
        float vs = lv( vi, 16.0, 0.7, 1.3 );
        vec2  q = p * sc * vs;
        vec2  g = floor( q );
        float best = 9.0;
        for ( int j = -1; j <= 1; ++j )
        {
            for ( int i = -1; i <= 1; ++i )
            {
                vec2  cg = g + vec2( float( i ), float( j ) );
                vec2  pt = cg + 0.5 + lv( vi, 2.0, 0.4, 1.0 ) * ( hash22( cg ) - 0.5 );
                float d = dot( q - pt, q - pt );
                if ( d < best )
                {
                    best = d;
                    centre = pt / ( sc * vs );
                    id = cg;
                }
            }
        }
    }
    else if ( kind == 2 )
    {
        float da = 0.5235988 + lv( vi, 3.0, -0.6, 0.6 );
        float sk = lv( vi, 4.0, 0.4, 0.8 );
        vec2  dir = vec2( cos( da ), sin( da ) );
        vec2  per = vec2( -dir.y, dir.x );
        float u = dot( p, dir ) * sc * sk;
        float i = floor( u );
        id = vec2( i, 0.0 );
        centre = dir * ( i + 0.5 ) / ( sc * sk ) + per * dot( p, per );
        size = 0.5 / ( sc * sk );
    }
    else if ( kind == 3 )
    {
        float rs = lv( vi, 5.0, 0.45, 0.95 );
        vec2  c0 = vec2( lv( vi, 6.0, -0.3, 0.3 ), lv( vi, 7.0, -0.3, 0.3 ) );
        float r = length( p - c0 ) * sc * rs;
        float i = floor( r );
        id = vec2( i, 0.0 );
        centre = c0 + normalize( p - c0 + 1e-5 ) * ( i + 0.5 ) / ( sc * rs );
        size = 0.5 / ( sc * rs );
    }
    else if ( kind == 4 )
    {
        float hs = lv( vi, 8.0, 0.6, 1.0 );
        vec2  q = p * sc * hs;
        vec2  r = vec2( 1.0, 1.7320508 );
        vec2  h = r * 0.5;
        vec2  a = mod( q, r ) - h;
        vec2  b = mod( q - h, r ) - h;
        vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
        centre = ( q - gv ) / ( sc * hs );
        id = floor( ( q - gv ) * 2.0 + 0.5 );
        size = 0.5 / ( sc * hs );
    }
    else if ( kind == 5 )
    {
        float ts = lv( vi, 9.0, 0.65, 1.15 );
        vec2  q = p * sc * ts;
        vec2  s = vec2( q.x + q.y * 0.57735, q.y * 1.1547 );
        vec2  f = floor( s );
        vec2  fr = s - f;
        float up = fr.x + fr.y > 1.0 ? 1.0 : 0.0;
        vec2  cs = f + ( up > 0.5 ? vec2( 0.6667 ) : vec2( 0.3333 ) );
        float y = cs.y / 1.1547;
        centre = vec2( cs.x - y * 0.57735, y ) / ( sc * ts );
        id = f + up * 0.5;
        size = 0.55 / ( sc * ts );
    }
    else if ( kind == 6 )
    {
        float n = 8.0 + 2.0 * float( lk( vi, 10.0, 3 ) );
        float ang = atan( p.y, p.x ) / 6.2831853 + 0.5;
        float u = ang * n;
        float k = sc * lv( vi, 11.0, 0.4, 0.7 );
        float sh = floor( lv( vi, 12.0, 0.25, 0.75 ) * n + 0.5 ) / n; // once round the centre whole cells: no cut ones
                                                                      // at a seam
        float v = log( max( length( p ), 1e-4 ) ) * k + sh * u;
        float iu = floor( u );
        float iv = floor( v );
        float a = ( iu + 0.5 ) / n * 6.2831853 - 3.14159265;
        float lr = ( ( iv + 0.5 ) - sh * ( iu + 0.5 ) ) / k;
        float r = exp( lr );
        centre = r * vec2( cos( a ), sin( a ) );
        id = vec2( iu, iv );
        size = 0.5 * r * 6.2831853 / n;
    }
    else
    {
        float h = 1.0 / sc;
        float row = floor( p.y / h );
        float bw = h * lv( vi, 13.0, 1.4, 2.6 );
        float off = lv( vi, 14.0, 0.25, 0.75 ) * ( row - 2.0 * floor( row * 0.5 ) );
        float cx = floor( p.x / bw + off );
        centre = vec2( ( cx + 0.5 - off ) * bw, ( row + 0.5 ) * h );
        id = vec2( cx, row );
        size = 0.5 * h * 1.4;
    }
}

/**  Where a cell reads the photo.
 *
 * @param map     The mapping, 0..7: zoom, turn, mirror, offset, own clock, swirl, magnify, the whole photo. (in)
 * @param vi      The mapping's variant 0..99: the constants of the windows. (in)
 * @param centre  The cell's centre. (in)
 * @param d       The place's offset from the centre. (in)
 * @param size    The cell's half size. (in)
 * @param id      The cell's number. (in)
 * @param t       The clock. (in)
 * @param mixAmt  How different the cells' windows are, 0..1. (in)
 *
 * @return
 *   The place in the photo.
 **/
vec2 partMap( int map, int vi, vec2 centre, vec2 d, float size, vec2 id, float t, float mixAmt )
{
    float h = hash21( id + 3.7 );
    vec2  uvc = centre * 0.8 + 0.5;
    vec2  dd = d * 0.8;
    float par = ( floor( id.x ) + floor( id.y ) - 2.0 * floor( ( floor( id.x ) + floor( id.y ) ) * 0.5 ) ) > 0.5 ? 1.0
                                                                                                                 : -1.0;
    float e = length( d ) / max( size, 1e-4 );
    if ( map == 0 )
        return uvc + dd * mix( 1.0, lv( vi, 1.0, 0.25, 0.65 ) + lv( vi, 2.0, 1.0, 2.4 ) * h, mixAmt );
    if ( map == 1 )
        return uvc
               + rot2( mixAmt * ( ( h - 0.5 ) * lv( vi, 3.0, 1.8, 4.2 ) + lv( vi, 4.0, 0.1, 0.4 ) * t * ( h - 0.5 ) ) )
                     * dd;
    if ( map == 2 )
        return lk( vi, 5.0, 2 ) == 0 ? uvc + vec2( mix( 1.0, par, mixAmt ) * dd.x, dd.y )
                                     : uvc + vec2( dd.x, mix( 1.0, par, mixAmt ) * dd.y );
    if ( map == 3 )
        return uvc + ( hash22( id + 9.1 ) - 0.5 ) * lv( vi, 6.0, 0.4, 1.0 ) * mixAmt + dd;
    if ( map == 4 )
        return uvc + lv( vi, 7.0, 0.1, 0.3 ) * mixAmt * vec2( sin( 0.2 * t + 6.283 * h ), cos( 0.17 * t + 9.0 * h ) )
               + dd;
    if ( map == 5 )
        return uvc + rot2( mixAmt * lv( vi, 8.0, 1.2, 3.6 ) * ( 1.0 - min( e, 1.0 ) ) * ( h > 0.5 ? 1.0 : -1.0 ) ) * dd;
    if ( map == 6 )
    {
        float lo = lv( vi, 9.0, 0.05, 0.85 );
        return uvc + dd * mix( 1.0, lo + ( 1.0 - lo ) * smoothstep( 0.0, 1.0, e ), mixAmt );
    }
    return 0.5 + lv( vi, 10.0, 0.3, 0.6 ) * d / max( size, 1e-4 )
           + ( hash22( id ) - 0.5 ) * lv( vi, 11.0, 0.1, 0.3 ) * mixAmt;
}

/**  One look of the lab: the divided picture.
 *
 * @param k   The classes: x the division, y the mapping, z the seam, w the division's motion. (in)
 * @param kv  The variants of those classes (the constants of each). (in)
 * @param p   The place. (in)
 * @param sc  Cells per unit. (in)
 * @param t   The clock. (in)
 * @param mx  How different the cells' windows are. (in)
 * @param sd  The seams' depth. (in)
 *
 * @return
 *   The colour.
 **/
vec3 partLook( ivec4 k, ivec4 kv, vec2 p, float sc, float t, float mx, float sd )
{
    vec2 q = rot2( lv( kv.w, 1.0, 0.01, 0.05 ) * t ) * p;
    if ( k.w == 1 )
        q += lv( kv.w, 2.0, 0.025, 0.075 ) * t * vec2( 0.8, 0.6 );
    else if ( k.w == 2 )
        sc *= 1.0 + lv( kv.w, 3.0, 0.09, 0.27 ) * sin( lv( kv.w, 4.0, 0.15, 0.45 ) * t );
    else if ( k.w == 3 )
        q.x += lv( kv.w, 5.0, 0.06, 0.18 ) * sin( lv( kv.w, 6.0, 3.0, 7.0 ) * q.y + lv( kv.w, 7.0, 0.2, 0.6 ) * t );
    else if ( k.w == 4 )
        q = rot2( lv( kv.w, 8.0, 0.35, 1.05 ) * exp( lv( kv.w, 9.0, -5.0, -1.0 ) * dot( q, q ) )
                  * sin( lv( kv.w, 10.0, 0.12, 0.38 ) * t ) )
            * q;
    vec2  id, centre;
    float size;
    partCell( k.x, kv.x, q, sc, id, centre, size );
    vec2  d = q - centre;
    vec2  uv = partMap( k.y, kv.y, centre, d, size, id, t, mx );
    vec2  puv = uv;
    float plod = 0.3 + gLabLod;
    vec3  col;
    if ( depthLook > 3.5 )
    { // the subject anchor (plan M2); without it the colour stays bit for bit
        vec4 aq = imgDepthOff( puv, anchorOff( photoFocus.xy, photoSubject.y, photoDepthAmt.x ),
                               anchorOff( photoFocus.zw, photoSubject.w, photoDepthAmt.y ), plod );
        gPhD = aq.w;
        col = aq.rgb;
    }
    else
    {
        gPhD = photoDepthLod( puv, plod ); // the depth where the colour is taken (26.11.2026)
        col = labImg( puv, plod );
    }
    float e = 1.0 - clamp( length( d ) / max( size, 1e-4 ), 0.0, 1.0 );
    if ( k.z == 1 )
        col *= 1.0 - sd * lv( kv.z, 1.0, 0.35, 0.75 ) * ( 1.0 - smoothstep( 0.0, lv( kv.z, 2.0, 0.15, 0.45 ), e ) );
    else if ( k.z == 2 )
    {
        vec2 dn = d / max( size, 1e-4 );
        col *= 1.0
               + sd * lv( kv.z, 3.0, 0.1, 0.9 ) * ( 1.0 - smoothstep( 0.0, lv( kv.z, 4.0, 0.04, 0.32 ), e ) )
                     * clamp( -dn.x - dn.y, -1.0, 1.0 );
    }
    else if ( k.z == 3 )
        col = mix( col, vec3( luma( col ) ) * lv( kv.z, 6.0, 0.9, 1.3 ),
                   sd * lv( kv.z, 5.0, 0.1, 0.9 ) * smoothstep( 0.1, 0.9, e ) )
              * ( 1.0
                  - sd * lv( kv.z, 7.0, 0.05, 0.55 ) * ( 1.0 - smoothstep( 0.0, lv( kv.z, 8.0, 0.01, 0.15 ), e ) ) );
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    labActs( seedP * 83.0, ivec4( 8, 8, 4, 5 ), LabRoomsPlain, p );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float sc = ( 2.4 + 3.6 * clamp( cellsP, 0.0, 1.0 ) ) * ( 1.0 + 0.1 * sw );
    float t = sceneTime * 0.7 + 5.0 * audioPhase;
    float mx = clamp( 0.35 + 0.5 * clamp( mixP, 0.0, 1.0 ) + 0.3 * sw, 0.0, 1.0 );
    float sd = 0.5 + 0.5 * clamp( audioSpread, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    float ws = 0.0;
    float dsum = 0.0; // the looks' photo depth, weighted like their colours
    for ( int i = 0; i < 4; ++i )
    {
        if ( gLabW[i] > 0.002 )
        {
            vec3 lt;
            vec2 q = labStand( i, p, lt );
            col += gLabW[i] * labShown( i, partLook( gLabK[i], gLabV[i], q, sc, t, mx, sd ), lt, p );
            dsum += gLabW[i] * labDepth( gPhD, lt, gLabAm[i] );
            ws += gLabW[i];
        }
    }
    float ph_d = dsum / max( ws, 1e-3 );
    photoDepthOut( ph_d );
    col = max( col / max( ws, 1e-3 ), 0.0 );
    if ( depthLook > 5.5 ) // look 6: the subject anchor and frequency by depth (plan P3, 27.11.2026)
        col = freqDepth( col, ph_d, screenP(), imgLod( screenP() * 0.5 + 0.5, 6.0 ),
                         int( clamp( depthVar, 0.0, 99.0 ) + 0.5 ) );
    finish( voiceRoles( col * gLabShade, screenP() ) );
}
