//---------------------------------------------------------------------------
//                              ScoreHarmony
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The harmony, the tune and the notes that begin, read from the notes an instrument says (ScoreNotes.h) instead of
 *  guessed from its sound.
 *
 *  The analysis hears a chord through its partials, its reverb and everything else that sounds; it finds a tune in some
 *  tracks half of the time and in some never.  An instrument that says its notes knows both.  This class makes of them
 *  the values the analysis makes of the sound, on the same scales and at the same pace, and lays them over the
 *  analysis's by ScoreNotes::presence(): everything a scene hangs on the harmony or the tune becomes exact while notes
 *  come, without the scene knowing.
 *
 *  - *Which notes sound* (AudioFeatures::chroma) counts every voice alike, so a single quiet note over a drone has a
 *    share of its own -- the analysis gives it a few per cent.
 *  - *The harmony* (its change and its colour) is what the chords say: drones, pads, other voices.  A line spells its
 *    harmony note by note, so the notes of the bass count on for a second and those of a tune for three, and a tune
 *    counts a quarter.  A melody over a held chord is no chord change; an arpeggio is one chord.
 *  - *The tune* is the lead's last note, or else a bell's, or else the top of the chords.
 *  - *A note that begins* is a stroke, as strong as it is played against the loudest of the last minute.
 *
 *  Free of Qt and OpenGL; AudioConditioner has one, the self test plays it made-up notes.
 *
 *  @author René Weller
 */

#pragma once

#include "AudioFeatures.h"
#include "ScoreNotes.h"
#include "ToneSpace.h"

#include <algorithm>
#include <cmath>

/** @class ScoreHarmony
 *
 * step() listens to the notes once a frame, lay() writes what they say over a snapshot of the analysis.
 **/
class ScoreHarmony
{
public:
    ScoreHarmony() = default;
    /** Member-wise copy: step() starts over by assigning a fresh one (CGVR template: always declared). */
    ScoreHarmony( const ScoreHarmony & ) = default;
    /**  Member-wise copy assignment.
     *
     * @return
     *   This object.
     **/
    ScoreHarmony &operator=( const ScoreHarmony & ) = default;

    /**  One frame.
     *
     * @param notes  The notes, moved on already (ScoreNotes::advance()). (in)
     * @param heard  What the analysis found: where the tune's height starts from. (in)
     * @param dt     Seconds since the last call. (in)
     *
     * While no instrument has said a note, or the last one is long gone, it holds nothing and starts afresh.
     **/
    void step( const ScoreNotes &notes, const AudioFeatures &heard, float dt )
    {
        m_share = notes.presence();
        if ( m_share <= 0.f )
        {
            if ( m_running )
                *this = ScoreHarmony();
            return;
        }
        m_running = true;
        const Said said( notes );
        harmony( said, dt );
        tune( said, heard, dt );
        // Each stroke and each change against the strongest of late: this piece's own, not a dance track's.
        const float forget = std::exp( -dt / 45.f );
        m_struck = said.struck;
        m_strokePeak = std::max( { m_strokePeak * forget, m_struck, 0.15f } );
        m_changePeak = std::max( { m_changePeak * forget, m_change, 0.40f } );
    }

    /**  How far the notes count against the analysis: ScoreNotes::presence().
     *
     * @return
     *   0..1; at exactly 0 lay() changes nothing.
     **/
    float share() const { return m_share; }

    /**  Lays what the notes say over a snapshot of the analysis, by share().
     *
     * @param f  The snapshot: chroma, chromaHue, harmonicChange, melodyPitch, melodyConf, melodyNote, and
     *           musicPresence, for an instrument that says its notes is playing music. (in,out)
     **/
    void lay( AudioFeatures &f ) const
    {
        if ( m_share <= 0.f )
            return;
        const auto over = [this]( float &v, float told )
        { v += m_share * ( told - v ); };
        for ( int c = 0; c < 12; ++c )
            over( f.chroma[c], m_sounds.share[c] );
        over( f.harmonicChange, m_change );
        over( f.melodyPitch, m_height );
        over( f.melodyConf, m_sure );
        if ( m_share > 0.5f )
            f.melodyNote = m_note; // a step in itself: one or the other
        f.musicPresence = std::max( f.musicPresence, m_share );
        if ( m_begun )
        {
            // Two colours on the circle: through the middle, so the shorter way round.
            const float a = 6.28318530718f * f.chromaHue, b = 6.28318530718f * tones::hueOf( m_hueCos, m_hueSin );
            f.chromaHue = tones::hueOf( ( 1.f - m_share ) * std::cos( a ) + m_share * std::cos( b ),
                                        ( 1.f - m_share ) * std::sin( a ) + m_share * std::sin( b ) );
        }
    }

    /**  How much the harmony changes now, against the strongest change of late.
     *
     * @return
     *   0..1: 1 the strongest of the last minute or so, about 0.4 where one voice of a chord moves; 0 while it stands,
     *   whatever a tune does above it.
     **/
    float change() const
    {
        return std::clamp( ( m_change - Still ) / ( m_changePeak - Still ), 0.f, 1.f );
    }
    /**  A note that has just begun, against the loudest beginning of late.
     *
     * @return
     *   0..1 for a fifth of a second, then 0.  A drone counts a quarter, a pad half.
     **/
    float stroke() const { return m_struck / m_strokePeak; }

private:
    /** The voices as the harmony hears them. */
    enum GroupE
    {
        CHORDS, ///< drones, pads, other voices: what sounds together
        BASS,   ///< the bass
        LINE,   ///< leads and bells: a tone after the other
        GROUPS  ///< their number
    };
    /** Who leads: the better voice first. */
    enum LeaderE
    {
        LEAD,   ///< a lead, a sequence, a plucked or sung voice
        BELL,   ///< what is struck
        TOP,    ///< the top of the chords
        LEADERS ///< their number
    };

    /** The twelve pitch classes with their weights, and their shares of the whole. */
    struct Sum
    {
        tones::Classes share = {}; ///< The shares, sum 1; what was last while nothing sounds.
        /**  One step toward new weights.
         *
         * @param weight  The weights now. (in)
         * @param dt      Seconds since the last step. (in)
         *
         * @return
         *   True as soon as there is anything.
         *
         * Where almost nothing is left the shares stand: a fading chord keeps its form until the next one comes.
         **/
        bool follow( const tones::Classes &weight, float dt )
        {
            float all = 0.f;
            for ( float w : weight )
                all += w;
            if ( all < 1e-6f )
                return m_any;
            const float k = m_any ? ( 1.f - std::exp( -dt / 0.10f ) ) * std::min( all / 0.05f, 1.f ) : 1.f;
            for ( int c = 0; c < 12; ++c )
                share[c] += ( weight[c] / all - share[c] ) * k;
            m_any = true;
            return true;
        }

    private:
        bool m_any = false; ///< The shares hold something.
    };

    /** What the slots say in one frame: what sounds, for the picture and for the harmony, who may lead, what begins. */
    struct Said
    {
        tones::Classes          all = {};             ///< The weights of all that sounds.
        tones::Classes          group[GROUPS] = {};   ///< Those of the harmony, by group.
        const ScoreNotes::Note *leader[LEADERS] = {}; ///< The note of each kind that would have the tune, or nullptr.
        float                   struck = 0.f;         ///< The strongest stroke.
        /**  Looks through the slots.
         *
         * @param notes  The notes. (in)
         **/
        explicit Said( const ScoreNotes &notes );
    };

    /**  Which of two notes of a kind has the tune.
     *
     * @param a    One note. (in)
     * @param b    The other. (in)
     * @param top  They are a chord's: the higher one, whenever it began. (in)
     *
     * @return
     *   True for the first: the one that began last, of two that began together the higher.
     **/
    static bool leads( const ScoreNotes::Note &a, const ScoreNotes::Note &b, bool top )
    {
        if ( top || std::fabs( a.age - b.age ) < 0.06f )
            return a.pitch > b.pitch;
        return a.age < b.age;
    }

    /**  The pitch classes, the change of the harmony and its colour.
     *
     * @param said  What the slots say. (in)
     * @param dt    Seconds since the last step. (in)
     **/
    void harmony( const Said &said, float dt )
    {
        // What sounds: up at once, gone a third of a second after the note.
        // The harmony: a chord's notes go as they come, a line's count on, for its harmony is heard one by one.
        static constexpr float Lasts[GROUPS] = { 0.06f, 1.f, 3.f };
        tones::Classes         all = {};
        const float            up = std::exp( -dt / 0.06f );
        const auto             follow = [&]( float &weight, float to, float down )
        { weight = to + ( weight - to ) * ( to > weight ? up : std::exp( -dt / down ) ); };
        for ( int c = 0; c < 12; ++c )
        {
            follow( m_weightAll[c], said.all[c], 0.35f );
            for ( int g = 0; g < GROUPS; ++g )
            {
                follow( m_weight[g][c], said.group[g][c], Lasts[g] );
                all[c] += m_weight[g][c];
            }
        }
        m_sounds.follow( m_weightAll, dt );
        const bool any = m_chords.follow( all, dt );
        float      cs = 0.f, sn = 0.f;
        tones::onFifths( m_chords.share, cs, sn );
        if ( any && !m_begun ) // the first chord is no change, and its colour is not glided to
        {
            m_motion.begin( m_chords.share );
            m_hueCos = cs;
            m_hueSin = sn;
            m_begun = true;
        }
        const float k = 1.f - std::exp( -dt / 1.f );
        m_hueCos += ( cs - m_hueCos ) * k;
        m_hueSin += ( sn - m_hueSin ) * k;
        // The same detector the analysis uses, at its own pace.
        for ( m_behind += dt; m_begun && m_behind >= tones::HarmonicMotion::StepSecs;
              m_behind -= tones::HarmonicMotion::StepSecs )
            m_change = m_motion.step( m_chords.share );
    }

    /**  The tune: its note, its height and how sure it is.
     *
     * @param said   What the slots say. (in)
     * @param heard  What the analysis found. (in)
     * @param dt     Seconds since the last step. (in)
     **/
    void tune( const Said &said, const AudioFeatures &heard, float dt )
    {
        static constexpr float Sure[LEADERS] = { 1.f, 0.9f, 0.6f };
        for ( int l = 0; l < LEADERS; ++l )
            m_pause[l] = said.leader[l] != nullptr ? 0.f : m_pause[l] + dt;
        int l = 0; // the best kind of voice there is; where it pauses for a breath nobody takes its place
        while ( l < LEADERS && m_pause[l] >= BreathSecs )
            ++l;
        const ScoreNotes::Note *n = l < LEADERS ? said.leader[l] : nullptr;
        const float             sure = n != nullptr ? Sure[l] : 0.f;
        m_note = 0.f;
        if ( n != nullptr )
        {
            // Its height on the analysis's scale, which ends at 1200 Hz: a voice that lies above it is shown some
            // octaves down, and stays there until it would leave the scale at the lower end.
            while ( n->pitch + 12.f * static_cast<float>( m_octave ) > HighPitch )
                --m_octave;
            while ( m_octave < 0 && n->pitch + 12.f * static_cast<float>( m_octave ) < LowPitch )
                ++m_octave;
            const float pitch = n->pitch + 12.f * static_cast<float>( m_octave );
            m_note = std::clamp( tones::melodyScale( tones::hzOf( pitch ) ), 0.03f, 1.f );
            m_heightTo = m_note;
            m_tuned = true;
        }
        if ( !m_tuned ) // where the picture stands now: the first note glides from there
            m_height = m_heightStage = m_heightTo = heard.melodyPitch;
        ScoreNotes::follow( m_heightStage, m_height, m_heightTo, dt / 0.16f );
        ScoreNotes::follow( m_sureStage, m_sure, sure, dt / ( sure > m_sureStage ? 0.08f : 0.30f ) );
    }

    static constexpr float StrokeSecs = 0.2f; ///< So long after its beginning a note is a stroke.
    static constexpr float BreathSecs = 2.f;  ///< So long a voice may pause before the next one has the tune.
    static constexpr float Still = 0.15f;     ///< A harmonic change below this is none (a line over a drone: up to
                                              ///< 0.12).
    static constexpr float HighPitch = 86.f;  ///< The upper end of the tune's scale (D6, 1175 Hz).
    static constexpr float LowPitch = 50.f;   ///< The lower end for a voice that is shown some octaves down.

    bool  m_running = false; ///< Something has been said since the last start.
    float m_share = 0.f;     ///< share()

    // ---- the harmony ----
    tones::Classes        m_weight[GROUPS] = {}; ///< The weights of the harmony's classes, eased.
    tones::Classes        m_weightAll = {};      ///< Those of all that sounds.
    Sum                   m_chords;              ///< The harmony's classes.
    Sum                   m_sounds;              ///< The classes that sound: AudioFeatures::chroma.
    tones::HarmonicMotion m_motion;              ///< How far the harmony moves.
    float                 m_behind = 0.f;        ///< Seconds the motion lags behind (it takes steps of 10 ms).
    float                 m_change = 0.f;        ///< AudioFeatures::harmonicChange.
    float                 m_hueCos = 0.f;        ///< The harmony's place on the circle of fifths, over a second.
    float                 m_hueSin = 0.f;        ///< Its sine part.
    bool                  m_begun = false;       ///< The harmony holds something.

    // ---- the tune ----
    float m_pause[LEADERS] = { 1.0e6f, 1.0e6f, 1.0e6f }; ///< Seconds since a note of that kind sounded.
    int   m_octave = 0;                                  ///< Octaves the tune is shown away from its place, 0 or less.
    bool  m_tuned = false;                               ///< A tune has sounded.
    float m_note = 0.f;                                  ///< AudioFeatures::melodyNote, 0 while none sounds.
    float m_height = 0.f;                                ///< AudioFeatures::melodyPitch.
    float m_heightStage = 0.f;                           ///< Its first stage.
    float m_heightTo = 0.f;                              ///< Where it goes: the last note's height.
    float m_sure = 0.f;                                  ///< AudioFeatures::melodyConf.
    float m_sureStage = 0.f;                             ///< Its first stage.

    // ---- against the piece's own ----
    float m_struck = 0.f;     ///< The strongest stroke now.
    float m_strokePeak = 0.f; ///< The strongest stroke of late.
    float m_changePeak = 0.f; ///< The strongest change of the harmony of late.
};

inline ScoreHarmony::Said::Said( const ScoreNotes &notes )
{
    /** How one kind of voice counts. */
    struct Counts
    {
        GroupE group;  ///< The sum its notes go into.
        int    leader; ///< Before whom it has the tune (LeaderE), or -1: never.
        float  stroke; ///< How much a beginning of it is a stroke.
    };
    static constexpr Counts Voices[static_cast<int>( NoteVoiceE::COUNT )] = {
        { CHORDS, TOP, 1.f },  // OTHER
        { CHORDS, -1, 0.25f }, // DRONE
        { CHORDS, TOP, 0.5f }, // PAD
        { BASS, -1, 0.7f },    // BASS
        { LINE, LEAD, 1.f },   // LEAD
        { LINE, BELL, 1.f },   // BELL
        { CHORDS, -1, 0.f } }; // DRUM: ScoreNotes keeps none
    for ( int i = 0; i < ScoreNotes::MaxNotes; ++i )
    {
        const ScoreNotes::Note &n = notes.slot( i );
        if ( n.id < 0 || n.sender >= ScoreNotes::Analysis )
            continue;
        const Counts &voice = Voices[static_cast<int>( n.voice )];
        if ( n.age < StrokeSecs )
            struck = std::max( struck, voice.stroke * n.velocity );
        if ( n.released >= 0.f )
            continue;
        // As the analysis weighs its partials: a tone of a tenth of the strength counts a good quarter.
        const float weight = std::log1p( 10.f * n.velocity ) / std::log1p( 10.f );
        tones::addTone( n.pitch, weight, all );
        tones::addTone( n.pitch, voice.group == LINE ? 0.25f * weight : weight, group[voice.group] );
        if ( voice.leader >= 0
             && ( leader[voice.leader] == nullptr || leads( n, *leader[voice.leader], voice.leader == TOP ) ) )
            leader[voice.leader] = &n;
    }
}
