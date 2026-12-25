//---------------------------------------------------------------------------
//                              ScoreCues
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Score cues without the socket: the decoder for the generators' OSC messages, the cue file (`-k`) and ScoreCues,
 *  the accumulator the render loop reads.
 *
 *  The messages, the generators' dialects and the cue file's format are described in CueReceiver.h,
 *  which adds the UDP socket and the bridge to the scheduler. This part needs neither the network
 *  nor the scheduler, so the PresetEditor, which compiles AudioAnalyzer.cpp (it feeds ScoreCueFile
 *  the WAV's clock), links it on its own.
 *
 *  The notes and the layers of the sound (docs/score-notes.md) come the same two ways and end up in ScoreNotes.h:
 *  they are for the picture, the scheduler never hears of them.
 *
 *  @author René Weller
 */

#ifndef SCORECUES_H
#define SCORECUES_H

#include "ScoreNotes.h"

#include <QtCore/QString>

#include <atomic>
#include <functional>
#include <cstddef>
#include <utility>
#include <vector>

/** The section categories `/phos/section` can name, in the generator's own order. */
enum class CueSectionE : int
{
    INTRO = 0, ///< the opening atmosphere
    GROOVE,    ///< the first core
    BUILD,     ///< a buildup towards a drop
    DROP,      ///< a core
    BREAK,     ///< a breakdown
    OUTRO,     ///< the closing bars
    PDB,       ///< pre-drop break: the last bar of a buildup
    CUT,       ///< the first beats of a breakdown, everything but the reverb tail gone
    COUNT
};
/** Display names, indexed by CueSectionE; also what arrives on the wire. */
extern const char *const CueSectionNames[static_cast<int>( CueSectionE::COUNT )];

/** One decoded OSC message. */
struct ScoreCue
{
    /** Which of the messages this is. */
    enum class KindE : int
    {
        BEAT = 0,
        BAR,
        SECTION,
        KEY,
        DROP,
        UNKNOWN,
        NOTE,
        LAYER
    };

    KindE kind = KindE::UNKNOWN; ///< what arrived
    int   index = 0;             ///< beat or bar number; a note's id (-1: every note of the sender), a layer's number
    int   section = -1;          ///< CueSectionE, or -1 when the name is not one we know
    float energy = 0.f;          ///< 0..1 on the generator's energy arc, for Kind::Section
    int   keyPc = -1;            ///< pitch class 0..11 of the key, or -1
    char  text[40] = {};         ///< the string argument as it arrived ("Drop", "F# Phrygian", "drone")
    bool  drop = false;          ///< a section that lands as a drop as well (a dialect's Return, Drop or PEAK)
    int   sender = 0;            ///< whose note or layer, as ScoreNotes counts them: the prefix, more from a file
    float pitch = 0.f;           ///< a note's pitch, a MIDI number with fractions
    float level = 0.f;           ///< a note's velocity (0 ends it) or a layer's level, 0..1
    float bright = 0.f;          ///< a layer's brightness, 0..1
};

/**  Decodes one OSC 1.0 datagram into a ScoreCue.
 *
 * @param data  Datagram bytes. (in)
 * @param size  Their number. (in)
 * @param out   Receives the decoded cue. (out)
 *
 * @return
 *   true when @p out is one of the messages.
 *
 * Strict on purpose: a message whose padding, type tag string or length is not what the
 * specification says is rejected rather than half-read, and so is a note or a layer with a number
 * out of its range. Anything arriving on this port that is not one of the addresses is not an error
 * either -- it is simply not ours.
 **/
bool decodeScoreCue( const char *data, int size, ScoreCue &out );

/**  Reads one line of a cue file (see the file comment): the seconds, the address, the arguments.
 *
 * @param line     The line, without its line break (a trailing carriage return is allowed). (in)
 * @param seconds  Receives the time of the cue, in seconds from the start of the WAV. (out)
 * @param out      Receives the cue. (out)
 *
 * @return
 *   1 for a cue, 0 for a blank line or a comment (`#`), -1 for a line that is neither.
 *
 * The five `/phos` messages, notes and layers, with the same arguments as on the wire, and as strict: a line
 * whose address is not one of them, or whose arguments do not fit it, is refused.
 **/
int parseScoreCueLine( const char *line, double &seconds, ScoreCue &out );

/** @class ScoreCues
 *
 * What the generator has said, as the render loop needs it: counters, not messages.
 *
 * One per process (the scheduler that reads it is per configuration, but the socket is not), the
 * same shape RenderPipeline::setLightShow() and M_Pinned already use for global state.
 **/
class ScoreCues
{
public:
    /** One frame's worth of cue state, taken off the accumulator. */
    struct Frame
    {
        bool  live = false;     ///< a cue arrived recently enough to steer the scheduler
        bool  downbeat = false; ///< a `/phos/bar` landed since the previous frame
        bool  section = false;  ///< a `/phos/section` landed
        bool  drop = false;     ///< a `/phos/drop` landed
        float energy = 0.f;     ///< the energy of the section that is playing
        int   sectionType = -1; ///< CueSectionE of that section, or -1
        int   keyPc = -1;       ///< pitch class of the key, or -1
        int   bar = -1;         ///< the last bar number that arrived
    };

    /** How long after the last datagram the cues are still taken as live. */
    static const float LiveSecs;

    /**  The one instance.
     *
     * @return
     *   The instance, created on first use.
     **/
    static ScoreCues &instance();

    /**  Takes one decoded message (main thread).
     *
     * @param c  The cue. (in)
     *
     * With a delay (setDelay()) the message waits that long before drain() hands it on; a beat still reaches the
     * beat listener at once.
     **/
    void apply( const ScoreCue &c );
    /**  The feature delay (FeatureDelay.h, the latency setting below zero): cues arrive with the audio's timing,
     * before the ear hears it, and wait as long as the analysis does (main thread).
     *
     * @param secs  Seconds; 0 = take every cue at once, as always. (in)
     **/
    void setDelay( float secs );
    /**  Who hears every beat cue the moment it arrives (main thread): the analysis' external clock.
     *
     * @param f  Called with the arrival time (QElapsedTimer reference ms); empty to stop. (in)
     **/
    void setBeatListener( std::function<void( qint64 )> f ) { m_onBeat = std::move( f ); }

    /**  Reads and clears one frame's worth of events, and ages the live flag.
     *
     * @param dtSec  Wall-clock seconds since the previous call. (in)
     *
     * @return
     *   What the scheduler should be told this frame.
     **/
    Frame drain( float dtSec );

    /**  Datagrams accepted since the program started (for the remote's status page).
     *
     * @return
     *   The number of accepted datagrams.
     **/
    int accepted() const { return m_accepted; }
    /**  Datagrams that arrived on the port but were not one of the five messages.
     *
     * @return
     *   The number of rejected datagrams.
     **/
    int rejected() const { return m_rejected; }
    /** Counts a datagram that did not decode; it changes no state and is not an error. */
    void noteRejected() { ++m_rejected; }
    /**  The notes that sound and the layers of the sound; drain() moves them on (main thread).
     *
     * @return
     *   The state the note and layer messages have left.
     **/
    ScoreNotes &notes() { return m_notes; }
    /** Forgets everything (used by the self test, so one check cannot leak into the next). */
    void reset();

private:
    ScoreCues() {}
    /**  A message takes effect (apply(), or drain() once its delay is over).
     *
     * @param c  The cue. (in)
     **/
    void take( const ScoreCue &c );

    float                                    m_delay = 0.f; ///< setDelay()
    std::vector<std::pair<qint64, ScoreCue>> m_pending;     ///< cues held back by the delay, with their arrival (ms)
    ScoreNotes                               m_notes;       ///< notes()

    float                         m_silence = 1.0e6f; ///< seconds since the last accepted datagram
    std::function<void( qint64 )> m_onBeat;           ///< setBeatListener()
    bool                          m_bar = false;      ///< a bar arrived since the last drain()
    bool                          m_section = false;  ///< @copydoc m_bar
    bool                          m_drop = false;     ///< @copydoc m_bar
    float                         m_energy = 0.f;     ///< the last section's energy
    int                           m_sectionType = -1; ///< the last section's type
    int                           m_keyPc = -1;       ///< the last key
    int                           m_barIndex = -1;    ///< the last bar number
    int                           m_accepted = 0;     ///< @copydoc accepted
    int                           m_rejected = 0;     ///< @copydoc rejected
private:
    /**  Move assignment: reset() assigns a fresh instance.
     *
     * @return
     *   This object, as assigned member by member.
     **/
    ScoreCues &operator=( ScoreCues && ) = default;

private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    ScoreCues( const ScoreCues & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    ScoreCues &operator=( const ScoreCues & ) = delete;
};

/** @class ScoreCueFile
 *
 * A cue file (`-k`): the generator's cues, handed to ScoreCues as the offline WAV reaches them.
 *
 * The clock is the WAV's own position (AudioAnalyzer::analyzeWavOffline() sets it after every block
 * on its thread; hence the atomic), so the cues land on the music the analyser is hearing, whatever
 * the frame rate. feed() runs on the main thread before the scheduler drains the cues; a cue whose
 * time has passed goes in once, in file order. Without a file nothing here does anything.
 **/
class ScoreCueFile
{
public:
    /**  The one instance.
     *
     * @return
     *   The instance, created on first use.
     **/
    static ScoreCueFile &instance();

    /**  Reads a cue file and replaces whatever was loaded.
     *
     * @param path  The file; `track.notes.tsv` beside a `track.cues.tsv` is read with it. (in)
     *
     * @return
     *   The number of cues read, or -1 when a file cannot be opened or has a line that is not a cue (it names the
     *   line on stderr).
     *
     * The notes have a file of their own because a Kaleidoscope from before them (up to 1.23.0) refuses a cue file
     * with an address it does not know: beside it they do no harm (docs/score-notes.md).
     **/
    int load( const QString &path );

    /**  Whether a file with at least one cue is loaded.
     *
     * @return
     *   True if at least one cue is loaded.
     **/
    bool active() const { return !m_cues.empty(); }

    /**  The WAV's position, in seconds (any thread).
     *
     * @param seconds  Played so far. (in)
     **/
    void setClock( double seconds ) { m_clock.store( seconds, std::memory_order_relaxed ); }

    /**  Hands every cue up to the clock to ScoreCues (main thread), which holds them back by the feature delay as it
     * does those from the socket.
     *
     * @return
     *   How many went in this time.
     **/
    int feed();

    /** Forgets the file and the clock (used by the self test). */
    void reset();

    /** Starts the file over: every cue goes in again as the clock reaches it (the scene plan run loops its WAV). */
    void rewind();

private:
    ScoreCueFile() {}

    /**  Adds a file's cues to those that are there.
     *
     * @param path  The file. (in)
     *
     * @return
     *   False when it cannot be opened or a line is not a cue.
     **/
    bool read( const QString &path );

    /** One line of the file. */
    struct Timed
    {
        double   seconds = 0.0; ///< when, from the start of the WAV
        ScoreCue cue;           ///< what
    };
    std::vector<Timed>  m_cues;          ///< the file's cues, sorted by time (stable: file order within a time)
    size_t              m_next = 0;      ///< the first cue not yet handed over
    std::atomic<double> m_clock{ -1.0 }; ///< the WAV's position; below zero until it plays
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    ScoreCueFile( const ScoreCueFile & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    ScoreCueFile &operator=( const ScoreCueFile & ) = delete;
};

#endif // SCORECUES_H
