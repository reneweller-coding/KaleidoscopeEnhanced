//---------------------------------------------------------------------------
//                              ChainWalk
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  What a chain laboratory shows, as plain data: the stages, a world, the walk from one world to the next, the camera.
 *
 *  A chain lab bends the photo by a chain of transforms, the stages A to D in one of 24 orders, and gives it a look.
 *  The flat lab may take the photo apart into pieces first; the 3D labs lay the chain on the bodies of a world that is
 *  made of a space, a fold core and a body.  Every stage has a rolled knob of the preset entry, 0..1, that picks one of
 *  its classes and, within the class, a variant of it.
 *
 *  ChainSource knows the classes, ChainLab moves the values with the music, ChainPasses draws them.
 *
 *  @author René Weller
 */

#pragma once

#include <array>
#include <chrono>
#include <map>
#include <random>
#include <utility>
#include <vector>

// Stages 5..7 (the 3D structure: space, fold core, body) exist in the 3D labs only.  Stage 9 is the photo taken apart
// into pieces (23.12.2026); it changes with the world, never by a fade.
inline constexpr int WalkN = 10; ///< Walk stages: A..D, the look (4), space, core, body, the stage order, the pieces.
inline constexpr int LookStage = 4;  ///< Walk stage of the look.
inline constexpr int OrderStage = 8; ///< Walk stage of the stage order.
inline constexpr int PieceStage = 9; ///< Walk stage of the pieces.
/** The rolled knob of each walk stage. */
inline constexpr const char *kWalkKnob[WalkN] = { "chainAP", "chainBP", "chainCP", "chainDP", "styleP",
                                                  "spaceP", "coreP", "bodyP", "orderP", "pieceP" };
/** Short stage names for the log. */
inline constexpr const char *kWalkName[WalkN] = { "A", "B", "C", "D", "look",
                                                  "space", "core", "body", "order", "pieces" };

inline constexpr int WorldKinds = 10; ///< Kinds of world the labs' acts choose from (ChainLab::rollWorld()).
inline constexpr int TunnelKind = 7;  ///< The tunnel among them: the flat lab's alone, the others are spaces already.
inline constexpr int KaleidoKind = 9; ///< The real kaleidoscope: mirrors last on the screen (Kaleido.frag), the flat
                                      ///< lab's alone.
/** The kinds of world, as the overlay and the log name them. */
inline constexpr const char *kWorldName[WorldKinds] = { "Spiegelkette", "Abbildung", "Fluss", "Schnitt", "Raum",
                                                        "Nest", "Mosaik", "Tunnel", "Motiv", "Kaleidoskop" };

/**  Whether a kind of world comes in the flat lab alone.  These are also the ones with a build of their own, a tube or
 * mirrors, which never join into the whole photo: another world comes over them behind a mask.
 *
 * @param kind  The kind (kWorldName). (in)
 *
 * @return
 *   True for the tunnel and the kaleidoscope.
 **/
inline bool isFlatOnly( int kind )
{
    return kind == TunnelKind || kind == KaleidoKind;
}

/**  Whether a walk stage is a structure stage of the 3D labs.
 *
 * @param s  Walk stage. (in)
 *
 * @return
 *   True for the space, the fold core and the body.
 **/
inline bool isStructure( int s )
{
    return s >= 5 && s <= 7;
}

/**  Class position of a knob value, exactly as the shader's pickStage().
 *
 * @param x  Knob value 0..1. (in)
 * @param n  Number of classes of the stage. (in)
 *
 * @return
 *   Position 0..n-1.
 **/
inline int classPos( float x, int n )
{
    int k = static_cast<int>( ( x < 0.f ? 0.f : ( x > 1.f ? 1.f : x ) ) * n );
    return k > n - 1 ? n - 1 : k;
}

/** One world: the classes its stages show, the seeds of its pieces and the photo it is made of. */
struct ChainWorld
{
    int   kind = 0;                   ///< Kind of world (kWorldName).
    float x0[WalkN] = {};             ///< Knob value shown per stage.
    float x1[WalkN] = {};             ///< Fade target per stage.
    float f[WalkN] = {};              ///< Fade progress 0..1 per stage.
    float fadeDur[WalkN] = {};        ///< Fade length per stage, seconds.
    bool  fading[WalkN] = {};         ///< Stage is fading to x1.
    float pieceW[4] = { 0, 0, 1, 0 }; ///< Uniform pieceW: the cut's seed, the view shown, the next one, how far.
    float photoB = 0.f;               ///< 1: it shows what stands in the second photo's place (texPhotoB0/1): the
                                      ///< picture of a mirror world (LiveChamber), for a world that bends nothing.
    float tube[4] = { 0, 0, 0, 0 };   ///< The tunnel's tube: sides (0 round), roundness of the corners, turn per unit
                                      ///< of the way, depth of the ribs.
    float farLight = 1.f;             ///< The tunnel lab's light at the far end.
    float hall[2] = { 0.f, 0.f };     ///< A tunnel among the flat worlds: how far it widens into halls, where the first
                                      ///< one lies.
    float tubeSeed = 0.f;             ///< ... and the seed of its way.
    float glass[8] = {};              ///< The kaleidoscope: which mirrors, the seed of all ways, how small the things
                                      ///< are, the light a mirror takes (glassW), four knobs (glassK).
    float chamber = 0.f; ///< ... its chamber: 0 the photo, 1 cut into panes, 2 with the other photo in one.
    float whole = 0.f;                ///< How far the world has joined into the whole photo, 0..1.
    float mirror = 0.f; ///< How far its photo is mirrored at the edge instead of going on there, 0..1: all
                        ///< of it while whole is not 0, so the way to the whole photo leaps nowhere.

    /**  The value a stage will show once its fade is over.
     *
     * @param s  The stage. (in)
     *
     * @return
     *   The fade's target, or what is shown while the stage stands.
     **/
    float goal( int s ) const { return fading[s] ? x1[s] : x0[s]; }
    /**  The value a stage shows to the eye.
     *
     * @param s  The stage. (in)
     *
     * @return
     *   The fade's target from its middle on.
     **/
    float seen( int s ) const { return fading[s] && f[s] > 0.5f ? x1[s] : x0[s]; }
    /**  The world once a fade is over.
     *
     * @param s  The fading stage. (in)
     *
     * @return
     *   This world with the stage at its target.
     **/
    ChainWorld after( int s ) const
    {
        ChainWorld w = *this;
        w.x0[s] = x1[s];
        w.fading[s] = false;
        return w;
    }
    /**  Whether a stage is on its way to another value.
     *
     * @return
     *   True while any fade runs.
     **/
    bool fades() const
    {
        for ( bool b : fading )
            if ( b )
                return true;
        return false;
    }
};

/** The walk of a chain lab: the world on screen, and all that moves it on.
 *
 * The shader alone cannot let the music choose where a stage walks: it has no memory, so a target taken from the
 * current audio could change mid-fade.  Here each stage keeps the knob value it shows, its target and the fade
 * progress; the music decides when a stage walks (a new section, a drop, a harmonic change, or its hold time running
 * out -- shorter the more energy) and where to (the classes are ordered calm..energetic in the shader, the smoothed
 * arousal picks the region).  A returning section (chorus #2) walks back to the chain it had the first time.
 **/
struct ChainWalk : ChainWorld
{
    bool  active = false; ///< Walk mode rolled (morphP) and the shader takes host walks.
    bool  pending = true; ///< Reset due (activation); done lazily once the program exists.
    float hold[WalkN] = {};                                      ///< Seconds since the stage last changed.
    int   lastSection = -1; ///< Last seen AudioFeatures::sectionCount (-1 = not yet).
    int   lastDrop = -1;                                         ///< Last seen AudioFeatures::dropCount.
    bool  cueLive = false; ///< ChainLab::M_CueLive at the previous step (a switch re-adopts the counters).
    float energy = 0.5f;                                         ///< Slowly smoothed arousal (8 s).
    float energyFast = 0.5f; ///< Arousal smoothed over ~1 s: drives the walk's speed.
    float fluxS = 0.f;       ///< Spectral flux smoothed over ~0.5 s: bursts hurry a fade.
    float rate = 1.f;        ///< Current music speed of the walk (fades and holds), 0.25 .. 2.5.
    float harmCool = 0.f;                                        ///< Cooldown for harmonic-change walks, seconds.
    float rest = 0.f;        ///< Seconds the chain still stands after its last fade (24 (1 - energy)^2: long in calm
                             ///< music); hold, harmonic and phrase walks wait for it, sections and drops do not.
    float lastPhrase = -1.f; ///< AudioFeatures::phrasePos of the previous frame (-1 = not yet): its wrap is an 8-bar
                             ///< boundary.
    int   phraseN = 0;       ///< Phrase boundaries seen: odd ones bring a new variant, even ones a new transform.
    float next[WalkN] = {};  ///< 3D labs: a structure stage's next target, picked ahead (its geometry is forged
                             ///< meanwhile).
    bool                                    hasNext[WalkN] = {}; ///< next[s] is valid.
    float endHold = 0.f;  ///< 3D labs: seconds a finished structure fade has held for the next phrase boundary.
    float geomWait = 0.f; ///< 3D labs: seconds a structure fade has waited for its geometry program.
    float tiltA = 0.f;    ///< Direction of the time tilt (radians, eased toward tiltTarget; uniform tiltA).
    float                                   tiltTarget = 0.f;    ///< The current section's tilt direction.
    std::map<int, float> sectionTilt; ///< Tilt direction per section id: a returning section returns to it.
    std::map<int, std::array<float, WalkN>> sectionLook; ///< Look per section id: a returning section returns to it.
    std::chrono::steady_clock::time_point   last;                ///< The engine's clock at the previous step.
    bool                                    hasLast = false;     ///< last is valid.
    std::minstd_rand rng; ///< Own random stream (keeps the scene's rand() stream untouched per frame).

    /** @name The acts (23.12.2026)
     *  A lab with the piece stage plays in acts: worlds of different kinds follow each other, at times two of them
     *  stand in one picture (ChainLab::stepActs()).
     *  @{ */
    bool                               acts = false;              ///< This activation plays in acts.
    bool                               skins = false;             ///< A 3D lab: its surface plays in acts (nextSkin()).
    std::vector<std::pair<int, float>> todo;                      ///< 3D labs: the walks still to come, one by one.
    std::array<float, WalkN>           skin = {};                 ///< 3D labs: where these walks lead.
    float                              skinW[4] = { 0, 0, 1, 0 }; ///< 3D labs: pieceW of the pieces to come.
    float                              skinAge = 0.f;             ///< 3D labs: seconds of music time since nextSkin().
    int                                actN = 0;                  ///< Acts begun so far (the passes see a new one).
    int                                pictures = 0;              ///< ChainLab::pictureTurn().
    ChainWorld                         old;                       ///< The world going out while phase is not 0.
    float                              glideWait = 12.f; ///< Seconds until the pieces glide on to their next view.
    float                              age = 0.f;        ///< Seconds of music time the current world has been on.
    bool  empty = false; ///< The current world shows nothing: the next one comes now (ChainLab::leave()).
    bool  hurry = false; ///< ... and comes quickly: the picture is empty already.
    int   phase = 0;     ///< 0 one world, 1 the mask opens, 2 two worlds stand, 3 it opens fully.
    float mask = 1.f;    ///< How far the current world covers the old one, 0..1.
    float                              maskFrom = 0.f;            ///< Mask at the start of its move (phase 1 and 3).
    float maskTo = 1.f; ///< Mask at the end of its move: 1, or about a half for two worlds.
    float maskU = 0.f;  ///< Progress of the move 0..1; in phase 2 the seconds the two have stood.
    float                              maskDur = 7.f;             ///< Length of the move, seconds.
    float                              stand = 30.f;              ///< Seconds two worlds stand side by side.
    int                                maskKind = 0; ///< Kind of the mask (acField() in Tools/scenegen/act_lib.glsl).
    float                              maskSeed = 0.f;            ///< Seed of the mask.
    float                              maskEdge = 0.2f;           ///< Width of its edge.
    int restPhase = 0; ///< The photo whole on a journey through several labs: 0 no, 1 the world joins, 2 whole, 3 it
                       ///< breaks up.
    float restU = 0.f; ///< Progress of phase 1 and 3, 0..1; in phase 2 the seconds it has stood.
    float restDur = 5.f;                                          ///< Length of phase 1 and 3, seconds.
    bool  restStays = false; ///< A journey through several labs asked for the whole photo: it stands until the lab may
                             ///< go on (LabStand::home), and no new world comes after it.
    float                     ahead = 0.f;    ///< Tunnel lab: how far ahead of the camera the coming section begins.
    float                     approach = 1.f; ///< Tunnel lab: units a second it comes nearer at least.
    double                    way = 0.0;      ///< Tunnel lab: how far the flight had got at the last step.
    std::map<int, ChainWorld> sectionWorld;   ///< World per section id: a returning section brings its world back.
    /** @} */

    /**  The world on screen.
     *
     * @return
     *   The walk as the world it shows.
     **/
    const ChainWorld &shown() const { return *this; }
    /**  Makes a world the current one, standing still: every stage where it was going, no fade.
     *
     * @param c  The world. (in)
     **/
    void show( const ChainWorld &c )
    {
        std::uniform_real_distribution<float> uni( 0.f, 1.f );
        kind = c.kind;
        for ( int s = 0; s < WalkN; ++s )
        {
            x0[s] = x1[s] = c.goal( s );
            f[s] = 0.f;
            fading[s] = false;
            hold[s] = 20.f * uni( rng );
        }
        for ( int i = 0; i < 4; ++i )
        {
            pieceW[i] = c.pieceW[i];
            tube[i] = c.tube[i];
        }
        photoB = c.photoB;
        farLight = c.farLight;
        hall[0] = c.hall[0];
        hall[1] = c.hall[1];
        tubeSeed = c.tubeSeed;
        std::copy( c.glass, c.glass + 8, glass );
        chamber = c.chamber;
        glideWait = 9.f + 8.f * uni( rng );
    }
};

/** The camera of the 3D chains (uniform camHost): the flight position and the gaze.
 *
 * The flight is integrated here -- time plus the music's advance, times a speed per gaze -- so a gaze can slow the
 * flight (floating) without the camera jumping, which a closed-form position in the shader cannot.  The gaze holds 2-5
 * minutes, then pans 40-60 s to another one; wall-clock time only, the camera never follows the audio.
 **/
struct ChainCam
{
    bool                                  pending = true;  ///< Reset due (activation).
    float                                 z = 0.f;         ///< Flight position along the path.
    int                                   g0 = 0;          ///< Gaze shown (see gazeAngles in the shader).
    int                                   g1 = 0;          ///< Gaze panned to.
    float                                 f = 0.f;         ///< Pan progress 0..1 (0 = holding g0).
    float                                 panDur = 50.f;   ///< Pan length, seconds.
    float                                 hold = 0.f;      ///< Seconds on g0 so far.
    float                                 holdDur = 200.f; ///< How long g0 stays before the next pan.
    float                                 lastAdv = 0.f;   ///< audioAdvance of the previous frame.
    bool                                  hasLast = false; ///< last/lastAdv valid.
    std::chrono::steady_clock::time_point last;            ///< The engine's clock at the previous step.
    std::minstd_rand                      rng;             ///< Own random stream.

    static constexpr int Gazes = 7; ///< Number of gazes (the shader's gazeAngles()).

    /**  Moves the flight on by a stretch of time.
     *
     * @param dt     Seconds. (in)
     * @param dAdv   How far the music's advance went in it. (in)
     * @param speed  The knob speedP, 0..1. (in)
     **/
    void fly( float dt, float dAdv, float speed );
};
