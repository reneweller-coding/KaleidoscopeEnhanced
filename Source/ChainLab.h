//---------------------------------------------------------------------------
//                              ChainLab
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  A chain laboratory: the walk of its stages with the music, its worlds and acts, its camera, and the worlds to come,
 *  tried out of sight.
 *
 *  Who does what:
 *    - ChainSource  what the lab's shader file says about its classes (one per file);
 *    - ChainWalk    what is on screen and all that moves it on, as plain data;
 *    - ChainLab     moves it: ChainLab.cpp the walk and the camera, ChainActs.cpp the worlds and how one follows the
 *                   other, ChainTrial.cpp the looks at worlds nobody has seen yet;
 *    - ChainPasses  draws the chain, one small pass per transform;
 *    - ChainMemory  what the viewer has seen of the classes, and liked;
 *    - LabScene     all the lab knows of the scene it belongs to.
 *
 *  A new kind of world is one more entry of kWorldName (ChainWalk.h) and one more case of ChainLab::rollWorld(); what
 *  a world has to show before it may come is WorldJudge's business (PictureGuard.h), fed by ChainLab::judgeNext().
 *
 *  All calls belong on the render thread with the GL context current, except where something else is said.
 *
 *  @author René Weller
 */

#pragma once

#include <array>
#include <chrono>
#include <string>
#include <utility>
#include <vector>

#include "ChainPasses.h"
#include "ChainSource.h"
#include "ChainVariants.h"
#include "ChainWalk.h"
#include "IdleTextures.h"
#include "LabScene.h"
#include "OutOfSight.h"
#include "PictureGuard.h"

typedef int GLint; ///< As in GL: the header stays free of glcore.h, whose macros the editor must not see.

/** @class ChainLab
 *
 * The laboratory of one scene.
 *
 * The host makes it when the scene's program turns out to take a walk or a flight (`walkHost`, `camHost`), calls
 * step() in every frame that shows the scene, with the program bound and its uniforms set, and activate() whenever the
 * scene comes on again.
 **/
class ChainLab : private IdleTextures
{
public:
    /** The drawing preset's floor on scene fades (timeSceneFadeMin, seconds; 0 = not a calm preset), set every frame by
     * the pipeline that draws (each preset has its own pipeline, so not where the preset is read).
     *
     * A walking lab in a calm preset changes like the scenes around it: every stage fade at least this long, never
     * hurried past the music's normal speed, and no turn on a drop (02.12.2026: in Ambient and SpaceAmbient the labs,
     * 35-40 % of the screen time, swapped their whole map in 4 s on every section and in 1.5 s on a drop, up to 2.5
     * times faster still -- the "abrupt transitions" the user saw, while every scene fade kept its 8 s).
     **/
    static float M_CalmFadeMin;
    /** Score cues live this frame (set by RenderPipeline, CueReceiver.h): the walk takes the generator's section and
     * drop counters (M_CueSections, M_CueDrops) instead of the analyser's.
     **/
    static bool M_CueLive;
    static int  M_CueSections; ///< The scheduler's section counter while M_CueLive.
    static int  M_CueDrops;    ///< The scheduler's drop counter while M_CueLive.

    /** The next lab to come on rolls its own chain instead of taking the one on screen over (a skip, a scene picked by
     * hand). */
    static void noCarryOver();
    /**  Whether an entry walks every time it runs: its shader takes the host's walk, and it rolls morphP only where the
     * walk is on.
     *
     * @param file    The entry's fragment file. (in)
     * @param passes  Its ChainSource::passesFile(). (in)
     * @param knobs   Its knobs. (in)
     *
     * @return
     *   True for a walking chain lab.
     *
     * Free of GL and cheap for every other scene (the file is read only where the knob fits): the scheduler sorts the
     * labs out with it at load time.
     **/
    static bool alwaysWalks( const std::string &file, const std::string &passes, const LabKnobs &knobs );

    /**  A lab whose first activation is still to come.
     *
     * @param source  Its tables; must outlive this object. (in)
     * @param swaps   Whether the scene's program may be exchanged for a variant of it (ChainVariants). (in)
     **/
    ChainLab( const ChainSource &source, bool swaps );
    /** Frees the textures. */
    ~ChainLab() override;

    /** The scene comes on: the walk starts afresh from the knobs with the next step(), the camera on a fresh flight. */
    void activate();
    /**  One frame: the walk, the camera, the trials, and the chain drawn into its textures.
     *
     * @param scene  The scene. (in)
     **/
    void step( const LabScene &scene );
    /**  What the first frame on screen decides, without GL (the scene plan run, ScheduleSim.h).
     *
     * @param scene  The scene; only its knobs matter. (in)
     **/
    void simulate( const LabScene &scene );
    /**  Whether this activation's chain walks with the music.
     *
     * @return
     *   True while the walk is active.
     **/
    bool walks() const { return m_walk.active; }
    /**  The current world shows nothing: the lab goes on to the next one.
     *
     * @param scene  The scene. (in)
     * @param soon   What is on screen is still to be seen, only the look ahead found it empty: no hurry, and a 3D lab
     *               goes on only to something known to be better. (in)
     *
     * @return
     *   True if it goes on; false where it cannot (no acts and no fold core to dissolve, or on its way already).
     **/
    bool leave( const LabScene &scene, bool soon );
    /** A new song: the looks and tilts of the last one's sections are forgotten. */
    void forgetSections();
    /**  Whether a lab can show its photo whole and hand it on (LabStand): the flat labs that play in acts.  GL-free.
     *
     * @param file    The scene's fragment file. (in)
     * @param passes  The file of its last pass when the chain runs as passes, else empty. (in)
     * @param knobs   The scene's knobs. (in)
     *
     * @return
     *   True if so.
     **/
    static bool canStandWhole( const std::string &file, const std::string &passes, const LabKnobs &knobs );
    /**  Whether the photo stands whole, as a journey through several labs has asked (LabStand::home).
     *
     * @return
     *   True if so.
     **/
    bool whole() const { return m_walk.acts && m_walk.restStays && m_walk.restPhase == 2; }
    /**  How far it has gone back to it on such a journey.
     *
     * @return
     *   0 the lab's worlds .. 1 the photo alone; 0 off a journey, where the whole photo keeps the scene's own roll.
     **/
    float wholeness() const { return m_walk.acts && m_scene.stand.together ? m_walk.whole : 0.f; }
    /**  The current chain in words, one line per stage, for the shader-info overlay (key v).
     *
     * @param knobs  The scene's knobs. (in)
     *
     * @return
     *   Lines separated by '\n'; empty for a scene that lists no classes.
     *
     * Names what each stage shows now: the rolled knob, or, while the lab walks, the shown class and the one it fades
     * to with the fade's progress.  A frozen like (ChainLike*) has constants instead of knobs.
     **/
    std::string info( const LabKnobs &knobs ) const;
    /**  A like or a skip: weights the classes on screen (ChainMemory::bump()).
     *
     * @param mul  Factor for their taste. (in)
     *
     * @return
     *   The changed keys with their new weights, to be stored; empty where the host does not know what is shown.
     **/
    std::vector<std::pair<std::string, float>> bumpTaste( float mul ) const;
    /**  The variants of the scene's program: the host asks them for the program of each frame.
     *
     * @return
     *   They.
     **/
    ChainVariants &variants() { return m_variants; }

private:
    /** Where the scene's program takes what the lab gives it; -1: it has none of that name. */
    struct LocS
    {
        GLint walk[WalkN] = { -1, -1, -1, -1, -1, -1, -1, -1, -1, -1 }; ///< walkA .. walkPiece: shown, target, fade.
        GLint host = -1;                                                ///< walkHost: the lab is walked from here.
        GLint tilt = -1;                                                ///< tiltA, the time tilt's direction.
        GLint pieces = -1; ///< pieceW (the passes take it where the chain is drawn by them).
        GLint camHost = -1;                                             ///< camHost: the camera is flown from here.
        GLint camZ = -1;                                                ///< camZ, the flight position.
        GLint camGaze = -1; ///< camGaze, the gazes and the pan between them.
        GLint resolution = -1;                                          ///< resolution.
        GLint sceneTime = -1;                                           ///< sceneTime.
    };
    /** The worlds tried out of sight (24.12.2026).
     *
     * A lab rolls its next world well ahead, draws it tiny and unseen with the photos on screen, some seconds and a
     * minute ahead, and shows it only if there is something to see (WorldJudge).  The world on screen is looked at a
     * few seconds ahead of itself: when it is about to show nothing the next one comes before it does.
     **/
    struct TrialS
    {
        /** What is being looked at. */
        enum class JobE
        {
            NONE, ///< Nothing.
            NEXT, ///< The next world, at all moments, with both photos.
            BACK, ///< A world that has just come back with its section.
            FORM, ///< A 3D lab's next space, fold core or body.
            SHOWN ///< The world on screen, some seconds ahead.
        };
        static constexpr int   Moments = 6;         ///< Moments a new world is looked at, 0 to 60 seconds ahead.
        static constexpr int   Looks = 2 * Moments; ///< Looks at most: every moment with both photos.
        static constexpr int   AtOnce = 4;          ///< Rolls tried in one frame, where there is no time ahead.
        static constexpr float Ahead = 11.f;        ///< Seconds the world on screen is looked at ahead of itself.
        static constexpr float FadesOut = 0.055f;   ///< Structure under which it is about to show nothing.
        static constexpr float FadesOut3D = 0.07f;  ///< The same in a 3D lab: a cut in a carpet of crumbs still has
                                                    ///< some.
        ChainWorld next;                            ///< The next world.
        ChainWorld best;                            ///< The best roll of the search.
        ChainWorld what;                            ///< The world of the job.
        WorldJudge judge;                           ///< Decides about the rolls.
        JobE       job = JobE::NONE;                ///< What is being looked at.
        bool       have = false;                    ///< next is rolled.
        bool       settled = false;                 ///< next may be shown.
        bool       ok[2] = { true, true };          ///< Which photo shows next.
        bool       bestOk[2] = { true, true };      ///< The same of best.
        bool       back = false;                    ///< A world came back with its section and is to be looked at.
        bool       shows = false; ///< next was found to show something (not only the best of a bad lot).
        int        form = -1;     ///< Structure stage the 3D lab's world changes next, -1: none rolled.
        float      formTo = 0.f;                    ///< Its new value.
        float      formBest = 0.f;                  ///< The best roll of that search.
        WorldJudge formJudge;                       ///< Decides about those rolls.
        bool       formSettled = false;             ///< formTo may be shown.
        bool       formShows = false;               ///< formTo was found to show something.
        float      sinceForm = 0.f;                 ///< Seconds since formTo was looked at.
        float      Eb = 0.5f;                       ///< The music's energy next was rolled for.
        int        drawn = 0;                       ///< Looks drawn in this job.
        int        looks = 0;                       ///< Looks the job has.
        int        waited = 0;                      ///< Frames since the last look: the graphics card is done by then.
        int        low = 0; ///< Looks in a row that found the world on screen about to go empty.
        float      sinceNext = 0.f;                 ///< Seconds since next was looked at.
        float      sinceShown = 0.f;                ///< Seconds since the world on screen was looked at.
        LabPace    pace;                            ///< How fast the music's clocks run.
        double     at = -1.0;                       ///< The engine's clock at the last step, -1: none yet.
        double     worst = 0.0; ///< The longest step since the last log line, ms (KALEIDO_TRIAL_LOG).
        OutOfSight tiny{ Looks };                   ///< The tiny picture the looks are drawn into.
    };

    /**  The scene's name in the log.
     *
     * @return
     *   Its fragment file.
     **/
    const char *name() const { return m_source.file().c_str(); }
    /** Looks the uniforms up when the scene has another program: a new one starts the walk afresh. */
    void findUniforms();
    void freeTextures() override;

    /** @name The walk (ChainLab.cpp)
     *  @{ */
    /**  Re-reads the rolled knobs into the walk state (called lazily after an activation).
     *
     * @param headless  No program and nothing on screen: the scene plan run. (in)
     **/
    void resetWalk( bool headless );
    /**  Sets the stage knobs to the classes the chain lab fading out shows (by class name; see s_lastChain in
     * ChainLab.cpp).
     *
     * @sideeffects
     *   Changes s_noCarrySet.
     **/
    void carryOver();
    /** Moves one stage off a chain or a world that is known to look poor (ChainSource::worldPoorness(),
     * ChainSource::chainPoorness()), if a better class is found in the entry's range. */
    void avoidPoorRoll();
    /** Advances the walk by one frame from the music and uploads the walk uniforms. */
    void stepWalk();
    /**  Tells the labs to come and the viewer's memory which classes are on screen. */
    void rememberShown();
    /**  A new section of the music: other classes, or those the section had the first time.
     *
     * @param f    The frame's music. (in)
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void turnSection( const AudioFeatures &f, float Eb, double now );
    /**  A phrase boundary: a new variant of one transform, or a new transform for the stage held longest.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void turnPhrase( float Eb, double now );
    /**  Advances the fades and uploads every stage: shown, target, progress.
     *
     * @param dt      Seconds since the last frame. (in)
     * @param steady  The music has a steady beat: a finished structure fade holds for the next phrase. (in)
     * @param phrase  An 8-bar boundary passed. (in)
     **/
    void moveFades( float dt, bool steady, bool phrase );
    /**  Advances one fade.  It may have to wait: at 0 % for the program that shows both ends, at 100 % for the one of
     * the world after it.
     *
     * @param s       The fading stage. (in)
     * @param dt      Seconds since the last frame. (in)
     * @param steady  As for moveFades(). (in)
     * @param phrase  As for moveFades(). (in)
     * @param drawn   The bound variant of the lab's program shows this fade's target. (in)
     *
     * @return
     *   True if it waited for a variant of the lab's program.
     **/
    bool moveFade( int s, float dt, bool steady, bool phrase, bool drawn );
    /**  Whether the walk may change a stage: in an act only those its world is made of.
     *
     * @param s  Walk stage. (in)
     *
     * @return
     *   True if so.
     **/
    bool mayWalk( int s ) const;
    /**  How far a stage is due: its hold against its share of the music's pace (the look holds longer than the chain,
     * the 3D structure longer still).
     *
     * @param s  Walk stage. (in)
     *
     * @return
     *   1 and more: its time is up.
     **/
    float dueRatio( int s ) const;
    /**  Starts a stage fading to another value (no-op while it already fades: a fade never changes its destination).
     *
     * @param s       Walk stage index (as kWalkKnob). (in)
     * @param target  Knob value to fade to, clamped to 0..0.999. (in)
     * @param dur     Fade duration in seconds at 120 BPM: with a steady beat as many beats. (in)
     **/
    void startWalk( int s, float target, float dur );
    /**  A target for a stage: on the calm..energetic scale of its classes near the music's energy, inside the range the
     * preset entry allows, weighted by taste and novelty, and none that makes a poor chain or world.
     *
     * @param in   The world the stage belongs to. (in)
     * @param s    Walk stage index (as kWalkKnob). (in)
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The knob value 0..1; in a lab that plays in acts never 'none' for the stages A..D.
     **/
    float pickWalk( const ChainWorld &in, int s, float Eb, double now );
    /**  Target of a walk: the one picked ahead, for a 3D lab's structure the one tried out of sight, else a fresh roll.
     *
     * @param s    Walk stage. (in)
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The knob value to walk to.
     **/
    float pickNext( int s, float Eb, double now );
    /** Moves the camera of a 3D chain by one frame and uploads it. */
    void stepCam();
    /**  Uploads the camera, if the program takes one.
     *
     * @param cam  The camera. (in)
     **/
    void putCam( const ChainCam &cam ) const;
    /**  Uploads a stage: shown, target, progress.
     *
     * @param w  The world. (in)
     * @param s  Its stage. (in)
     **/
    void putStage( const ChainWorld &w, int s ) const;
    /**  Uploads the seeds of the pieces.
     *
     * @param w  The world. (in)
     **/
    void putPieces( const ChainWorld &w ) const;
    /** @} */

    /** @name The worlds and the acts (ChainActs.cpp)
     *  @{ */
    /**  Test hook KALEIDO_ACT_SWEEP=A|B|C|D|P: the acts run through every class of one stage, alone, eight seconds each
     * or as many as follow the letter (P45); Tools/chain_sweep.py looks for jumps and flicker in the export.
     *
     * @param secs  Receives the seconds per class. (out)
     *
     * @return
     *   The walk stage, -1 without the variable.
     **/
    static int actSweep( float *secs = nullptr );
    /**  The kind of the next world: from a shuffled bag, so no kind returns before all the others were shown.  A flat
     * lab with the knob mirrorP takes a kaleidoscope with that probability instead (the preset Kaleidoscopes: always).
     *
     * @return
     *   The kind (kWorldName).
     *
     * @sideeffects
     *   Changes s_worldBag.
     **/
    int nextWorldKind();
    /**  Puts a kind back into the bag: a world of it was rolled at the last visit and never shown.
     *
     * @param kind  The kind. (in)
     *
     * @sideeffects
     *   Changes s_worldBag.
     **/
    static void returnWorldKind( int kind );
    /**  Rolls a world: its classes, its order, its seeds and its photo; what its kind does not touch stays as it is on
     * screen.  The walk stays as it is, only its random stream moves on.
     *
     * @param kind  Kind of world (kWorldName). (in)
     * @param Eb    The music's energy 0..1, raised by a build-up. (in)
     * @param now   The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The world.
     **/
    ChainWorld rollWorld( int kind, float Eb, double now );
    /**  Rolls the tube of a tunnel and the light at its far end.
     *
     * @param w  The world; its tube is the last one's. (in,out)
     **/
    void rollTube( ChainWorld &w );
    /**  Rolls the mirrors of a kaleidoscope and what lies behind them.
     *
     * @param w  The world. (in,out)
     *
     * @sideeffects
     *   Changes s_mirrorBag.
     **/
    void rollGlass( ChainWorld &w );
    /**  Logs the current world and remembers its classes: it is about to be seen.
     *
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void announceWorld( double now );
    /**  The activation's first world; its values become the entry's rolled knobs (a like records them).
     *
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void firstWorld( double now );
    /**  Brings a new world in behind a mask: the current one becomes the old one, the new one starts at mask 0.
     *
     * @param to    The world that comes. (in)
     * @param back  It returns with its section of the music. (in)
     * @param dur   Length of the change in seconds. (in)
     * @param two   Whether the mask stops half way, so that two worlds stand in the picture for a while. (in)
     * @param now   The wall clock, seconds since the epoch. (in)
     **/
    void beginAct( const ChainWorld &to, bool back, float dur, bool two, double now );
    /**  Advances the acts by one frame: when the next world comes (a music section, a drop, a phrase boundary once the
     * world has stood its time), the mask between two worlds, and the glide of the pieces to their next view.
     *
     * @param f        This frame's audio features. (in)
     * @param dt       Seconds since the last frame (0 while the picture is frozen). (in)
     * @param Eb       The music's energy 0..1, raised by a build-up. (in)
     * @param section  A new music section began. (in)
     * @param drop     A drop hit. (in)
     * @param phrase   An 8-bar boundary passed. (in)
     * @param now      The wall clock, seconds since the epoch. (in)
     **/
    void stepActs( const AudioFeatures &f, float dt, float Eb, bool section, bool drop, bool phrase, double now );
    /**  Advances the mask between two worlds by one frame; the old one finishes what it had begun.
     *
     * @param dt       Seconds since the last frame. (in)
     * @param step     The same, paced by the music. (in)
     * @param flown    How far the tunnel lab's flight has got in it. (in)
     * @param section  A new music section began. (in)
     * @param drop     A drop hit. (in)
     * @param phrase   An 8-bar boundary passed. (in)
     **/
    void stepMask( float dt, float step, float flown, bool section, bool drop, bool phrase );
    /**  How far the tunnel lab's flight has got since the last frame (gT in Tools/scenegen/src/ChainLabTunnel.glsl).
     *
     * @param f  The frame's music. (in)
     *
     * @return
     *   Units of the way; 0 for every other lab.
     **/
    float flownInTunnel( const AudioFeatures &f );
    /**  Advances a rest between two worlds by one frame: the world joins into the whole photo, the photo stands for a
     * few seconds, and a new world breaks it up again.  The worlds change while both are the same whole photo.
     *
     * @param step     The frame's time, paced by the music, seconds. (in)
     * @param Eb       The music's energy 0..1, raised by a build-up. (in)
     * @param section  Whether a new section of the music began. (in)
     * @param drop     Whether a drop fell. (in)
     * @param phrase   Whether a phrase began. (in)
     * @param now      The wall clock, seconds since the epoch. (in)
     **/
    void stepRest( float step, float Eb, bool section, bool drop, bool phrase, double now );
    /** On a journey through several labs: the world begins to join into the whole photo as soon as it can. */
    void goHome();
    /**  A new surface for the bodies of a 3D lab: one of the kinds of world of the flat labs (one map, a flow, a mirror
     * chain, the photo cut into pieces ...), with only the stages that kind is made of.  The walk gets there stage by
     * stage (stepSkin()).
     *
     * @param back    The surface to bring back (a returning section), or null for a new one. (in)
     * @param Eb      The music's energy 0..1, raised by a build-up. (in)
     * @param now     The wall clock, seconds since the epoch. (in)
     * @param atOnce  Show it at once (the activation's first). (in)
     **/
    void nextSkin( const std::array<float, WalkN> *back, float Eb, double now, bool atOnce );
    /**  One frame of a 3D lab's surface: starts the next walk to the new surface, moves the pieces on.
     *
     * @param dt      Seconds since the last frame. (in)
     * @param Eb      The music's energy 0..1, raised by a build-up. (in)
     * @param phrase  An 8-bar boundary passed. (in)
     * @param now     The wall clock, seconds since the epoch. (in)
     **/
    void stepSkin( float dt, float Eb, bool phrase, double now );
    /**  The pieces glide on to their next view: at a phrase boundary, or when they have stood long enough.
     *
     * @param step    Seconds of music time since the last frame. (in)
     * @param phrase  An 8-bar boundary passed. (in)
     **/
    void glidePieces( float step, bool phrase );
    /** @} */

    /** @name Worlds tried out of sight (ChainTrial.cpp)
     *  @{ */
    /**  Whether this lab tries its worlds out of sight: it plays in acts, and no test hook asks for fixed worlds.
     *
     * Of the two 3D labs only the slice lab does: the flight through the worlds was never empty in 45 minutes measured,
     * and there a trial only rolled good worlds again.
     *
     * @return
     *   False also with KALEIDO_NO_CHAIN_FILTER or KALEIDO_NO_TRIAL set.
     **/
    bool triesWorlds() const;
    /** A new activation: nothing is rolled, nothing is looked at. */
    void resetTrial();
    /** One frame of the trials: at most one look drawn, and the finished looks judged. */
    void stepTrial();
    /**  What the trial looks at next, when it has nothing to look at.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   False: nothing in this frame.
     **/
    bool nextJob( float Eb, double now );
    /**  Draws a world tiny and out of sight, as it will look in a while, and asks for it to be read back.
     *
     * @param c      The world. (in)
     * @param ahead  Seconds from now. (in)
     * @param photo  0 the first photo, 1 the second. (in)
     * @param slot   Which look of the job it is. (in)
     **/
    void drawLook( const ChainWorld &c, float ahead, float photo, int slot );
    /**  Draws the job's next look; true when all are drawn.
     *
     * @return
     *   Whether there was nothing left to draw.
     **/
    bool drawNextLook();
    /**  Judges the next world by the looks at it, and rolls another one if need be.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     **/
    void judgeNext( float Eb, double now );
    /** Ends the search: the best world seen is the next one, with the photo that shows it. */
    void takeBest();
    /**  The world to show next: the one tried out of sight, or one rolled and tried now if there is none.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The world; m_trial.ok says which photo shows it.
     **/
    ChainWorld takeWorld( float Eb, double now );
    /**  A 3D lab's world once everything under way has arrived: its structure, and the surface it is walking to.
     *
     * @return
     *   The world, no stage fading.
     **/
    ChainWorld comingWorld() const;
    /**  Whether the geometry program of a 3D lab's world is there; asks the helper for it if not.
     *
     * @param c  The world. (in)
     *
     * @return
     *   True when it can be drawn.
     **/
    bool formBuilt( const ChainWorld &c ) const { return ChainPasses::geometry( m_source, c ) != 0; }
    /**  The structure stage a 3D lab changes next: the one that has stood longest.
     *
     * @return
     *   5 .. 7, or -1 while one of them changes (or the shader has none).
     **/
    int nextForm() const;
    /**  Whether the trial still looks for a structure stage's next value: a change that is due waits for it.
     *
     * @param s  Structure stage 5 .. 7. (in)
     *
     * @return
     *   False once a value is found, and where nothing is tried.
     **/
    bool formPending( int s ) const;
    /**  Prepares the look at a 3D lab's next structure; rolls one if there is none.
     *
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   True if the job is set.
     **/
    bool beginForm( float Eb, double now );
    /**  Judges a 3D lab's next structure by the looks at it, and rolls another one if need be.
     *
     * @param least  The least structure of the looks. (in)
     * @param Eb     The music's energy 0..1, raised by a build-up. (in)
     * @param now    The wall clock, seconds since the epoch. (in)
     **/
    void judgeForm( float least, float Eb, double now );
    /**  Target of a walk: for a 3D lab's structure the one tried out of sight, else a fresh roll (pickWalk()).
     *
     * @param s    Walk stage. (in)
     * @param Eb   The music's energy 0..1, raised by a build-up. (in)
     * @param now  The wall clock, seconds since the epoch. (in)
     *
     * @return
     *   The knob value to walk to.
     **/
    float takeWalk( int s, float Eb, double now );
    /**  The current world is about to show nothing, or does already: the lab goes on to the next one (leave()).
     *
     * @param soon  Only the look ahead found it empty. (in)
     *
     * @return
     *   True if it goes on.
     **/
    bool leaveWorld( bool soon );
    /**  The music's energy as the walk's targets take it: raised by a build-up.
     *
     * @return
     *   0..1.
     **/
    float energyAhead() const { return std::min( m_walk.energy + 0.3f * m_scene.audio->buildUp, 1.f ); }
    /** @} */

    const ChainSource &m_source; ///< What the lab's file says.
    ChainVariants      m_variants;                                                         ///< variants()
    LabScene           m_scene;                                                            ///< The scene in this frame.
    LocS               m_loc;            ///< Where its program takes what the lab gives it.
    GLuint             m_prog = 0;       ///< The program m_loc belongs to.
    ChainWalk          m_walk;           ///< What is on screen, and what moves it on.
    ChainCam           m_cam;            ///< The flight of a 3D chain.
    TrialS             m_trial;          ///< The worlds tried out of sight.
    ChainPasses        m_passes;         ///< Draws the chain for the screen.
    ChainPasses        m_tinyPasses;     ///< ... and for the looks out of sight.
    float              m_morph = 0.f;    ///< morphP of this activation (the shader walks on its own at 0.15..0.5).
    float              m_lo[WalkN] = {}; ///< Lower end of the range the entry allows each stage.
    float              m_hi[WalkN] = { 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f, 1.f }; ///< Upper end of that range.
    bool               m_carried[WalkN] = {}; ///< Stage knob taken over from the lab fading out at this activation.
    int m_seenPos[WalkN] = { -1, -1, -1, -1, -1, -1, -1, -1, -1, -1 }; ///< Class each stage showed when it was last
                                                                       ///< stamped (rememberShown()), -1: not yet.
    std::chrono::steady_clock::time_point m_seenAt;                    ///< When the classes were last all stamped.
    bool                                  m_seenValid = false;         ///< m_seenAt is valid (reset per activation).
};
