/*****************************************************************************\
 *                              ScoreCues
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of ScoreCues.h: the OSC decoder and its dialects, the notes and layers, the cue file's lines,
 *  ScoreCueFile and the ScoreCues accumulator.
 *
 *  @author René Weller
 */

#include "ScoreCues.h"

#include <QtCore/QElapsedTimer>
#include <QtCore/QFile>

#include <algorithm>
#include <climits>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

const char *const CueSectionNames[static_cast<int>( CueSectionE::COUNT )] =
    { "Intro", "Groove", "Build", "Drop", "Break", "Outro", "Pdb", "Cut" };

const float ScoreCues::LiveSecs = 2.0f;

namespace
{

/** The five addresses, in the order of ScoreCue::Kind. */
const char *const Addresses[5] = { "/phos/beat", "/phos/bar", "/phos/section", "/phos/key", "/phos/drop" };

/**  Big-endian int32 at @p pos.
 *
 * @param data  The datagram. (in)
 * @param pos   Byte offset of the value. (in)
 *
 * @return
 *   The value.
 *
 * OSC is network byte order throughout.
 **/
int readInt( const char *data, int pos )
{
    return ( static_cast<int>( static_cast<unsigned char>( data[pos] ) ) << 24 )
           | ( static_cast<int>( static_cast<unsigned char>( data[pos + 1] ) ) << 16 )
           | ( static_cast<int>( static_cast<unsigned char>( data[pos + 2] ) ) << 8 )
           | static_cast<int>( static_cast<unsigned char>( data[pos + 3] ) );
}

/**  Big-endian float32 at @p pos.
 *
 * @param data  The datagram. (in)
 * @param pos   Byte offset of the value. (in)
 *
 * @return
 *   The value.
 **/
float readFloat( const char *data, int pos )
{
    const int bits = readInt( data, pos );
    float     f;
    memcpy( &f, &bits, 4 );
    return f;
}

/**  One OSC string: bytes up to a null, then null padding to the next multiple of four.
 *
 * @param data  Datagram. (in)
 * @param size  Its length. (in)
 * @param pos   Where the string starts; advanced past the padding on success. (in,out)
 * @param out   Receives the text, truncated to @p cap - 1 characters. (out)
 * @param cap   Size of @p out. (in)
 *
 * @return
 *   false when the string is unterminated, unpadded, or runs past the end.
 *
 * The padding is CHECKED, not skipped. A sender that pads with anything other than nulls is not
 * speaking OSC, and a receiver that shrugs at that is the reason two programs can disagree about a
 * format for years without either of them noticing.
 **/
bool readString( const char *data, int size, int &pos, char *out, int cap )
{
    int end = pos;
    while ( end < size && data[end] != 0 )
        ++end;
    if ( end >= size )
        return false; // no terminator inside the datagram
    int next = end + 1;
    while ( next & 3 )
    {
        if ( next >= size || data[next] != 0 )
            return false; // padding is missing or is not nulls
        ++next;
    }
    const int len = ( end - pos < cap - 1 ) ? end - pos : cap - 1;
    memcpy( out, data + pos, static_cast<size_t>( len ) );
    out[len] = 0;
    pos = next;
    return true;
}

/**  Pitch class of a key name's leading note ("F# Phrygian" -> 6), or -1.
 *
 * @param text  The key name. (in)
 *
 * @return
 *   The pitch class 0..11, or -1.
 **/
int pitchClassOf( const char *text )
{
    static const int Base[7] = { 9, 11, 0, 2, 4, 5, 7 }; // A B C D E F G
    if ( text[0] < 'A' || text[0] > 'G' )
        return -1;
    int pc = Base[text[0] - 'A'];
    if ( text[1] == '#' )
        pc += 1;
    else if ( text[1] == 'b' )
        pc -= 1;
    return ( pc % 12 + 12 ) % 12;
}

/** A section name of one of the family's dialects, and what it means here. */
struct DialectSection
{
    const char *name;    ///< as the generator sends it (a prefix where @c prefix is set)
    CueSectionE section; ///< the section it becomes
    float       energy;  ///< its energy (the dialects send none)
    bool        drop;    ///< whether it lands as a drop too
    bool        prefix;  ///< @c name is a prefix ("Block 3")
};

/** Totality's blocks (its Cue.h): the intro, the plateaus, the reduction, the return, the outro. */
const DialectSection TotalitySections[] = { { "Intro", CueSectionE::INTRO, 0.30f, false, false },
                                            { "Block", CueSectionE::GROOVE, 0.60f, false, true },
                                            { "Reduction", CueSectionE::BREAK, 0.35f, false, false },
                                            { "Return", CueSectionE::DROP, 0.90f, true, false },
                                            { "Outro", CueSectionE::OUTRO, 0.30f, false, false } };
/** Parhelion's sections (its Cue.h). */
const DialectSection ParhelionSections[] = {
    { "Intro", CueSectionE::INTRO, 0.30f, false, false },     { "Groove", CueSectionE::GROOVE, 0.55f, false, false },
    { "Breakdown", CueSectionE::BREAK, 0.30f, false, false }, { "Build", CueSectionE::BUILD, 0.60f, false, false },
    { "Main drop", CueSectionE::DROP, 1.00f, true, false },   { "Drop", CueSectionE::DROP, 0.90f, true, false },
    { "Outro", CueSectionE::OUTRO, 0.30f, false, false } };
/** Ephemeris' phases (its Cue.h). */
const DialectSection EphemerisSections[] = {
    { "ATMOSPHERE", CueSectionE::INTRO, 0.20f, false, false }, { "ENTRY", CueSectionE::GROOVE, 0.45f, false, false },
    { "BUILD", CueSectionE::BUILD, 0.60f, false, false },      { "LEAD", CueSectionE::DROP, 0.75f, false, false },
    { "PEAK", CueSectionE::DROP, 0.95f, true, false },         { "BREAKDOWN", CueSectionE::BREAK, 0.35f, false, false },
    { "BRIDGE", CueSectionE::GROOVE, 0.50f, false, false },    { "CODA", CueSectionE::OUTRO, 0.30f, false, false } };

/**  @p text looked up in @p table (@p n entries); anything else -- a set's track, a name not in the table -- is a
 * groove.
 *
 * @param table  The dialect's section names. (in)
 * @param out    The cue; its text is looked up, its section, energy and drop are set. (in,out)
 **/
template <size_t N>
void dialectSection( const DialectSection ( &table )[N], ScoreCue &out )
{
    out.kind = ScoreCue::KindE::SECTION;
    out.section = static_cast<int>( CueSectionE::GROOVE );
    out.energy = 0.5f;
    for ( const DialectSection &d : table )
        if ( d.prefix ? strncmp( out.text, d.name, strlen( d.name ) ) == 0 : strcmp( out.text, d.name ) == 0 )
        {
            out.section = static_cast<int>( d.section );
            out.energy = d.energy;
            out.drop = d.drop;
            return;
        }
}

/**  The pitch class of a Camelot label ("8A" A minor, "8B" C major), or -1.
 *
 * @param text  The Camelot label. (in)
 *
 * @return
 *   The pitch class 0..11, or -1.
 **/
int camelotPitchClass( const char *text )
{
    char      *end = nullptr;
    const long n = strtol( text, &end, 10 );
    if ( end == text || n < 1 || n > 12 || ( *end != 'A' && *end != 'B' ) || end[1] != 0 )
        return -1;
    const int minor = static_cast<int>( ( 7 * ( n - 5 ) % 12 + 12 ) % 12 ); // 8A -> 9 (A); the inverse of 7k+4 (mod 12)
    return *end == 'A' ? minor : ( minor + 3 ) % 12;                        // B: the relative major
}

/**  One message of the family's other dialects (see CueReceiver.h), after its address.
 *
 * @param address  The message's OSC address. (in)
 * @param data     The datagram. (in)
 * @param size     Its length in bytes. (in)
 * @param pos      Offset of the type tag string, just after the address. (in)
 * @param out      Receives the decoded cue. (out)
 *
 * @return
 *   true when it is one of theirs and well formed
 **/
bool decodeDialect( const char *address, const char *data, int size, int pos, ScoreCue &out )
{
    enum WhoE
    {
        TOT,
        PARH,
        EPH,
        NOCT
    } who;
    const char *what;
    if ( strncmp( address, "/tot/", 5 ) == 0 )
    {
        who = TOT;
        what = address + 5;
    }
    else if ( strncmp( address, "/parh/", 6 ) == 0 )
    {
        who = PARH;
        what = address + 6;
    }
    else if ( strncmp( address, "/eph/", 5 ) == 0 )
    {
        who = EPH;
        what = address + 5;
    }
    else if ( strncmp( address, "/noct/", 6 ) == 0 )
    {
        who = NOCT;
        what = address + 6;
    }
    else
        return false;

    char tags[16];
    if ( !readString( data, size, pos, tags, sizeof( tags ) ) || tags[0] != ',' )
        return false;
    // The arguments, by their tags; anything left over or missing refuses the message.
    int   ints[2] = {};
    float floats[2] = {};
    int   ni = 0, nf = 0, ns = 0;
    for ( const char *t = tags + 1; *t != 0; ++t )
    {
        if ( *t == 'i' && ni < 2 && pos + 4 <= size )
        {
            ints[ni++] = readInt( data, pos );
            pos += 4;
        }
        else if ( *t == 'f' && nf < 2 && pos + 4 <= size )
        {
            floats[nf++] = readFloat( data, pos );
            pos += 4;
        }
        else if ( *t == 's' && ns < 1 && readString( data, size, pos, out.text, sizeof( out.text ) ) )
            ++ns;
        else
            return false;
    }
    if ( pos != size )
        return false;

    const bool beat = strcmp( what, "beat" ) == 0 && ni == 1 && ns == 0;
    if ( beat && who != NOCT )
    {
        out.index = ints[0];
        // Ephemeris sends no bar lines: its every fourth beat is one (its pieces are in four).
        out.kind = ( who == EPH && ints[0] >= 0 && ints[0] % 4 == 0 ) ? ScoreCue::KindE::BAR : ScoreCue::KindE::BEAT;
        if ( out.kind == ScoreCue::KindE::BAR )
            out.index = ints[0] / 4;
        return true;
    }
    if ( strcmp( what, "bar" ) == 0 && ni == 1 && ns == 0 && nf == 0 && who != EPH )
    {
        out.kind = ScoreCue::KindE::BAR;
        out.index = ints[0];
        return true;
    }
    if ( strcmp( what, "key" ) == 0 && ns == 1 && ni == 0 && nf == 0 )
    {
        out.kind = ScoreCue::KindE::KEY;
        out.keyPc = ( who == TOT || who == PARH ) ? camelotPitchClass( out.text ) : pitchClassOf( out.text );
        return true;
    }
    if ( who == TOT && strcmp( what, "block" ) == 0 && ns == 1 && ni == 0 )
    {
        dialectSection( TotalitySections, out );
        return true;
    }
    if ( who == PARH && strcmp( what, "block" ) == 0 && ns == 1 && ni == 0 )
    {
        dialectSection( ParhelionSections, out );
        return true;
    }
    if ( who == EPH && strcmp( what, "phase" ) == 0 && ns == 1 && ni == 1 )
    {
        dialectSection( EphemerisSections, out );
        return true;
    }
    if ( who == NOCT && strcmp( what, "scene" ) == 0 && ns == 1 && nf == 1 )
    {
        // A preset or a journey's step arriving: a new scene, at the energy Noctuary gives it.
        out.kind = ScoreCue::KindE::SECTION;
        out.section = static_cast<int>( CueSectionE::GROOVE );
        out.energy = floats[0];
        return true;
    }
    // The rest is traffic: an operation of Totality's or Parhelion's form, a conjunction of Ephemeris' rows.
    if ( ( ( who == TOT || who == PARH ) && strcmp( what, "op" ) == 0 && ns == 1 )
         || ( who == EPH && strcmp( what, "conjunction" ) == 0 && ni == 1 && nf == 1 ) )
    {
        out.kind = ScoreCue::KindE::UNKNOWN;
        return true;
    }
    return false;
}

/** The family's prefixes, in the order ScoreNotes counts their senders. */
const char *const Prefixes[ScoreNotes::Senders] = { "/phos", "/tot", "/parh", "/eph", "/noct" };

/** The highest pitch a note may have, a MIDI number: 21 kHz, where hearing ends. */
const float HighestPitch = 136.f;

/**  Whether an address names a note or a layer: `/<prefix>/note`, `/<prefix>/layer`, the same for every generator.
 *
 * @param address  The address. (in)
 * @param out      The cue; its kind and its sender are set. (in,out)
 *
 * @return
 *   true for one of the two.
 **/
bool soundAddress( const char *address, ScoreCue &out )
{
    for ( int i = 0; i < ScoreNotes::Senders; ++i )
    {
        const size_t len = strlen( Prefixes[i] );
        if ( strncmp( address, Prefixes[i], len ) != 0 )
            continue;
        const bool note = strcmp( address + len, "/note" ) == 0;
        if ( !note && strcmp( address + len, "/layer" ) != 0 )
            continue;
        out.kind = note ? ScoreCue::KindE::NOTE : ScoreCue::KindE::LAYER;
        out.sender = i;
        return true;
    }
    return false;
}

/**  Takes over the numbers of a note or a layer if they are in their ranges.
 *
 * @param number  The note's id or the layer's number. (in)
 * @param first   The note's pitch or the layer's level. (in)
 * @param second  The note's velocity or the layer's brightness. (in)
 * @param out     The cue, its kind known; receives them. (in,out)
 *
 * @return
 *   false for a number out of its range, or none at all (NaN).  A velocity, a level or a brightness may miss 0..1 by
 *   a thousandth, as sums of floats do; it is put right.
 **/
bool soundNumbers( int number, float first, float second, ScoreCue &out )
{
    const auto unit = []( float &v )
    {
        const bool good = v >= -0.001f && v <= 1.001f;
        v = std::clamp( v, 0.f, 1.f );
        return good;
    };
    out.index = number;
    if ( !unit( second ) )
        return false;
    if ( out.kind == ScoreCue::KindE::NOTE )
    {
        out.pitch = first;
        out.level = second;
        // Below zero there is one id only: -1 ends every note of its sender, so it comes with the velocity 0.
        return first >= 0.f && first <= HighestPitch && ( number >= 0 || ( number == -1 && second <= 0.f ) );
    }
    const bool good = unit( first );
    out.level = first;
    out.bright = second;
    return good && number >= 0 && number < ScoreNotes::MaxLayers;
}

/**  A note or a layer on the wire, after its address: `,iffs` and exactly these four arguments.
 *
 * @param data  The datagram. (in)
 * @param size  Its length in bytes. (in)
 * @param pos   Offset of the type tag string. (in)
 * @param out   The cue, its kind and sender known; receives the rest. (in,out)
 *
 * @return
 *   true when it is well formed.
 **/
bool decodeSound( const char *data, int size, int pos, ScoreCue &out )
{
    char tags[16];
    if ( !readString( data, size, pos, tags, sizeof( tags ) ) || strcmp( tags, ",iffs" ) != 0 || pos + 12 > size )
        return false;
    if ( !soundNumbers( readInt( data, pos ), readFloat( data, pos + 4 ), readFloat( data, pos + 8 ), out ) )
        return false;
    pos += 12;
    return readString( data, size, pos, out.text, sizeof( out.text ) ) && pos == size;
}

} // namespace

bool decodeScoreCue( const char *data, int size, ScoreCue &out )
{
    out = ScoreCue();
    if ( data == nullptr || size <= 0 || ( size & 3 ) )
        return false; // every OSC message is a multiple of four bytes

    int  pos = 0;
    char address[40];
    if ( !readString( data, size, pos, address, sizeof( address ) ) )
        return false;
    if ( soundAddress( address, out ) )
        return decodeSound( data, size, pos, out );
    int kind = -1;
    for ( int i = 0; i < 5; ++i )
        if ( strcmp( address, Addresses[i] ) == 0 )
            kind = i;
    if ( kind < 0 )
        return decodeDialect( address, data, size, pos, out ); // the family's other generators, or not ours

    char tags[16];
    if ( !readString( data, size, pos, tags, sizeof( tags ) ) || tags[0] != ',' )
        return false;

    switch ( static_cast<ScoreCue::KindE>( kind ) )
    {
        case ScoreCue::KindE::BEAT:
        case ScoreCue::KindE::BAR:
            if ( strcmp( tags, ",i" ) != 0 || pos + 4 != size )
                return false;
            out.index = readInt( data, pos );
            break;

        case ScoreCue::KindE::SECTION:
        {
            if ( strcmp( tags, ",sf" ) != 0 )
                return false;
            if ( !readString( data, size, pos, out.text, sizeof( out.text ) ) || pos + 4 != size )
                return false;
            out.energy = readFloat( data, pos );
            for ( int i = 0; i < static_cast<int>( CueSectionE::COUNT ); ++i )
                if ( strcmp( out.text, CueSectionNames[i] ) == 0 )
                    out.section = i;
            break;
        }

        case ScoreCue::KindE::KEY:
            if ( strcmp( tags, ",s" ) != 0 )
                return false;
            if ( !readString( data, size, pos, out.text, sizeof( out.text ) ) || pos != size )
                return false;
            out.keyPc = pitchClassOf( out.text );
            break;

        case ScoreCue::KindE::DROP:
            // A message with no arguments still carries a type tag string: "," on its own.
            if ( strcmp( tags, "," ) != 0 || pos != size )
                return false;
            break;

        default:
            return false;
    }
    out.kind = static_cast<ScoreCue::KindE>( kind );
    return true;
}

// ---------------------------------------------------------------------------- a cue file's lines

int parseScoreCueLine( const char *line, double &seconds, ScoreCue &out )
{
    out = ScoreCue();
    seconds = 0.0;
    // Tab-separated fields; a trailing carriage return (a file written on Windows) is not part of the last one.
    std::string text( line != nullptr ? line : "" );
    while ( !text.empty() && ( text.back() == '\r' || text.back() == '\n' ) )
        text.pop_back();
    size_t first = text.find_first_not_of( " \t" );
    if ( first == std::string::npos || text[first] == '#' )
        return 0;
    std::vector<std::string> field;
    size_t                   from = 0;
    for ( ;; )
    {
        const size_t tab = text.find( '\t', from );
        field.push_back( text.substr( from, tab == std::string::npos ? std::string::npos : tab - from ) );
        if ( tab == std::string::npos )
            break;
        from = tab + 1;
    }
    if ( field.size() < 2 )
        return -1;

    char *end = nullptr;
    seconds = strtod( field[0].c_str(), &end );
    if ( end == field[0].c_str() || *end != 0 || seconds < 0.0 )
        return -1;
    const size_t args = field.size() - 2;
    if ( soundAddress( field[1].c_str(), out ) )
    {
        if ( args != 4 )
            return -1;
        const long long number = strtoll( field[2].c_str(), &end, 10 );
        if ( end == field[2].c_str() || *end != 0 || number < -1 || number > INT_MAX )
            return -1;
        float value[2];
        for ( size_t i = 0; i < 2; ++i )
        {
            const char *given = field[3 + i].c_str();
            value[i] = static_cast<float>( strtod( given, &end ) );
            if ( end == given || *end != 0 )
                return -1;
        }
        out.sender += ScoreNotes::FromFile;
        snprintf( out.text, sizeof( out.text ), "%s", field[5].c_str() );
        return soundNumbers( static_cast<int>( number ), value[0], value[1], out ) ? 1 : -1;
    }

    int kind = -1;
    for ( int i = 0; i < 5; ++i )
        if ( field[1] == Addresses[i] )
            kind = i;
    if ( kind < 0 )
        return -1;

    switch ( static_cast<ScoreCue::KindE>( kind ) )
    {
        case ScoreCue::KindE::BEAT:
        case ScoreCue::KindE::BAR:
        {
            if ( args != 1 )
                return -1;
            const long v = strtol( field[2].c_str(), &end, 10 );
            if ( end == field[2].c_str() || *end != 0 )
                return -1;
            out.index = static_cast<int>( v );
            break;
        }
        case ScoreCue::KindE::SECTION:
        {
            if ( args != 2 )
                return -1;
            snprintf( out.text, sizeof( out.text ), "%s", field[2].c_str() );
            out.energy = static_cast<float>( strtod( field[3].c_str(), &end ) );
            if ( end == field[3].c_str() || *end != 0 )
                return -1;
            for ( int i = 0; i < static_cast<int>( CueSectionE::COUNT ); ++i )
                if ( strcmp( out.text, CueSectionNames[i] ) == 0 )
                    out.section = i;
            break;
        }
        case ScoreCue::KindE::KEY:
            if ( args != 1 )
                return -1;
            snprintf( out.text, sizeof( out.text ), "%s", field[2].c_str() );
            out.keyPc = pitchClassOf( out.text );
            break;
        case ScoreCue::KindE::DROP:
            if ( args != 0 )
                return -1;
            break;
        default:
            return -1;
    }
    out.kind = static_cast<ScoreCue::KindE>( kind );
    return 1;
}

// ---------------------------------------------------------------------------- ScoreCueFile

ScoreCueFile &ScoreCueFile::instance()
{
    static ScoreCueFile s;
    return s;
}

int ScoreCueFile::load( const QString &path )
{
    reset();
    const QString Cues = ".cues.tsv";
    const QString notes = path.endsWith( Cues, Qt::CaseInsensitive )
                              ? path.left( path.size() - Cues.size() ) + ".notes.tsv"
                              : QString();
    if ( !read( path ) || ( !notes.isEmpty() && QFile::exists( notes ) && !read( notes ) ) )
    {
        m_cues.clear();
        return -1;
    }
    std::stable_sort( m_cues.begin(), m_cues.end(), []( const Timed &a, const Timed &b )
    { return a.seconds < b.seconds; } );
    return static_cast<int>( m_cues.size() );
}

bool ScoreCueFile::read( const QString &path )
{
    QFile f( path );
    if ( !f.open( QIODevice::ReadOnly ) )
    {
        fprintf( stderr, "CUES: cannot open %s\n", qPrintable( path ) );
        return false;
    }
    const size_t before = m_cues.size();
    int          line_no = 0;
    while ( !f.atEnd() )
    {
        const QByteArray line = f.readLine();
        ++line_no;
        Timed     t;
        const int r = parseScoreCueLine( line.constData(), t.seconds, t.cue );
        if ( r < 0 )
        {
            fprintf( stderr, "CUES: %s line %d is not a cue: %s", qPrintable( path ), line_no, line.constData() );
            return false;
        }
        if ( r > 0 )
            m_cues.push_back( t );
    }
    fprintf( stderr, "CUES: %d cues from %s\n", static_cast<int>( m_cues.size() - before ), qPrintable( path ) );
    return true;
}

int ScoreCueFile::feed()
{
    const double now = m_clock.load( std::memory_order_relaxed );
    int          n = 0;
    while ( m_next < m_cues.size() && now >= 0.0 && m_cues[m_next].seconds <= now )
    {
        ScoreCues::instance().apply( m_cues[m_next].cue );
        ++m_next;
        ++n;
    }
    // A file says each note once: while it goes on, its notes need no repeating.
    if ( m_next < m_cues.size() )
        ScoreCues::instance().notes().fileLives();
    return n;
}

void ScoreCueFile::reset()
{
    rewind();
    m_cues.clear();
    m_clock.store( -1.0, std::memory_order_relaxed );
}

void ScoreCueFile::rewind()
{
    m_next = 0;
    ScoreCues::instance().notes().fileEnds();
}

// ---------------------------------------------------------------------------- ScoreCues

ScoreCues &ScoreCues::instance()
{
    static ScoreCues s;
    return s;
}

/**  Monotonic milliseconds (QElapsedTimer's reference), for the cue delay.
 *
 * @return
 *   Milliseconds since an arbitrary fixed point.
 **/
static qint64 cueNowMs()
{
    QElapsedTimer now;
    now.start();
    return now.msecsSinceReference();
}

void ScoreCues::apply( const ScoreCue &c )
{
    ++m_accepted;
    // A beat keeps the time: the analysis' external clock hears it the moment it arrives, delay or not -- the
    // analysis' whole output is held back by the delay afterwards, the beat with it.
    if ( c.kind == ScoreCue::KindE::BEAT && m_onBeat )
        m_onBeat( cueNowMs() );
    // A feature delay (FeatureDelay.h): the cue waits as long as the analysis' snapshots do (drain()).
    if ( m_delay > 0.f || !m_pending.empty() )
    {
        m_pending.emplace_back( cueNowMs(), c );
        return;
    }
    take( c );
}

void ScoreCues::setDelay( float secs )
{
    m_delay = secs > 0.f ? secs : 0.f;
}

void ScoreCues::take( const ScoreCue &c )
{
    // Notes and layers are for the picture: they say nothing about bars and sections, so they leave m_silence alone
    // and the scheduler goes on listening for itself (Frame::live).
    if ( c.kind == ScoreCue::KindE::NOTE )
    {
        if ( c.index < 0 )
            m_notes.endAll( c.sender );
        else
            m_notes.note( c.sender, c.index, c.pitch, c.level, noteVoiceOf( c.text ) );
        return;
    }
    if ( c.kind == ScoreCue::KindE::LAYER )
    {
        m_notes.layer( c.sender, c.index, c.level, c.bright, c.text );
        return;
    }
    m_silence = 0.f;
    switch ( c.kind )
    {
        case ScoreCue::KindE::BAR:
            m_bar = true;
            m_barIndex = c.index;
            break;
        case ScoreCue::KindE::SECTION:
            m_section = true;
            m_sectionType = c.section;
            m_energy = c.energy;
            if ( c.drop )
                m_drop = true; // a dialect's Return, Drop or PEAK: a new section that lands as a drop
            break;
        case ScoreCue::KindE::DROP:
            m_drop = true;
            break;
        case ScoreCue::KindE::KEY:
            m_keyPc = c.keyPc;
            break;
        default:
            // A beat carries no state of its own: the scheduler quantises to the BAR line, and a
            // per-beat trigger is exactly the kind of thing the temporal budget forbids. It still
            // counts as traffic, which is what keeps the live flag alive between bar lines -- and
            // it keeps the time: apply() hands it to the analysis' external clock on arrival.
            break;
    }
}

ScoreCues::Frame ScoreCues::drain( float dtSec )
{
    if ( dtSec > 0.f )
        m_silence += dtSec;
    // The cues held back by a feature delay, once they are as old as the delay (all of them once it is off).
    if ( !m_pending.empty() )
    {
        const qint64 now = cueNowMs();
        const qint64 wait = static_cast<qint64>( m_delay * 1000.f + 0.5f );
        size_t       n = 0;
        while ( n < m_pending.size() && now - m_pending[n].first >= wait )
            take( m_pending[n++].second );
        m_pending.erase( m_pending.begin(), m_pending.begin() + static_cast<std::ptrdiff_t>( n ) );
    }
    m_notes.advance( dtSec );

    Frame f;
    // A generator that was switched off, or a network that went away, must not leave the scheduler
    // waiting for a section boundary that will never come: after LiveSecs of silence the audio
    // analysis takes over again, exactly as if no sender had ever been there.
    f.live = ( m_silence < LiveSecs );
    if ( f.live )
    {
        f.downbeat = m_bar;
        f.section = m_section;
        f.drop = m_drop;
        f.energy = m_energy;
        f.sectionType = m_sectionType;
        f.keyPc = m_keyPc;
        f.bar = m_barIndex;
    }
    m_bar = m_section = m_drop = false;
    return f;
}

void ScoreCues::reset()
{
    *this = ScoreCues();
}
