//---------------------------------------------------------------------------
//                              VoyagePlanner
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Space journeys: now and then three to five space scenes follow each other as one voyage of one ship, and her next
 *  voyage goes on with her story.
 *
 *  The catalogue holds some eighty scenes with ships, and the scheduler rolled each of them on its own: a freighter
 *  casts off, and the next picture is a mandala.  A scene entry may now say where in a voyage it belongs and which
 *  ship it shows (attribute `voyage`, see add()):
 *
 *      depart   at the station: the ship at its berth, the dockside, the last beacon
 *      way      under way: past the camera, along the hull, on the bridge
 *      jump     the leap itself: a gate, or falling out of the jump
 *      far      the strange place at the other end: twin suns, a ring plane, a dark mass
 *      trouble  an accident: a storm, a field of debris
 *      adrift   what it leaves: dark decks, the hull drifting in the searchers' lamps
 *      repair   found again: the yard, the slipway, people outside on the hull
 *      arrive   home: the harbour, the berth, the lanterns
 *      meet     two ships in one picture ("meet:LinerEveningTide+SurveyQuietReach")
 *
 *  When the last voyage is long enough ago, the scheduler's next rolls may become one -- often when the roll falls on
 *  such a scene, now and then otherwise (setRate()): the no-repeat memory lets each of these scenes come only once in
 *  many hours, too seldom to wait for.  The planner then writes a route of three to five scenes in that order for one
 *  ship, and the scheduler follows it.  The music keeps its say: it
 *  decides as always when the next scene comes, and a drop goes straight to the leap (leap()).
 *
 *  STORIES (25.12.2026).  Each of those voyages began anew: the same ship cast off, leapt and arrived, and an hour
 *  later she cast off again.  Where a preset has the scenes, a voyage is a chapter of its ship's story now: departure,
 *  passage, the strange place, trouble, repair, the way home, arrival (Chapter, recipe()).  Her next voyage goes on
 *  with the next chapter; up to five stories run side by side, each at another chapter, so other ships' chapters lie
 *  between, and a ship that has come home rests while others' stories end.  Now and then she meets another ship whose
 *  story runs (stage meet), and that one's chapter comes next.  stories() and restore() carry it all over a restart.  A
 *  preset without the later stages -- the driving genres carry few ships -- keeps the single voyages.
 *
 *  THE LONG ROUTE (26.12.2026).  Once in some hours of show (setLongRoute()) one freighter is followed from her berth
 * to a foreign harbour and back, about half an hour: ten scenes of her own in a fixed order (attribute `route`,
 *  addLong()) and between them, as many as the time asks for, scenes of hers that belong nowhere else and scenes that
 *  show no ship.  She stands outside the stories, and no other journey uses the attribute.  The music has the same say;
 * a drop goes to a leap that is at most LeapReach scenes ahead -- from the berth it would throw away a third of the
 * way.
 *
 *  No GL and no clock of its own here (setClock()), so the self test (`Kaleidoscope.exe -q`) and the scene plan run
 * (`--schedule`) exercise the same code as the show.
 *
 *  @author René Weller
 */

#ifndef VOYAGEPLANNER_H
#define VOYAGEPLANNER_H

#include <algorithm>
#include <cstddef>
#include <cstdlib>
#include <deque>
#include <functional>
#include <string>
#include <vector>

/** @class VoyagePlanner
 *
 * Which scenes make a voyage, the route under way, how long ago the last one was, and where each ship's story stands.
 **/
class VoyagePlanner
{
public:
    /** The stages of a voyage, in the order they are travelled; the later ones belong to stories only. */
    enum Stage
    {
        Depart = 0,  ///< At the station.
        Way = 1,     ///< Under way.
        Jump = 2,    ///< The leap.
        Far = 3,     ///< The strange place at the other end.
        Trouble = 4, ///< An accident.
        Adrift = 5,  ///< What it leaves: dark decks, a drifting hull.
        Repair = 6,  ///< Found again, and mended.
        Arrive = 7,  ///< Home.
        Meet = 8     ///< Two ships in one picture: it takes the place of a scene under way.
    };
    /** The chapters of a ship's story, in the order they are told. */
    enum Chapter
    {
        Departure = 0, ///< She casts off and sets out.
        Passage = 1,   ///< Under way, and through the leap.
        Abroad = 2,    ///< The strange place.
        Mishap = 3,    ///< An accident, and she drifts.
        Refit = 4,     ///< Found, towed in and mended.
        Homeward = 5,  ///< Under way again, and the leap back.
        Arrival = 6,   ///< Home.
        Chapters = 7   ///< How many there are; as the next chapter: the story is over, the ship rests.
    };
    /** One scene of a route. */
    struct Leg
    {
        unsigned    entry = 0;       ///< The scene entry's index.
        int         stage = Depart;  ///< Where in the voyage it belongs (Stage).
        float       at = 0.f;        ///< Progress at which the scene's event happens: a drop's cut enters there.
        std::string file;            ///< Its shader file name.
        bool        strange = false; ///< It shows no ship.
        int         met = -1;        ///< The other ship in the picture (an index into the ships); -1: none.
    };
    /** How well a scene fits now, for begin(): the larger the better. */
    enum Fit
    {
        Never = -1,     ///< Banned: as if the preset did not have it.
        No = 0,         ///< Not now: it was on a moment ago.
        Good = 1,       ///< It was on some while ago.  Larger numbers say how long: the longest ago comes first.
        Fresh = 1 << 20 ///< Outside the scheduler's no-repeat memory.
    };

    static const int Gap = 6;        ///< Scenes between the end of one voyage and the start of the next, at least.
    static const int ShipRest = 4;   ///< A ship travels again only after this many voyages of other ships.
    static const int Chance = 60;    ///< Percent of the rolls on a scene of a voyage that become one, once the gap is
                                     ///< over.
    static const int Fleet = 4;      ///< Stories need this many ships that can tell one.
    static const int MinTold = 5;    ///< A ship can tell a story when the preset has the scenes for this many chapters.
    static const int MaxRunning = 5; ///< Stories that run side by side, at most: half the fleet, up to this many.
    static const int Between = 2;    ///< Other ships' voyages between two chapters of a story, at least.
    static const int MeetRest = 4;   ///< Voyages between two meetings of ships, at least.

    static const int LongOwn = 10;     ///< The long route: scenes of its own.
    static const int LongNeeded = 8;   ///< So many of them must fit now, the leap among them.
    static const int LongMinutes = 30; ///< What the scenes between them bring it to, by the show's own pace.
    static const int LongFirst = 25;   ///< Minutes of show before the first one, when nothing is remembered.
    static const int LeapReach = 3;    ///< On it a drop goes to a leap that lies at most so many scenes ahead.

    /** Default construction, which the declared copy operations would otherwise suppress: no voyages. */
    VoyagePlanner() = default;

    /** Forgets every scene, the route, the ships travelled with and their stories; not when the last long route was. */
    void clear()
    {
        m_berths.clear();
        m_long.clear();
        m_longOn = false;
        m_ships.clear();
        m_route.clear();
        m_rested.clear();
        m_stories.clear();
        m_fleet.clear();
        m_mustered = false;
        m_changed = false;
        m_pos = -1;
        m_turn = -1;
        m_chapter = -1;
        m_since = 0;
        m_apart = MeetRest;
        m_count = 0;
    }
    /**  Adds a scene entry.
     *
     * @param entry  Its index. (in)
     * @param tag    The attribute `voyage`: "stage:Ship", several separated by commas ("way:LinerEveningTide",
     *               "way:X,far:X").  The ship "*" stands for a scene that shows none and fits every voyage (a
     *               dockside, a cabin).  "jump@0.12:X" names the progress at which the scene's event happens,
     *               "meet:X+Y" two ships in one picture. (in)
     * @param file   Its shader file name. (in)
     *
     * A part that names no stage is skipped, and so is a meeting without its two ships.
     **/
    void add( unsigned entry, const std::string &tag, const std::string &file )
    {
        for ( size_t from = 0; from < tag.size(); )
        {
            size_t to = tag.find( ',', from );
            if ( to == std::string::npos )
                to = tag.size();
            const std::string part = tag.substr( from, to - from );
            from = to + 1;
            const size_t colon = part.find( ':' );
            if ( colon == std::string::npos || colon + 1 >= part.size() )
                continue;
            std::string  word = part.substr( 0, colon );
            const size_t at = word.find( '@' );
            Berth        b;
            b.leg.entry = entry;
            b.leg.file = file;
            if ( at != std::string::npos )
            {
                b.leg.at = static_cast<float>( std::atof( word.c_str() + at + 1 ) );
                word.resize( at );
            }
            b.leg.stage = stageOf( word );
            if ( b.leg.stage < 0 )
                continue;
            const std::string who = part.substr( colon + 1 );
            const size_t      plus = who.find( '+' );
            if ( ( b.leg.stage == Meet ) != ( plus != std::string::npos ) || plus == 0 || plus + 1 == who.size() )
                continue;
            b.ship = shipIndex( who.substr( 0, plus ) );
            b.leg.met = b.leg.stage == Meet ? shipIndex( who.substr( plus + 1 ) ) : -1;
            if ( b.leg.stage == Meet && ( b.ship < 0 || b.leg.met < 0 || b.ship == b.leg.met ) )
                continue;
            b.leg.strange = b.ship < 0;
            m_berths.push_back( b );
            m_mustered = false;
        }
    }
    /**  Adds a scene of the long route.
     *
     * @param entry  Its index. (in)
     * @param tag    The attribute `route`: "4:Ship" the fourth of her own scenes, "5@0.4:Ship" with the progress at
     *               which its event happens, "way:Ship" (or another stage) a scene of hers that may stand between
     *               them. (in)
     * @param file   Its shader file name. (in)
     **/
    void addLong( unsigned entry, const std::string &tag, const std::string &file )
    {
        const size_t colon = tag.find( ':' );
        if ( colon == std::string::npos || colon + 1 >= tag.size() )
            return;
        std::string  word = tag.substr( 0, colon );
        const size_t at = word.find( '@' );
        Berth        b;
        b.leg.entry = entry;
        b.leg.file = file;
        if ( at != std::string::npos )
        {
            b.leg.at = static_cast<float>( std::atof( word.c_str() + at + 1 ) );
            word.resize( at );
        }
        b.place = std::atoi( word.c_str() );
        b.leg.stage = b.place > 0 ? stageOfPlace( b.place ) : stageOf( word );
        if ( b.leg.stage < 0 )
            return;
        b.ship = shipIndex( tag.substr( colon + 1 ) );
        if ( b.ship >= 0 )
            m_long.push_back( b );
    }
    /**  How rarely the long route comes.
     *
     * @param hours  Hours of show between two of them, at least; 0: never. (in)
     **/
    void setLongRoute( float hours ) { m_longGap = hours > 0.f ? 3600.0 * hours : 0.0; }
    /**  How long the show has run.
     *
     * @param secs  Seconds, never fewer than before. (in)
     **/
    void setClock( double secs ) { m_clock = secs; }
    /**  How often a voyage begins on its own.
     *
     * @param percent  Percent of the scheduler's rolls that become one once the gap is over; 0: no voyages at all. (in)
     **/
    void setRate( float percent ) { m_rate = percent > 0.f ? percent : 0.f; }
    /**  Whether the ships have stories (where the preset has the scenes for them); without, every voyage stands alone.
     *
     * @param on  True (the default): they have. (in)
     **/
    void setStories( bool on ) { m_tell = on; }
    /**  Whether voyages are chapters of stories in this preset.
     *
     * @return
     *   True if stories are on and enough ships can tell one (Fleet).  Known after restore() or the first begin().
     **/
    bool telling() const { return m_tell && static_cast<int>( m_fleet.size() ) >= Fleet; }
    /**  Whether a scene entry belongs to voyages at all.
     *
     * @param entry  Its index. (in)
     *
     * @return
     *   True if add() was called for it.
     **/
    bool knows( unsigned entry ) const
    {
        for ( const Berth &b : m_berths )
            if ( b.leg.entry == entry )
                return true;
        return false;
    }
    /**  Where the stories stand, for the memory that survives a restart.
     *
     * @return
     *   "Ship:chapter" per ship with a story -- the chapter that comes next, or "rests" for a story that is over -- in
     *   the order in which they were told last, the longest wait first.  Where the preset has the long route, last
     *   "LongRoute:minutes", the show since the last one.
     **/
    std::vector<std::string> stories() const
    {
        std::vector<std::string> list;
        for ( const Story &s : m_stories )
            list.push_back( m_ships[s.ship] + ":" + recipe( s.next ).word );
        if ( !m_long.empty() && m_longSeen )
            list.push_back( "LongRoute:" + std::to_string( static_cast<int>( ( m_clock - m_longLast ) / 60.0 ) ) );
        return list;
    }
    /**  Takes over where the stories stood; call it after the last add() and after setStories().
     *
     * @param list  What stories() gave in an earlier run. (in)
     *
     * A ship or a chapter this preset does not know (any more) is left out, and so is a ship named twice.
     **/
    void restore( const std::vector<std::string> &list )
    {
        muster();
        m_stories.clear();
        m_changed = false;
        for ( const std::string &item : list )
            if ( item.compare( 0, 10, "LongRoute:" ) == 0 && !m_longSeen )
            {
                m_longSeen = true;
                m_longLast = m_clock - 60.0 * std::max( std::atoi( item.c_str() + 10 ), 0 );
            }
        if ( !telling() )
            return;
        for ( const std::string &item : list )
        {
            const size_t colon = item.rfind( ':' );
            if ( colon == std::string::npos )
                continue;
            const auto name = std::find( m_ships.begin(), m_ships.end(), item.substr( 0, colon ) );
            const int  ship = name == m_ships.end() ? -1 : static_cast<int>( name - m_ships.begin() );
            int        next = 0;
            while ( next <= Chapters && item.compare( colon + 1, std::string::npos, recipe( next ).word ) != 0 )
                ++next;
            if ( next <= Chapters && std::find( m_fleet.begin(), m_fleet.end(), ship ) != m_fleet.end()
                 && !story( ship ) )
                m_stories.push_back( Story{ ship, next } );
        }
        // The ships at the end of the list told last: they do not go first today.
        m_rested.clear();
        const int n = static_cast<int>( m_stories.size() );
        for ( int i = std::max( n - between(), 0 ); i < n; ++i )
            m_rested.push_back( m_stories[i].ship );
    }
    /**  Whether a story has gone on since the last call.
     *
     * @return
     *   True once per change: stories() is worth storing again.
     **/
    bool takeChange()
    {
        const bool was = m_changed;
        m_changed = false;
        return was;
    }
    /**  Counts a scene that has come on screen, for the gap between voyages. */
    void noteShown()
    {
        ++m_shown;
        if ( m_pos < 0 )
            ++m_since;
    }
    /**  The scheduler rolled scene @p rolled: perhaps a voyage begins here instead.
     *
     * @param rolled  The entry rolled. (in)
     * @param fit     How well an entry fits now (Fit). (in)
     * @param uni     A uniform random number 0..1, a new one with every call. (in)
     *
     * @return
     *   The entry of the first scene, or -1: no voyage (the last one is too recent, the dice said no, or no ship has a
     *   route that fits).
     *
     * With stories (telling()) it is the next chapter of the one that has waited longest, or a new story (tell()).
     * Without, the rolled scene's ship goes first, then the others in a random order; those without a jump of their own
     * come last.  Where the long route is due (longDue()) it goes before all of them.
     **/
    int begin( unsigned rolled, const std::function<int( unsigned )> &fit, const std::function<float()> &uni )
    {
        const bool due = longDue();
        if ( ( m_berths.empty() && !due ) || m_rate <= 0.f || m_since < Gap
             || uni() * 100.f >= ( knows( rolled ) || ( due && ofLong( rolled ) ) ? static_cast<float>( Chance )
                                                                                  : m_rate ) )
            return -1;
        muster();
        // How well every scene fits now, asked once for all that follows.
        for ( size_t i = 0; i < m_berths.size(); ++i )
            m_fits[i] = i > 0 && m_berths[i].leg.entry == m_berths[i - 1].leg.entry ? m_fits[i - 1]
                                                                                    : fit( m_berths[i].leg.entry );
        if ( const int first = due ? beginLong( fit, uni ) : -1; first >= 0 )
            return first;
        if ( telling() )
            return tell( rolled, uni );
        std::vector<int> order;
        for ( int s = 0; s < static_cast<int>( m_ships.size() ); ++s )
            order.push_back( s );
        shuffle( order, uni );
        for ( const Berth &b : m_berths )
            if ( b.leg.entry == rolled && b.ship >= 0 )
                order.insert( order.begin(), b.ship );
        std::stable_partition( order.begin(), order.end(),
                               [this]( int ship )
        {
            return std::any_of( m_berths.begin(), m_berths.end(), [ship]( const Berth &b )
            { return b.ship == ship && b.leg.stage == Jump; } );
        } );
        for ( const int ship : order )
        {
            if ( std::find( m_rested.begin(), m_rested.end(), ship ) != m_rested.end() )
                continue;
            const std::vector<Leg> r = route( ship, uni );
            if ( !r.empty() )
                return setOut( r, ship, -1, Jump );
        }
        return -1;
    }
    /**  Follows the route: scene @p act is on screen for its solo.
     *
     * @param act  The entry on screen. (in)
     *
     * @return
     *   The entry to come after it, or -1 when no voyage is under way (any more): the last scene has come on screen, or
     *   @p act is no part of the route (a jump by hand, a drop's own scene before the voyage had begun).
     *
     * With its turning point on screen a chapter is told; one that was broken off before comes again.
     **/
    int follow( unsigned act )
    {
        if ( m_route.empty() )
            return -1;
        for ( int i = std::max( m_pos, 0 ); i < static_cast<int>( m_route.size() ); ++i )
        {
            if ( m_route[i].entry != act )
                continue;
            if ( m_pos < 0 )
            {
                ++m_count;
                m_apart = met().empty() ? m_apart + 1 : 0;
            }
            if ( i > m_pos )
                noteLeg( i );
            m_pos = i;
            if ( m_longOn )
                m_turn = nextLeap( i );
            if ( i + 1 < static_cast<int>( m_route.size() ) )
                return static_cast<int>( m_route[i + 1].entry );
            break;
        }
        // Over: the last scene is on, or the show went somewhere else.
        if ( m_pos >= 0 )
        {
            m_rested.push_back( m_ship );
            while ( static_cast<int>( m_rested.size() ) > ShipRest )
                m_rested.pop_front();
            m_since = 0;
            if ( m_longOn )
            {
                // Broken off before the first leap it was none: it comes again after some minutes.
                const int first = nextLeap( -1 );
                m_longSeen = true;
                m_longLast = first < 0 || m_pos >= first ? m_clock : m_clock - m_longGap + 60.0 * LongFirst;
                m_changed = true;
            }
        }
        m_longOn = false;
        m_route.clear();
        m_pos = -1;
        m_turn = -1;
        m_chapter = -1;
        return -1;
    }
    /**  Whether a voyage is under way: its first scene has come on screen, and its last has not.
     *
     * @return
     *   True between the two.
     **/
    bool underWay() const { return m_pos >= 0; }
    /**  How long a scene of the long route stands before the music may end it.
     *
     * @param act  The entry on screen. (in)
     *
     * @return
     *   Seconds: four fifths of its share of the half hour; 0 when it is no scene of a long route.
     *
     * With music that turns every half minute the whole tale would be over in ten.
     **/
    float longStay( unsigned act ) const
    {
        return m_longOn && m_pos >= 0 && m_route[m_pos].entry == act
                   ? 0.8f * 60.f * static_cast<float>( LongMinutes ) / static_cast<float>( m_route.size() )
                   : 0.f;
    }
    /**  The same for a scene that is on screen or still to come.
     *
     * @param entry  The entry. (in)
     *
     * @return
     *   Seconds; 0 when it is no scene of a long route.
     **/
    float longStayOf( unsigned entry ) const
    {
        return m_longOn && ( ahead( entry ) || ( m_pos >= 0 && m_route[m_pos].entry == entry ) )
                   ? 0.8f * 60.f * static_cast<float>( LongMinutes ) / static_cast<float>( m_route.size() )
                   : 0.f;
    }
    /**  Whether an entry is a scene still to come of the route (also of one that has not begun).
     *
     * @param entry  The entry. (in)
     *
     * @return
     *   True if it is.
     **/
    bool ahead( unsigned entry ) const
    {
        for ( size_t i = static_cast<size_t>( m_pos + 1 ); i < m_route.size(); ++i )
            if ( m_route[i].entry == entry )
                return true;
        return false;
    }
    /**  The scene a drop goes to: the leap, or the strange place when the route has no jump; in a story the turning
     * point of its chapter -- the leap, the first sight of the strange place, the accident, the yard, the berth.
     *
     * @return
     *   Its entry, or -1: no voyage under way, or that scene is on or behind (on the long route also: far ahead).
     **/
    int leap() const
    {
        return m_pos >= 0 && m_turn > m_pos && ( !m_longOn || m_turn - m_pos <= LeapReach )
                   ? static_cast<int>( m_route[m_turn].entry )
                   : -1;
    }
    /**  The progress at which a scene of the route has its event.
     *
     * @param entry  The scene's entry. (in)
     *
     * @return
     *   0..1; 0 when it names none, or is no part of the route.
     **/
    float eventAt( unsigned entry ) const
    {
        for ( const Leg &l : m_route )
            if ( l.entry == entry )
                return l.at;
        return 0.f;
    }
    /**  Voyages begun so far (their first scene came on screen).
     *
     * @return
     *   The count since clear().
     **/
    int count() const { return m_count; }
    /**  The route as text, for the log and the scene plan.
     *
     * @return
     *   "Ship: a.frag > b.frag > ..."; empty without a route.
     **/
    std::string text() const
    {
        if ( m_route.empty() )
            return std::string();
        std::string t = m_ships[m_ship] + ":";
        for ( size_t i = 0; i < m_route.size(); ++i )
            t += ( i ? " > " : " " ) + m_route[i].file;
        return t;
    }
    /**  The chapter the route tells.
     *
     * @return
     *   Its name ("departure", "passage", "abroad", "trouble", "repair", "homeward", "arrival"; "route" for the long
     *   route); empty for a voyage that stands alone, or without a route.
     **/
    std::string chapter() const
    {
        if ( m_route.empty() )
            return std::string();
        return m_longOn ? "route" : m_chapter < 0 ? ""
                                                  : recipe( m_chapter ).word;
    }
    /**  The ship met on this route.
     *
     * @return
     *   Her name; empty when the route meets none.
     **/
    std::string met() const
    {
        for ( const Leg &l : m_route )
            if ( l.met >= 0 )
                return m_ships[l.met];
        return std::string();
    }

private:
    /** A scene entry with its place in a voyage. */
    struct Berth
    {
        Leg leg;       ///< The scene.
        int ship = -1; ///< Index into m_ships; -1: fits every ship.
        int place = 0; ///< On the long route: which of its own scenes, 1..LongOwn; 0: one that may stand between them.
    };
    /** Where a ship's story stands. */
    struct Story
    {
        int ship = -1; ///< Index into m_ships.
        int next = 0;  ///< The chapter that comes next; Chapters: the story is over, and she rests.
    };
    /** Whom a scene in a chapter shows. */
    enum Who
    {
        Hers,   ///< The ship.
        Either, ///< No ship, six times in ten, or the ship; the other when there is none.
        Nobody  ///< No ship.
    };
    /** Places in a chapter: it has five scenes at most. */
    static const int Places = 5;
    /** One place in a chapter. */
    struct Place
    {
        int stage; ///< The stage its scene belongs to (Stage).
        int who;   ///< Whom it shows (Who).
        int rank;  ///< 0: the chapter needs it; 1..4: filled in this order until the chapter has its length.
    };
    /** A chapter: its scenes, in the order they are shown. */
    struct Recipe
    {
        const char *word;           ///< Its name in the memory and the scene plan.
        int         turn;           ///< The stage that is its point: a drop goes to the first scene of it.
        Place       places[Places]; ///< The scenes.
    };

    /**  The chapters' recipes.
     *
     * @param c  The chapter; Chapters gives the name of a story that is over. (in)
     *
     * @return
     *   The recipe.
     *
     * Of a chapter's scenes at most one shows no ship, of five two (chapterOf()).
     **/
    static const Recipe &recipe( int c )
    {
        static const Recipe Table[Chapters + 1] = {
            { "departure",
              Way,
              { { Depart, Nobody, 1 }, { Depart, Hers, 0 }, { Way, Hers, 0 }, { Way, Either, 2 }, { Way, Hers, 3 } } },
            { "passage",
              Jump,
              { { Way, Hers, 0 }, { Way, Either, 1 }, { Way, Hers, 3 }, { Jump, Hers, 0 }, { Far, Hers, 2 } } },
            { "abroad",
              Far,
              { { Way, Nobody, 2 }, { Far, Hers, 0 }, { Far, Hers, 0 }, { Far, Either, 1 }, { Far, Either, 3 } } },
            { "trouble",
              Trouble,
              { { Way, Hers, 1 },
                { Trouble, Hers, 0 },
                { Trouble, Hers, 3 },
                { Adrift, Nobody, 2 },
                { Adrift, Hers, 0 } } },
            { "repair",
              Repair,
              { { Repair, Hers, 0 },
                { Repair, Nobody, 1 },
                { Repair, Hers, 2 },
                { Repair, Nobody, 4 },
                { Way, Hers, 3 } } },
            { "homeward",
              Jump,
              { { Far, Hers, 3 }, { Way, Hers, 0 }, { Way, Either, 1 }, { Jump, Hers, 0 }, { Way, Hers, 2 } } },
            { "arrival",
              Arrive,
              { { Way, Hers, 1 },
                { Way, Either, 3 },
                { Arrive, Hers, 0 },
                { Arrive, Nobody, 2 },
                { Arrive, Nobody, 4 } } },
            { "rests", Arrive, {} } };
        return Table[c < 0 ? 0 : ( c > Chapters ? static_cast<int>( Chapters ) : c )];
    }
    /**  The stage a word names.
     *
     * @param word  The word. (in)
     *
     * @return
     *   The stage; -1: none.
     **/
    static int stageOf( const std::string &word )
    {
        static const char *Names[] = { "depart", "way", "jump", "far", "trouble", "adrift", "repair", "arrive",
                                       "meet" };
        const auto         stage = std::find( std::begin( Names ), std::end( Names ), word );
        return stage == std::end( Names ) ? -1 : static_cast<int>( stage - std::begin( Names ) );
    }

    // ---- The long route ----

    /** One scene of the long route's plan. */
    struct Stop
    {
        int place; ///< Which of its own scenes, 1..LongOwn; 0: another one between them.
        int stage; ///< The stage it belongs to (Stage).
        int who;   ///< Whom one between them shows (Who).
        int rank;  ///< The order in which those between them are filled in.
    };
    static const int Stops = 18; ///< Scenes in the plan.

    /**  The long route's plan.
     *
     * @return
     *   Stops scenes, in the order they are shown.
     **/
    static const Stop *longPlan()
    {
        static const Stop Plan[Stops] = {
            { 0, Depart, Nobody, 3 }, // the last hour on the dock
            { 1, Depart, Hers, 0 },   // she casts off
            { 2, Way, Hers, 0 },      // the tugs
            { 0, Way, Hers, 1 },      //
            { 3, Way, Hers, 0 },      // weeks aboard
            { 0, Way, Nobody, 4 },    //
            { 4, Way, Hers, 0 },      // the vanes
            { 5, Jump, Hers, 0 },     // the leap
            { 6, Far, Hers, 0 },      // between
            { 0, Jump, Hers, 0 },     // she falls out, a filler no route goes without if the preset has it
            { 7, Far, Hers, 0 },      // the decks wake
            { 0, Far, Hers, 2 },      //
            { 8, Arrive, Hers, 0 },   // the foreign harbour
            { 0, Depart, Nobody, 6 }, // its dockside
            { 9, Arrive, Hers, 0 },   // unloading
            { 10, Way, Hers, 0 },     // home, empty
            { 0, Way, Either, 7 },    //
            { 0, Arrive, Nobody, 5 }  // lights at home
        };
        return Plan;
    }
    /**  The stage of one of the long route's own scenes.
     *
     * @param place  Which one, 1..LongOwn. (in)
     *
     * @return
     *   The stage; -1: there is no such place.
     **/
    static int stageOfPlace( int place )
    {
        for ( int i = 0; i < Stops; ++i )
            if ( longPlan()[i].place == place )
                return longPlan()[i].stage;
        return -1;
    }
    /**  Whether an entry belongs to the long route.
     *
     * @param entry  Its index. (in)
     *
     * @return
     *   True if addLong() took it.
     **/
    bool ofLong( unsigned entry ) const
    {
        return std::any_of( m_long.begin(), m_long.end(), [entry]( const Berth &b )
        { return b.leg.entry == entry; } );
    }
    /**  Whether the time has come for the long route.
     *
     * @return
     *   True if the preset has scenes of it and the last one is long enough ago.
     **/
    bool longDue() const
    {
        if ( m_long.empty() || m_longGap <= 0.0 )
            return false;
        return m_longSeen ? m_clock - m_longLast >= m_longGap : m_clock >= std::min( 60.0 * LongFirst, m_longGap );
    }
    /**  The next leap of the route after a scene.
     *
     * @param i  The scene's index in the route. (in)
     *
     * @return
     *   The leap's, or -1.
     **/
    int nextLeap( int i ) const
    {
        for ( int k = i + 1; k < static_cast<int>( m_route.size() ); ++k )
            if ( m_route[k].stage == Jump )
                return k;
        return -1;
    }
    /**  Writes the long route.
     *
     * @param fit  How well an entry fits now (Fit). (in)
     * @param uni  A uniform random number 0..1, a new one with every call. (in)
     *
     * @return
     *   The entry of its first scene, or -1: too many of its scenes were on a moment ago, or the leap was.
     **/
    int beginLong( const std::function<int( unsigned )> &fit, const std::function<float()> &uni )
    {
        std::vector<int> ships;
        for ( const Berth &b : m_long )
            if ( std::find( ships.begin(), ships.end(), b.ship ) == ships.end() )
                ships.push_back( b.ship );
        shuffle( ships, uni );
        const Stop *plan = longPlan();
        for ( const int ship : ships )
        {
            // Her scene for a stop that fits best, a random one of several; never a shader file twice.
            std::vector<const Berth *> r( Stops, nullptr );
            const auto                 hers = [&]( const Stop &s ) -> const Berth *
            {
                std::vector<const Berth *> best;
                int                        top = No;
                for ( const Berth &b : m_long )
                {
                    if ( b.ship != ship || b.place != s.place || b.leg.stage != s.stage
                         || std::any_of( r.begin(), r.end(), [&b]( const Berth *l )
                    { return l && l->leg.file == b.leg.file; } ) )
                        continue;
                    const int f = fit( b.leg.entry );
                    if ( f <= No || f < top )
                        continue;
                    if ( f > top )
                        best.clear();
                    top = f;
                    best.push_back( &b );
                }
                return best.empty() ? nullptr : best[below( best.size(), uni )];
            };
            int  own = 0;
            bool leaps = false;
            for ( int i = 0; i < Stops; ++i )
                if ( plan[i].rank == 0 && ( r[i] = hers( plan[i] ) ) && plan[i].place > 0 )
                {
                    ++own;
                    leaps = leaps || plan[i].stage == Jump;
                }
            if ( own < LongNeeded || !leaps )
                continue;
            // As many between them as make half an hour at the pace the show has had so far; faster than longStay()
            // and a fade it does not go here.
            const double pace = m_shown > 3 ? std::clamp( m_clock / m_shown, 105.0, 240.0 ) : 105.0;
            int          want = std::clamp( static_cast<int>( 60.0 * LongMinutes / pace + 0.5 ) - own - 1, 2, 7 );
            for ( int rank = 1; rank < Stops && want > 0; ++rank )
                for ( int i = 0; i < Stops; ++i )
                {
                    if ( plan[i].rank != rank )
                        continue;
                    if ( plan[i].who != Nobody )
                        r[i] = hers( plan[i] );
                    if ( !r[i] && plan[i].who != Hers )
                        r[i] = pick( r, plan[i].stage, -1, false, uni );
                    want -= r[i] ? 1 : 0;
                }
            r.erase( std::remove( r.begin(), r.end(), static_cast<const Berth *>( nullptr ) ), r.end() );
            const int first = setOut( legs( r ), ship, -1, Jump );
            m_longOn = true;
            return first;
        }
        return -1;
    }
    /**  A ship's index, added when it is new.
     *
     * @param name  Its name; "*" is no ship. (in)
     *
     * @return
     *   The index, or -1 for "*".
     **/
    int shipIndex( const std::string &name )
    {
        if ( name == "*" )
            return -1;
        const auto it = std::find( m_ships.begin(), m_ships.end(), name );
        if ( it != m_ships.end() )
            return static_cast<int>( it - m_ships.begin() );
        m_ships.push_back( name );
        return static_cast<int>( m_ships.size() ) - 1;
    }
    /**  A random index.
     *
     * @param n    How many there are, at least 1. (in)
     * @param uni  A uniform random number 0..1. (in)
     *
     * @return
     *   0..n-1.
     **/
    static size_t below( size_t n, const std::function<float()> &uni )
    {
        return std::min( static_cast<size_t>( uni() * static_cast<float>( n ) ), n - 1 );
    }
    /**  Puts ships into a random order.
     *
     * @param ships  The ships. (inout)
     * @param uni    A uniform random number 0..1. (in)
     **/
    static void shuffle( std::vector<int> &ships, const std::function<float()> &uni )
    {
        for ( size_t i = ships.size(); i > 1; --i )
            std::swap( ships[i - 1], ships[below( i, uni )] );
    }
    /**  Picks a scene of a stage: the one that fits best, a random one of several.
     *
     * @param r      The scenes chosen so far; an empty place is null. (in)
     * @param stage  The stage wanted. (in)
     * @param ship   The ship it shows, -1: none. (in)
     * @param ever   Any scene will do that is not banned, however recently it was on (canTell()). (in)
     * @param uni    A uniform random number 0..1. (in)
     *
     * @return
     *   The scene, or null: never a shader file twice in a route.
     **/
    const Berth *pick( const std::vector<const Berth *> &r, int stage, int ship, bool ever,
                       const std::function<float()> &uni ) const
    {
        std::vector<const Berth *> best;
        int                        top = No;
        for ( size_t i = 0; i < m_berths.size(); ++i )
        {
            const Berth &b = m_berths[i];
            if ( b.leg.stage != stage || b.ship != ship )
                continue;
            if ( std::any_of( r.begin(), r.end(), [&b]( const Berth *l )
            { return l && l->leg.file == b.leg.file; } ) )
                continue;
            const int f = ever && m_fits[i] > Never ? static_cast<int>( Fresh ) : m_fits[i];
            if ( f <= No || f < top )
                continue;
            if ( f > top )
                best.clear();
            top = f;
            best.push_back( &b );
        }
        return best.empty() ? nullptr : best[below( best.size(), uni )];
    }
    /**  Picks a scene for one stage of a ship's route and appends it.
     *
     * @param r      The route so far. (inout)
     * @param stage  The stage wanted. (in)
     * @param ship   The ship; -1: a scene that shows none. (in)
     * @param uni    A uniform random number 0..1. (in)
     *
     * @return
     *   True if there was one: never a shader file twice in a route, and one outside the no-repeat memory if possible.
     **/
    bool append( std::vector<const Berth *> &r, int stage, int ship, const std::function<float()> &uni ) const
    {
        const Berth *b = pick( r, stage, ship, false, uni );
        if ( b )
            r.push_back( b );
        return b != nullptr;
    }
    /**  The scenes of a route.
     *
     * @param r  The entries chosen. (in)
     *
     * @return
     *   Their legs.
     **/
    static std::vector<Leg> legs( const std::vector<const Berth *> &r )
    {
        std::vector<Leg> l;
        for ( const Berth *b : r )
            l.push_back( b->leg );
        return l;
    }
    /**  Takes a route.
     *
     * @param r        Its scenes. (in)
     * @param ship     Its ship. (in)
     * @param chapter  The chapter it tells, -1: none. (in)
     * @param turn     The stage a drop goes to: the first scene of it, or of a later stage. (in)
     *
     * @return
     *   The entry of its first scene.
     **/
    int setOut( const std::vector<Leg> &r, int ship, int chapter, int turn )
    {
        m_route = r;
        m_ship = ship;
        m_chapter = chapter;
        m_pos = -1;
        const auto at = std::find_if( r.begin(), r.end(), [chapter, turn]( const Leg &l )
        { return chapter < 0 ? l.stage >= turn : l.stage == turn; } );
        m_turn = at == r.end() ? -1 : static_cast<int>( at - r.begin() );
        return static_cast<int>( m_route.front().entry );
    }
    /**  Writes a route for a ship's single voyage.
     *
     * @param ship  The ship. (in)
     * @param uni   A uniform random number 0..1. (in)
     *
     * @return
     *   Three to five scenes in the stages' order, or an empty route when the ship has too few that fit: at least
     *   three scenes, all but one of them (of five: all but two) showing the ship, one before the leap and one at the
     *   other end.
     **/
    std::vector<Leg> route( int ship, const std::function<float()> &uni ) const
    {
        const float                size = uni();
        const int                  want = size < 0.2f ? 3 : ( size < 0.6f ? 4 : 5 );
        int                        strangers = want == 5 ? 2 : 1; // scenes without the ship
        std::vector<const Berth *> r;
        // One scene of a stage: the ship's own, or now and then (or in need) one that shows no ship.
        const auto one = [&]( int stage )
        {
            const bool first = strangers > 0 && stage < Jump && uni() < 0.35f;
            if ( first && append( r, stage, -1, uni ) )
                --strangers;
            else if ( append( r, stage, ship, uni ) )
                return true;
            else if ( strangers > 0 && !first && append( r, stage, -1, uni ) )
                --strangers;
            else
                return false;
            return true;
        };
        const bool out = ( want > 3 || uni() < 0.5f ) && one( Depart );
        if ( ( want > 3 || !out ) && !one( Way ) && !out )
            return {};
        const bool twice = want == 5 && uni() < 0.6f && one( Way );
        const bool jumped = one( Jump );
        if ( !one( Far ) )
            return {};
        if ( ( want == 5 && !twice ) || !jumped )
            one( Far );
        if ( r.size() < 3 )
            return {};
        const int own = static_cast<int>( std::count_if( r.begin(), r.end(), [ship]( const Berth *b )
        { return b->ship == ship; } ) );
        return own >= static_cast<int>( r.size() ) - ( r.size() >= 5 ? 2 : 1 ) ? legs( r ) : std::vector<Leg>();
    }

    // ---- Stories ----

    /**  Finds the ships that can tell a story here: those with the scenes for at least MinTold chapters. */
    void muster()
    {
        if ( m_mustered )
            return;
        m_mustered = true;
        m_fits.assign( m_berths.size(), Fresh );
        m_fleet.clear();
        for ( int ship = 0; ship < static_cast<int>( m_ships.size() ); ++ship )
        {
            int told = 0;
            for ( int c = 0; c < Chapters; ++c )
                told += canTell( ship, c ) ? 1 : 0;
            if ( told >= MinTold )
                m_fleet.push_back( ship );
        }
    }
    /**  A ship's story.
     *
     * @param ship  The ship. (in)
     *
     * @return
     *   Where it stands; null when she has none (she never told a chapter, or has rested long enough).
     **/
    Story *story( int ship )
    {
        const auto it = std::find_if( m_stories.begin(), m_stories.end(), [ship]( const Story &s )
        { return s.ship == ship; } );
        return it == m_stories.end() ? nullptr : &*it;
    }
    /**  How many stories run side by side: half the fleet, at least two, at most MaxRunning.
     *
     * @return
     *   The number.
     **/
    int running() const
    {
        return std::clamp( static_cast<int>( m_fleet.size() ) / 2, 2, static_cast<int>( MaxRunning ) );
    }
    /**  Other ships' voyages between two chapters of a story, at least.
     *
     * @return
     *   Between, or less when only two stories run.
     **/
    int between() const { return std::min( static_cast<int>( Between ), running() - 1 ); }
    /**  Whether a ship travelled a moment ago.
     *
     * @param ship  The ship. (in)
     *
     * @return
     *   True if it was one of the last between() voyages.
     **/
    bool lately( int ship ) const
    {
        const int n = static_cast<int>( m_rested.size() );
        for ( int i = std::max( n - between(), 0 ); i < n; ++i )
            if ( m_rested[i] == ship )
                return true;
        return false;
    }
    /**  Whether a ship is on her way and well: she has cast off, she is not home yet, and she does not drift.
     *
     * @param ship  The ship. (in)
     *
     * @return
     *   True if she may be met.
     **/
    bool atLarge( int ship )
    {
        const Story *s = story( ship );
        return s && s->next > Departure && s->next < Chapters && s->next != Refit;
    }
    /**  Writes a chapter for a ship.
     *
     * @param ship  The ship. (in)
     * @param c     The chapter. (in)
     * @param ever  Any scene will do that is not banned, however recently it was on (canTell()). (in)
     * @param uni   A uniform random number 0..1. (in)
     *
     * @return
     *   Three to five scenes in the recipe's order, or none when a scene it needs is missing or was on a moment ago.
     *   At most one of them (of five: two) shows no ship.
     **/
    std::vector<const Berth *> chapterOf( int ship, int c, bool ever, const std::function<float()> &uni ) const
    {
        const float                size = uni();
        const int                  want = size < 0.2f ? 3 : ( size < 0.6f ? 4 : 5 );
        std::vector<const Berth *> r( Places, nullptr );
        int                        n = 0, strangers = 0;
        for ( int rank = 0; rank < Places; ++rank )
            for ( int i = 0; i < Places; ++i )
            {
                const Place &p = recipe( c ).places[i];
                if ( p.rank != rank || ( rank > 0 && n >= want ) )
                    continue;
                const bool   spare = strangers == 0 || ( strangers == 1 && n == Places - 1 );
                const bool   first = p.who == Nobody || ( p.who == Either && uni() < 0.6f );
                const Berth *b = first && spare ? pick( r, p.stage, -1, ever, uni ) : nullptr;
                if ( !b && p.who != Nobody )
                    b = pick( r, p.stage, ship, ever, uni );
                if ( !b && !first && p.who == Either && spare )
                    b = pick( r, p.stage, -1, ever, uni );
                if ( !b && rank == 0 )
                    return {};
                if ( !b )
                    continue;
                r[i] = b;
                ++n;
                strangers += b->ship < 0 ? 1 : 0;
            }
        r.erase( std::remove( r.begin(), r.end(), static_cast<const Berth *>( nullptr ) ), r.end() );
        return n >= 3 ? r : std::vector<const Berth *>();
    }
    /**  Whether the preset has the scenes for a chapter of a ship, whenever they were on last.
     *
     * @param ship  The ship. (in)
     * @param c     The chapter. (in)
     *
     * @return
     *   True if it has: the chapter may have to wait, but it will come.
     **/
    bool canTell( int ship, int c ) const
    {
        for ( const float dice : { 0.1f, 0.35f, 0.62f, 0.9f } ) // a choice may take the file another place needs
            if ( !chapterOf( ship, c, true, [dice]()
            { return dice; } )
                      .empty() )
                return true;
        return false;
    }
    /**  The chapter a ship tells next.
     *
     * @param ship  The ship. (in)
     *
     * @return
     *   The chapter; one the preset has no scenes for is passed over, and Chapters says that none is left.
     **/
    int nextOf( int ship )
    {
        const Story *s = story( ship );
        int          c = s ? s->next : static_cast<int>( Departure );
        while ( c < Chapters && !canTell( ship, c ) )
            ++c;
        return c;
    }
    /**  Lets a ship meet another whose story runs, if a scene shows the two: it takes the place of a scene under way.
     *
     * @param r     The chapter's scenes. (inout)
     * @param ship  The ship. (in)
     * @param uni   A uniform random number 0..1. (in)
     **/
    void encounter( std::vector<Leg> &r, int ship, const std::function<float()> &uni )
    {
        int at = -1; // the last scene under way, one that shows no ship before one of hers
        for ( int i = 0; i < static_cast<int>( r.size() ); ++i )
            if ( r[i].stage == Way && ( at < 0 || r[i].strange || !r[at].strange ) )
                at = i;
        if ( at < 0 )
            return;
        std::vector<const Berth *> best;
        int                        top = No;
        for ( size_t k = 0; k < m_berths.size(); ++k )
        {
            const Berth &b = m_berths[k];
            if ( b.leg.stage != Meet || ( b.ship != ship && b.leg.met != ship )
                 || !atLarge( b.ship == ship ? b.leg.met : b.ship ) || m_fits[k] <= No || m_fits[k] < top )
                continue;
            bool twice = false;
            for ( int i = 0; i < static_cast<int>( r.size() ); ++i )
                twice = twice || ( i != at && r[i].file == b.leg.file );
            if ( twice )
                continue;
            if ( m_fits[k] > top )
                best.clear();
            top = m_fits[k];
            best.push_back( &b );
        }
        if ( best.empty() )
            return;
        const Berth &b = *best[below( best.size(), uni )];
        r[at] = b.leg;
        r[at].stage = Way;
        r[at].met = b.ship == ship ? b.leg.met : b.ship;
    }
    /**  Puts the first stories under way when there is no memory yet, each at another chapter: begun together they
     * would all cast off in the first hour of the evening, and all be in trouble in the fourth.
     *
     * @param uni  A uniform random number 0..1. (in)
     *
     * The first of them casts off; from one to the next it is a step of every second one, so that voyages that follow
     * each other are far apart in their stories.
     **/
    void spread( const std::function<float()> &uni )
    {
        std::vector<int> ships = m_fleet;
        shuffle( ships, uni );
        const int n = running();
        for ( int odd = 0; odd < 2; ++odd )
            for ( int k = odd; k < n; k += 2 )
                m_stories.push_back( Story{ ships[k], k * Chapters / n } );
    }
    /**  Tells the next chapter: of the story that has waited longest, or the first of a new one.
     *
     * @param rolled  The entry the scheduler rolled: a new story takes its ship if she has none. (in)
     * @param uni     A uniform random number 0..1. (in)
     *
     * @return
     *   The entry of its first scene, or -1: every ship has to wait for scenes that were on a moment ago.
     *
     * When a story has ended, a new one begins before the others go on with the chance of its place among them
     * (running()), at the latest when none of them can.
     **/
    int tell( unsigned rolled, const std::function<float()> &uni )
    {
        if ( m_stories.empty() )
            spread( uni );
        std::vector<int> order, idle;
        int              open = running();
        for ( const Story &s : m_stories )
            if ( s.next < Chapters )
            {
                --open;
                if ( !lately( s.ship ) )
                    order.push_back( s.ship );
            }
        if ( open > 0 )
        {
            for ( const int ship : m_fleet )
                if ( !story( ship ) && !lately( ship ) )
                    idle.push_back( ship );
            shuffle( idle, uni );
            if ( uni() < 0.5f ) // one that can meet a ship under way
                std::stable_partition( idle.begin(), idle.end(), [this]( int ship )
                {
                    return std::any_of( m_berths.begin(), m_berths.end(), [this, ship]( const Berth &b )
                    {
                        return b.leg.stage == Meet && ( b.ship == ship || b.leg.met == ship )
                               && atLarge( b.ship == ship ? b.leg.met : b.ship );
                    } );
                } );
            std::stable_partition( idle.begin(), idle.end(), [this, rolled]( int ship )
            {
                return std::any_of( m_berths.begin(), m_berths.end(), [rolled, ship]( const Berth &b )
                { return b.leg.entry == rolled && b.ship == ship; } );
            } );
            const bool first = uni() * static_cast<float>( running() ) < static_cast<float>( open );
            order.insert( first ? order.begin() : order.end(), idle.begin(), idle.end() );
        }
        for ( const int ship : order )
        {
            const int c = nextOf( ship );
            if ( c >= Chapters )
            {
                if ( Story *s = story( ship ) )
                    s->next = Chapters; // the preset has lost the rest of it
                continue;
            }
            std::vector<const Berth *> r;
            for ( int k = 0; k < 4 && r.empty(); ++k ) // a choice may take the file another place needs
                r = chapterOf( ship, c, false, uni );
            if ( r.empty() )
                continue;
            std::vector<Leg> l = legs( r );
            if ( m_apart >= MeetRest )
                encounter( l, ship, uni );
            return setOut( l, ship, c, recipe( c ).turn );
        }
        return -1;
    }
    /**  A scene of the route has come on screen: with its turning point a chapter is told, and a ship met is the next
     * to tell.
     *
     * @param i  Which scene. (in)
     **/
    void noteLeg( int i )
    {
        if ( m_chapter < 0 )
            return;
        if ( i >= m_turn && m_pos < m_turn )
        {
            m_stories.erase( std::remove_if( m_stories.begin(), m_stories.end(), [this]( const Story &s )
            { return s.ship == m_ship; } ),
                             m_stories.end() );
            m_stories.push_back( Story{ m_ship, m_chapter + 1 } );
            // A ship that has come home rests while others' stories end; then she may begin a new one.
            const auto over = []( const Story &s )
            { return s.next >= Chapters; };
            const int rest = std::max( ( static_cast<int>( m_fleet.size() ) - running() ) / 2, 1 );
            while ( std::count_if( m_stories.begin(), m_stories.end(), over ) > rest )
                m_stories.erase( std::find_if( m_stories.begin(), m_stories.end(), over ) );
            m_changed = true;
        }
        if ( m_route[i].met >= 0 )
        {
            const auto it = std::find_if( m_stories.begin(), m_stories.end(), [this, i]( const Story &s )
            { return s.ship == m_route[i].met; } );
            if ( it != m_stories.end() )
                std::rotate( m_stories.begin(), it, it + 1 );
            m_changed = true;
        }
    }

    std::vector<Berth>       m_berths;           ///< Every scene of every stage.
    std::vector<Berth>       m_long;             ///< The scenes of the long route (addLong()).
    std::vector<std::string> m_ships;            ///< The ships by name.
    std::vector<int>         m_fits;             ///< How well each of m_berths fits now (Fit), as begin() asked.
    std::vector<Leg>         m_route;            ///< The route; empty: none.
    std::deque<int>          m_rested;           ///< The ships of the last voyages, oldest first.
    std::vector<int>         m_fleet;            ///< The ships that can tell a story (muster()).
    std::vector<Story>       m_stories;          ///< The stories that run or have ended lately, the longest wait first.
    int                      m_ship = 0;         ///< The route's ship.
    int                      m_chapter = -1;     ///< The chapter the route tells; -1: a voyage that stands alone.
    int                      m_turn = -1;        ///< The scene of the route a drop goes to.
    int                      m_pos = -1;         ///< The scene of the route on screen; -1: not begun, or none.
    int                      m_since = 0;        ///< Scenes shown since the last voyage.
    int                      m_apart = MeetRest; ///< Voyages since two ships met.
    int                      m_count = 0;        ///< Voyages begun.
    float                    m_rate = 5.f;       ///< Percent of the rolls that become a voyage (setRate()).
    bool                     m_tell = true;      ///< The ships have stories (setStories()).
    bool                     m_mustered = false; ///< m_fleet is up to date.
    bool                     m_changed = false;  ///< A story has gone on since takeChange().
    bool                     m_longOn = false;   ///< The route is the long one.
    bool                     m_longSeen = false; ///< There was a long route before: m_longLast is true.
    double                   m_longGap = 0.0;    ///< Seconds of show between two long routes (setLongRoute()); 0: none.
    double                   m_longLast = 0.0;   ///< When the last one ended, on m_clock.
    double                   m_clock = 0.0;      ///< Seconds the show has run (setClock()).
    int                      m_shown = 0;        ///< Scenes shown in that time.
private:
    /** Not copyable (CGVR template: copy constructor and assignment are always declared). */
    VoyagePlanner( const VoyagePlanner & ) = delete;
    /**  Not assignable; see the copy constructor.
     *
     * @return
     *   Nothing: the operator is deleted, so no call compiles.
     **/
    VoyagePlanner &operator=( const VoyagePlanner & ) = delete;
};

#endif
