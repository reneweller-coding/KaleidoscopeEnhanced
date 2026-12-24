//---------------------------------------------------------------------------
//                                LabActs
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Which looks a lab that plays in acts shows (labActs(), Tools/scenegen/labact_lib.glsl): its clock, its sections and,
 *  since 24.12.2026, the roll of every look, tried out of sight before it comes.
 *
 *  A look is rolled in the shader from its section and its act.  The rolls know nothing of the photo, and some of them
 *  show nothing of some photos: a long exposure or a long brush stroke averages a finely grained photo to one even
 * grey, a lattice of small cells grinds it to dust (docs/engine-internals.md (117)).  So the app counts the acts
 * itself, looks at every look before it can be in the picture -- tiny, with the photos on screen, at Moments of its act
 * -- and rolls another one in its place where there is nothing to see.
 *
 *  Three things bring a look into the picture, and each waits for the verdict:
 *
 *  - **The next act** comes by the clock; it is looked at as soon as the one before has begun, some ten seconds ahead.
 *  - **A new section** of the music brings other looks along an edge of their own.  They are looked at once the section
 * is known, which delays the change by a few frames.
 *  - **A look that shows nothing any more** -- the photo has changed since -- gives way like at a new section
 * (leave()).
 *
 *  Kept Qt- and GL-free so `Kaleidoscope.exe -q` checks it; EffectShader::stepLabActs() draws what nextJob() asks for.
 *
 *  @author René Weller
 */

#pragma once

#include <algorithm>
#include <cmath>
#include <vector>

#include "PictureGuard.h"

/** @class LabActs
 *
 * The acts of one lab, from its activation on.
 **/
class LabActs
{
public:
    static constexpr float ChangeSecs = 4.5f; ///< Seconds the looks of a new section take to come over the others.
    static constexpr float NextFrom = 0.36f;  ///< From here on the next act can be in the picture (labActs(): 0.4).
    static constexpr float Enters = 0.395f;   ///< And from here on it is, in a third of the changes.
    static constexpr float AgainSecs = 8.f;   ///< Seconds after which a look that has not come yet is looked at again.
    static constexpr float ShownSecs = 2.5f;  ///< Seconds between two looks at what is on screen.
    static constexpr float Ahead = 8.f;       ///< Seconds the look on screen is looked at ahead of itself.
    static constexpr float LeaveSecs = 14.f;  ///< Seconds between two looks that give way before their time, at least.
    static constexpr float WaitSecs = 2.5f;   ///< Seconds a new section waits for its verdict, at most.
    static constexpr float FadesOut = 0.055f; ///< Structure under which a look is about to show nothing.
    static constexpr float Thin = 0.08f;      ///< The same for one that was only the best of a bad lot.
    static constexpr int   Moments = 3;       ///< Moments of its act at which a look is looked at.

    /** One look: rolled from these three. */
    struct LookS
    {
        float section = 0.f; ///< The section it belongs to (labSection).
        int   act = 0;       ///< Its act.
        int   roll = 0;      ///< Its roll (labRolls).
    };
    /** What is to be looked at now. */
    struct JobS
    {
        LookS look;             ///< The look.
        float at[Moments] = {}; ///< How far into its act, at each moment; before 0 it is still on its way in.
        bool  shown = false;    ///< It is on screen: one moment, with the photos as they will be then.
    };

    /**  A new activation: everything begins anew at the next step().
     **/
    void start()
    {
        const bool on = m_tries;
        *this = LabActs();
        m_tries = on;
    }
    /**  Whether looks are tried at all; without that every look is taken as it is first rolled.
     *
     * @param on  Whether. (in)
     **/
    void setTries( bool on ) { m_tries = on; }

    /**  One frame.
     *
     * @param dt       Seconds since the last one; 0 while the picture stands. (in)
     * @param clock    The acts' clock: whole numbers are acts. (in)
     * @param section  The music's section. (in)
     **/
    void step( float dt, double clock, int section )
    {
        m_clock = clock;
        const int act = static_cast<int>( std::floor( clock ) );
        if ( !m_started )
        {
            m_started = true;
            m_music = section;
            m_now = m_before = static_cast<float>( section );
        }
        m_act = act;
        m_known.erase( std::remove_if( m_known.begin(), m_known.end(),
                                       [act]( const KnownS &k )
        { return k.look.act < act; } ),
                       m_known.end() );
        m_age += dt;
        m_sinceShown += dt;
        m_sinceLeave += dt;
        for ( KnownS &k : m_known )
            k.since += dt;
        if ( section != m_music )
        {
            m_music = section;
            m_leaving = false;
            m_comes = m_now != static_cast<float>( section );
            m_coming = static_cast<float>( section );
            m_waited = 0.f;
        }
        if ( !m_comes || m_age < ChangeSecs )
            return;
        m_waited += dt;
        const bool ready = settled( m_coming, m_act ) && ( into() < NextFrom - 0.1f || settled( m_coming, m_act + 1 ) );
        if ( m_leaving && ready && m_tries && !shows( m_coming, m_act ) )
        {
            m_comes = m_leaving = false; // nothing shows more with this photo than what is there
            return;
        }
        if ( ready || ( !m_leaving && m_waited > WaitSecs ) )
        {
            m_left += m_leaving ? 1 : 0;
            m_before = m_now;
            m_now = m_coming;
            m_age = 0.f;
            m_low = 0;
            m_comes = m_leaving = false;
        }
    }

    /**  The look on screen shows nothing: other ones come along an edge, once some that show something are found.
     *
     * @return
     *   False when one is on its way already or the last one is not long ago.
     **/
    bool leave()
    {
        if ( !m_started || !m_tries || m_comes || m_age < ChangeSecs || m_sinceLeave < LeaveSecs )
            return false;
        m_sinceLeave = 0.f;
        m_coming = static_cast<float>( Own + m_own++ % 100 );
        m_comes = m_leaving = true;
        m_waited = 0.f;
        return true;
    }

    /**  What is to be looked at next, the most urgent first.
     *
     * @param pace  Acts a second. (in)
     * @param job   What. (out)
     *
     * @return
     *   False: nothing now.
     **/
    bool nextJob( float pace, JobS &job )
    {
        if ( !m_tries || !m_started )
            return false;
        const float f = into();
        // What comes with a section, and what is on screen at an activation: from this moment on.
        for ( float sec : { m_comes ? m_coming : m_now, m_now } )
        {
            if ( !settled( sec, m_act ) )
                return ask( job, sec, m_act, f, 0.5f * ( f + 0.95f ), 0.95f );
            if ( ( f >= NextFrom - 0.1f || sec == m_now ) && !settled( sec, m_act + 1 ) )
                return ask( job, sec, m_act + 1, std::max( f - 1.f, -0.4f ), 0.3f, 0.9f );
        }
        // The next act was looked at some time ago, and is not in the picture yet: the photos move on.
        if ( const KnownS *k = find( m_now, m_act + 1 ); f < NextFrom - 0.1f && k && k->since > AgainSecs )
            return ask( job, m_now, m_act + 1, -0.4f, 0.3f, 0.9f );
        if ( m_sinceShown < ShownSecs || m_age < ChangeSecs || m_comes )
            return false;
        m_sinceShown = 0.f;
        const float then = f + Ahead * pace;
        const int   later = then > 0.9f ? 1 : 0;
        ask( job, m_now, m_act + later, then - static_cast<float>( later ), 0.f, 0.f );
        job.shown = true;
        return true;
    }

    /**  The verdict on what nextJob() asked for.
     *
     * @param job     The job. (in)
     * @param first   Least structure (PictureGuard::structure()) with the photo that will be on screen. (in)
     * @param second  The same with the other photo. (in)
     **/
    void judged( const JobS &job, float first, float second )
    {
        if ( job.shown )
        {
            const KnownS *s = find( job.look.section, job.look.act );
            m_low = first < ( s && !s->shows ? Thin : FadesOut ) ? m_low + 1 : 0;
            if ( m_low >= 2 && leave() )
                m_low = 0;
            return;
        }
        KnownS *k = find( job.look.section, job.look.act );
        if ( !k )
        {
            m_known.push_back( KnownS() );
            k = &m_known.back();
            k->look = job.look;
            k->judge.restart();
        }
        k->since = 0.f;
        if ( k->settled )
        {
            // Looked at again: it stays as long as the photo on screen shows it, and so does the best of a bad lot.
            if ( first >= WorldJudge::Shows || !k->shows )
                return;
            k->settled = k->shows = false;
            k->judge.restart();
        }
        // After a few rolls the photo on screen is enough; the other one alone never is.
        const WorldJudge::VerdictE v =
            k->judge.judge( first, k->judge.tries() >= WorldJudge::BothTries ? first : std::min( first, second ) );
        if ( k->judge.isBest() )
            k->best = k->look.roll;
        ++m_judged;
        // A look that can be in the picture by now keeps its roll; the next act's may still take its best one.
        const bool  mine = m_seen && k->look.section == m_now;
        const float f = into();
        const bool  fixed = mine && ( k->look.act == m_act || f >= Enters ), late = mine && f >= NextFrom;
        if ( v == WorldJudge::VerdictE::AGAIN && !fixed && !late )
        {
            k->look.roll = ++k->top;
            return;
        }
        k->settled = true;
        k->shows = v == WorldJudge::VerdictE::TAKE;
        if ( !fixed )
            k->look.roll = k->best;
        k->judge.restart();
    }
    /** The first frame of the activation is about to be drawn: what is in the picture keeps its roll from now on. */
    void seen() { m_seen = true; }

    /**  The act.
     *
     * @return
     *   Its number, from 0 on.
     **/
    int act() const { return m_act; }
    /**  How far into the act the clock is.
     *
     * @return
     *   0..1.
     **/
    float into() const { return static_cast<float>( m_clock - static_cast<double>( m_act ) ); }
    /**  The section whose looks are leaving.
     *
     * @return
     *   Its number, as the shader rolls from it (labSection.x).
     **/
    float before() const { return m_before; }
    /**  The section whose looks are shown.
     *
     * @return
     *   Its number (labSection.y).
     **/
    float now() const { return m_now; }
    /**  How far the looks of now() have come over those of before().
     *
     * @return
     *   0..1 (labSection.z).
     **/
    float come() const
    {
        const float u = std::min( std::max( m_age / ChangeSecs, 0.f ), 1.f );
        return m_before == m_now ? 1.f : u * u * ( 3.f - 2.f * u );
    }
    /**  The roll of a look.
     *
     * @param section  Its section. (in)
     * @param act      Its act. (in)
     *
     * @return
     *   0 for one that has not been looked at (labRolls).
     **/
    int roll( float section, int act ) const
    {
        const KnownS *k = find( section, act );
        return k ? k->look.roll : 0;
    }
    /**  Whether a look may be shown.
     *
     * @param section  Its section. (in)
     * @param act      Its act. (in)
     *
     * @return
     *   True once its verdict is there; always without trials.
     **/
    bool settled( float section, int act ) const
    {
        const KnownS *k = find( section, act );
        return !m_tries || ( k && k->settled );
    }
    /**  Whether a look was found to show something.
     *
     * @param section  Its section. (in)
     * @param act      Its act. (in)
     *
     * @return
     *   False too for the best of a bad lot.
     **/
    bool shows( float section, int act ) const
    {
        const KnownS *k = find( section, act );
        return k && k->shows;
    }
    /**  The rolls judged since the activation.
     *
     * @return
     *   Their number.
     **/
    int rollsJudged() const { return m_judged; }
    /**  Whether looks of the lab's own are sought, since the one on screen shows nothing.
     *
     * @return
     *   True from leave() until they come or none is found that shows more.
     **/
    bool leaving() const { return m_leaving; }
    /**  The looks that gave way before their time since the activation.
     *
     * @return
     *   Their number.
     **/
    int left() const { return m_left; }

private:
    static constexpr int Own = 40; ///< Sections of the lab's own (leave()) are numbered from here: above the music's.

    /** What is known of a look. */
    struct KnownS
    {
        LookS      look;            ///< The look, with the roll that is shown or being tried.
        WorldJudge judge;           ///< Decides about its rolls.
        int        best = 0;        ///< The best roll of the search.
        int        top = 0;         ///< The highest roll tried.
        float      since = 0.f;     ///< Seconds since it was looked at.
        bool       settled = false; ///< The verdict is there.
        bool       shows = false;   ///< It shows something.
    };

    /**  What is known of a look.
     *
     * @param section  Its section. (in)
     * @param act      Its act. (in)
     *
     * @return
     *   Null: nothing yet.
     **/
    const KnownS *find( float section, int act ) const
    {
        for ( const KnownS &k : m_known )
            if ( k.look.section == section && k.look.act == act )
                return &k;
        return nullptr;
    }
    /**  The same, to be changed.
     *
     * @param section  Its section. (in)
     * @param act      Its act. (in)
     *
     * @return
     *   Null: nothing yet.
     **/
    KnownS *find( float section, int act )
    {
        return const_cast<KnownS *>( static_cast<const LabActs *>( this )->find( section, act ) );
    }
    /**  Writes a job.
     *
     * @param job      The job. (out)
     * @param section  The look's section. (in)
     * @param act      Its act. (in)
     * @param a        The first moment. (in)
     * @param b        The second. (in)
     * @param c        The third. (in)
     *
     * @return
     *   True.
     **/
    bool ask( JobS &job, float section, int act, float a, float b, float c ) const
    {
        job = JobS();
        job.look.section = section;
        job.look.act = act;
        job.look.roll = roll( section, act );
        job.at[0] = a;
        job.at[1] = b;
        job.at[2] = c;
        return true;
    }

    std::vector<KnownS> m_known;               ///< The looks of this act and the next one, of up to three sections.
    double              m_clock = 0.0;         ///< The acts' clock.
    int                 m_act = 0;             ///< act()
    int                 m_music = 0;           ///< The music's section.
    float               m_before = 0.f;        ///< before()
    float               m_now = 0.f;           ///< now()
    float               m_coming = 0.f;        ///< The section whose looks come next, if m_comes.
    float               m_age = 1000.f;        ///< Seconds since the looks of m_now began to come.
    float               m_waited = 0.f;        ///< Seconds m_coming has been waiting.
    float               m_sinceShown = 0.f;    ///< Seconds since the look on screen was looked at.
    float               m_sinceLeave = 1000.f; ///< Seconds since the last leave().
    int                 m_low = 0;             ///< Looks in a row that found the picture about to go empty.
    int                 m_left = 0;            ///< left()
    int                 m_own = 0;             ///< Sections of the lab's own so far.
    int                 m_judged = 0;          ///< rollsJudged()
    bool                m_started = false;     ///< step() has run since start().
    bool                m_comes = false;       ///< Looks of another section are wanted (m_coming).
    bool                m_leaving = false;     ///< They are the lab's own, not the music's.
    bool                m_seen = false;        ///< seen()
    bool                m_tries = true;        ///< setTries()
};
