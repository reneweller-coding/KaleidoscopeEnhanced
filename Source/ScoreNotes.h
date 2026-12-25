//---------------------------------------------------------------------------
//                              ScoreNotes
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The notes that sound and the layers of the sound, as the instrument itself says them (docs/score-notes.md).
 *
 *  A single quiet note over a drone moves the spectrum by a few percent, and what the analysis makes of it moves the
 *  picture as little (docs/engine-internals.md (114)).  The instrument that plays it knows the note exactly.  This
 *  class keeps what the `/note` and `/layer` messages of ScoreCues.h have said: up to 24 notes that sound or still
 *  glow, and eight layers.
 *
 *  What is read here is continuous by construction: nothing that is weighted with the level of its note can jump.
 *  - A note keeps one slot from its first moment to its last, and a slot takes another note only when it is dark
 *    (then its pitch, age and voice change at once).  A note that finds every slot taken waits for the faintest one to
 *    fade: a frame or two for an ember that is nearly out, a third of a second if they are all bright.
 *  - A level goes toward what was played through two equal low-pass stages, solved exactly for each step: no corner
 *    where a note begins or ends, no overshoot, the same at every frame rate.
 *  - A pitch glides.  The voice is fixed when the note begins.
 *
 *  Nothing is left hanging.  A datagram can get lost and a program can die, so a note lives for 30 s after its sender
 *  last spoke of THIS note, and a layer likewise.  A sender therefore repeats what sounds every five seconds -- which
 *  also shows a drone to a picture that was started after it.
 *
 *  When no instrument speaks, the analysis is a sender of its own (NoteGuess.h): its guesses take the same slots by the
 *  same easing, but they are not counted where the question is whether an instrument speaks (sounding(), presence()).
 *
 *  Kept Qt- and GL-free so `Kaleidoscope.exe -q` checks it with made-up notes.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>

/** What kind of voice plays a note; noteVoiceOf() reads it from the word its sender gives. */
enum class NoteVoiceE : int
{
    OTHER = 0, ///< a word that is not in the list
    DRONE,     ///< what lies under everything and stays
    PAD,       ///< chords, strings, choirs, clouds
    BASS,      ///< the bass
    LEAD,      ///< the tune: leads, sequences, plucked and sung voices
    BELL,      ///< what is struck and rings: bells, bowls, mallets, a piano
    DRUM,      ///< percussion, noise and effects: no pitch worth a place, ScoreNotes does not keep them
    COUNT
};

/**  The kind of voice a sender's word stands for.
 *
 * @param word  The word, in any case; it counts by its beginning ("bells", "Bassline"). (in)
 *
 * @return
 *   The kind, NoteVoiceE::OTHER for a word that is not in the list.
 **/
inline NoteVoiceE noteVoiceOf( const char *word )
{
    /** One kind of voice and how its words begin. */
    struct Entry
    {
        NoteVoiceE  voice;     ///< the kind
        const char *begin[18]; ///< the beginnings in lower case, nullptr after the last
    };
    static const Entry Words[] = {
        { NoteVoiceE::DRONE, { "drone", "foundation" } },
        { NoteVoiceE::BASS, { "bass", "sub" } },
        { NoteVoiceE::PAD, { "pad", "chord", "string", "choir", "organ", "cloud", "atmo", "texture" } },
        { NoteVoiceE::LEAD,
          { "lead", "melod", "tune", "solo", "arp", "seq", "acid", "pluck", "voice", "vocal", "flute" } },
        { NoteVoiceE::BELL,
          { "bell", "chime", "bowl", "gong", "glass", "mallet", "marimba", "vibra", "piano", "strike" } },
        { NoteVoiceE::DRUM,
          { "drum", "kick", "snare", "clap", "hat", "hihat", "tom", "cymbal", "crash", "ride", "perc", "shaker", "rim",
            "noise", "fx", "riser" } },
    };
    for ( const Entry &e : Words )
        for ( const char *const *b = e.begin; *b != nullptr; ++b )
        {
            int n = 0;
            while ( ( *b )[n] != 0 && std::tolower( static_cast<unsigned char>( word[n] ) ) == ( *b )[n] )
                ++n;
            if ( ( *b )[n] == 0 )
                return e.voice;
        }
    return NoteVoiceE::OTHER;
}

/** @class ScoreNotes
 *
 * The notes and the layers: note(), layer() and endAll() take the messages as they come, advance() moves everything on
 * once a frame, and slot(), layerAt(), presence() and shaderNotes() are what the picture reads.
 *
 * Main thread only, like ScoreCues, which holds the one instance.
 **/
class ScoreNotes
{
public:
    ScoreNotes() = default;
    /** Member-wise copy: ScoreCues::reset() assigns a fresh one (CGVR template: always declared). */
    ScoreNotes( const ScoreNotes & ) = default;
    /**  Member-wise copy assignment.
     *
     * @return
     *   This object.
     **/
    ScoreNotes &operator=( const ScoreNotes & ) = default;

    static constexpr int MaxNotes = 24;      ///< Slots, for the notes that sound and those that still glow.
    static constexpr int MaxLayers = 8;      ///< Places for the layers of the sound.
    static constexpr int Senders = 5;        ///< The prefixes on the wire: /phos, /tot, /parh, /eph, /noct.
    static constexpr int FromFile = Senders; ///< Added to a sender whose words come from a cue file.
    /** The analysis as a sender (NoteGuess.h): what it guesses is shown, but no instrument has said it. */
    static constexpr int   Analysis = 2 * Senders;
    static constexpr float LifeSecs = 30.f;    ///< So long a note or a layer stays without a word about it.
    static constexpr float LeastSecs = 0.15f;  ///< So long a note sounds at least, however soon its end arrived.
    static constexpr float RiseSecs = 0.05f;   ///< A note on its way up, per stage: nine tenths in 0.2 s.
    static constexpr float SoftenSecs = 0.15f; ///< A note that only gets softer, per stage.
    static constexpr float FallSecs = 0.6f;    ///< A note that has ended, per stage: a tenth of it glows after 2.3 s.
    static constexpr float YieldSecs = 0.04f;  ///< A bright note whose slot another one waits for, per stage.
    static constexpr float GlideSecs = 0.08f;  ///< A pitch on its way, per stage.
    static constexpr float LayerSecs = 0.12f;  ///< A layer's level and brightness, per stage.
    static constexpr float PauseSecs = 8.f;    ///< So long after the last note the notes still speak for the music.
    static constexpr float ComeSecs = 0.8f;    ///< presence() on its way up, per stage: nine tenths in 3.1 s.
    static constexpr float GoSecs = 1.2f;      ///< presence() on its way down, per stage: nine tenths in 4.7 s.
    static constexpr float Gone = 0.002f;      ///< A level below this is over: half a step of an 8-bit picture.
    static constexpr float TonalSecs = 0.5f;   ///< How tonal a layer is, if its name changes.
    static constexpr float LowPitch = 24.f;    ///< The pitch at the lower end of the shaders' seven octaves (C1).
    static constexpr float PitchSpan = 84.f;   ///< Seven octaves in semitones.

    /** One note, from its beginning until its ember is gone. */
    struct Note
    {
        int sender = 0;                       ///< Whose it is: the prefix, plus #FromFile for a cue file's, or
                                              ///< #Analysis.
        int        id = -1;                   ///< Its number at the sender; below zero the slot is free.
        NoteVoiceE voice = NoteVoiceE::OTHER; ///< The kind of voice, fixed when it begins.
        bool       on = false;                ///< Its sender has not ended it.
        float      velocity = 0.f;            ///< How loud its sender last said it is, 0..1.
        float      toPitch = 0.f;             ///< The pitch its sender last gave, a MIDI number with fractions.
        float      pitch = 0.f;               ///< The pitch as shown, gliding there.
        float      pitchStage = 0.f;          ///< The first stage of the glide.
        float      level = 0.f;               ///< What the picture shows of it, 0..1.
        float      stage = 0.f;               ///< The first stage of the level.
        float      top = 0.f;                 ///< The level it ended at.
        float      age = 0.f;                 ///< Seconds since it began.
        float      released = -1.f;           ///< Seconds since it ended; below zero while it sounds.
        float      yield = 0.f;               ///< Seconds per stage while it clears its slot for another note, or 0.
        float      quiet = 0.f;               ///< Seconds since its sender last spoke of it.
    };

    /** One layer of the sound. */
    struct Layer
    {
        int   sender = -1;       ///< Whose it is, as Note::sender; below zero the place is free.
        int   number = 0;        ///< Its number at the sender, 0..7.
        char  name[24] = {};     ///< Its name.
        float toLevel = 0.f;     ///< The level its sender last gave, 0..1.
        float toBright = 0.f;    ///< The brightness its sender last gave, 0..1.
        float level = 0.f;       ///< The level, eased.
        float bright = 0.f;      ///< The brightness, eased.
        float levelStage = 0.f;  ///< The first stage of the level.
        float brightStage = 0.f; ///< The first stage of the brightness.
        float toTonal = 0.f;     ///< How tonal its name says it is, 0 noise .. 1 tone.
        float tonal = 0.f;       ///< The same, eased.
        float held = 0.f;        ///< How far the place has a layer, eased: 0 .. 1.  Its brightness and its tone count
                                 ///< by it, so that neither jumps where the place is taken or becomes free.
        float heldStage = 0.f;   ///< Its first stage.
        float quiet = 0.f;       ///< Seconds since its sender last spoke of it.
    };

    /**  A note begins, changes, is repeated or ends.
     *
     * @param sender    Whose it is, 0..#Senders - 1, plus #FromFile for a cue file's, or #Analysis. (in)
     * @param id        Its number at the sender, 0 or more. (in)
     * @param pitch     Its pitch, a MIDI number with fractions. (in)
     * @param velocity  How loud it is, 0..1; 0 ends it. (in)
     * @param voice     The kind of voice. (in)
     *
     * While the note sounds, the same id changes or repeats it; once it has ended the id may begin another one.
     **/
    void note( int sender, int id, float pitch, float velocity, NoteVoiceE voice )
    {
        if ( voice == NoteVoiceE::DRUM || id < 0 )
            return;
        if ( Note *n = find( sender, id ) )
        {
            n->quiet = 0.f;
            n->on = velocity > 0.f;
            if ( n->on )
            {
                n->velocity = velocity;
                n->toPitch = pitch;
            }
            return;
        }
        if ( velocity <= 0.f )
            return; // the end of one that is over, or was never heard of
        Note n;
        n.sender = sender;
        n.id = id;
        n.voice = voice;
        n.on = true;
        n.velocity = velocity;
        n.toPitch = n.pitch = n.pitchStage = pitch;
        for ( Note &s : m_note )
            if ( s.id < 0 )
            {
                s = n;
                ++m_begun;
                return;
            }
        const int i = victim( velocity );
        if ( i < 0 )
            return; // every slot sounds, and none softer than this one
        Note &v = m_note[i];
        v.on = false;
        if ( v.released < 0.f )
            end( v );
        // The fainter it is the faster it may go: the steepest step stays that of a bright one.
        v.yield = std::clamp( 1.5f * YieldSecs * std::max( v.level, v.stage ), 0.1f * YieldSecs, YieldSecs );
        m_wait[i] = n;
    }

    /**  Every note of a sender ends: its panic button, a stop, a new start.
     *
     * @param sender  Whose notes, as note(). (in)
     **/
    void endAll( int sender )
    {
        for ( int i = 0; i < MaxNotes; ++i )
        {
            if ( m_note[i].sender == sender )
                m_note[i].on = false;
            if ( m_wait[i].sender == sender )
                m_wait[i] = Note();
        }
    }

    /**  A layer of the sound says how it stands.
     *
     * @param sender  Whose it is, as note(). (in)
     * @param number  Its number at the sender, 0..#MaxLayers - 1. (in)
     * @param level   Its level, 0..1. (in)
     * @param bright  Its brightness, 0..1. (in)
     * @param name    Its name; longer ones are cut.  It counts as noise if it names percussion, noise or effects
     *                (noteVoiceOf()), as tone if it names another voice, as something in between if it names none. (in)
     *
     * A layer stands at the place of its number.  Where another instrument's layer stands there already, it takes the
     * last free place, and none if there is none.
     **/
    void layer( int sender, int number, float level, float bright, const char *name )
    {
        if ( number < 0 || number >= MaxLayers )
            return;
        const NoteVoiceE voice = noteVoiceOf( name );
        const float      tonal = voice == NoteVoiceE::DRUM ? 0.1f : voice == NoteVoiceE::OTHER ? 0.5f
                                                                                               : 0.9f;
        Layer           *l = nullptr;
        for ( Layer &k : m_layer )
            if ( k.sender == sender && k.number == number )
                l = &k;
        if ( l == nullptr )
        {
            l = &m_layer[number];
            for ( int i = MaxLayers - 1; i >= 0 && l->sender >= 0; --i )
                l = &m_layer[i];
            if ( l->sender >= 0 )
                return;
            l->sender = sender;
            l->number = number;
            if ( l->held < Gone ) // nothing of it shows yet; else it goes on from the one before
            {
                l->bright = l->brightStage = bright;
                l->tonal = tonal;
            }
        }
        l->toLevel = level;
        l->toBright = bright;
        l->toTonal = tonal;
        l->quiet = 0.f;
        std::snprintf( l->name, sizeof( l->name ), "%s", name );
    }

    /** The cue file has more to come: its notes and layers need no repeating. */
    void fileLives()
    {
        for ( Note &n : m_note )
            if ( n.sender >= FromFile && n.sender < Analysis )
                n.quiet = 0.f;
        for ( Layer &l : m_layer )
            if ( l.sender >= FromFile )
                l.quiet = 0.f;
    }

    /** The cue file starts over or is taken away: its notes end, its layers fade. */
    void fileEnds()
    {
        for ( int s = FromFile; s < FromFile + Senders; ++s )
            endAll( s );
        for ( Layer &l : m_layer )
            if ( l.sender >= FromFile )
                l.quiet = 2.f * LifeSecs;
    }

    /**  Moves everything on, once a frame.
     *
     * @param dt  Seconds since the last call. (in)
     **/
    void advance( float dt )
    {
        dt = std::max( dt, 0.f );
        for ( int i = 0; i < MaxNotes; ++i )
        {
            Note &n = m_note[i];
            if ( n.id < 0 )
                continue;
            n.quiet += dt;
            if ( n.quiet > LifeSecs )
                n.on = false; // its sender is gone, or the word that ended it
            if ( !n.on && n.released < 0.f && n.age >= LeastSecs )
                end( n );
            const bool  ended = n.released >= 0.f;
            const float to = ended ? 0.f : n.velocity;
            const float secs = n.yield > 0.f  ? n.yield
                               : ended        ? FallSecs / hurry( i )
                               : to > n.stage ? RiseSecs
                                              : SoftenSecs;
            follow( n.stage, n.level, to, dt / secs );
            follow( n.pitchStage, n.pitch, n.toPitch, dt / GlideSecs );
            n.age += dt;
            if ( !ended )
                continue;
            n.released += dt;
            if ( n.level < Gone && n.stage < Gone )
            {
                n = m_wait[i]; // the one that waited for the slot, or nobody
                m_wait[i] = Note();
                m_begun += n.id >= 0 ? 1 : 0;
            }
        }

        bool layers = false;
        for ( Layer &l : m_layer )
        {
            follow( l.heldStage, l.held, l.sender >= 0 ? 1.f : 0.f, dt / LayerSecs );
            if ( l.sender < 0 )
                continue;
            l.quiet += dt;
            const bool lives = l.quiet <= LifeSecs;
            layers = layers || lives;
            follow( l.levelStage, l.level, lives ? l.toLevel : 0.f, dt / LayerSecs );
            follow( l.brightStage, l.bright, l.toBright, dt / LayerSecs );
            l.tonal = l.toTonal + ( l.tonal - l.toTonal ) * std::exp( -dt / TonalSecs );
            if ( !lives && l.level < Gone && l.levelStage < Gone )
            {
                l.sender = -1;
                l.level = l.levelStage = 0.f;
            }
        }

        m_sinceNote = sounding() > 0 ? 0.f : m_sinceNote + dt;
        m_presence.step( m_sinceNote < PauseSecs, dt );
        m_layerPresence.step( layers, dt );
    }

    /**  One slot.
     *
     * @param i  0..#MaxNotes - 1. (in)
     *
     * @return
     *   Its note; Note::id is below zero while it is free.
     **/
    const Note &slot( int i ) const { return m_note[i]; }
    /**  One place of the layers.
     *
     * @param i  0..#MaxLayers - 1. (in)
     *
     * @return
     *   Its layer; Layer::sender is below zero while it is free.
     **/
    const Layer &layerAt( int i ) const { return m_layer[i]; }

    /**  How many of the instruments' notes sound now: no embers, and not what the analysis guesses.
     *
     * @return
     *   0..#MaxNotes.
     **/
    int sounding() const
    {
        int n = 0;
        for ( const Note &s : m_note )
            n += s.id >= 0 && s.sender < Analysis && s.released < 0.f ? 1 : 0;
        return n;
    }

    /**  How many notes have begun since the program started, the analysis's among them: it counts up with each one.
     *
     * @return
     *   The number.
     **/
    int begun() const { return m_begun; }

    /**  How far the instruments' notes speak for the music: 0 while none come, 1 while they do, over some seconds in
     * between.
     *
     * @return
     *   0..1, to crossfade what the analysis guesses with what the notes say.  Exactly 0 while nothing has been said.
     **/
    float presence() const { return m_presence.shown; }
    /**  The same for the instruments' layers, which come and go apart from the notes.
     *
     * @return
     *   0..1.
     **/
    float layerPresence() const { return m_layerPresence.shown; }

    /**  The slots as the shaders get them.
     *
     * @param out  Receives four numbers for each of the #MaxNotes slots: the pitch over seven octaves (0 C1 .. 1 C8),
     *             the level, the age in seconds, and the voice (NoteVoiceE) plus how far the note has faded since it
     *             ended (0..0.99). (out)
     *
     * @return
     *   How many slots a shader has to look at: the last taken one, plus one.  A free slot below it has the level 0.
     *
     * Whatever a shader draws of a note it multiplies by the level: a slot changes hands in the dark.
     **/
    int shaderNotes( float out[4 * MaxNotes] ) const
    {
        int last = 0;
        for ( int i = 0; i < MaxNotes; ++i )
        {
            const Note &n = m_note[i];
            const float faded = n.released >= 0.f && n.top > 0.f ? std::clamp( 1.f - n.level / n.top, 0.f, 0.99f )
                                                                 : 0.f;
            out[4 * i] = std::clamp( ( n.pitch - LowPitch ) / PitchSpan, 0.f, 1.f );
            out[4 * i + 1] = n.level;
            out[4 * i + 2] = n.age;
            out[4 * i + 3] = static_cast<float>( n.voice ) + faded;
            if ( n.id >= 0 )
                last = i + 1;
        }
        return last;
    }

    /**  Two equal low-pass stages in a row, solved for a target that stands still during the step: no corner where the
     * target jumps, no overshoot, the same at every frame rate.
     *
     * @param first   The first stage. (in,out)
     * @param second  The second stage: the smooth value. (in,out)
     * @param to      Where they go. (in)
     * @param x       The step, in time constants of one stage. (in)
     **/
    static void follow( float &first, float &second, float to, float x )
    {
        const float keep = std::exp( -x );
        second = to + ( second - to + ( first - to ) * x ) * keep;
        first = to + ( first - to ) * keep;
    }

private:
    /** How far somebody speaks: a crossfade that takes some seconds in either direction. */
    struct Presence
    {
        float stage = 0.f; ///< Its first stage.
        float shown = 0.f; ///< The crossfade, 0..1.
        /**  One step.
         *
         * @param speaks  Somebody speaks. (in)
         * @param dt      Seconds since the last one. (in)
         **/
        void step( bool speaks, float dt )
        {
            follow( stage, shown, speaks ? 1.f : 0.f, dt / ( speaks ? ComeSecs : GoSecs ) );
            if ( !speaks && shown < 0.0005f ) // out of sight: from here on it is exactly as if nobody had spoken
                stage = shown = 0.f;
        }
    };

    /**  The note a sender's number stands for, as long as it sounds or waits.
     *
     * @param sender  Whose number. (in)
     * @param id      The number. (in)
     *
     * @return
     *   The note, or nullptr: one that has ended is over, its number is free.
     **/
    Note *find( int sender, int id )
    {
        for ( Note *row : { m_note, m_wait } )
            for ( int i = 0; i < MaxNotes; ++i )
                if ( row[i].on && row[i].id == id && row[i].sender == sender )
                    return &row[i];
        return nullptr;
    }

    /**  The slot to clear for a new note when all are taken.
     *
     * @param velocity  How loud the new one is. (in)
     *
     * @return
     *   The slot where the least is lost: the faintest ember; or else a note that is over already and has only its
     *   shortest time to go; or else the softest that sounds, provided it is softer than the new one.  -1 for none.
     *
     * In a slot that is being cleared already it is the waiting note that would be lost, and it is weighed the same
     * way. Most of those a rush leaves waiting are over by then: so a rush of short notes never costs a held one its
     * place as long as no more than #MaxNotes sound at once.
     **/
    int victim( float velocity ) const
    {
        int   at = -1;
        float least = 1.f + velocity;
        for ( int i = 0; i < MaxNotes; ++i )
        {
            const Note &n = m_wait[i].id >= 0 ? m_wait[i] : m_note[i];
            const float worth = n.released >= 0.f ? n.level : 1.f + ( n.on ? n.velocity : 0.f );
            if ( worth < least )
            {
                least = worth;
                at = i;
            }
        }
        return at;
    }

    /**  How much faster an ember fades while many other notes sound or have begun after it, so that a fast sequence
     * finds slots that are free, or embers so faint that they are gone at once.
     *
     * @param i  Its slot. (in)
     *
     * @return
     *   1 with up to fourteen others, 2.6 with sixteen, 7.4 with eighteen, 15 from twenty on.
     **/
    float hurry( int i ) const
    {
        int others = 0;
        for ( const Note &k : m_note )
            others += k.id >= 0 && &k != &m_note[i] && ( k.released < 0.f || k.age < m_note[i].age ) ? 1 : 0;
        const float over = static_cast<float>( std::max( others - 14, 0 ) );
        return std::min( 1.f + 0.4f * over * over, 15.f );
    }

    /**  A note stops sounding and begins to glow out.
     *
     * @param n  The note. (in,out)
     **/
    static void end( Note &n )
    {
        n.released = 0.f;
        n.top = n.level;
    }

    Note     m_note[MaxNotes];     ///< slot()
    Note     m_wait[MaxNotes];     ///< The note that takes the slot once it is empty; Note::id below zero for none.
    Layer    m_layer[MaxLayers];   ///< layerAt()
    int      m_begun = 0;          ///< begun()
    float    m_sinceNote = 1.0e6f; ///< Seconds since an instrument's note sounded.
    Presence m_presence;           ///< presence()
    Presence m_layerPresence;      ///< layerPresence()
};
