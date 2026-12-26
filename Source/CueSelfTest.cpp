/*****************************************************************************\
 *                              CueSelfTest
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  `Kaleidoscope.exe -q`: the score-cue receiver checked without a window, a sound card or a generator -- and the
 *  building blocks of a show that runs for days (LongRunVariety.h: scene memory, lab clock, class novelty;
 *  VoyagePlanner.h: the journeys through space), the notes the generator plays (ScoreNotes.h), the harmonic change end
 *  to end (a synthetic chord change through the analyzer and the app's conditioning) and the video export's frame clock
 *  and command line (coreclock.h, VideoExport.h).
 *
 *  The datagrams below are written out byte by byte from the OSC 1.0 specification -- address string
 *  terminated and padded with nulls to a multiple of four, then the type tag string beginning with a
 *  comma, then big-endian arguments -- and not copied from anything Phosphene produced. That is what
 *  makes them an oracle: if the decoder agrees with a hand-built message, the two programs agree
 *  about the format, whereas a round trip through one encoder and its own decoder would prove only
 *  that they are consistently wrong. The malformed cases matter just as much: a receiver that
 *  shrugs at bad padding is how two programs drift apart for a year without noticing.
 *
 *  @author René Weller
 */

#include "AnalysisSelfTest.h"
#include "CueReceiver.h"
#include "LabActs.h"
#include "LongRunVariety.h"
#include "VoyagePlanner.h"
#include "MidiInput.h"
#include "MeshImport.h"
#include "NoteGuess.h"
#include "QrCode.h"
#include "AudioAnalyzer.h"
#include "AudioConditioner.h"
#include "ChainSource.h"
#include "PhotoQuilt.h"
#include "PhotoDepth.h"
#include "ContentPacks.h"
#include "Modulation.h"
#include "MusicPatch.h"
#include "PlaceProbe.h"
#include "ShaderModScan.h"
#include "textfile.h"
#include "RenderPipeline.h"
#include "SettingsFile.h"
#include "Strings.h"
#include "VideoExport.h"
#include "coreclock.h"

#include <QtCore/QCoreApplication>
#include <QtGui/QImage>
#include <QtCore/QDir>
#include <QtCore/QElapsedTimer>
#include <QtCore/QFile>
#include <QtCore/QSettings>
#include <QtCore/QTemporaryDir>
#include <QtNetwork/QHostAddress>
#include <QtNetwork/QUdpSocket>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <limits>
#include <map>
#include <set>
#include <string>
#include <thread>
#include <vector>

namespace
{

int g_passed = 0; ///< Checks that passed.
int g_failed = 0; ///< Checks that failed.

/**  Records one check; failures always print, passes print too (there are few of them).
 *
 * @param ok      Whether the check passed. (in)
 * @param what    What was checked, as printed. (in)
 * @param detail  Optional extra text printed after the description. (in)
 **/
void check( bool ok, const char *what, const std::string &detail = std::string() )
{
    if ( ok )
        ++g_passed;
    else
        ++g_failed;
    printf( "  [%s] %s%s%s\n", ok ? " ok " : "FAIL", what,
            detail.empty() ? "" : "  -- ", detail.c_str() );
}

/**  An OSC string: the text, its terminator, then nulls up to the next multiple of four.
 *
 * @param b  The message being built; receives the string. (out)
 * @param s  The text. (in)
 **/
void putString( std::vector<char> &b, const char *s )
{
    const size_t n = strlen( s ) + 1;
    b.insert( b.end(), s, s + n );
    while ( b.size() & 3 )
        b.push_back( 0 );
}

/**  A big-endian int32.
 *
 * @param b  The message being built; receives the four bytes. (out)
 * @param v  The value. (in)
 **/
void putInt( std::vector<char> &b, int v )
{
    const unsigned u = static_cast<unsigned>( v );
    b.push_back( static_cast<char>( ( u >> 24 ) & 0xFF ) );
    b.push_back( static_cast<char>( ( u >> 16 ) & 0xFF ) );
    b.push_back( static_cast<char>( ( u >> 8 ) & 0xFF ) );
    b.push_back( static_cast<char>( u & 0xFF ) );
}

/**  A big-endian float32.
 *
 * @param b  The message being built; receives the four bytes. (out)
 * @param v  The value. (in)
 **/
void putFloat( std::vector<char> &b, float v )
{
    int bits;
    memcpy( &bits, &v, 4 );
    putInt( b, bits );
}

/**  `/phos/bar i` and `/phos/beat i`.
 *
 * @param address  The OSC address, e.g. "/phos/bar". (in)
 * @param value    The integer argument. (in)
 *
 * @return
 *   The encoded datagram.
 **/
std::vector<char> intMessage( const char *address, int value )
{
    std::vector<char> b;
    putString( b, address );
    putString( b, ",i" );
    putInt( b, value );
    return b;
}

/**  `/phos/section s f`.
 *
 * @param type    The section name. (in)
 * @param energy  The section's energy, 0..1. (in)
 *
 * @return
 *   The encoded datagram.
 **/
std::vector<char> sectionMessage( const char *type, float energy )
{
    std::vector<char> b;
    putString( b, "/phos/section" );
    putString( b, ",sf" );
    putString( b, type );
    putFloat( b, energy );
    return b;
}

/**  `/phos/key s`.
 *
 * @param key  The key name, e.g. "F# Phrygian". (in)
 *
 * @return
 *   The encoded datagram.
 **/
std::vector<char> keyMessage( const char *key )
{
    std::vector<char> b;
    putString( b, "/phos/key" );
    putString( b, ",s" );
    putString( b, key );
    return b;
}

/**  `/phos/drop` -- no arguments, but still a type tag string.
 *
 * @return
 *   `/phos/drop` -- no arguments, but still a type tag string.
 **/
std::vector<char> dropMessage()
{
    std::vector<char> b;
    putString( b, "/phos/drop" );
    putString( b, "," );
    return b;
}

/**  A message of any shape the dialects use: the tags, then one string (if 's' is among them) and the numbers in
 * order.
 *
 * @param address  The OSC address. (in)
 * @param tags     The type tag string, starting with ','. (in)
 * @param text     The string argument, used for every 's'. (in)
 * @param i        The integer argument, used for every 'i'. (in)
 * @param f        The float argument, used for every 'f'. (in)
 *
 * @return
 *   The encoded datagram.
 **/
std::vector<char> dialectMessage( const char *address, const char *tags, const char *text, int i, float f )
{
    std::vector<char> b;
    putString( b, address );
    putString( b, tags );
    for ( const char *t = tags + 1; *t != 0; ++t )
    {
        if ( *t == 's' )
            putString( b, text );
        else if ( *t == 'i' )
            putInt( b, i );
        else if ( *t == 'f' )
            putFloat( b, f );
    }
    return b;
}

/**  Runs a built datagram through the real decoder.
 *
 * @param b    The datagram. (in)
 * @param out  Receives the decoded cue. (out)
 *
 * @return
 *   What decodeScoreCue() returns.
 **/
bool decodes( const std::vector<char> &b, ScoreCue &out )
{
    return decodeScoreCue( b.data(), static_cast<int>( b.size() ), out );
}

/**  A tick with values that are all distinct, so a field that is silently overwritten shows up.
 *
 * @return
 *   A tick with values that are all distinct, so a field that is silently overwritten shows up.
 **/
SceneScheduler::Tick sampleTick()
{
    SceneScheduler::Tick t{};
    t.dt = 0.0166f;
    t.downbeatTick = true;
    t.gateSmooth = 0.81f;
    t.timingScale = 1.23f;
    t.pinned = false;
    t.harmonicChange = 0.42f;
    t.musicPresence = 0.93f;
    t.sectionCount = 17;
    t.sectionId = 5;
    t.sectionKnown = true;
    t.dropCount = 4;
    t.rhythmStrength = 0.66f;
    t.estimatedBPM = 0.55f;
    t.logAttackTime = 0.31f;
    t.buildUp = 0.22f;
    t.phraseSecsLeft = 7.5f;
    return t;
}

/**  Prints one cue on a line, for the checkers on the generators' side.
 *
 * @param c  The cue. (in)
 **/
void printCue( const ScoreCue &c )
{
    switch ( c.kind )
    {
        case ScoreCue::KindE::BEAT: printf( "beat %d\n", c.index ); break;
        case ScoreCue::KindE::BAR: printf( "bar %d\n", c.index ); break;
        case ScoreCue::KindE::SECTION: printf( "section %s %.4f\n", c.text, c.energy ); break;
        case ScoreCue::KindE::KEY: printf( "key %s %d\n", c.text, c.keyPc ); break;
        case ScoreCue::KindE::NOTE: printf( "note %d %.4f %.4f %s\n", c.index, c.pitch, c.level, c.text ); break;
        case ScoreCue::KindE::LAYER: printf( "layer %d %.4f %.4f %s\n", c.index, c.level, c.bright, c.text ); break;
        default: printf( "drop\n" ); break;
    }
}

/**  Reads a cue file and prints one line per cue, its seconds first.
 *
 * @param f  The file, open for reading. (in)
 *
 * @return
 *   0 when every line was a cue, a comment or blank, 1 otherwise.
 **/
int decodeCueFile( FILE *f )
{
    char line[1024];
    int  number = 0, bad = 0, good = 0;
    while ( fgets( line, sizeof( line ), f ) != nullptr )
    {
        ++number;
        double    at = 0.0;
        ScoreCue  c;
        const int r = parseScoreCueLine( line, at, c );
        if ( r > 0 )
        {
            printf( "%.3f ", at );
            printCue( c );
            ++good;
        }
        else if ( r < 0 )
        {
            printf( "bad line %d\n", number );
            ++bad;
        }
    }
    fprintf( stderr, "cue file: %d cues, %d lines refused\n", good, bad );
    return bad == 0 && good > 0 ? 0 : 1;
}

/**  Decodes a capture file and prints one line per message, then stops.
 *
 * @param path  The capture file, or a cue file (`.tsv`). (in)
 *
 * @return
 *   0 when every record decoded, 1 otherwise.
 *
 * `KALEIDO_CUE_DECODE=<file>` turns `-q` into exactly that and nothing else. The file is a sequence
 * of records, each a big-endian 32-bit length followed by that many bytes -- datagrams as they came
 * off the wire. It exists so that THE BYTES THE GENERATOR REALLY SENT can be put through THIS
 * decoder, rather than through a hand-built imitation of them: the checker on the Phosphene side
 * (Tools/cue_check.py) captures a run, decodes it with its own Python decoder, and compares that
 * with what this prints. Three decoders, one set of bytes, no shared code between any of them.
 * A cue file is read line by line through parseScoreCueLine() and printed the same way.
 **/
int decodeCapture( const char *path )
{
    FILE *f = fopen( path, "rb" );
    if ( f == nullptr )
    {
        fprintf( stderr, "cue capture: cannot open %s\n", path );
        return 1;
    }
    const size_t len = strlen( path );
    if ( len > 4 && strcmp( path + len - 4, ".tsv" ) == 0 )
    {
        const int r = decodeCueFile( f );
        fclose( f );
        return r;
    }
    int bad = 0, good = 0;
    for ( ;; )
    {
        unsigned char header[4];
        if ( fread( header, 1, 4, f ) != 4 )
            break;
        const int size = ( header[0] << 24 ) | ( header[1] << 16 ) | ( header[2] << 8 ) | header[3];
        if ( size <= 0 || size > 4096 )
            break;
        std::vector<char> buf( static_cast<size_t>( size ) );
        if ( fread( buf.data(), 1, static_cast<size_t>( size ), f ) != static_cast<size_t>( size ) )
            break;
        ScoreCue c;
        if ( !decodeScoreCue( buf.data(), size, c ) )
        {
            printf( "bad\n" );
            ++bad;
            continue;
        }
        ++good;
        printCue( c );
    }
    fclose( f );
    fprintf( stderr, "cue capture: %d decoded, %d refused\n", good, bad );
    return bad == 0 && good > 0 ? 0 : 1;
}

/**  A note or a layer, `<address> ,iffs`, written out like the messages above.
 *
 * @param address  The OSC address, e.g. "/noct/note". (in)
 * @param number   The note's id or the layer's number. (in)
 * @param first    The pitch or the level. (in)
 * @param second   The velocity or the brightness. (in)
 * @param word     The voice or the name. (in)
 *
 * @return
 *   The encoded datagram.
 **/
std::vector<char> soundMessage( const char *address, int number, float first, float second, const char *word )
{
    std::vector<char> b;
    putString( b, address );
    putString( b, ",iffs" );
    putInt( b, number );
    putFloat( b, first );
    putFloat( b, second );
    putString( b, word );
    return b;
}

/**  The note of a sender's id that sounds.
 *
 * @param s   The notes. (in)
 * @param id  The id. (in)
 *
 * @return
 *   The note, or nullptr.
 **/
const ScoreNotes::Note *noteOf( const ScoreNotes &s, int id )
{
    for ( int i = 0; i < ScoreNotes::MaxNotes; ++i )
        if ( s.slot( i ).id == id && s.slot( i ).released < 0.f )
            return &s.slot( i );
    return nullptr;
}

/**  How many slots are taken, by notes that sound and by embers.
 *
 * @param s  The notes. (in)
 *
 * @return
 *   Their number.
 **/
int slotsTaken( const ScoreNotes &s )
{
    int n = 0;
    for ( int i = 0; i < ScoreNotes::MaxNotes; ++i )
        n += s.slot( i ).id >= 0 ? 1 : 0;
    return n;
}

/**  Lets time pass for the notes.
 *
 * @param s     The notes. (in,out)
 * @param secs  How much. (in)
 * @param fps   In how many steps a second. (in)
 **/
void passTime( ScoreNotes &s, double secs, double fps = 60.0 )
{
    const int n = static_cast<int>( std::lround( secs * fps ) );
    for ( int k = 0; k < n; ++k )
        s.advance( static_cast<float>( 1.0 / fps ) );
}

/** The notes and layers on the wire and in a cue file (docs/score-notes.md): what is read, and what is refused. */
void noteWireChecks()
{
    printf( "\nnotes and layers from the generator (docs/score-notes.md)\n" );
    const float NoNumber = std::numeric_limits<float>::quiet_NaN(), Endless = std::numeric_limits<float>::infinity();
    ScoreCue    c;

    // The page's example, byte by byte as it stands there: /noct/note 17 45.0 0.6 drone.
    static const unsigned char Page[40] = { 0x2F, 0x6E, 0x6F, 0x63, 0x74, 0x2F, 0x6E, 0x6F, 0x74, 0x65,
                                            0x00, 0x00, 0x2C, 0x69, 0x66, 0x66, 0x73, 0x00, 0x00, 0x00,
                                            0x00, 0x00, 0x00, 0x11, 0x42, 0x34, 0x00, 0x00, 0x3F, 0x19,
                                            0x99, 0x9A, 0x64, 0x72, 0x6F, 0x6E, 0x65, 0x00, 0x00, 0x00 };
    const std::vector<char>    note = soundMessage( "/noct/note", 17, 45.f, 0.6f, "drone" );
    check( note.size() == sizeof( Page ) && memcmp( note.data(), Page, sizeof( Page ) ) == 0,
           "a hand-built /noct/note is the 40 bytes of the protocol page", std::to_string( note.size() ) );
    check( decodeScoreCue( reinterpret_cast<const char *>( Page ), sizeof( Page ), c )
               && c.kind == ScoreCue::KindE::NOTE && c.sender == 4 && c.index == 17 && c.pitch == 45.f
               && c.level == 0.6f && strcmp( c.text, "drone" ) == 0,
           "and they decode: id, pitch, velocity and voice" );

    static const char *const Prefix[] = { "/phos", "/tot", "/parh", "/eph", "/noct" };
    bool                     same = true;
    for ( int i = 0; i < 5; ++i )
    {
        const std::string p = Prefix[i];
        same = same && decodes( soundMessage( ( p + "/note" ).c_str(), i, 60.25f, 1.f, "pad" ), c )
               && c.kind == ScoreCue::KindE::NOTE && c.sender == i && c.index == i && c.pitch == 60.25f;
        same = same && decodes( soundMessage( ( p + "/layer" ).c_str(), 7 - i, 0.25f, 0.75f, "Foundation" ), c )
               && c.kind == ScoreCue::KindE::LAYER && c.sender == i && c.index == 7 - i && c.level == 0.25f
               && c.bright == 0.75f && strcmp( c.text, "Foundation" ) == 0;
    }
    check( same, "both messages decode with each of the five prefixes, and say whose they are" );

    int read = 0;
    for ( int n = 0; n < static_cast<int>( note.size() ); ++n )
        read += decodeScoreCue( note.data(), n, c ) ? 1 : 0;
    check( read == 0, "a datagram cut short is refused at every one of its 40 lengths" );

    read = 0;
    for ( const char *tags : { ",", ",i", ",if", ",iff", ",iffss", ",iffsf", ",ffs", ",ffffs", ",ifffs", ",iiis",
                               ",siff", ",iifs", ",sffi", "iffs" } )
        for ( const char *address : { "/noct/note", "/phos/layer" } )
            read += decodes( dialectMessage( address, tags, "pad", 5, 0.5f ), c ) ? 1 : 0;
    check( read == 0, "and with any other arguments than i f f s" );

    read = 0;
    for ( size_t at : { 11u, 18u, 39u } )
    {
        std::vector<char> b = note;
        b[at] = 'x';
        read += decodes( b, c ) ? 1 : 0;
    }
    std::vector<char> longer = note;
    putInt( longer, 1 );
    read += decodes( longer, c ) ? 1 : 0;
    for ( const char *address : { "/noct/notes", "/noct/not", "/noctnote", "/noct", "/other/note", "note" } )
        read += decodes( soundMessage( address, 1, 60.f, 0.5f, "pad" ), c ) ? 1 : 0;
    check( read == 0, "and with padding that is not nulls, with bytes too many, under any other address" );

    /** Numbers that do not fit. */
    struct Wrong
    {
        const char *address; ///< the message
        int         number;  ///< its first argument
        float       first;   ///< its second
        float       second;  ///< its third
    };
    const Wrong Refused[] = {
        { "/noct/note", 1, NoNumber, 0.5f }, { "/noct/note", 1, Endless, 0.5f }, { "/noct/note", 1, 60.f, NoNumber },
        { "/noct/note", 1, 60.f, Endless },  { "/noct/note", 1, 60.f, -0.1f },   { "/noct/note", 1, 60.f, 1.1f },
        { "/noct/note", 1, -1.f, 0.5f },     { "/noct/note", 1, 137.f, 0.5f },   { "/noct/note", -2, 60.f, 0.f },
        { "/noct/note", -1, 60.f, 0.5f },    { "/noct/layer", 8, 0.5f, 0.5f },   { "/noct/layer", -1, 0.5f, 0.5f },
        { "/noct/layer", 0, 1.2f, 0.5f },    { "/noct/layer", 0, 0.5f, -0.2f },  { "/noct/layer", 0, NoNumber, 0.5f },
        { "/noct/layer", 0, 0.5f, NoNumber } };
    read = 0;
    for ( const Wrong &w : Refused )
        read += decodes( soundMessage( w.address, w.number, w.first, w.second, "pad" ), c ) ? 1 : 0;
    check( read == 0, "and with a number out of its range, or none at all (NaN, infinity)" );
    check( decodes( soundMessage( "/noct/note", 1, 60.f, 1.0005f, "pad" ), c ) && c.level == 1.f
               && decodes( soundMessage( "/noct/layer", 0, -0.0005f, 0.5f, "Air" ), c ) && c.level == 0.f,
           "a velocity or a level that misses 0..1 by less than a thousandth is put right" );
    check( decodes( soundMessage( "/noct/note", -1, 0.f, 0.f, "all" ), c ) && c.kind == ScoreCue::KindE::NOTE
               && c.index == -1,
           "the id -1 with the velocity 0 is every note of its sender" );

    double at = 0.0;
    check( parseScoreCueLine( "12.5\t/phos/note\t17\t45.25\t0.6\tdrone\r", at, c ) == 1 && at == 12.5
               && c.kind == ScoreCue::KindE::NOTE && c.sender == ScoreNotes::FromFile && c.index == 17
               && c.pitch == 45.25f && c.level == 0.6f && strcmp( c.text, "drone" ) == 0,
           "a cue file's note reads like the one on the wire, as a sender of its own" );
    check( parseScoreCueLine( "0\t/noct/layer\t3\t0.5\t0.125\tFoundation", at, c ) == 1
               && c.kind == ScoreCue::KindE::LAYER && c.sender == ScoreNotes::FromFile + 4 && c.index == 3
               && c.level == 0.5f && c.bright == 0.125f,
           "and so does a layer" );
    read = 0;
    for ( const char *line :
          { "1\t/phos/note\t17\t45\t0.6", "1\t/phos/note\t17\t45\t0.6\tdrone\tx", "1\t/phos/note\tx\t45\t0.6\tdrone",
            "1\t/phos/note\t17\tA2\t0.6\tdrone", "1\t/phos/note\t17\t45\t\tdrone", "1\t/phos/note\t1.5\t45\t0.6\tdrone",
            "1\t/phos/note\t17\t45\t1.6\tdrone", "1\t/phos/note\t17\tnan\t0.6\tdrone",
            "1\t/phos/note\t-1\t45\t0.6\tall", "1\t/phos/note\t99999999999\t45\t0.6\tdrone",
            "1\t/phos/layer\t9\t0.5\t0.5\tAir", "1\t/xyz/note\t17\t45\t0.6\tdrone" } )
        read += parseScoreCueLine( line, at, c ) < 0 ? 0 : 1;
    check( read == 0, "a line with a field too few or too many, no number or one out of its range is refused" );

    bool words = true;
    for ( const auto &w : { std::make_pair( "drone", NoteVoiceE::DRONE ), std::make_pair( "Bells", NoteVoiceE::BELL ),
                            std::make_pair( "PAD", NoteVoiceE::PAD ), std::make_pair( "bassline", NoteVoiceE::BASS ),
                            std::make_pair( "lead", NoteVoiceE::LEAD ), std::make_pair( "kick", NoteVoiceE::DRUM ),
                            std::make_pair( "zither", NoteVoiceE::OTHER ), std::make_pair( "", NoteVoiceE::OTHER ),
                            std::make_pair( "be", NoteVoiceE::OTHER ) } )
        words = words && noteVoiceOf( w.first ) == w.second;
    check( words, "a voice's word counts by its beginning, in any case; an unknown one is a voice like any other" );
}

/** The notes and layers on their way through ScoreCues: past the scheduler and the beat, through the feature delay,
 * out of a file. */
void noteCueChecks()
{
    ScoreCues &cues = ScoreCues::instance();
    ScoreCue   c;

    // ---- the scheduler and the beat never hear of them
    {
        cues.reset();
        int beats = 0;
        cues.setBeatListener( [&beats]( qint64 )
        { ++beats; } );
        decodes( soundMessage( "/noct/note", 1, 45.f, 0.6f, "drone" ), c );
        cues.apply( c );
        decodes( soundMessage( "/noct/layer", 0, 0.5f, 0.2f, "Foundation" ), c );
        cues.apply( c );
        SceneScheduler::Tick t = sampleTick();
        SceneScheduler::Tick before;
        memcpy( &before, &t, sizeof( before ) );
        ScoreCueBridge         bridge;
        const ScoreCues::Frame f = cues.drain( 0.016f );
        applyScoreCues( f, bridge, t );
        check( cues.accepted() == 2 && cues.notes().sounding() == 1 && !f.live
                   && memcmp( &before, &t, sizeof( before ) ) == 0,
               "a note sounds, and the scheduler's tick stays byte for byte what the audio made it" );

        // Beside bar lines: they keep the cues alive for two seconds, the notes not a moment longer.
        decodes( intMessage( "/noct/bar", 3 ), c );
        cues.apply( c );
        bool live = cues.drain( 0.016f ).live, late = false;
        for ( int k = 0; k < 25; ++k )
        {
            decodes( soundMessage( "/noct/note", 10 + k, 60.f, 0.5f, "bell" ), c );
            cues.apply( c );
            late = cues.drain( 0.1f ).live;
        }
        check( live && !late && beats == 0,
               "and notes after the last bar line neither keep the cues alive nor reach the beat's clock" );
        cues.setBeatListener( nullptr );
    }

    // ---- the feature delay
    {
        cues.reset();
        cues.setDelay( 0.08f );
        decodes( soundMessage( "/noct/note", 1, 45.f, 0.6f, "drone" ), c );
        cues.apply( c );
        cues.drain( 0.016f );
        const bool early = cues.notes().sounding() == 0;
        std::this_thread::sleep_for( std::chrono::milliseconds( 120 ) );
        cues.drain( 0.016f );
        check( early && cues.notes().sounding() == 1, "with 80 ms of feature delay a note waits like every cue" );
        cues.reset();
    }

    // ---- a file: the notes lie beside the cues, and one that is held needs no repeating
    {
        QTemporaryDir dir;
        const QString path = dir.filePath( "piece.cues.tsv" ), notes = dir.filePath( "piece.notes.tsv" );
        const auto    write = []( const QString &to, const char *text )
        {
            QFile f( to );
            if ( f.open( QIODevice::WriteOnly | QIODevice::Truncate ) )
                f.write( text );
        };
        write( path, "0.0\t/phos/bar\t0\n200.0\t/phos/bar\t50\n" );
        ScoreCueFile &file = ScoreCueFile::instance();
        check( file.load( path ) == 2, "a cue file without notes beside it is read as ever" );
        write( notes, "# a drone, one bell over it, a layer\n0.5\t/phos/note\t1\t33\t0.6\tdrone\n"
                      "0.5\t/phos/layer\t0\t0.5\t0.1\tFoundation\n2.0\t/noct/note\t2\t69.5\t0.7\tbell\n"
                      "3.0\t/noct/note\t2\t69.5\t0\tbell\n" );
        check( file.load( path ) == 6 && file.active(), "piece.notes.tsv is read with piece.cues.tsv" );
        cues.reset();
        int  most = 0;
        bool held = true, bell = false;
        for ( int k = 0; k < 120 * 30; ++k )
        {
            const double t = k / 30.0;
            file.setClock( t );
            file.feed();
            cues.drain( 1.f / 30.f );
            const ScoreNotes &n = cues.notes();
            most = std::max( most, n.sounding() );
            bell = bell || ( t > 2.4 && t < 2.6 && noteOf( n, 2 ) != nullptr && noteOf( n, 2 )->level > 0.6f );
            held = held && ( t < 1.0 || ( noteOf( n, 1 ) != nullptr && n.layerAt( 0 ).level > 0.4f ) );
        }
        check( most == 2 && bell && held && slotsTaken( cues.notes() ) == 1,
               "a file's drone and its layer are held for two minutes on one line each; the bell comes and goes" );
        file.rewind();
        passTime( cues.notes(), 6.0 );
        check( slotsTaken( cues.notes() ) == 0 && cues.notes().layerAt( 0 ).sender < 0,
               "the file starting over ends its notes and its layers" );
        write( notes, "0.5\t/phos/note\t1\t33\t0.6\n" );
        check( file.load( path ) == -1 && !file.active(), "a faulty line in the notes refuses both files" );
        file.reset();
        cues.reset();
    }
}

/** The notes that sound (ScoreNotes.h): a light that rises softly and glows out, whoever stops talking, however many
 * come. */
void noteStateChecks()
{
    printf( "\nthe notes that sound (ScoreNotes.h)\n" );
    const NoteVoiceE Lead = NoteVoiceE::LEAD, Pad = NoteVoiceE::PAD;

    // ---- one note from its beginning to its end
    {
        ScoreNotes s;
        s.note( 0, 1, 60.f, 0.8f, Lead );
        float low = 0.f, high = 0.f, top = 0.f, was = 0.f, step = 0.f;
        for ( int k = 1; k <= 480; ++k ) // two seconds at 240 fps
        {
            s.advance( 1.f / 240.f );
            const float now = s.slot( 0 ).level;
            step = std::max( step, std::fabs( now - was ) );
            low = was < 0.08f && now >= 0.08f ? static_cast<float>( k ) / 240.f : low;
            high = was < 0.72f && now >= 0.72f ? static_cast<float>( k ) / 240.f : high;
            top = std::max( top, now );
            was = now;
        }
        check( high - low > 0.15f && high < 0.25f && top <= 0.8f && was > 0.799f && step < 0.03f,
               "a note comes up in a fifth of a second, softly, to its velocity and not above",
               std::to_string( high - low ).substr( 0, 5 ) + " s from a tenth to nine tenths" );
        s.note( 0, 1, 60.f, 0.f, Lead );
        bool  falls = true;
        float after[2] = {};
        int   gone = 0;
        step = 0.f;
        for ( int k = 1; k <= 60 * 8; ++k )
        {
            s.advance( 1.f / 60.f );
            const float now = s.slot( 0 ).level;
            falls = falls && now <= was;
            step = std::max( step, std::fabs( now - was ) );
            after[0] = k == 60 ? now : after[0];
            after[1] = k == 180 ? now : after[1];
            gone = gone == 0 && s.slot( 0 ).id < 0 ? k : gone;
            was = now;
        }
        check( falls && step < 0.01f && after[0] > 0.35f && after[0] < 0.45f && after[1] > 0.02f && after[1] < 0.05f
                   && gone > 240 && gone < 360 && slotsTaken( s ) == 0,
               "released it glows out like an ember: half of it after a second, 4 % after three, then its slot is free",
               std::to_string( gone / 60.0 ).substr( 0, 4 ) + " s" );
    }
    {
        float level[4] = {}, ember[4] = {};
        int   n = 0;
        for ( double fps : { 30.0, 60.0, 120.0, 240.0 } )
        {
            ScoreNotes s;
            s.note( 0, 1, 60.f, 0.8f, Lead );
            passTime( s, 0.2, fps );
            level[n] = s.slot( 0 ).level;
            s.note( 0, 1, 60.f, 0.f, Lead );
            passTime( s, 1.0, fps );
            ember[n++] = s.slot( 0 ).level;
        }
        bool same = true;
        for ( int i = 1; i < 4; ++i )
            same = same && std::fabs( level[i] - level[0] ) < 1e-5f && std::fabs( ember[i] - ember[0] ) < 1e-5f;
        check( same, "at 30, 60, 120 and 240 pictures a second it is the same light",
               std::to_string( level[0] ).substr( 0, 6 ) + " after 0.2 s" );
    }
    {
        ScoreNotes s;
        s.note( 0, 1, 60.f, 0.8f, Lead );
        s.note( 0, 1, 60.f, 0.f, Lead ); // both before the next picture
        float top = 0.f;
        for ( int k = 0; k < 60; ++k )
        {
            s.advance( 1.f / 60.f );
            top = std::max( top, s.slot( 0 ).level );
        }
        check( top > 0.6f && s.begun() == 1, "a note begun and ended between two pictures is still seen",
               std::to_string( top ).substr( 0, 4 ) + " of 0.8" );
    }

    // ---- the same id: a change while it sounds, another note once it has ended
    {
        ScoreNotes s;
        s.note( 0, 7, 60.f, 0.8f, Lead );
        passTime( s, 1.0 );
        s.note( 0, 7, 72.f, 0.4f, Lead );
        float step = 0.f, was = s.slot( 0 ).pitch;
        for ( int k = 0; k < 60; ++k )
        {
            s.advance( 1.f / 60.f );
            step = std::max( step, std::fabs( s.slot( 0 ).pitch - was ) );
            was = s.slot( 0 ).pitch;
        }
        check( s.begun() == 1 && was > 71.99f && step < 1.f && std::fabs( s.slot( 0 ).level - 0.4f ) < 0.01f,
               "the same id glides to its new pitch and level, it is no new note",
               std::to_string( step ).substr( 0, 4 ) + " of 12 semitones in a frame at most" );
        s.note( 0, 7, 72.f, 0.f, Lead );
        passTime( s, 0.5 );
        const float glow = s.slot( 0 ).level;
        s.note( 0, 7, 48.f, 0.8f, Lead );
        s.advance( 1.f / 60.f );
        check( s.begun() == 2 && slotsTaken( s ) == 2 && s.slot( 0 ).pitch > 71.f && s.slot( 0 ).level > 0.9f * glow
                   && noteOf( s, 7 ) == &s.slot( 1 ),
               "after its end the id begins another note, and the first one goes on glowing in its place" );
    }

    // ---- senders that stop, or lose a word
    {
        ScoreNotes s;
        s.note( 0, 1, 33.f, 0.6f, NoteVoiceE::DRONE );
        bool held = true;
        for ( int k = 0; k < 60; ++k ) // five minutes, repeated every five seconds
        {
            passTime( s, 5.0, 30.0 );
            held = held && s.sounding() == 1 && s.slot( 0 ).level > 0.599f;
            s.note( 0, 1, 33.f, 0.6f, NoteVoiceE::DRONE );
        }
        check( held && s.begun() == 1 && s.presence() > 0.999f,
               "a drone repeated every five seconds stands for five minutes, one note without a ripple" );
        passTime( s, 29.5 );
        const bool still = s.sounding() == 1;
        passTime( s, 1.0 );
        const bool ended = s.sounding() == 0;
        passTime( s, 6.0 );
        const float speaks = s.presence();
        const bool  empty = slotsTaken( s ) == 0;
        passTime( s, 12.0 );
        check( still && ended && empty, "its sender dies: 30 s after the last word it fades, and nothing stays" );
        check( speaks > 0.999f && s.presence() < 0.02f,
               "and some seconds later the analysis is asked again",
               std::to_string( s.presence() ).substr( 0, 5 ) );
    }
    {
        ScoreNotes s;
        s.note( 0, 1, 60.f, 0.6f, Pad ); // the word that ends it gets lost
        for ( int k = 0; k < 7; ++k )
        {
            s.note( 0, 2, 64.f, 0.6f, Pad );
            s.note( 0, 100 + k, 67.f, 0.6f, Lead );
            passTime( s, 5.0, 30.0 );
            s.note( 0, 100 + k, 67.f, 0.f, Lead );
        }
        check( noteOf( s, 1 ) == nullptr && noteOf( s, 2 ) != nullptr,
               "a note whose end got lost ends by itself, though its sender goes on speaking of others" );
        s.note( 4, 1, 50.f, 0.6f, Pad );
        s.endAll( 0 );
        passTime( s, 0.1 );
        check( s.sounding() == 1 && noteOf( s, 1 ) != nullptr && noteOf( s, 1 )->sender == 4,
               "'all notes off' ends one sender's notes and leaves another's" );
    }

    // ---- more notes than slots
    {
        ScoreNotes s;
        for ( int i = 0; i < ScoreNotes::MaxNotes; ++i )
            s.note( 0, i, 30.f + static_cast<float>( i ), 0.30f + 0.02f * static_cast<float>( i ), Pad );
        passTime( s, 1.0 );
        s.note( 0, 90, 80.f, 0.20f, Lead );
        passTime( s, 1.0 );
        const bool refused = noteOf( s, 90 ) == nullptr && s.sounding() == ScoreNotes::MaxNotes;
        s.note( 0, 91, 81.f, 0.90f, Lead );
        passTime( s, 0.6 );
        check( refused && noteOf( s, 91 ) != nullptr && noteOf( s, 91 )->level > 0.7f && noteOf( s, 0 ) == nullptr
                   && noteOf( s, 1 ) != nullptr && s.sounding() == ScoreNotes::MaxNotes,
               "with 24 notes sounding a louder one takes the softest one's place, a softer one none" );
    }
    {
        // Streams of short notes over some that are held: no level may jump, no slot change its note while it shows.
        unsigned int lcg = 2463534242u;
        const auto   uni = [&lcg]()
        {
            lcg = lcg * 1664525u + 1013904223u;
            return static_cast<float>( lcg >> 8 ) / 16777216.f;
        };
        float jump = 0.f, traded = 0.f;
        bool  sane = true;
        int   most = 0, calm = 0, rush = 0; // the longest a note waited for its slot, in frames
        int   ousted = 0;                   // held notes that lost their slot
        for ( const auto &density : { std::make_pair( 2, 0 ), std::make_pair( 9, 6 ), std::make_pair( 16, 0 ),
                                      std::make_pair( 40, 3 ), std::make_pair( 200, 0 ) } )
        {
            ScoreNotes s;
            int        id = 0;
            for ( ; id < density.second; ++id )
                s.note( 0, id, 36.f + 5.f * static_cast<float>( id ), 0.5f, Pad );
            std::vector<int>                    sent( static_cast<size_t>( id ), 0 ); // the frame each one came in
            std::vector<std::pair<int, double>> sounding;                             // id and when it ends
            float                               was[ScoreNotes::MaxNotes] = {};
            int                                 who[ScoreNotes::MaxNotes];
            std::fill( who, who + ScoreNotes::MaxNotes, -1 );
            const int frames = 60 * 40;
            for ( int k = 0; k < frames; ++k )
            {
                const double t = k / 60.0;
                for ( auto it = sounding.begin(); it != sounding.end(); )
                    if ( it->second <= t )
                    {
                        s.note( 0, it->first, 60.f, 0.f, Lead );
                        it = sounding.erase( it );
                    }
                    else
                        ++it;
                if ( k % 300 == 0 )
                    for ( int i = 0; i < density.second; ++i )
                    {
                        s.note( 0, i, 36.f + 5.f * static_cast<float>( i ), 0.5f, Pad );
                        sent[static_cast<size_t>( i )] = k;
                    }
                for ( float due = static_cast<float>( density.first ) / 60.f; uni() < due; due -= 1.f )
                {
                    s.note( 0, id, 48.f + 48.f * uni(), 0.3f + 0.7f * uni(), Lead );
                    sounding.emplace_back( id++, t + 0.4 * uni() );
                    sent.push_back( k );
                }
                s.advance( 1.f / 60.f );
                for ( int i = 0; i < ScoreNotes::MaxNotes; ++i )
                {
                    const ScoreNotes::Note &n = s.slot( i );
                    jump = std::max( jump, std::fabs( n.level - was[i] ) );
                    if ( n.id != who[i] )
                    {
                        // What leaves a slot was a faint ember; a note that waited for it begins at nothing.
                        traded = std::max( { traded, was[i] - 0.1f, n.age <= 0.f ? n.level : 0.f } );
                        int &longest = density.first > 16 ? rush : calm;
                        if ( n.id >= 0 )
                            longest = std::max( longest, k - sent[static_cast<size_t>( n.id )] );
                        ousted += who[i] >= 0 && who[i] < density.second ? 1 : 0;
                    }
                    sane = sane && n.level >= 0.f && n.level <= 1.f && std::isfinite( n.pitch );
                    was[i] = n.level;
                    who[i] = n.id;
                }
                most = std::max( most, slotsTaken( s ) );
            }
        }
        check( jump < 0.16f && traded <= 0.f && sane && most == ScoreNotes::MaxNotes,
               "200 s of notes, 2 to 200 a second: no level jumps, and a slot takes another note only when it is dark",
               std::to_string( jump ).substr( 0, 5 ) + " in a frame at most" );
        check( calm <= 3 && rush <= 24,
               "and a note has its slot within three frames at up to 16 a second, within 0.4 s in a rush",
               std::to_string( calm ) + " and " + std::to_string( rush ) + " frames" );

        // A gate: chords of six in sixteenths at 140 a minute over four held notes, ten sounding at once at most.
        ScoreNotes s;
        for ( int k = 0, id = 4, chord = 0; k < 60 * 60; ++k )
        {
            if ( k % 300 == 0 )
                for ( int i = 0; i < 4; ++i )
                    s.note( 0, i, 36.f + 5.f * static_cast<float>( i ), 0.5f, Pad );
            const int now = static_cast<int>( k * 140 * 4 / 3600.0 );
            for ( int i = 0; now > chord && i < 6; ++i )
                s.note( 0, id++, 60.f + 4.f * static_cast<float>( i ), 0.3f + 0.7f * uni(), Lead );
            chord = now;
            s.advance( 1.f / 60.f );
            for ( int i = 0; i < 6 && id > 4; ++i )
                s.note( 0, id - 6 + i, 60.f, 0.f, Lead );
            for ( int i = 0; i < 4; ++i )
                ousted += s.slot( i ).id != i ? 1 : 0;
        }
        check( ousted == 0, "and no held note loses its place to a rush of short ones" );
    }
    {
        ScoreNotes s;
        s.note( 0, 1, 36.f, 1.f, NoteVoiceE::DRUM );
        s.advance( 0.1f );
        check( s.begun() == 0 && slotsTaken( s ) == 0 && s.presence() == 0.f,
               "percussion is no note: the analysis hears the drums" );
    }

    // ---- what the shaders read
    {
        ScoreNotes s;
        s.note( 0, 1, 66.f, 0.5f, NoteVoiceE::BELL );
        s.note( 0, 2, 200.f, 0.5f, NoteVoiceE::DRONE );
        s.note( 0, 3, 24.f, 0.5f, NoteVoiceE::OTHER );
        passTime( s, 2.0 );
        s.note( 0, 1, 66.f, 0.f, NoteVoiceE::BELL );
        s.note( 0, 2, 100.f, 0.f, NoteVoiceE::DRONE );
        passTime( s, 1.0 );
        float     v[4 * ScoreNotes::MaxNotes] = {};
        const int n = s.shaderNotes( v );
        check( n == 3 && std::fabs( v[0] - 0.5f ) < 1e-5f && std::fabs( v[1] - 0.25f ) < 0.03f
                   && std::fabs( v[2] - 3.f ) < 0.02f && v[3] > 5.4f && v[3] < 5.6f && v[4] == 1.f && v[8] == 0.f
                   && v[11] == 0.f,
               "the shaders get pitch over seven octaves, level, age, and the voice with how far it has faded",
               std::to_string( v[0] ).substr( 0, 5 ) + " " + std::to_string( v[1] ).substr( 0, 5 ) + " "
                   + std::to_string( v[2] ).substr( 0, 4 ) + " " + std::to_string( v[3] ).substr( 0, 4 ) );
    }

    // ---- how far the notes speak for the music
    {
        ScoreNotes s;
        s.note( 0, 1, 60.f, 0.6f, Lead );
        float was = 0.f, step = 0.f, half = 0.f, four = 0.f, pause = 0.f;
        for ( int k = 1; k <= 60 * 40; ++k )
        {
            if ( k == 60 * 10 )
                s.note( 0, 1, 60.f, 0.f, Lead );
            s.advance( 1.f / 60.f );
            const float now = s.presence();
            step = std::max( step, std::fabs( now - was ) );
            half = k == 30 ? now : half;
            four = k == 60 * 4 ? now : four;
            pause = k == 60 * 17 ? now : pause;
            was = now;
        }
        check( half < 0.2f && four > 0.95f && pause > 0.99f && was < 0.001f && step < 0.01f,
               "the notes take over from the analysis in some seconds, keep it through a pause, and give it back",
               std::to_string( step ).substr( 0, 6 ) + " in a frame at most" );
    }

    // ---- the layers
    {
        ScoreNotes s;
        s.layer( 0, 2, 1.f, 0.5f, "Foundation, and what else there is" );
        float was = 0.f, step = 0.f, soon = 0.f;
        for ( int k = 1; k <= 120; ++k )
        {
            s.advance( 1.f / 60.f );
            const float now = s.layerAt( 2 ).level;
            step = std::max( step, std::fabs( now - was ) );
            soon = k == 6 ? now : soon;
            was = now;
        }
        check( soon < 0.25f && was > 0.999f && step < 0.06f && s.layerAt( 2 ).bright == 0.5f
                   && std::string( s.layerAt( 2 ).name ) == "Foundation, and what el",
               "a layer stands at its number, its level eased, its name cut to fit",
               std::to_string( step ).substr( 0, 5 ) + " in a frame at most" );
        s.layer( 4, 2, 0.6f, 0.2f, "Air" ); // another instrument's layer 2
        passTime( s, 1.0 );
        int second = -1;
        for ( int i = 0; i < ScoreNotes::MaxLayers; ++i )
            second = s.layerAt( i ).sender == 4 ? i : second;
        check( second == 7 && s.layerAt( 2 ).sender == 0 && s.layerAt( 7 ).level > 0.59f,
               "another instrument's layer of the same number finds a place of its own" );
        for ( int k = 0; k < 7; ++k )
        {
            s.layer( 0, 2, 0.8f, 0.5f, "Foundation" );
            passTime( s, 5.0, 30.0 );
        }
        check( s.layerAt( 2 ).level > 0.799f && s.layerAt( 7 ).sender < 0,
               "a layer lives as long as its sender repeats it, and 30 s longer" );
        for ( int k = 0; k < ScoreNotes::MaxLayers; ++k )
            s.layer( 1, k, 0.5f, 0.5f, "x" );
        int own = 0;
        for ( int i = 0; i < ScoreNotes::MaxLayers; ++i )
            own += s.layerAt( i ).sender == 1 ? 1 : 0;
        check( own == ScoreNotes::MaxLayers - 1 && s.layerAt( 2 ).sender == 0, "eight layers, and no more" );
    }
}

/** A piece as an instrument would say it: when each note sounds, its pitch, its strength, its voice. */
struct SaidNote
{
    float      from;     ///< It begins, in seconds.
    float      to;       ///< It ends.
    float      pitch;    ///< A MIDI number.
    float      velocity; ///< 0..1.
    NoteVoiceE voice;    ///< Who plays it.
};

/**  Says what sounds at a time: every note that does, again and again, and the end of every one that does not.
 *
 * @param notes  Who is told. (in,out)
 * @param piece  The piece. (in)
 * @param t      The time in seconds. (in)
 **/
void sayNotes( ScoreNotes &notes, const std::vector<SaidNote> &piece, float t )
{
    for ( size_t i = 0; i < piece.size(); ++i )
    {
        const SaidNote &n = piece[i];
        notes.note( 0, static_cast<int>( i ), n.pitch, t >= n.from && t < n.to ? n.velocity : 0.f, n.voice );
    }
}

/**  A chord: the same beginning, end, strength and voice for several pitches.
 *
 * @param piece     Receives the notes. (in,out)
 * @param from      It begins, in seconds. (in)
 * @param to        It ends. (in)
 * @param pitches   Its pitches. (in)
 * @param velocity  Its strength. (in)
 * @param voice     Who plays it. (in)
 **/
void addChord( std::vector<SaidNote> &piece, float from, float to, std::initializer_list<int> pitches, float velocity,
               NoteVoiceE voice )
{
    for ( const int p : pitches )
        piece.push_back( { from, to, static_cast<float>( p ), velocity, voice } );
}

/**  What an analysis may make of a dense mix: loudness and timbre that move, a chroma without a peak, no tune.
 *
 * @param t  The time in seconds. (in)
 *
 * @return
 *   Its snapshot: calm music, or taken for it.
 **/
AudioFeatures denseMix( float t )
{
    AudioFeatures f;
    f.musicPresence = 1.f;
    f.ambientFactor = 1.f;
    f.overallLevel = 0.4f + 0.05f * std::sin( 0.31f * t );
    f.spectralSpread = 0.14f + 0.02f * std::sin( 0.23f * t );
    f.spectralFlux = 0.02f + 0.01f * std::sin( 2.9f * t );
    f.harmonicChange = 0.05f + 0.03f * std::sin( 1.3f * t );
    f.chromaHue = 0.62f;
    f.melodyPitch = 0.2f;
    for ( int c = 0; c < 12; ++c )
        f.chroma[c] = ( 1.f + 0.4f * std::sin( 0.7f * t + 2.4f * static_cast<float>( c ) ) ) / 12.f;
    for ( int b = 0; b < AudioFeatures::SpectrumBands; ++b )
        f.spectrum[b] = 0.5f + 0.3f * std::sin( 0.5f * t + static_cast<float>( b ) );
    return f;
}

/**  The largest step a value has made from one frame to the next. */
struct StepWatch
{
    float was = 0.f;     ///< The value in the last frame.
    float most = 0.f;    ///< The largest step.
    bool  begun = false; ///< There was a last frame.
    /**  One frame.
     *
     * @param now  The value. (in)
     **/
    void see( float now )
    {
        most = begun ? std::max( most, std::fabs( now - was ) ) : 0.f;
        was = now;
        begun = true;
    }
};

/** Harmony and tune from the notes instead of from the analysis (ScoreHarmony.h, AudioConditioner::Context::notes):
 * exact, on the analysis's scales, and never with a jump, whoever begins or stops talking. */
void noteHarmonyChecks()
{
    printf( "\nharmony and tune from the notes (ScoreHarmony.h)\n" );
    const NoteVoiceE Lead = NoteVoiceE::LEAD, Pad = NoteVoiceE::PAD, Drone = NoteVoiceE::DRONE;
    const float      dt = 1.f / 60.f;

    // ---- chords and a tune over a drone, in a mix in which the analysis finds neither
    {
        std::vector<SaidNote> piece;
        addChord( piece, 0.f, 60.f, { 36, 43 }, 0.5f, Drone );
        const std::initializer_list<int> chords[4] = {
            { 60, 64, 67, 72 }, { 60, 65, 69, 77 }, { 57, 60, 64, 76 }, { 59, 62, 67, 74 } }; // C F Am G
        for ( int k = 0; k < 8; ++k )
            addChord( piece, 6.f + 6.f * k, 12.f + 6.f * k, chords[k % 4], 0.5f, Pad );
        static const int Tune[8] = { 84, 79, 81, 77, 76, 72, 74, 91 }; // the last lies above the analysis's scale
        for ( int k = 0; k < 16; ++k )
            addChord( piece, 8.f + 3.f * k, 9.6f + 3.f * k, { Tune[k % 8] }, 0.6f, Lead );

        ScoreNotes                notes;
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        ctx.notes = &notes;
        int   right = 0, asked = 0, chord_pulses = 0, strokes = 0, sung = 0;
        float advance[2] = {}, worst = 0.f, ring = 0.f, sure = 1.f;
        bool  chord_up = false, stroke_up = false;
        for ( int i = 0; i < 60 * 53 + 54; ++i ) // to just before the last chord ends
        {
            const float t = i * dt;
            sayNotes( notes, piece, t );
            notes.advance( dt );
            const AudioFeatures f = cond.update( denseMix( t ), dt, ctx );
            advance[i < 60 * 10 ? 0 : 1] = f.harmAdvance;
            if ( i < 60 * 10 )
                continue;
            chord_pulses += f.kickVis > 0.45f && !chord_up ? 1 : 0;
            chord_up = f.kickVis > ( chord_up ? 0.3f : 0.45f );
            strokes += f.snareVis > 0.55f && !stroke_up ? 1 : 0;
            stroke_up = f.snareVis > ( stroke_up ? 0.35f : 0.55f );
            if ( i % 360 == 354 ) // just before the next chord: the classes that sound, and nothing else
            {
                float least = 1.f, most = 0.f;
                for ( int c = 0; c < 12; ++c )
                {
                    bool sounds = false;
                    for ( const SaidNote &n : piece )
                        sounds = sounds || ( t >= n.from && t < n.to && static_cast<int>( n.pitch ) % 12 == c );
                    least = sounds ? std::min( least, f.chromaVis[c] ) : least;
                    most = sounds ? most : std::max( most, f.chromaVis[c] );
                }
                right += least > 0.06f && most < 0.02f ? 1 : 0;
                ++asked;
            }
            if ( i >= 480 && ( i - 480 ) % 180 == 90 ) // a second and a half into a note of the tune
            {
                const int   k = ( i - 480 ) / 180;
                const float pitch = static_cast<float>( Tune[k % 8] - ( k >= 7 ? 12 : 0 ) );
                const float to = tones::melodyScale( tones::hzOf( pitch ) );
                worst = std::max( worst, std::fabs( f.melodyPitch - to ) );
                ring = std::max(
                    ring, std::fabs( f.melody[( static_cast<int>( f.melodyHead * 96.f + 0.5f ) + 95 ) % 96] - to ) );
                sure = std::min( sure, f.melodyConf );
                ++sung;
            }
        }
        const float per_chord = ( advance[1] - advance[0] ) / 7.f;
        check( asked == 7 && right == asked, "the chroma has the classes that are said to sound, and no other",
               std::to_string( right ) + " of " + std::to_string( asked ) + " chords" );
        check(
            chord_pulses == 7 && per_chord > 0.4f && per_chord < 1.2f,
            "every change of the chord over a held drone lights what the kick lights in calm music, and the harmony goes on",
            std::to_string( chord_pulses ) + " pulses for 7 changes, " + std::to_string( per_chord ).substr( 0, 4 )
                + " a change" );
        check(
            sung == 14 && worst < 0.01f && ring < 0.001f && sure > 0.95f,
            "the tune is the lead's note on the analysis's scale; a voice above it is shown an octave down and stays",
            "off by " + std::to_string( worst ).substr( 0, 6 ) + " at most" );
        check( strokes == 15, "every note of the tune lights what the snare lights",
               std::to_string( strokes ) + " strokes for 15 notes" );
    }

    // ---- a line above a chord that stays, and an arpeggio
    {
        std::vector<SaidNote> piece;
        addChord( piece, 0.f, 40.f, { 36, 48, 60, 63, 67 }, 0.5f, Pad );
        static const int Line[7] = { 72, 74, 75, 79, 77, 80, 70 };
        for ( int k = 0; k < 76; ++k )
            addChord( piece, 2.f + 0.5f * k, 2.4f + 0.5f * k, { Line[k % 7] }, 0.7f, Lead );
        for ( int k = 0; k < 200; ++k ) // from 40 s on arpeggios alone: twenty seconds of C, twenty of A flat
            addChord( piece, 40.f + 0.2f * k, 40.15f + 0.2f * k,
                      { ( k < 100 ? 60 : 56 ) + ( k % 3 ) * ( k % 3 == 1 ? 4 : 0 ) + ( k % 3 == 2 ? 7 : 0 ) }, 0.7f,
                      Lead );
        ScoreNotes                notes;
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        ctx.notes = &notes;
        float at[5] = {};
        for ( int i = 0; i <= 60 * 80; ++i )
        {
            const float t = i * dt;
            sayNotes( notes, piece, t );
            notes.advance( dt );
            const float a = cond.update( denseMix( t ), dt, ctx ).harmAdvance;
            at[0] = i == 60 * 5 ? a : at[0];
            at[1] = i == 60 * 39 ? a : at[1];
            at[2] = i == 60 * 48 ? a : at[2];
            at[3] = i == 60 * 59 ? a : at[3];
            at[4] = a;
        }
        check( at[1] - at[0] < 0.15f && at[3] - at[2] < 0.15f && at[4] - at[3] > 0.2f && at[4] - at[3] < 1.5f,
               "a tune above a held chord is no change of the harmony, an arpeggio is one chord, the next one a change",
               std::to_string( at[1] - at[0] ).substr( 0, 4 ) + " / " + std::to_string( at[3] - at[2] ).substr( 0, 4 )
                   + " / " + std::to_string( at[4] - at[3] ).substr( 0, 4 ) );
    }

    // ---- one quiet note over a drone; and a piece so quiet that the analysis takes it for silence
    {
        std::vector<SaidNote> piece;
        addChord( piece, 0.f, 60.f, { 36, 43 }, 0.6f, Drone );
        piece.push_back( { 20.f, 22.f, 75.f, 0.15f, Lead } );
        ScoreNotes                notes;
        AudioConditioner          cond, deaf;
        AudioConditioner::Context ctx, alone;
        ctx.notes = &notes;
        float before = 0.f, after = 0.f, stroke = 0.f, unheard = 0.f;
        for ( int i = 0; i < 60 * 24; ++i )
        {
            const float   t = i * dt;
            AudioFeatures in = denseMix( t );
            in.musicPresence = 0.2f;
            sayNotes( notes, piece, t );
            notes.advance( dt );
            const AudioFeatures f = cond.update( in, dt, ctx ), g = deaf.update( in, dt, alone );
            if ( t < 19.f )
                continue;
            before = t < 20.f ? std::max( before, std::max( f.chromaVis[3], f.snareVis ) ) : before;
            after = std::max( after, f.chromaVis[3] );
            stroke = std::max( stroke, f.snareVis );
            unheard = std::max( unheard, g.snareVis );
        }
        check( before < 0.02f && after > 0.15f && stroke > 0.6f && unheard < 0.01f,
               "a single quiet note over a drone has a share of the chroma and a stroke of its own, and the quietest "
               "piece is music",
               std::to_string( after ).substr( 0, 4 ) + " and " + std::to_string( stroke ).substr( 0, 4 ) );
    }

    // ---- an instrument begins in the middle of other music, stops dead, begins again: nothing jumps
    {
        std::vector<SaidNote> piece;
        for ( float from : { 5.f, 60.f } )
        {
            addChord( piece, from, from + 10.f, { 62, 66, 69 }, 0.9f, Pad );
            for ( int k = 0; k < 18; ++k )
                addChord( piece, from + 0.5f * k, from + 0.4f + 0.5f * k, { k % 2 ? 86 : 62 }, 1.f, Lead );
        }
        ScoreNotes                notes;
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        ctx.notes = &notes;
        StepWatch vis[12], slow[12], change, hue, height, sure, lean, kick, snare;
        float     none = -1.f;
        bool      exact = true;
        for ( int i = 0; i < 60 * 75; ++i )
        {
            const float t = i * dt;
            sayNotes( notes, piece, t );
            notes.advance( dt );
            AudioFeatures in = denseMix( t );
            in.chroma[1] += 0.5f; // what it guesses is far from what is said
            in.melodyConf = 0.9f;
            in.melodyNote = in.melodyPitch = 0.1f;
            const AudioFeatures f = cond.update( in, dt, ctx );
            if ( i > 60 ) // the conditioner's own first second
            {
                for ( int c = 0; c < 12; ++c )
                {
                    vis[c].see( f.chromaVis[c] );
                    slow[c].see( f.chromaSlow[c] );
                }
                change.see( f.harmonicChange );
                hue.see( f.chromaHue );
                height.see( f.melodyPitch );
                sure.see( f.melodyConf );
                lean.see( f.melodyLean );
                kick.see( f.kickVis );
                snare.see( f.snareVis );
            }
            // fifteen seconds after the first end the analysis has the word again, to the last bit
            if ( t > 45.f && t < 60.f )
            {
                none = std::max( none, notes.presence() );
                exact = exact && memcmp( f.chroma, in.chroma, sizeof( f.chroma ) ) == 0
                        && f.melodyPitch == in.melodyPitch && f.melodyConf == in.melodyConf;
            }
        }
        float chroma = 0.f, shape = 0.f;
        for ( int c = 0; c < 12; ++c )
        {
            chroma = std::max( chroma, vis[c].most );
            shape = std::max( shape, slow[c].most );
        }
        check( chroma < 0.035f && shape < 0.008f && hue.most < 0.00095f && change.most < 0.043f,
               "an instrument that begins, stops dead and begins again moves the harmony without a jump",
               "largest steps a frame: classes " + std::to_string( chroma ).substr( 0, 5 ) + ", the slow ones "
                   + std::to_string( shape ).substr( 0, 6 ) + ", change "
                   + std::to_string( change.most ).substr( 0, 5 ) );
        check( height.most < 0.04f && sure.most < 0.08f && lean.most < 0.04f && kick.most < 0.035f
                   && snare.most < 0.035f,
               "nor does the tune, nor the light of the changes and the strokes",
               "height " + std::to_string( height.most ).substr( 0, 5 ) + ", sure "
                   + std::to_string( sure.most ).substr( 0, 5 ) + ", lean " + std::to_string( lean.most ).substr( 0, 5 )
                   + ", light " + std::to_string( std::max( kick.most, snare.most ) ).substr( 0, 5 ) );
        check( none == 0.f && exact, "some seconds after the last note the analysis has the word again, to the bit" );
    }

    // ---- nobody says a note: not one bit is different
    {
        ScoreNotes                silent, guessed;
        AudioConditioner          plain, with, beside;
        AudioConditioner::Context ctx, ctx_with, ctx_beside;
        ctx_with.notes = &silent;
        ctx_beside.notes = &guessed;
        bool same = true, shown = true;
        for ( int i = 0; i < 60 * 40; ++i )
        {
            const float   t = i * dt;
            AudioFeatures in;
            memset( static_cast<void *>( &in ), 0, sizeof( in ) );
            const AudioFeatures mix = denseMix( t );
            memcpy( static_cast<void *>( &in ), &mix, sizeof( in ) );
            in.harmonicChange = 0.5f + 0.5f * std::sin( 0.9f * t );
            in.melodyNote = std::sin( 0.4f * t ) > 0.f ? 0.5f + 0.2f * std::sin( 1.1f * t ) : 0.f;
            in.melodyConf = in.melodyNote > 0.f ? 1.f : 0.f;
            in.soundLayerLevel[2] = 0.5f + 0.5f * std::sin( t );
            silent.advance( dt );
            guessed.note( ScoreNotes::Analysis, 3, 60.f, 0.5f, Pad );
            guessed.advance( dt );
            ctx.globalTime = ctx_with.globalTime = ctx_beside.globalTime = t;
            const AudioFeatures a = plain.update( in, dt, ctx ), b = with.update( in, dt, ctx_with );
            AudioFeatures       c = beside.update( in, dt, ctx_beside );
            shown = shown && c.noteCount == 1 && c.notes[1] == guessed.slot( 0 ).level;
            memset( c.notes, 0, sizeof( c.notes ) );
            c.noteCount = 0;
            same = same && memcmp( &a, &b, sizeof( a ) ) == 0 && memcmp( &a, &c, sizeof( a ) ) == 0;
        }
        check( same && shown && guessed.slot( 0 ).level > 0.49f && guessed.presence() == 0.f,
               "without an instrument's notes everything is as it was, to the bit; what the analysis guesses is shown "
               "but speaks for nobody" );
    }
}

/** The layers an instrument says over the ones that are there (AudioConditioner::ToldLayers), crossfaded both ways. */
void soundLayerChecks()
{
    printf( "\nthe layers of the sound (ScoreNotes.h, AudioConditioner)\n" );
    const float               dt = 1.f / 60.f;
    ScoreNotes                notes;
    AudioConditioner          cond, plain; // the second one hears no instrument
    AudioConditioner::Context ctx, ctx_plain;
    ctx.notes = &notes;
    StepWatch level[8], bright[8];
    bool      before = true, during = true, after = true;
    for ( int i = 0; i < 60 * 90; ++i )
    {
        const float   t = i * dt;
        AudioFeatures in;
        in.musicPresence = 1.f;
        for ( int k = 0; k < 5; ++k ) // five that somebody has learnt
        {
            in.soundLayerLevel[k] = 0.5f + 0.3f * std::sin( 0.5f * t + static_cast<float>( k ) );
            in.soundLayerBright[k] = 0.1f + 0.2f * static_cast<float>( k );
            in.soundLayerTonal[k] = 0.3f;
        }
        if ( t > 10.f && t < 30.f && i % 6 == 0 ) // an instrument says three, ten times a second
        {
            notes.layer( 0, 0, 0.8f, 0.2f, "Foundation" );
            notes.layer( 0, 1, 0.4f + 0.1f * std::sin( t ), 0.5f, "Noise bed" );
            notes.layer( 0, 2, 0.6f, 0.9f, "Haze" );
        }
        notes.advance( dt );
        const AudioFeatures f = cond.update( in, dt, ctx ), learnt = plain.update( in, dt, ctx_plain );
        const auto          same = [&]
        {
            return memcmp( f.soundLayerLevel, learnt.soundLayerLevel, sizeof( f.soundLayerLevel ) ) == 0
                   && memcmp( f.soundLayerBright, learnt.soundLayerBright, sizeof( f.soundLayerBright ) ) == 0
                   && memcmp( f.soundLayerTonal, learnt.soundLayerTonal, sizeof( f.soundLayerTonal ) ) == 0;
        };
        before = before && ( t > 10.f || same() );
        after = after && ( t < 85.f || same() );
        if ( i == 60 * 28 )
            during = std::fabs( f.soundLayerLevel[0] - 0.8f ) < 0.01f
                     && std::fabs( f.soundLayerBright[0] - 0.2f ) < 0.01f && f.soundLayerTonal[0] > 0.85f
                     && f.soundLayerTonal[1] < 0.15f && std::fabs( f.soundLayerTonal[2] - 0.5f ) < 0.05f
                     && f.soundLayerLevel[3] < 0.01f && f.soundLayerLevel[4] < 0.01f && notes.presence() == 0.f;
        for ( int k = 0; k < 8; ++k )
        {
            level[k].see( f.soundLayerLevel[k] );
            bright[k].see( f.soundLayerBright[k] );
        }
    }
    float loud = 0.f, light = 0.f;
    for ( int k = 0; k < 8; ++k )
    {
        loud = std::max( loud, level[k].most );
        light = std::max( light, bright[k].most );
    }
    check( before && during && after,
           "an instrument's layers take the places of the learnt ones, their names say what is noise; afterwards the "
           "learnt ones are back, to the bit" );
    // an eased step of 0.8 is 0.041 a frame where it is steepest
    check( loud < 0.045f && light < 0.03f, "and they come and go without a jump",
           "largest steps a frame " + std::to_string( loud ).substr( 0, 5 ) + " and "
               + std::to_string( light ).substr( 0, 5 ) );
}

/** The analysis as a sender of notes (NoteGuess.h): few, quiet, steady -- and silent where somebody knows better. */
void noteGuessChecks()
{
    printf( "\nthe analysis as a sender of notes (NoteGuess.h)\n" );
    const float dt = 1.f / 60.f;
    /** What a run of the guesses showed. */
    struct Shown
    {
        int   late = 0;      ///< Notes that began after the first five seconds.
        int   most = 0;      ///< Notes that sounded at once.
        float loudest = 0.f; ///< The highest level.
        float spoke = 0.f;   ///< The highest presence().
    };
    // The chroma of a held sound: some classes that stand out, and flutter over all twelve.
    const auto listen = [&]( std::initializer_list<int> classes, float share, float flutter, float music )
    {
        Shown      s;
        ScoreNotes notes;
        NoteGuess  guess;
        int        early = 0;
        for ( int i = 0; i < 60 * 60; ++i )
        {
            const float   t = i * dt;
            AudioFeatures in = denseMix( t );
            in.musicPresence = music;
            float sum = 0.f;
            for ( int c = 0; c < 12; ++c )
            {
                const float x = static_cast<float>( c );
                in.chroma[c] = 0.05f * ( 1.f + flutter * std::sin( 7.f * t + 2.1f * x ) * std::sin( 0.9f * t + x ) );
            }
            for ( const int c : classes )
                in.chroma[c] += share * ( 1.f + 0.4f * std::sin( 5.f * t + static_cast<float>( c ) ) );
            for ( float v : in.chroma )
                sum += v;
            for ( float &v : in.chroma )
                v /= sum;
            guess.step( in, notes, dt );
            notes.advance( dt );
            int now = 0;
            for ( int k = 0; k < ScoreNotes::MaxNotes; ++k )
            {
                now += notes.slot( k ).id >= 0 && notes.slot( k ).released < 0.f ? 1 : 0;
                s.loudest = std::max( s.loudest, notes.slot( k ).level );
            }
            s.most = std::max( s.most, now );
            s.spoke = std::max( s.spoke, notes.presence() );
            early = i == 60 * 5 ? notes.begun() : early;
        }
        s.late = notes.begun() - early;
        return s;
    };
    const Shown drone = listen( { 9, 4 }, 0.5f, 0.8f, 1.f ), chord = listen( { 0, 3, 7, 10, 2 }, 0.4f, 0.8f, 1.f );
    const Shown noise = listen( {}, 0.f, 1.f, 1.f ), speech = listen( { 9, 4 }, 0.5f, 0.8f, 0.3f );
    check( drone.most == 2 && drone.late == 0 && drone.loudest > 0.2f && drone.loudest <= 0.6f && drone.spoke == 0.f,
           "a drone of two tones shows two quiet places, and they stay",
           "at most " + std::to_string( drone.loudest ).substr( 0, 4 ) );
    check( chord.most <= NoteGuess::MostClasses && chord.most >= 3 && chord.late == 0,
           "a chord of five shows no more than four, and none take turns",
           std::to_string( chord.most ) + " places, " + std::to_string( chord.late ) + " late" );
    check( noise.most == 0 && speech.most == 0, "noise shows none, and neither does somebody talking" );

    // ---- a tune, and an instrument that says its notes from some point on
    ScoreNotes notes;
    NoteGuess  guess;
    int        begun[2] = {}, other = 0;
    float      heard = 0.f, left = 0.f;
    for ( int i = 0; i < 60 * 40; ++i )
    {
        const float   t = i * dt;
        AudioFeatures in = denseMix( t );
        const int     k = static_cast<int>( t ); // a note a second, of eight tenths of one; between them it stumbles
        const float   in_note = t - static_cast<float>( k );
        in.chroma[( 2 * ( k % 5 ) ) % 12] += 0.2f;
        in.melodyConf = 1.f;
        in.melodyNote = in_note < 0.8f ? tones::melodyScale( tones::hzOf( 60.3f + 2.f * ( k % 5 ) ) )
                                       : 0.3f + 0.1f * static_cast<float>( i % 3 );
        guess.step( in, notes, dt );
        if ( t > 20.f )
            notes.note( 0, 1, 50.f, 0.7f, NoteVoiceE::PAD );
        notes.advance( dt );
        begun[t < 20.f ? 0 : 1] = notes.begun();
        for ( int s = 0; s < ScoreNotes::MaxNotes; ++s )
        {
            const ScoreNotes::Note &n = notes.slot( s );
            if ( n.id < 0 || n.sender != ScoreNotes::Analysis )
                continue;
            heard = t < 20.f ? std::max( heard, n.level ) : heard;
            left = t > 30.f ? std::max( left, n.level ) : left;
            other += t < 20.f && n.age < 1.5f * dt && std::fabs( n.toPitch - ( 60.f + 2.f * ( k % 5 ) ) ) > 0.1f ? 1
                                                                                                                 : 0;
        }
    }
    check( begun[0] >= 19 && begun[0] <= 21 && other == 0 && heard > 0.3f && heard <= 0.6f,
           "a tune shows a note for each of its own, and none for what is heard between them",
           std::to_string( begun[0] ) + " in 20 s" );
    check( left == 0.f && notes.presence() > 0.99f, "what the analysis guesses is gone once an instrument speaks" );
}

/**  The building blocks of a show that runs for days (LongRunVariety.h): the scene memory, the lab clock, the novelty
 * of a class and the walk's range.
 *
 * The lab clock is run over two simulated days with hand-made scenes of 50..110 s and lab stays of ten minutes:
 * the share it keeps must land on the share asked for, and two labs must never follow each other.
 **/
void longRunChecks()
{
    printf( "\nlong runs (LongRunVariety.h)\n" );

    RecentScenes r;
    r.setCapacity( 3 );
    for ( const char *n : { "a", "b", "c", "d" } )
        r.push( n );
    check( r.size() == 3 && !r.contains( "a" ) && r.contains( "b" ) && r.contains( "d" ),
           "the scene memory holds its capacity and lets the oldest go" );
    r.assign( { "a", "b", "a" } );
    r.push( "c" );
    const std::vector<std::string> kept = r.names();
    check( kept == std::vector<std::string>( { "b", "a", "c" } ) && r.contains( "a" ),
           "a scene shown twice stays in while its newer showing does" );
    r.setCapacity( 2 );
    r.assign( { "x", "", "y", "z" } );
    check( r.names() == std::vector<std::string>( { "y", "z" } ) && !r.contains( "x" ),
           "a stored memory is trimmed from its old end, empty names skipped" );
    r.setCapacity( 0 );
    r.push( "q" );
    check( r.size() == 0 && !r.contains( "q" ), "a memory of capacity 0 holds nothing" );

    LabShareClock clock;
    check( !clock.wantLab( false, 0.f ), "without a share the labs are never called for" );
    clock.setTarget( 1.f );
    check( clock.wantLab( true, 0.9f ), "at a share of 1 always a lab, even after one" );
    clock.setTarget( 0.35f );
    check( clock.wantLab( false, 0.2f ) && !clock.wantLab( false, 0.5f ),
           "before any time is booked the dice decide, at the share asked for" );
    check( !clock.wantLab( true, 0.f ), "never two labs in a row" );

    // Two days: a lab stays ten minutes, a hand-made scene 50..110 s (a fixed LCG, so the run is the same every time).
    unsigned int lcg = 12345u;
    auto         uni = [&lcg]()
    {
        lcg = lcg * 1664525u + 1013904223u;
        return static_cast<float>( lcg >> 8 ) / 16777216.f;
    };
    clock.setLabStay( 600.f );
    bool  lab = false, twice = false;
    float lab_secs = 0.f, all_secs = 0.f;
    while ( all_secs < 48.f * 3600.f )
    {
        const bool next = clock.wantLab( lab, uni() );
        twice = twice || ( lab && next );
        lab = next;
        const float secs = lab ? 600.f : 50.f + 60.f * uni();
        clock.add( secs, lab );
        all_secs += secs;
        lab_secs += lab ? secs : 0.f;
    }
    const float share = lab_secs / all_secs;
    check( share > 0.34f && share < 0.36f && !twice, "over two days the labs get the share asked for (35 %)",
           std::to_string( static_cast<int>( share * 1000.f + 0.5f ) / 10.f ).substr( 0, 4 ) + " %" );

    LabShareClock decay;
    decay.add( 3.f * 3600.f, true );
    decay.add( 3.f * 3600.f, false );
    check( decay.share() > 0.26f && decay.share() < 0.28f,
           "the clock follows the last hours: three hours of labs, then three without, read as 27 %" );

    check( classNovelty( -1.0 ) == 1.f && classNovelty( 0.0 ) == 0.2f
               && classNovelty( 3.0 * 3600.0 ) > 0.59f && classNovelty( 3.0 * 3600.0 ) < 0.61f
               && classNovelty( 6.0 * 3600.0 ) == 1.f && classNovelty( 30.0 * 3600.0 ) == 1.f,
           "a class seen just now weighs 0.2, after three hours 0.6, after six (or never seen) 1" );

    check( walkTarget( 0.5f, 0.f, 0.6f ) > 0.29f && walkTarget( 0.5f, 0.f, 0.6f ) < 0.31f
               && walkTarget( -1.f, 0.2f, 0.4f ) == 0.2f && walkTarget( 2.f, 0.f, 1.f ) == 0.999f
               && walkTarget( 0.5f, 0.4f, 0.4f ) == 0.4f,
           "a walk target lands in the entry's range, never past the last class" );
}

/**  The space journeys (VoyagePlanner.h): six ships with a scene of each stage and some scenes that show none, over
 * 20000 scene changes, a drop now and then.
 *
 * What must hold for every route: three to five scenes in the stages' order, no shader file twice, all but one of them
 * (of five: two) showing the ship, one before the leap and one at the other end; six scenes between two journeys; no
 * ship again within the next four; a drop goes to the leap and nowhere else.
 **/
void voyageChecks()
{
    printf( "\nspace journeys (VoyagePlanner.h)\n" );
    VoyagePlanner v;
    check( v.begin( 0, []( unsigned )
    { return 2; }, []()
    { return 0.f; } )
                   < 0
               && v.follow( 0 ) < 0 && v.leap() < 0,
           "without scenes there is no journey" );

    // Entries 0..99 are ordinary scenes; then per ship depart, way, way, jump, far, far; then three for any ship.
    static const char *Stages[] = { "depart", "way", "way", "jump@0.12", "far", "far" };
    struct Berth
    {
        int         ship, stage;
        std::string file;
    };
    std::vector<Berth> berths( 100, Berth{ -2, 0, "" } );
    for ( int s = 0; s < 6; ++s )
        for ( int k = 0; k < 6; ++k )
        {
            const std::string file = std::string( Stages[k] ) + std::to_string( k ) + ".frag";
            v.add( static_cast<unsigned>( berths.size() ), std::string( Stages[k] ) + ":Ship" + std::to_string( s ),
                   file );
            berths.push_back( { s, k == 0 ? 0 : ( k < 3 ? 1 : ( k == 3 ? 2 : 3 ) ), file } );
        }
    for ( int k = 0; k < 3; ++k )
    {
        const std::string file = "any" + std::to_string( k ) + ".frag";
        v.add( static_cast<unsigned>( berths.size() ), std::string( k ? "way" : "depart" ) + ":*,nowhere:Ship9", file );
        berths.push_back( { -1, k ? 1 : 0, file } );
    }
    check( v.knows( 100 ) && v.knows( 138 ) && !v.knows( 5 ), "an entry with the attribute belongs to journeys" );

    unsigned int lcg = 4711u;
    auto         uni = [&lcg]()
    {
        lcg = lcg * 1664525u + 1013904223u;
        return static_cast<float>( lcg >> 8 ) / 16777216.f;
    };
    v.setRate( 0.f );
    for ( int i = 0; i < 20; ++i )
        v.noteShown();
    check( v.begin( 100, []( unsigned )
    { return 2; }, []()
    { return 0.f; } )
               < 0,
           "a preset may do without journeys" );
    v.setRate( 5.f );

    unsigned              act = 0;
    bool                  order = true, own = true, gap = true, rest = true, once = true, ends = true, leapt = true;
    bool                  skipped = false;
    int                   since = 1000, drops = 0, lengths[6] = {};
    std::vector<unsigned> legs; // the journey on screen so far
    std::vector<int>      ships;
    for ( int i = 0; i < 20000; ++i )
    {
        v.noteShown();
        const bool was = v.underWay();
        int        next = v.follow( act );
        if ( !was && v.underWay() )
        {
            gap = gap && since >= VoyagePlanner::Gap;
            legs.clear();
            skipped = false;
        }
        if ( was || v.underWay() )
            legs.push_back( act );
        else
            ++since;
        if ( was && !v.underWay() ) // the last scene has come on
        {
            since = 0;
            int ship = -1, strangers = 0;
            for ( const unsigned e : legs )
            {
                ship = berths[e].ship >= 0 ? berths[e].ship : ship;
                strangers += berths[e].ship < 0 ? 1 : 0;
            }
            for ( size_t k = 0; k < legs.size(); ++k )
            {
                own = own && ( berths[legs[k]].ship == ship || berths[legs[k]].ship == -1 );
                order = order && ( k == 0 || berths[legs[k]].stage >= berths[legs[k - 1]].stage );
                for ( size_t m = 0; m < k; ++m )
                    once = once && berths[legs[k]].file != berths[legs[m]].file;
            }
            own = own && strangers <= ( legs.size() >= 5 || skipped ? 2 : 1 ); // a drop skips scenes of a longer route
            ends = ends && legs.size() <= 5 && berths[legs.front()].stage <= 1 && berths[legs.back()].stage == 3;
            ++lengths[std::min<size_t>( legs.size(), 5 )];
            for ( size_t k = ships.size() > 4 ? ships.size() - 4 : 0; k < ships.size(); ++k )
                rest = rest && ships[k] != ship;
            ships.push_back( ship );
        }
        if ( v.underWay() && uni() < 0.1f ) // a drop
        {
            const int leap = v.leap();
            leapt = leapt && ( leap >= 0 ) == ( berths[act].stage < 2 );
            if ( leap >= 0 )
            {
                const float at = berths[leap].stage == 2 ? 0.12f : 0.f; // no jump: the strange place itself
                leapt = leapt && berths[leap].stage >= 2 && v.eventAt( static_cast<unsigned>( leap ) ) == at;
                skipped = skipped || leap != next;
                next = leap;
                ++drops;
            }
        }
        if ( next < 0 )
        {
            next = static_cast<int>( uni() * static_cast<float>( berths.size() ) );
            const int first = v.begin( static_cast<unsigned>( next ),
                                       [act]( unsigned e )
            { return e == act ? 0 : ( e % 3 ? 2 : 1 ); }, uni );
            next = first >= 0 ? first : next;
        }
        act = static_cast<unsigned>( next );
    }
    check( v.count() > 500 && std::abs( v.count() - static_cast<int>( ships.size() ) ) <= 1 && drops > 100,
           "journeys come, and every one of them ends", std::to_string( v.count() ) );
    check( order && once && ends, "three to five scenes in the stages' order, no scene twice" );
    check( lengths[3] > 0 && lengths[4] > lengths[3] / 2 && lengths[5] > 0, "in all three lengths" );
    check( own, "the ship stays the same; at most one scene (of five: two) shows none" );
    check( gap && rest, "six scenes between two journeys, and no ship again within the next four" );
    check( leapt, "a drop goes to the leap, and only from before it" );
    check( !v.telling() && v.stories().empty(), "without the later stages no ship has a story" );

    // A jump by hand ends the journey.
    unsigned first = 0;
    for ( int i = 0; i < VoyagePlanner::Gap; ++i )
        v.noteShown();
    v.follow( 0 );
    for ( int i = 0; i < VoyagePlanner::Gap; ++i )
        v.noteShown();
    first = static_cast<unsigned>( v.begin( 100, []( unsigned )
    { return 2; }, []()
    { return 0.5f; } ) );
    check( v.ahead( first ) && !v.underWay() && v.follow( first ) >= 0 && v.underWay() && v.follow( 7 ) < 0
               && !v.underWay() && v.text().empty(),
           "a jump by hand to another scene ends the journey" );
}

/**  The long route (VoyagePlanner.h): one freighter with her ten scenes and four that may stand between them, among
 * other ships and ordinary scenes, over two hundred hours of show.
 *
 * What must hold: none before some minutes of show, and four hours between two of them; the ten in their order, nothing
 * twice, twelve to eighteen scenes, about half an hour; a drop goes to a leap that is near and to no other; what is
 * remembered of the last one holds after a restart; the rate 0 means none.
 **/
void longRouteChecks()
{
    printf( "\nthe long route (VoyagePlanner.h)\n" );
    VoyagePlanner            v;
    std::vector<int>         place( 100, -1 ); // per entry: 1..10 her scenes, 0 one between them, -1 none of it
    std::vector<std::string> stage( 100 );
    const auto               add = [&]( const std::string &tag, int p )
    {
        const unsigned    e = static_cast<unsigned>( place.size() );
        const std::string file = "s" + std::to_string( e ) + ".frag";
        if ( p >= 0 )
            v.addLong( e, tag, file );
        else
            v.add( e, tag, file );
        place.push_back( tag.find( '*' ) != std::string::npos ? 0 : p );
        stage.push_back( tag );
    };
    for ( const char *any : { "depart:*", "depart:*", "way:*", "way:*", "arrive:*" } )
        add( any, -1 );
    for ( int p = 1; p <= VoyagePlanner::LongOwn; ++p )
        add( std::to_string( p ) + ( p == 5 ? "@0.4" : "" ) + ":Freighter", p );
    for ( const char *hers : { "way:Freighter", "way:Freighter", "jump@0.12:Freighter", "far:Freighter" } )
        add( hers, 0 );
    for ( int s = 0; s < 6; ++s )
        for ( const char *st : { "depart", "way", "jump", "far" } )
            add( std::string( st ) + ":Ship" + std::to_string( s ), -1 );

    unsigned int lcg = 1226u;
    auto         uni = [&lcg]()
    {
        lcg = lcg * 1664525u + 1013904223u;
        return static_cast<float>( lcg >> 8 ) / 16777216.f;
    };
    double        clock = 0.0, last = -1.0, began = 0.0, shortest = 1e9, longest = 0.0, first = -1.0;
    unsigned      act = 0, before = 0; // the scene on screen, and the one a route began behind
    int           routes = 0, on = 0, seen = 0, drops = 0, fewest = 99, most = 0;
    bool          gap = true, order = true, once = true, near_leap = true, hers = true;
    std::set<int> shown;
    const auto    run = [&]( double hours )
    {
        for ( const double end = clock + 3600.0 * hours; clock < end; clock += 70.0 + 60.0 * uni() )
        {
            v.setClock( clock );
            v.noteShown();
            const bool was = on > 0;
            int        next = v.follow( act );
            if ( v.chapter() == "route" && v.underWay() && !was )
            {
                gap = gap && ( last < 0.0 || clock - last >= 4.0 * 3600.0 );
                first = first < 0.0 ? clock : first;
                began = clock;
                on = seen = 0;
                shown.clear();
            }
            if ( was || ( v.chapter() == "route" && v.underWay() ) )
            {
                ++on;
                hers = hers && place[act] >= 0;
                once = once && shown.insert( static_cast<int>( act ) ).second;
                order = order && ( place[act] <= 0 || place[act] > seen );
                seen = std::max( seen, place[act] );
                if ( !v.underWay() ) // the last one has come on
                {
                    ++routes;
                    last = clock;
                    if ( drops == 0 )
                    {
                        // (the last of her own may have been on screen when it began: that one is left out)
                        order = order && ( seen == VoyagePlanner::LongOwn || place[before] == VoyagePlanner::LongOwn );
                        fewest = std::min( fewest, on );
                        most = std::max( most, on );
                        shortest = std::min( shortest, clock - began );
                        longest = std::max( longest, clock - began );
                    }
                    on = 0;
                }
            }
            if ( v.chapter() == "route" && routes >= 20 && uni() < 0.15f )
            {
                const int leap = v.leap();
                int       ahead = 0; // the first leap still to come, and how far it is
                for ( ; leap >= 0 && v.ahead( static_cast<unsigned>( leap ) ) && ahead == 0; )
                    ahead = 1;
                near_leap = near_leap
                            && ( leap < 0
                                 || ( ahead == 1 && stage[leap].find( place[leap] == 5 ? "5@" : "jump" ) == 0 ) )
                            && ( seen >= 2 || leap < 0 );
                if ( leap >= 0 )
                {
                    next = leap;
                    ++drops;
                }
            }
            if ( next < 0 )
            {
                next = static_cast<int>( uni() * static_cast<float>( place.size() ) );
                const int begun = v.begin( static_cast<unsigned>( next ), [&act]( unsigned e )
                { return e == act ? 0 : 2; }, uni );
                next = begun >= 0 ? begun : next;
                before = begun >= 0 ? act : before;
            }
            act = static_cast<unsigned>( next );
        }
    };
    v.setRate( 12.f );
    run( 30.0 );
    check( routes == 0, "without a rate there is none" );
    v.setLongRoute( 4.f );
    run( 170.0 );
    check( routes > 25 && first >= 60.0 * VoyagePlanner::LongFirst, "it comes, again and again",
           std::to_string( routes ) );
    check( gap, "four hours of show lie between two of them" );
    check( order && once && hers, "her ten scenes in their order, nothing twice, no other ship" );
    check( fewest >= 12 && most <= 18 && shortest > 20.0 * 60.0 && longest < 38.0 * 60.0, "about half an hour",
           std::to_string( static_cast<int>( shortest / 60.0 ) ) + ".."
               + std::to_string( static_cast<int>( longest / 60.0 ) ) + " min" );
    check( near_leap && drops > 5, "a drop goes to a leap that is near, and to no other", std::to_string( drops ) );

    // After a restart: the show since the last one is remembered.
    VoyagePlanner w;
    for ( int p = 1; p <= VoyagePlanner::LongOwn; ++p )
        w.addLong( static_cast<unsigned>( p ), std::to_string( p ) + ":Freighter", "s" + std::to_string( p ) );
    w.setRate( 100.f );
    w.setLongRoute( 4.f );
    w.restore( { "LongRoute:200" } );
    const auto begins = [&w]( double secs )
    {
        w.setClock( secs );
        for ( int i = 0; i < VoyagePlanner::Gap; ++i )
            w.noteShown();
        return w.begin( 99, []( unsigned )
        { return 2; }, []()
        { return 0.5f; } )
               >= 0;
    };
    check( !begins( 38.0 * 60.0 ) && begins( 41.0 * 60.0 ),
           "what is remembered of the last one holds after a restart" );
}

/** Self test of the journeys of one photo through several laboratories (LabJourney.h): 20000 scene changes with fifteen
 * labs among fifty scenes, a jump by hand now and then.
 *
 * What must hold for every route: three to five labs, none twice, never two of a kind in a row, visits within their
 * limits; five other scenes between two journeys; a jump ends the journey; the rate is the one set.
 **/
void labJourneyChecks()
{
    printf( "\none photo through several labs (LabJourney.h)\n" );
    static const char *Labs[] = { "ChainLab2D", "ExposureLab", "FoldLab", "GlassLab", "PartitionLab",
                                  "SelfMapLab", "EngravingLab", "TwinPhotoLab", "DefectLab", "StripLab",
                                  "TwistLab", "PhaseLab", "MeterLab", "AtlasLab", "BandLab" };
    unsigned int       lcg = 815u;
    auto               uni = [&lcg]()
    {
        lcg = lcg * 1664525u + 1013904223u;
        return static_cast<float>( lcg >> 8 ) / 16777216.f;
    };
    LabJourney j;
    j.setRate( 1.f );
    auto fits = []( unsigned )
    { return 1; };
    j.add( 0, "ExposureLab.frag" );
    j.add( 1, "StripLab.frag" );
    j.add( 2, "FlowPaintLab.frag" );
    check( j.begin( 0, true, fits, uni ) < 0 && !j.underWay(), "three labs of one kind make no journey" );

    j.clear();
    const unsigned Count = sizeof( Labs ) / sizeof( Labs[0] );
    for ( unsigned i = 0; i < Count; ++i )
        j.add( i, std::string( Labs[i] ) + ".frag" );
    j.setStay( 150.f );
    j.setRate( 0.f );
    check( j.begin( 0, true, fits, uni ) < 0, "a preset may do without them" );
    j.setRate( 0.25f );
    check( j.begin( 40, false, fits, []()
    { return 0.f; } )
               < 0,
           "none begins with a scene that is no lab" );

    bool     length = true, once = true, kinds = true, stays = true, gap = true, follows = true, jumps = true;
    int      since = 1000, asked = 0, begun = 0;
    unsigned act = 40;
    for ( int i = 0; i < 20000; ++i )
    {
        j.noteShown();
        const bool was = j.begun();
        int        next = j.follow( act );
        if ( j.at( act ) )
        {
            if ( !was )
                gap = gap && since >= LabJourney::Gap;
            since = 0;
            follows = follows && j.stay() > 0.f;
        }
        else
            ++since;
        if ( !j.underWay() )
        {
            const unsigned rolled = static_cast<unsigned>( uni() * 50.f );
            next = static_cast<int>( rolled );
            if ( rolled < Count && since >= LabJourney::Gap )
            {
                ++asked;
                const int first = j.begin( rolled, true, fits, uni );
                if ( first >= 0 )
                {
                    ++begun;
                    next = first;
                    const std::vector<LabJourney::Stop> &r = j.route();
                    length = length && r.size() >= 3 && r.size() <= 5 && r[0].entry == rolled;
                    for ( size_t a = 0; a < r.size(); ++a )
                    {
                        stays = stays && r[a].stay >= LabJourney::ShortStay && r[a].stay <= LabJourney::LongStay;
                        kinds = kinds
                                && ( a == 0 || LabJourney::kindOf( r[a].file ) != LabJourney::kindOf( r[a - 1].file ) );
                        for ( size_t b = 0; b < a; ++b )
                            once = once && r[a].file != r[b].file;
                    }
                }
            }
        }
        else if ( next < 0 ) // the last lab is on: an ordinary scene follows
            next = 20 + static_cast<int>( uni() * 30.f );
        else if ( uni() < 0.03f ) // a jump by hand
        {
            j.follow( 49 );
            jumps = jumps && !j.underWay();
            next = 49;
        }
        act = static_cast<unsigned>( next );
    }
    const float rate = static_cast<float>( begun ) / static_cast<float>( std::max( asked, 1 ) );
    check( length, "three to five labs, the first of them the one that was rolled",
           std::to_string( j.count() ) + " journeys" );
    check( once, "no lab twice on a journey" );
    check( kinds, "never two of a kind in a row" );
    check( stays, "a visit is as long as it should be" );
    check( gap, "five other scenes between two journeys" );
    check( follows, "the journey follows the labs on screen" );
    check( jumps, "a jump ends it" );
    check( std::fabs( rate - 0.25f ) < 0.03f, "as many of the lab visits as the preset asks for",
           std::to_string( rate ) );
}

/** A fleet for the stories' self test (storyChecks()): twelve ships with the scenes of every chapter, scenes that show
 * no ship, scenes that show two, a crowd of ordinary scenes -- and a show that runs over it as SceneScheduler does. */
struct StoryBench
{
    static const int Ships = 12;  ///< How many ships there are.
    static const int Plain = 200; ///< Ordinary scenes, one file each.
    static const int Span = 40;   ///< A scene of a chapter was on at least this many scenes ago.
    /** A voyage of the run. */
    struct Voyage
    {
        std::string              ship;    ///< Whose it is.
        std::string              chapter; ///< The chapter it tells; empty: it stands alone.
        std::string              met;     ///< The ship it meets; empty: none.
        std::vector<std::string> files;   ///< Its scenes.
    };

    VoyagePlanner              planner;      ///< The planner under test.
    RecentScenes               memory;       ///< The scenes shown, as the scheduler remembers them.
    std::vector<std::string>   files;        ///< File name per entry.
    std::vector<Voyage>        voyages;      ///< The voyages begun, in order.
    std::map<std::string, int> next;         ///< Per ship with a story: the chapter that comes next (0..7).
    unsigned int               lcg = 815u;   ///< The random stream.
    unsigned                   act = 0;      ///< The scene on screen.
    bool                       gaps = false; ///< Some chapters have no scenes: a story may pass over them.
    bool                       order = true; ///< Every voyage told the chapter its ship had come to, and only that one.
    bool                       turn = true;  ///< A drop went to the turning point, and only from before it.
    bool                       span = true;  ///< No scene of a voyage was on within the last Span scenes.
    bool                       well = true;  ///< Only ships that were on their way, and not adrift, were met.
    int                        told = 0;     ///< Chapters told.
    int                        drops = 0;    ///< Drops that went to a turning point.
    int                        most = 0;     ///< Most stories that ran side by side.

    /**  Adds an entry.
     *
     * @param tag   Its attribute `voyage`; empty: an ordinary scene. (in)
     * @param file  Its shader file. (in)
     **/
    void add( const std::string &tag, const std::string &file )
    {
        if ( !tag.empty() )
            planner.add( static_cast<unsigned>( files.size() ), tag, file );
        files.push_back( file );
    }
    /**  Builds the fleet.
     *
     * @param without  A scene is left out when this says so of its ship and its stage; null: none is. (in)
     * @param ships    How many ships it has. (in)
     **/
    explicit StoryBench( const std::function<bool( int, const std::string & )> &without = nullptr, int ships = Ships )
    {
        static const std::pair<const char *, int> Hers[] = { { "depart", 1 }, { "way", 3 },     { "jump", 2 },
                                                             { "far", 4 },    { "trouble", 2 }, { "adrift", 2 },
                                                             { "repair", 2 }, { "arrive", 2 } };
        static const std::pair<const char *, int> Nobodys[] = {
            { "depart", 2 }, { "way", 3 }, { "adrift", 2 }, { "repair", 2 }, { "arrive", 2 } };
        for ( int i = 0; i < Plain; ++i )
            add( "", "plain" + std::to_string( i ) + ".frag" );
        for ( int s = 0; s < ships; ++s )
            for ( const auto &h : Hers )
                for ( int k = 0; k < h.second && !( without && without( s, h.first ) ); ++k )
                    add( std::string( h.first ) + ":Ship" + std::to_string( s ),
                         h.first + std::to_string( k ) + ".frag" );
        for ( const auto &h : Nobodys )
            for ( int k = 0; k < h.second; ++k )
                add( std::string( h.first ) + ":*", std::string( "any-" ) + h.first + std::to_string( k ) + ".frag" );
        for ( int s = 1; s < ships; ++s )
            add( "meet:Ship0+Ship" + std::to_string( s ), "lounge.frag" );
        for ( int s = 1; s + 1 < ships; s += 2 )
            add( "meet:Ship" + std::to_string( s ) + "+Ship" + std::to_string( s + 1 ), "storm.frag" );
        memory.setCapacity( 160 );
        planner.setRate( 12.f );
    }
    /**  A random number.
     *
     * @return
     *   0..1.
     **/
    float uni()
    {
        lcg = lcg * 1664525u + 1013904223u;
        return static_cast<float>( lcg >> 8 ) / 16777216.f;
    }
    /**  The place of a word among the chapters.
     *
     * @param word  The chapter's name, or "rests". (in)
     *
     * @return
     *   0..7, or -1 for another word.
     **/
    static int chapterOf( const std::string &word )
    {
        static const char *Words[] = { "departure", "passage", "abroad", "trouble", "repair", "homeward", "arrival",
                                       "rests" };
        for ( int c = 0; c < 8; ++c )
            if ( word == Words[c] )
                return c;
        return -1;
    }
    /**  The stage a scene of the fleet belongs to.
     *
     * @param file  Its shader file. (in)
     *
     * @return
     *   "depart", "way" (also a scene that shows two ships), ...
     **/
    static std::string stageOf( const std::string &file )
    {
        if ( file == "lounge.frag" || file == "storm.frag" )
            return "way";
        const size_t from = file.compare( 0, 4, "any-" ) == 0 ? 4 : 0;
        return file.substr( from, file.find_first_of( "0123456789" ) - from );
    }
    /**  Reads where the stories stand.
     *
     * @return
     *   Ship -> the chapter that comes next.
     **/
    std::map<std::string, int> read() const
    {
        std::map<std::string, int> now;
        for ( const std::string &s : planner.stories() )
            now[s.substr( 0, s.find( ':' ) )] = chapterOf( s.substr( s.find( ':' ) + 1 ) );
        return now;
    }
    /** Notes the voyage that has just begun, and checks that it tells what comes next. */
    void noteVoyage()
    {
        Voyage            v;
        const std::string text = planner.text();
        v.ship = text.substr( 0, text.find( ':' ) );
        v.chapter = planner.chapter();
        v.met = planner.met();
        for ( size_t from = text.find( ": " ) + 2; from < text.size(); )
        {
            const size_t to = std::min( text.find( " > ", from ), text.size() );
            v.files.push_back( text.substr( from, to - from ) );
            from = to + 3;
        }
        const int due = next.count( v.ship ) && next[v.ship] < 7 ? next[v.ship] : 0;
        if ( !v.chapter.empty() )
            order = order && ( gaps ? chapterOf( v.chapter ) >= due : chapterOf( v.chapter ) == due );
        if ( !v.met.empty() )
            well = well && next.count( v.met ) && next[v.met] >= 1 && next[v.met] <= 6 && next[v.met] != 4;
        voyages.push_back( v );
    }
    /** Follows a change of the stories: one ship has come one chapter further, or a meeting has changed the turns. */
    void noteChange()
    {
        const std::map<std::string, int> now = read();
        int                              running = 0, moved = 0;
        for ( const auto &s : now )
        {
            running += s.second < 7 ? 1 : 0;
            const int was = next.count( s.first ) ? next[s.first] : 0;
            if ( s.second == was )
                continue;
            ++moved;
            order = order && ( gaps || ( s.second == was % 7 + 1 && s.first == voyages.back().ship ) );
        }
        order = order && ( gaps || moved <= 1 );
        told += moved;
        most = std::max( most, running );
        next = now;
    }
    /**  One scene change: the scene to come has come on, and the one after it is chosen.
     *
     * @param drop  How often a drop lands on a scene of a voyage, 0..1. (in)
     **/
    void step( float drop = 0.1f )
    {
        const int  begun = planner.count(), ago = memory.since( files[act] );
        const bool was = planner.underWay();
        planner.noteShown();
        memory.push( files[act] );
        int after = planner.follow( act );
        if ( planner.count() != begun )
            noteVoyage();
        if ( was || planner.underWay() )
            span = span && ( ago < 0 || ago >= Span );
        if ( planner.takeChange() )
            noteChange();
        if ( planner.underWay() && !voyages.back().chapter.empty() )
        {
            // The first scene of the chapter's stage is where a drop goes, until it is on.
            static const char *Turns[] = { "way", "jump", "far", "trouble", "repair", "jump", "arrive" };
            const Voyage      &v = voyages.back();
            const std::string  stage = Turns[chapterOf( v.chapter )];
            size_t             at = 0, on = 0;
            while ( at < v.files.size() && stageOf( v.files[at] ) != stage )
                ++at;
            while ( on < v.files.size() && v.files[on] != files[act] )
                ++on;
            const int leap = planner.leap();
            turn = turn && ( leap >= 0 ? on < at && files[leap] == v.files[at] : on >= at );
            if ( leap >= 0 && uni() < drop )
            {
                after = leap;
                ++drops;
            }
        }
        if ( after < 0 )
        {
            after = static_cast<int>( uni() * static_cast<float>( Plain ) );
            const int first = planner.begin( static_cast<unsigned>( after ),
                                             [this]( unsigned e )
            {
                const int age = memory.since( files[e] );
                return age < 0 ? static_cast<int>( VoyagePlanner::Fresh ) : ( age < Span ? 0 : age );
            },
                                             [this]()
            { return uni(); } );
            after = first >= 0 ? first : after;
            if ( next.empty() )
                next = read(); // without a memory the first stories are under way already
        }
        act = static_cast<unsigned>( after );
    }
};

/**  The ships' stories (VoyagePlanner.h, StoryBench): 12000 scene changes with the show's no-repeat memory, a drop now
 * and then.
 *
 * What must hold: a ship tells her chapters in order, and from the first again only after a long rest; other ships'
 * voyages lie between two chapters; five stories run side by side at most; a chapter's scenes follow its recipe; a drop
 * goes to its turning point; ships meet only while both are on their way, and the one met soon goes on; no scene comes
 * back too soon.  And all of it goes on after a restart, with scenes and ships gone, and after a jump by hand.
 **/
void storyChecks()
{
    printf( "\nthe ships' stories (VoyagePlanner.h)\n" );
    StoryBench b;
    b.planner.restore( {} );
    check( b.planner.telling() && b.planner.stories().empty(), "ships with the scenes of every chapter have stories" );
    for ( int i = 0; i < 500 && b.voyages.empty(); ++i )
        b.step();
    std::set<int> apiece;
    for ( const auto &s : b.next )
        apiece.insert( s.second );
    check( !b.voyages.empty() && b.voyages.front().chapter == "departure" && b.next.size() == apiece.size()
               && static_cast<int>( apiece.size() ) == VoyagePlanner::MaxRunning,
           "without a memory the stories are under way, each at another chapter; the first ship casts off" );
    for ( int i = 0; i < 12000; ++i )
        b.step();
    const int n = static_cast<int>( b.voyages.size() );
    check( n > 500 && b.told >= n - 1, "voyages come, and every one of them tells a chapter",
           std::to_string( n ) + " voyages, " + std::to_string( b.told ) + " chapters" );
    check( b.order, "a ship's voyages tell her chapters in order" );

    static const std::map<std::string, std::vector<std::string>> Shape = {
        { "departure", { "depart", "depart", "way", "way", "way" } },
        { "passage", { "way", "way", "way", "jump", "far" } },
        { "abroad", { "way", "far", "far", "far", "far" } },
        { "trouble", { "way", "trouble", "trouble", "adrift", "adrift" } },
        { "repair", { "repair", "repair", "repair", "repair", "way" } },
        { "homeward", { "far", "way", "way", "jump", "way" } },
        { "arrival", { "way", "way", "arrive", "arrive", "arrive" } } };
    bool                       shape = true, apart = true, rest = true, seldom = true;
    int                        homes = 0, met = 0, soon = 0, lengths[6] = {}, since = VoyagePlanner::MeetRest;
    std::map<std::string, int> home; // per ship: how many stories had ended when hers did
    for ( int i = 0; i < n; ++i )
    {
        const StoryBench::Voyage &v = b.voyages[i];
        size_t                    at = 0;
        int                       strangers = 0;
        for ( size_t k = 0; k < v.files.size(); ++k )
        {
            const std::vector<std::string> &s = Shape.at( v.chapter );
            while ( at < s.size() && s[at] != StoryBench::stageOf( v.files[k] ) )
                ++at;
            shape = shape && at++ < s.size()
                    && std::find( v.files.begin(), v.files.begin() + static_cast<int>( k ), v.files[k] )
                           == v.files.begin() + static_cast<int>( k );
            strangers += v.files[k].compare( 0, 4, "any-" ) == 0 ? 1 : 0;
        }
        shape = shape && v.files.size() >= 3 && v.files.size() <= 5 && strangers <= ( v.files.size() == 5 ? 2 : 1 );
        ++lengths[std::min<size_t>( v.files.size(), 5 )];
        for ( int k = std::max( i - VoyagePlanner::Between, 0 ); k < i; ++k )
            apart = apart && b.voyages[k].ship != v.ship;
        if ( v.chapter == "departure" && home.count( v.ship ) )
            rest = rest && homes - home[v.ship] >= 3; // twelve ships, five on their way: three others come home first
        if ( v.chapter == "arrival" )
            home[v.ship] = ++homes;
        ++since;
        if ( v.met.empty() || i + 3 >= n )
            continue;
        ++met;
        seldom = seldom && since > VoyagePlanner::MeetRest;
        since = 0;
        for ( int k = i + 1; k <= i + 3; ++k )
            if ( b.voyages[k].ship == v.met )
            {
                ++soon;
                break;
            }
    }
    check( shape && lengths[3] > 0 && lengths[4] > 0 && lengths[5] > 0,
           "a chapter's scenes follow its recipe: three to five, no file twice, one without the ship (of five: two)" );
    check( apart && b.most == VoyagePlanner::MaxRunning,
           "other ships' voyages lie between two chapters; five stories run side by side" );
    check( homes > 50 && rest, "stories end, and a ship that came home rests while others come home",
           std::to_string( homes ) + " ended" );
    check( b.well && seldom && met > n / 10 && soon > met * 3 / 4,
           "now and then ships on their way meet, and the one met soon goes on",
           std::to_string( met ) + " meetings, " + std::to_string( soon ) + " soon" );
    check( b.turn && b.drops > 50, "a drop goes to the chapter's turning point, and only from before it",
           std::to_string( b.drops ) );
    check( b.span, "no scene of a chapter was on within the last forty scenes" );

    // A restart: the list goes to a new planner, and every story goes on where it stood.
    const std::vector<std::string> kept = b.planner.stories();
    StoryBench                     again;
    again.planner.restore( kept );
    again.memory.assign( b.memory.names() );
    again.next = again.read();
    again.lcg = 4711u;
    const std::string last = kept.back().substr( 0, kept.back().find( ':' ) );
    const bool        same = kept.size() > 5 && again.planner.stories() == kept && !again.planner.takeChange();
    for ( int i = 0; i < 2000; ++i )
        again.step();
    check( same && again.order && again.voyages.size() > 100 && again.voyages.front().ship != last,
           "after a restart the stories go on where they stood" );

    // Scenes and ships are gone, and the list holds what no preset knows.
    StoryBench lost( []( int ship, const std::string &stage )
    {
        return ship == 3 || ( ship == 4 && ( stage == "trouble" || stage == "adrift" ) )
               || ( ship == 5 && stage == "arrive" );
    } );
    lost.gaps = true;
    lost.planner.restore( { "Ship3:repair", "Ship4:trouble", "Ship5:arrival", "Ship6:passage", "Ship6:abroad", "Ship7",
                            ":trouble", "Ship8:nowhere", "Elsewhere:abroad", "" } );
    const std::vector<std::string> known = lost.planner.stories();
    lost.next = lost.read();
    for ( int i = 0; i < 6000; ++i )
        lost.step();
    bool gone = true, on = false, anew = false;
    for ( const StoryBench::Voyage &v : lost.voyages )
    {
        gone = gone && v.ship != "Ship3" && v.met != "Ship3" && !( v.ship == "Ship4" && v.chapter == "trouble" )
               && !( v.ship == "Ship5" && v.chapter == "arrival" );
        on = on || ( v.ship == "Ship4" && v.chapter == "repair" );
        anew = anew || ( v.ship == "Ship5" && v.chapter == "departure" );
    }
    check( known == std::vector<std::string>( { "Ship4:trouble", "Ship5:arrival", "Ship6:passage" } ),
           "the memory leaves out ships and chapters the preset does not know" );
    check( gone && on && anew && lost.order, "a chapter without scenes is passed over, and the story goes on" );

    // A jump by hand in the middle: before its turning point the chapter comes again, behind it the next one does.
    bool broken = true;
    for ( int k = 0; k < 40; ++k )
    {
        const bool before = k % 2 == 0;
        do
            again.step( 0.f );
        while ( !again.planner.underWay() || ( again.planner.leap() >= 0 ) != before );
        const std::string ship = again.voyages.back().ship;
        const int         c = StoryBench::chapterOf( again.voyages.back().chapter );
        again.act = static_cast<unsigned>( k );
        again.step( 0.f );
        const std::map<std::string, int> now = again.read();
        const int                        stands = now.count( ship ) ? now.at( ship ) : 0;
        broken = broken && !again.planner.underWay() && stands == ( before ? c : c + 1 );
    }
    check( broken && again.order, "a jump by hand ends the voyage; its chapter comes again unless its point was on" );

    // Without stories, and with too few ships for them.
    StoryBench off, few( nullptr, VoyagePlanner::Fleet - 1 );
    off.planner.setStories( false );
    off.planner.restore( kept );
    few.planner.restore( kept );
    bool alone = !off.planner.telling() && !few.planner.telling() && off.planner.stories().empty();
    for ( int i = 0; i < 2000; ++i )
    {
        off.step();
        few.step();
    }
    for ( const StoryBench *s : { &off, &few } )
        for ( const StoryBench::Voyage &v : s->voyages )
        {
            alone = alone && v.chapter.empty() && v.met.empty();
            for ( const std::string &f : v.files )
            {
                const std::string stage = StoryBench::stageOf( f );
                alone = alone && ( stage == "depart" || stage == "way" || stage == "jump" || stage == "far" );
            }
        }
    check( alone && off.voyages.size() > 50, "switched off, or with too few ships, every voyage stands alone" );
}

/**  The harmonic change, end to end: a held chord must stay quiet, a chord change must swell and advance the harmony.
 *
 * From 16.10.2026 until it was found, the detector measured 10-ms steps of a smoothed chroma and never passed 0.17,
 * so no scene and no lab reacted to harmony -- silently.  A synthetic pad (C major held for 12 s, then F# major) goes
 * through the analyzer and the app's conditioning; the numbers are the ones Tools/make_chord_wav.py calibrated.
 **/
void harmonyChecks()
{
    printf( "\nharmony (AudioAnalyzer HCDF, AudioConditioner)\n" );
    const int          rate = 48000;
    const int          frames = rate * 18;
    std::vector<float> pcm( static_cast<size_t>( frames ), 0.f );
    const int          am[5] = { 48, 52, 55, 60, 64 }; // C major: C3 E3 G3 C4 E4
    const int          fm[5] = { 42, 49, 54, 58, 61 }; // F# major, not one tone shared: F#2 C#3 F#3 A#3 C#4
    for ( int i = 0; i < frames; ++i )
    {
        const double t = static_cast<double>( i ) / rate;
        const int   *ch = t < 12.0 ? am : fm;
        double       v = 0.0;
        for ( int k = 0; k < 5; ++k )
        {
            const double f = 440.0 * std::pow( 2.0, ( ch[k] - 69 ) / 12.0 );
            for ( int h = 1; h <= 3; ++h )
                v += 0.05 / h * std::sin( 6.283185307 * f * h * t );
        }
        pcm[static_cast<size_t>( i )] = static_cast<float>( v );
    }
    const std::vector<AudioFeatures> tl = AudioAnalyzer::analyzeSamples( pcm.data(), frames, 1, rate );
    AudioConditioner                 cond;
    AudioConditioner::Context        ctx;
    float held_raw = 0.f, change_raw = 0.f, change_env = 0.f, adv_held = 0.f, adv_change = 0.f;
    float                            adv_at_held = 0.f, adv_at_change = 0.f;
    for ( size_t i = 0; i < tl.size(); ++i )
    {
        const float         t = static_cast<float>( i ) * 0.01f;
        const AudioFeatures c = cond.update( tl[i], 0.01f, ctx );
        if ( t > 3.f && t < 11.8f )
            held_raw = std::max( held_raw, tl[i].harmonicChange );
        if ( t > 12.f && t < 14.f )
        {
            change_raw = std::max( change_raw, tl[i].harmonicChange );
            change_env = std::max( change_env, c.harmonicChange );
        }
        if ( t <= 3.f )
            adv_at_held = c.harmAdvance;
        if ( t <= 11.8f )
        {
            adv_held = c.harmAdvance - adv_at_held;
            adv_at_change = c.harmAdvance;
        }
        if ( t <= 16.f )
            adv_change = c.harmAdvance - adv_at_change;
    }
    check( held_raw < 0.3f, "a held chord stays under the floor of the harmonic change",
           "peak " + std::to_string( held_raw ).substr( 0, 5 ) );
    check( change_raw > 0.5f && change_env > 0.4f, "a chord change (C -> F#) swells the harmonic change",
           "raw " + std::to_string( change_raw ).substr( 0, 5 ) + ", envelope "
               + std::to_string( change_env ).substr( 0, 5 ) );
    check( adv_held < 0.1f && adv_change > 0.5f && adv_change < 2.f,
           "the harmony's advance stands while the chord holds and steps on by about 1 at the change",
           std::to_string( adv_held ).substr( 0, 5 ) + " / " + std::to_string( adv_change ).substr( 0, 5 ) );
}

/**  A synthetic drum track: a kick (decaying 55 Hz thump plus a click) every half second, over a 1320-Hz tone.
 *
 * @param rate     Sample rate in Hz. (in)
 * @param seconds  Length in seconds. (in)
 *
 * @return
 *   Mono samples.
 **/
std::vector<float> drumTrack( int rate, double seconds )
{
    std::vector<float> pcm( static_cast<size_t>( rate * seconds ), 0.f );
    for ( size_t i = 0; i < pcm.size(); ++i )
    {
        const double t = static_cast<double>( i ) / rate;
        const double k = std::fmod( t, 0.5 );
        double       v = 0.15 * std::sin( 6.283185307 * 1320.0 * t );
        v += 0.8 * std::exp( -k * 18.0 ) * std::sin( 6.283185307 * 55.0 * k );
        if ( k < 0.004 )
            v += 0.5 * ( ( ( i * 2654435761u ) >> 16 ) % 2000 / 1000.0 - 1.0 );
        pcm[i] = static_cast<float>( v );
    }
    return pcm;
}

/**  The drum envelopes (DrumSeparator, 27.11.2026): a kick on the beat, a hat on the off-beat and a plucked lead
 * at 1.8-2.8 kHz on two sixteenths per beat.  The kick and the hat must follow their drums and the lead must drive
 * neither -- the band groups before them heard the lead in their "hat" (it lies above 1.7 kHz).  The old way is
 * run beside it (KALEIDO_OLD_DRUMS=1; the separator alone with KALEIDO_OLD_DRUMS=none).
 **/
void drumChecks()
{
    printf( "\ndrum envelopes (DrumSeparator)\n" );
    const int           rate = 48000;
    const double        secs = 8.0, spb = 0.5;
    std::vector<float>  pcm( static_cast<size_t>( rate * secs ), 0.f );
    std::vector<double> kicks, hats, leads;
    auto                add = [&]( double t0, double len, double gain, auto &&sig )
    {
        const size_t i0 = static_cast<size_t>( t0 * rate );
        for ( size_t i = 0; i < static_cast<size_t>( len * rate ) && i0 + i < pcm.size(); ++i )
            pcm[i0 + i] += static_cast<float>( gain * sig( static_cast<double>( i ) / rate, i ) );
    };
    unsigned noise = 12345u;
    for ( int b = 1; b < static_cast<int>( secs / spb ); ++b )
    {
        const double t0 = b * spb;
        double       ph = 0.0;
        add( t0, 0.3, 0.8,
             [&]( double t, size_t )
        {
            ph += 6.283185307 * ( 45.0 + 105.0 * std::exp( -t * 25.0 ) ) / rate;
            return std::sin( ph ) * std::exp( -t / 0.12 );
        } );
        kicks.push_back( t0 );
        double prev[8] = {};
        add( t0 + spb / 2, 0.05, 0.25,
             [&]( double t, size_t i )
        {
            noise = noise * 1664525u + 1013904223u;
            const double x = ( noise >> 8 ) / 8388608.0 - 1.0;
            double       m = x;
            for ( double p : prev )
                m += p;
            for ( int j = 7; j > 0; --j )
                prev[j] = prev[j - 1];
            prev[0] = x;
            return ( i >= 8 ? x - m / 9.0 : 0.0 ) * std::exp( -t / 0.012 ); // high-passed noise
        } );
        hats.push_back( t0 + spb / 2 );
        for ( int q : { 1, 3 } )
        {
            const double f = 1760.0 * std::pow( 2.0, ( ( b * 3 + q ) % 7 ) / 12.0 );
            add( t0 + q * spb / 4, 0.12, 0.25, [&]( double t, size_t )
            { return std::sin( 6.283185307 * f * t ) * std::min( t / 0.005, 1.0 ) * std::exp( -t / 0.08 ); } );
            leads.push_back( t0 + q * spb / 4 );
        }
    }
    float peak = 1e-6f;
    for ( float v : pcm )
        peak = std::max( peak, std::fabs( v ) );
    for ( float &v : pcm )
        v *= 0.8f / peak;

    // The hits: blocks where an envelope jumps; the share of events with a hit 0..60 ms after them.
    // Every analysis below names its drums (the default keeps kick and snare old); the caller's setting comes back.
    const bool       had_env = qEnvironmentVariableIsSet( "KALEIDO_OLD_DRUMS" );
    const QByteArray saved_env = qgetenv( "KALEIDO_OLD_DRUMS" );
    auto             analyse = [&]( bool old_way )
    {
        qputenv( "KALEIDO_OLD_DRUMS", old_way ? "1" : "none" );
        std::vector<AudioFeatures> tl =
            AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, rate );
        if ( had_env )
            qputenv( "KALEIDO_OLD_DRUMS", saved_env );
        else
            qunsetenv( "KALEIDO_OLD_DRUMS" );
        return tl;
    };
    auto shares = [&]( bool old_way, float out[3][3] )
    {
        const std::vector<AudioFeatures> tl = analyse( old_way );
        const double                     blk = 480.0 / rate;
        for ( int d = 0; d < 3; ++d )
        {
            std::vector<double> hit;
            for ( size_t i = 1; i < tl.size(); ++i )
            {
                const float a = d == 0 ? tl[i].onsetKick : d == 1 ? tl[i].onsetSnare
                                                                  : tl[i].onsetHat;
                const float p = d == 0 ? tl[i - 1].onsetKick : d == 1 ? tl[i - 1].onsetSnare
                                                                      : tl[i - 1].onsetHat;
                if ( a > p + 0.3f )
                    hit.push_back( static_cast<double>( i + 1 ) * blk );
            }
            const std::vector<double> *ev[3] = { &kicks, &hats, &leads };
            for ( int e = 0; e < 3; ++e )
            {
                int n = 0;
                for ( double o : *ev[e] )
                    if ( std::any_of( hit.begin(), hit.end(),
                                      [o]( double h )
                    { return h >= o - 0.01 && h <= o + 0.06; } ) )
                        ++n;
                out[d][e] = static_cast<float>( n ) / static_cast<float>( ev[e]->size() );
            }
        }
    };
    float nw[3][3], od[3][3];
    shares( false, nw );
    shares( true, od );
    // The default (KALEIDO_OLD_DRUMS unset): kick and snare from the band groups, the hat from the separator.
    {
        qunsetenv( "KALEIDO_OLD_DRUMS" );
        const std::vector<AudioFeatures> def =
            AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, rate );
        if ( had_env )
            qputenv( "KALEIDO_OLD_DRUMS", saved_env );
        const std::vector<AudioFeatures> o = analyse( true ), n = analyse( false );
        bool                             same = def.size() == o.size() && def.size() == n.size();
        for ( size_t i = 0; same && i < def.size(); ++i )
            same = def[i].onsetKick == o[i].onsetKick && def[i].onsetSnare == o[i].onsetSnare
                   && def[i].onsetHat == n[i].onsetHat;
        check( same, "by default the kick and the snare keep the band groups' envelopes, the hat is the separator's" );
    }
    // The cost: the whole analysis per 10-ms block with and without the separator (best of three).
    {
        double best[2] = { 1e9, 1e9 };
        for ( int rep = 0; rep < 3; ++rep )
            for ( int w = 0; w < 2; ++w )
            {
                QElapsedTimer tm;
                tm.start();
                const std::vector<AudioFeatures> tl = analyse( w == 0 );
                const double us = static_cast<double>( tm.nsecsElapsed() ) / 1000.0 / std::max<size_t>( 1, tl.size() );
                best[w] = std::min( best[w], us );
            }
        printf( "  (info) analysis per 10-ms block: %.1f us without the separator, %.1f us with it\n", best[0],
                best[1] );
    }
    auto pc = []( float v )
    { return std::to_string( static_cast<int>( std::lround( v * 100.f ) ) ) + " %"; };
    check( nw[0][0] >= 0.8f && nw[0][2] <= 0.2f && nw[0][1] <= 0.2f,
           "the kick envelope follows the kicks, not the lead",
           "on kicks " + pc( nw[0][0] ) + ", on lead notes " + pc( nw[0][2] ) + ", on hats " + pc( nw[0][1] )
               + " (band groups: " + pc( od[0][0] ) + " / " + pc( od[0][2] ) + " / " + pc( od[0][1] ) + ")" );
    check( nw[2][1] >= 0.8f && nw[2][2] <= 0.2f && nw[2][0] <= 0.2f, "the hat envelope follows the hats, not the lead",
           "on hats " + pc( nw[2][1] ) + ", on lead notes " + pc( nw[2][2] ) + ", on kicks " + pc( nw[2][0] )
               + " (band groups: " + pc( od[2][1] ) + " / " + pc( od[2][2] ) + " / " + pc( od[2][0] ) + ")" );
    check( nw[1][2] <= 0.2f, "the snare envelope stays out of the lead (there is no snare)",
           "on lead notes " + pc( nw[1][2] ) + " (band groups: " + pc( od[1][2] ) + ")" );
}

/**  The input stage and the events (16.10.2026): one-block events that a frame reader missed, silence that never
 * reached the analysis, 5.1 read with the stride of stereo, 96 kHz, broken samples, a conditioner gone NaN -- and
 * (20.11.2026) capture packets of a millisecond under the beat tracker.
 *
 * Each check shows the old way failing beside the new one passing, where the old way can still be run.
 **/
void inputChecks()
{
    printf( "\ninput stage and events (AudioAnalyzer::ingest, AudioEventLatch)\n" );
    const int                rate = 48000, block = 480;
    const std::vector<float> drums = drumTrack( rate, 8.0 );

    // 1. A reader that looks every second block (blocks come in bursts) against every event the analyzer saw.
    {
        AudioAnalyzer   az;
        AudioEventLatch latch;
        int             truth = 0, raw_seen = 0, latched = 0, nblocks = 0;
        for ( size_t at = 0; at + block <= drums.size(); at += block, ++nblocks )
        {
            az.feedBlock( drums.data() + at, block, 1, rate );
            AudioFeatures f = az.getFeatures();
            if ( f.onsetStrength > 0.f && nblocks > 1 ) // after the reader's first look (the latch's start)
                ++truth;
            if ( nblocks % 2 == 1 ) // the reader's turn
            {
                if ( f.onsetStrength > 0.f )
                    ++raw_seen;
                latch.apply( f );
                if ( f.onsetStrength > 0.f )
                    ++latched;
            }
        }
        check( truth >= 6 && latched == truth && raw_seen < truth,
               "a reader every second block sees every onset through the counters (the one-block flag lost some)",
               std::to_string( latched ) + " of " + std::to_string( truth ) + ", the flag alone "
                   + std::to_string( raw_seen ) );
    }

    // 2. Music, a 4-s pause, music: fed as silence the pause arms the track-change detector; skipped (as the
    //    capture loop did with SILENT packets) it never does. (Up to 3 s it is a DJ stop by design, not a new track.)
    for ( int skip = 0; skip < 2; ++skip )
    {
        AudioAnalyzer            az;
        AudioEventLatch          latch;
        const std::vector<float> zeros( block, 0.f );
        int                      changes = 0;
        auto                     feed = [&]( const float *d )
        {
            az.feedBlock( d, block, 1, rate );
            AudioFeatures f = az.getFeatures();
            latch.apply( f );
            if ( f.trackChange )
                ++changes;
        };
        for ( size_t at = 0; at + block <= drums.size() / 2; at += block )
            feed( drums.data() + at );
        if ( !skip )
            for ( int b = 0; b < 400; ++b ) // 4 s pause
                feed( zeros.data() );
        for ( size_t at = drums.size() / 2; at + block <= drums.size(); at += block )
            feed( drums.data() + at );
        if ( skip )
            check( changes == 0, "a pause that never reaches the analysis is no track change (the old capture loop)",
                   std::to_string( changes ) + " change(s)" );
        else
            check( changes == 1, "a pause fed as silence makes the restart a new track", std::to_string( changes ) );
    }

    // 3. 5.1: the music on front left/right, the rest silent -- the same as stereo once mixed down; read with
    //    the stride of stereo (the old capture loop) it was the music three times slower among zeros.
    {
        const int          frames = block;
        std::vector<float> st( static_cast<size_t>( frames ) * 2 ), six( static_cast<size_t>( frames ) * 6 );
        AudioAnalyzer      a_st, a_six, a_old;
        for ( size_t at = 0; at + frames <= drums.size(); at += frames )
        {
            for ( int i = 0; i < frames; ++i )
            {
                const float v = drums[at + i];
                st[i * 2] = st[i * 2 + 1] = v;
                for ( int c = 0; c < 6; ++c )
                    six[i * 6 + c] = c < 2 ? v : 0.f;
            }
            a_st.feedBlock( st.data(), frames, 2, rate );
            a_six.feedBlock( six.data(), frames, 6, rate );
            a_old.feedBlock( six.data(), frames, 2, rate ); // what processBlock( src, frames, min( 6, 2 ) ) read
        }
        const AudioFeatures fr = a_st.getFeatures(), fn = a_six.getFeatures(), fo = a_old.getFeatures();
        auto                bpm = []( const AudioFeatures &f )
        { return 40.f + 160.f * f.estimatedBPM; };
        check( std::fabs( fn.spectralCentroid - fr.spectralCentroid ) < 0.01f
                   && std::fabs( bpm( fn ) - bpm( fr ) ) < 1.f
                   && ( std::fabs( fo.spectralCentroid - fr.spectralCentroid ) > 0.02f
                        || std::fabs( bpm( fo ) - bpm( fr ) ) > 5.f ),
               "5.1 is mixed down to the stereo picture (read as stereo it was not)",
               "centroid/tempo stereo " + std::to_string( fr.spectralCentroid ).substr( 0, 5 ) + "/"
                   + std::to_string( bpm( fr ) ).substr( 0, 5 ) + ", 5.1 "
                   + std::to_string( fn.spectralCentroid ).substr( 0, 5 ) + "/"
                   + std::to_string( bpm( fn ) ).substr( 0, 5 ) + ", 5.1 read as stereo "
                   + std::to_string( fo.spectralCentroid ).substr( 0, 5 ) + "/"
                   + std::to_string( bpm( fo ) ).substr( 0, 5 ) );
    }

    // 4. 96 kHz: decimated to 48 kHz, the analysis sees what it sees at 48 kHz.
    {
        const std::vector<float> d96 = drumTrack( 96000, 8.0 );
        AudioAnalyzer            a48, a96;
        for ( size_t at = 0; at + block <= drums.size(); at += block )
            a48.feedBlock( drums.data() + at, block, 1, rate );
        for ( size_t at = 0; at + 2 * block <= d96.size(); at += 2 * block )
            a96.feedBlock( d96.data() + at, 2 * block, 1, 96000 );
        const AudioFeatures f48 = a48.getFeatures(), f96 = a96.getFeatures();
        check( std::fabs( f48.spectralCentroid - f96.spectralCentroid ) < 0.03f
                   && std::fabs( f48.estimatedBPM - f96.estimatedBPM ) < 0.02f,
               "96 kHz is analysed like 48 kHz (decimated)",
               "centroid " + std::to_string( f48.spectralCentroid ).substr( 0, 5 ) + " / "
                   + std::to_string( f96.spectralCentroid ).substr( 0, 5 ) + ", tempo "
                   + std::to_string( 40.f + 160.f * f48.estimatedBPM ).substr( 0, 5 ) + " / "
                   + std::to_string( 40.f + 160.f * f96.estimatedBPM ).substr( 0, 5 ) );
    }

    // 4b. Silence after music: the spectral descriptors hold what the music had (03.12.2026).  Of an empty spectrum
    //     the centroid's formula gives 0, the flatness' 1, the rolloff's and the spread's 0 -- until then they ran
    //     there within half a second of every stop of the music, and the scenes' palettes and shapes with them.
    {
        AudioAnalyzer az;
        for ( size_t at = 0; at + block <= drums.size(); at += block )
            az.feedBlock( drums.data() + at, block, 1, rate );
        const AudioFeatures      with_music = az.getFeatures();
        const std::vector<float> none( block, 0.f );
        for ( int i = 0; i < 100; ++i ) // a second of nothing
            az.feedBlock( none.data(), block, 1, rate );
        const AudioFeatures after = az.getFeatures();
        check( with_music.spectralCentroid > 0.1f
                   && std::fabs( after.spectralCentroid - with_music.spectralCentroid )
                          < 0.3f * with_music.spectralCentroid
                   && std::fabs( after.spectralFlatness - with_music.spectralFlatness ) < 0.25f
                   && std::fabs( after.spectralRolloff - with_music.spectralRolloff )
                          < 0.35f * with_music.spectralRolloff + 0.01f
                   && std::fabs( after.spectralSpread - with_music.spectralSpread )
                          < 0.35f * with_music.spectralSpread + 0.03f,
               "a second of silence leaves centroid, flatness, rolloff and spread where the music had them",
               "centroid " + std::to_string( with_music.spectralCentroid ).substr( 0, 5 ) + " -> "
                   + std::to_string( after.spectralCentroid ).substr( 0, 5 ) + ", flatness "
                   + std::to_string( with_music.spectralFlatness ).substr( 0, 5 ) + " -> "
                   + std::to_string( after.spectralFlatness ).substr( 0, 5 ) + ", rolloff "
                   + std::to_string( with_music.spectralRolloff ).substr( 0, 5 ) + " -> "
                   + std::to_string( after.spectralRolloff ).substr( 0, 5 ) + ", spread "
                   + std::to_string( with_music.spectralSpread ).substr( 0, 5 ) + " -> "
                   + std::to_string( after.spectralSpread ).substr( 0, 5 ) );
    }

    // 5. Broken samples: NaN and infinity in the stream leave every feature finite.
    {
        AudioAnalyzer      az;
        std::vector<float> bad( drums.begin(), drums.begin() + rate * 2 );
        for ( size_t i = 0; i < bad.size(); i += 97 )
            bad[i] = ( i / 97 ) % 2 ? std::numeric_limits<float>::quiet_NaN() : std::numeric_limits<float>::infinity();
        for ( size_t at = 0; at + block <= bad.size(); at += block )
            az.feedBlock( bad.data() + at, block, 1, rate );
        const AudioFeatures f = az.getFeatures();
        check( std::isfinite( f.overallLevel ) && std::isfinite( f.spectralCentroid ) && std::isfinite( f.bassLevel )
                   && std::isfinite( f.harmonicChange ) && std::isfinite( f.spectralFlux ),
               "NaN and infinity in the input leave the features finite" );
    }

    // 6. The conditioner: odd frame times keep it finite and its advances monotonic; a NaN fed in is noticed, and a
    //    reset brings it back.
    {
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        AudioAnalyzer             az;
        bool                      finite = true, monotonic = true;
        float                     adv = -1.f, harm = -1.f;
        const float               dts[] = { 0.f, 0.1f, 5.f, 0.0083f, 0.f, 0.042f };
        int                       step = 0;
        for ( size_t at = 0; at + block <= drums.size(); at += block, ++step )
        {
            az.feedBlock( drums.data() + at, block, 1, rate );
            ctx.globalTime += 0.01f;
            const AudioFeatures c = cond.update( az.getFeatures(), dts[step % 6], ctx );
            finite = finite && !AudioConditioner::firstNonFinite( c );
            monotonic = monotonic && c.audioAdvance >= adv && c.harmAdvance >= harm;
            adv = c.audioAdvance;
            harm = c.harmAdvance;
        }
        check( finite && monotonic,
               "frame times of 0, 0.1 and 5 s keep the conditioner finite and its advances monotonic" );
        AudioFeatures poison = az.getFeatures();
        poison.overallLevel = std::numeric_limits<float>::quiet_NaN();
        poison.harmonicChange = std::numeric_limits<float>::quiet_NaN();
        const AudioFeatures p1 = cond.update( poison, 0.01f, ctx );
        const char         *bad = AudioConditioner::firstNonFinite( p1 );
        cond.reset();
        const AudioFeatures p2 = cond.update( az.getFeatures(), 0.01f, ctx );
        check( bad && !AudioConditioner::firstNonFinite( p2 ),
               "a NaN that reaches the conditioner is caught, and a reset brings it back",
               std::string( "caught in " ) + ( bad ? bad : "nothing" ) );
    }

    // 6b. The preset's light on the drums and the three slow bands (03.12.2026).  Two conditioners hear the same
    //     drums; one has half the drums' light and no drop.  The envelopes the shaders get are half, the raw ones the
    //     same, the drop is gone.  The slow bands follow, and never faster than 0.6 a second.
    {
        AudioConditioner          full, half;
        AudioConditioner::Context cf, ch;
        ch.drumLight = 0.5f;
        ch.dropFlash = 0.f;
        AudioAnalyzer az;
        const float   dt = 0.01f;
        float         peak = 0.f, off = 0.f, raw_off = 0.f, drop_full = 0.f, drop_none = 0.f;
        float         slow_max = 0.f, slow_step = 0.f, prev_slow[3] = { -1.f, -1.f, -1.f };
        float         slow_kink = 0.f, prev_d[3] = { 0.f, 0.f, 0.f };
        int           slow_n = 0;
        double        pos_hist[2][4] = { { 0.0, 0.0, 0.0, 0.0 }, { 0.0, 0.0, 0.0, 0.0 } }; // advance, rotation
        double        pos_acc[2] = { 0.0, 0.0 }, pos_jerk[2] = { 0.0, 0.0 };
        float         spec_max = 0.f, spec_step = 0.f, spec_fast = 0.f;
        float         drop_slow = 0.f, drop_slow_step = 0.f, drop_vis_step = 0.f, prev_ds = 0.f, prev_dv = 0.f;
        float         prev_spec[AudioFeatures::SpectrumBands], prev_fast[AudioFeatures::SpectrumBands];
        bool          spec_seen = false;
        for ( size_t at = 0; at + block <= drums.size(); at += block )
        {
            az.feedBlock( drums.data() + at, block, 1, rate );
            cf.globalTime += dt;
            ch.globalTime += dt;
            AudioFeatures in = az.getFeatures();
            in.dropPulse = 1.f; // a drop standing: how much of it the shaders get is the preset's
            const AudioFeatures a = full.update( in, dt, cf ), b = half.update( in, dt, ch );
            const float         va[6] = { a.kickVis, a.snareVis, a.hatVis, a.beatVis, a.onsetVis, a.downbeatVis };
            const float         vb[6] = { b.kickVis, b.snareVis, b.hatVis, b.beatVis, b.onsetVis, b.downbeatVis };
            for ( int i = 0; i < 6; ++i )
            {
                peak = std::max( peak, va[i] );
                if ( a.calm == 0.f ) // (the calm pulses have their own factor)
                    off = std::max( off, std::fabs( vb[i] - 0.5f * va[i] ) );
            }
            raw_off = std::max( raw_off, std::fabs( a.onsetKick - b.onsetKick ) + std::fabs( a.beatDecay - b.beatDecay )
                                             + std::fabs( a.onsetStrength - b.onsetStrength ) );
            drop_full = std::max( drop_full, a.dropVis );
            drop_slow = std::max( drop_slow, a.dropSlow );
            drop_slow_step = std::max( drop_slow_step, std::fabs( a.dropSlow - prev_ds ) );
            drop_vis_step = std::max( drop_vis_step, std::fabs( a.dropVis - prev_dv ) );
            prev_ds = a.dropSlow;
            prev_dv = a.dropVis;
            drop_none = std::max( drop_none, b.dropVis );
            const float s[3] = { a.bassSlow, a.midSlow, a.highSlow };
            for ( int i = 0; i < 3; ++i )
            {
                if ( prev_slow[i] >= 0.f )
                {
                    const float d = s[i] - prev_slow[i];
                    slow_step = std::max( slow_step, std::fabs( d ) );
                    if ( slow_n >= 2 )
                        slow_kink = std::max( slow_kink, std::fabs( d - prev_d[i] ) );
                    prev_d[i] = d;
                }
                prev_slow[i] = s[i];
                slow_max = std::max( slow_max, s[i] );
            }
            for ( int i = 0; i < AudioFeatures::SpectrumBands; ++i )
            {
                if ( spec_seen )
                {
                    spec_step = std::max( spec_step, std::fabs( a.spectrumSlow[i] - prev_spec[i] ) );
                    spec_fast = std::max( spec_fast, std::fabs( a.spectrum[i] - prev_fast[i] ) );
                }
                prev_spec[i] = a.spectrumSlow[i];
                prev_fast[i] = a.spectrum[i];
                spec_max = std::max( spec_max, a.spectrumSlow[i] );
            }
            spec_seen = true;
            // the second and third differences of the two integrated clocks: their speed's change and the change of
            // that (after a few steps of warm-up)
            const double pos_now[2] = { a.audioAdvanceD, static_cast<double>( a.audioRotPhase ) };
            for ( int i = 0; i < 2; ++i )
            {
                double *h = pos_hist[i];
                h[3] = h[2];
                h[2] = h[1];
                h[1] = h[0];
                h[0] = pos_now[i];
                if ( slow_n >= 8 )
                {
                    pos_acc[i] = std::max( pos_acc[i], std::fabs( h[0] - 2.0 * h[1] + h[2] ) );
                    pos_jerk[i] = std::max( pos_jerk[i], std::fabs( h[0] - 3.0 * h[1] + 3.0 * h[2] - h[3] ) );
                }
            }
            ++slow_n;
        }
        check( peak > 0.05f && off < 1e-5f && raw_off == 0.f && drop_full > 0.5f && drop_none == 0.f,
               "half the drums' light halves the envelopes the shaders get, not the raw ones; no drop light at 0",
               "peak " + std::to_string( peak ) + ", off by " + std::to_string( off ) + ", raw differ by "
                   + std::to_string( raw_off ) + ", drop " + std::to_string( drop_full ) + " / "
                   + std::to_string( drop_none ) );
        check( slow_max > 0.02f && slow_step <= 0.6f * dt + 1e-5f,
               "the slow bands follow the music and move at most 0.6 a second",
               "largest " + std::to_string( slow_max ) + ", largest step " + std::to_string( slow_step ) );
        // their pace changes over a few steps, never from the full rate to nothing in one (04.12.2026: a slew stopped
        // where it met its target, and what followed it stopped as abruptly)
        check( slow_kink <= 0.25f * 0.6f * dt,
               "the slow bands start and stop their slews over a few steps",
               "largest change of the step " + std::to_string( slow_kink ) + " against the full step "
                   + std::to_string( 0.6f * dt ) );
        // audioAdvance and audioRotPhase: their speeds change over a few steps, the change of the speed never sets in
        // at its full size in one (04.12.2026: a one-pole's pace and a slew's start at their full rate when the target
        // steps -- what flies and turns with them began to slow and to speed in one frame at every stop of the music)
        check( pos_acc[0] > 0.0 && pos_acc[1] > 0.0 && pos_jerk[0] <= 0.4 * pos_acc[0]
                   && pos_jerk[1] <= 0.4 * pos_acc[1],
               "the advance and the rotation change their pace over a few steps, never from one step to the next",
               "advance: largest change of the speed's change " + std::to_string( pos_jerk[0] )
                   + " against its largest " + std::to_string( pos_acc[0] ) + "; rotation "
                   + std::to_string( pos_jerk[1] ) + " against " + std::to_string( pos_acc[1] ) );
        // (in this harness the drop's light itself rises at the pace of the opening gate, 1.2 a second: the slow
        // drop can only be shown to be no faster)
        check( drop_slow > 0.9f && drop_slow_step <= drop_vis_step + 1e-6f,
               "the slow drop reaches the drop's level and never steps further than the drop's light does",
               "level " + std::to_string( drop_slow ) + ", largest step " + std::to_string( drop_slow_step )
                   + " against " + std::to_string( drop_vis_step ) );
        check( spec_max > 0.02f && spec_step <= 1.2f * dt + 1e-5f && spec_fast > 2.f * spec_step,
               "the slow spectrum follows the music and moves at most 1.2 a second (the fast one steps further)",
               "largest " + std::to_string( spec_max ) + ", largest step " + std::to_string( spec_step ) + " against "
                   + std::to_string( spec_fast ) );
    }

    // 7. Short capture packets (20.11.2026): the beat tracker counts its period in BLOCKS, and the capture loop hands
    //    over whatever WASAPI delivers. With a tempo standing, 1-ms packets made the period 500 blocks and
    //    TempoTracker::predictBeat() overran its stack array -- the process ended with 0xC0000409, so before the
    //    fix this check never printed. The drums (120 BPM) in 10-ms blocks, then three seconds of 48-frame packets.
    {
        AudioAnalyzer az;
        for ( size_t at = 0; at + block <= drums.size(); at += block )
            az.feedBlock( drums.data() + at, block, 1, rate );
        const float bpm_before = 40.f + 160.f * az.getFeatures().estimatedBPM;
        const int   pkt = 48;
        for ( size_t at = 0; at + pkt <= static_cast<size_t>( rate ) * 3; at += pkt )
            az.feedBlock( drums.data() + at, pkt, 1, rate );
        const AudioFeatures f = az.getFeatures();
        check( bpm_before > 100.f && std::isfinite( f.beatPhase ) && std::isfinite( f.estimatedBPM ),
               "1-ms capture packets with a tempo standing leave the beat tracker running",
               "tempo " + std::to_string( static_cast<int>( bpm_before + 0.5f ) ) + " BPM before the packets" );
    }
}

/**  Circular distance of two hues.
 *
 * @param a  A hue in turns. (in)
 * @param b  Another hue in turns. (in)
 *
 * @return
 *   Their distance on the circle, 0..0.5 turns.
 **/
float hueDistance( float a, float b )
{
    const float d = std::fabs( a - b ) - std::floor( std::fabs( a - b ) );
    return std::min( d, 1.f - d );
}

/**  The picture's continuity (16.10.2026): the cube budget against the panel's rate and gliding, the stage lamps'
 * chase gliding, the key's hue on the circle of fifths.
 **/
void outputChecks()
{
    printf( "\noutput and continuity (RenderPipeline::stepCubeBudget, AudioConditioner chase, chroma hue)\n" );

    // 1. The cube budget on a 50-Hz panel: 5 s at 50 fps, 3 s of a struggling GPU at 20 fps, 6 s at 50 fps again.
    //    The old fixed thresholds (45/57 fps, a jump) are run beside it.
    {
        RenderPipeline::CubeBudgetClock clk;
        float                           budget = 1.f, low = 1.f, max_step = 0.f, old_budget = 1.f, old_ema = 60.f;
        auto                            run = [&]( float fps, float seconds )
        {
            for ( float t = 0.f; t < seconds; t += 1.f / fps )
            {
                const float next = RenderPipeline::stepCubeBudget( budget, clk, 1.f / fps, 50.f );
                max_step = std::max( max_step, std::fabs( next - budget ) * fps );
                budget = next;
                low = std::min( low, budget );
                old_ema += 0.05f * ( fps - old_ema );
                if ( old_ema < 45.f && old_budget > 0.75f )
                    old_budget = 0.5f;
                else if ( old_ema > 57.f && old_budget < 0.75f )
                    old_budget = 1.f;
            }
        };
        run( 50.f, 5.f );
        const float before = budget;
        run( 20.f, 3.f );
        run( 50.f, 6.f );
        check( before == 1.f && low <= 0.5f && budget == 1.f && old_budget == 0.5f,
               "on a 50-Hz panel the cube budget drops under load and comes back (the fixed 57 fps never did)",
               "low " + std::to_string( low ).substr( 0, 4 ) + ", after " + std::to_string( budget ).substr( 0, 4 )
                   + ", the old way after " + std::to_string( old_budget ).substr( 0, 4 ) );
        check( max_step <= 0.5001f, "the cube budget glides, half its range per second at most",
               std::to_string( max_step ).substr( 0, 5 ) + " per second" );

        RenderPipeline::CubeBudgetClock clk30;
        float                           b30 = 1.f;
        for ( int i = 0; i < 300; ++i )
            b30 = RenderPipeline::stepCubeBudget( b30, clk30, 1.f / 30.f, 30.f );
        check( b30 == 1.f, "a 30-Hz panel running at its 30 fps keeps all cubes (45 fps fixed halved them)" );
    }

    // The trails and the simulations step by the frame time, in frames at 120 Hz (their tuning).
    check( std::fabs( RenderPipeline::liveFrames( 1.f / 120.f ) - 1.f ) < 1e-5f
               && std::fabs( RenderPipeline::liveFrames( 1.f / 60.f ) - 2.f ) < 1e-5f
               && std::fabs( RenderPipeline::liveFrames( 1.f / 144.f ) - 0.8333f ) < 1e-3f
               && RenderPipeline::liveFrames( 0.f ) == 0.f && RenderPipeline::liveFrames( 1.f ) == 8.f,
           "trails and simulations step by the frame time: 1 at 120 Hz, 2 at 60, 5/6 at 144, none frozen, 8 at most" );

    // 2. The lamps' chase over a drum track: it moves on by a quarter per onset, but never by more than
    //    1.25 turns/s -- stepped, it jumped a quarter turn in one frame.
    {
        const int                        rate = 48000;
        const std::vector<float>         drums = drumTrack( rate, 8.0 );
        const std::vector<AudioFeatures> tl =
            AudioAnalyzer::analyzeSamples( drums.data(), static_cast<int>( drums.size() ), 1, rate );
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        float                     prev = cond.chasePhase(), max_step = 0.f, travel = 0.f;
        for ( size_t i = 0; i < tl.size(); ++i )
        {
            ctx.globalTime += 0.01f;
            cond.update( tl[i], 0.01f, ctx );
            const float d = hueDistance( cond.chasePhase(), prev );
            max_step = std::max( max_step, d );
            travel += d;
            prev = cond.chasePhase();
        }
        check( travel > 0.5f && max_step <= 0.0126f, "the lamps' chase glides from corner to corner",
               "travelled " + std::to_string( travel ).substr( 0, 4 ) + " turns, at most "
                   + std::to_string( max_step ).substr( 0, 6 ) + " per 10 ms" );
    }

    // 3. I-IV-V (C, F, G major in octave 3, three harmonics each): on the circle of fifths the three hues lie close; on
    // the
    //    chromatic circle (the old mapping, worked out from the same chroma) they spread over half the wheel.
    {
        const int          rate = 48000, frames = rate * 12;
        std::vector<float> pcm( static_cast<size_t>( frames ), 0.f );
        // Octave 3, the bass: there a 2048-point FFT's bin (23 Hz) is wider than a semitone, and the chroma filed
        // the C major triad as C#, F#, A# -- until it got its own 8192-point FFT with interpolated peaks.
        const int chords[3][3] = { { 48, 52, 55 }, { 53, 57, 60 }, { 55, 59, 62 } }; // C, F, G
        for ( int i = 0; i < frames; ++i )
        {
            const double t = static_cast<double>( i ) / rate;
            const int   *ch = chords[std::min( 2, static_cast<int>( t / 4.0 ) )];
            double       v = 0.0;
            for ( int k = 0; k < 3; ++k )
            {
                const double f = 440.0 * std::pow( 2.0, ( ch[k] - 69 ) / 12.0 );
                for ( int h = 1; h <= 3; ++h )
                    v += 0.06 / h * std::sin( 6.283185307 * f * h * t );
            }
            pcm[static_cast<size_t>( i )] = static_cast<float>( v );
        }
        const std::vector<AudioFeatures> tl = AudioAnalyzer::analyzeSamples( pcm.data(), frames, 1, rate );
        float                            hue[3], chromatic[3];
        for ( int c = 0; c < 3; ++c )
        {
            const AudioFeatures &f = tl[std::min( tl.size() - 1, static_cast<size_t>( 390 + 400 * c ) )];
            hue[c] = f.chromaHue;
            float s = 0.f, co = 0.f;
            for ( int i = 0; i < 12; ++i )
            {
                s += f.chroma[i] * std::sin( 6.2831853f * i / 12.f );
                co += f.chroma[i] * std::cos( 6.2831853f * i / 12.f );
            }
            chromatic[c] = std::atan2( s, co ) / 6.2831853f;
        }
        float spread = 0.f, old_spread = 0.f;
        for ( int a = 0; a < 3; ++a )
            for ( int b = a + 1; b < 3; ++b )
            {
                spread = std::max( spread, hueDistance( hue[a], hue[b] ) );
                old_spread = std::max( old_spread, hueDistance( chromatic[a], chromatic[b] ) );
            }
        auto deg = []( float turns )
        { return std::to_string( static_cast<int>( std::lround( turns * 360.f ) ) ); };
        check( spread < 0.21f && old_spread > 0.33f, "I-IV-V keeps the key's hue together (circle of fifths)",
               "C/F/G at " + deg( hue[0] ) + "/" + deg( hue[1] ) + "/" + deg( hue[2] ) + " degrees, spread "
                   + deg( spread ) + "; on the chromatic circle " + deg( old_spread ) );

        // The C major triad in octave 3: its three strongest pitch classes are C, E and G.
        const AudioFeatures &fc = tl[std::min( tl.size() - 1, static_cast<size_t>( 390 ) )];
        int                  top[3] = { -1, -1, -1 };
        for ( int r = 0; r < 3; ++r )
            for ( int i = 0; i < 12; ++i )
                if ( ( r == 0 || i != top[0] ) && ( r < 2 || i != top[1] )
                     && ( top[r] < 0 || fc.chroma[i] > fc.chroma[top[r]] ) )
                    top[r] = i;
        const char      *names[12] = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };
        std::vector<int> got( top, top + 3 );
        std::sort( got.begin(), got.end() );
        check( got == std::vector<int>{ 0, 4, 7 }, "a C major triad in octave 3 reads C, E, G (was C#, F#, A#)",
               std::string( names[top[0]] ) + ", " + names[top[1]] + ", " + names[top[2]] );
    }
}

/**  The settings file (16.10.2026): an exit writes back only what the session changed, so an edit in the Setup
 * tool made meanwhile survives; "save as default" writes everything; a file that cannot be written is noticed.
 **/
void settingsChecks()
{
    printf( "\nsettings (SettingsFile.h)\n" );
    QTemporaryDir dir;
    const QString path = dir.path() + "/settings.ini";
    {
        QSettings s( path, QSettings::IniFormat );
        s.setValue( "selftest/trails", 0.75 );
        s.setValue( "selftest/lyricsMode", 2 );
    }
    // The session starts: what it found.
    SettingsFile::remember( "selftest/trails", 0.75 );
    SettingsFile::remember( "selftest/lyricsMode", 2 );
    // While it runs, the Setup tool changes the lyrics mode in the file.
    QSettings( path, QSettings::IniFormat ).setValue( "selftest/lyricsMode", 0 );
    // The session changed the trails; at the exit it writes what it has.
    bool wrote_trails = false, wrote_lyrics = false;
    {
        QSettings s( path, QSettings::IniFormat );
        wrote_trails = SettingsFile::store( s, "selftest/trails", 0.5, false );
        wrote_lyrics = SettingsFile::store( s, "selftest/lyricsMode", 2, false );
    }
    QSettings   after( path, QSettings::IniFormat );
    const int   lyrics = after.value( "selftest/lyricsMode" ).toInt();
    const float trails = after.value( "selftest/trails" ).toFloat();
    check( wrote_trails && !wrote_lyrics && lyrics == 0 && std::fabs( trails - 0.5f ) < 1e-6f,
           "an exit writes what the session changed and keeps the Setup tool's edit",
           "lyricsMode " + std::to_string( lyrics ) + ", trails " + std::to_string( trails ).substr( 0, 4 ) );
    {
        QSettings s( path, QSettings::IniFormat );
        SettingsFile::store( s, "selftest/lyricsMode", 2, true );
    }
    check( QSettings( path, QSettings::IniFormat ).value( "selftest/lyricsMode" ).toInt() == 2,
           "'save as default' writes every key" );

    QFile::setPermissions( path, QFileDevice::ReadOwner );
    QSettings ro( path, QSettings::IniFormat );
    ro.setValue( "selftest/trails", 0.25 );
    ro.sync();
    const QString why = SettingsFile::failure( ro );
    QFile::setPermissions( path, QFileDevice::ReadOwner | QFileDevice::WriteOwner );
    check( !why.isEmpty(), "a settings file that cannot be written is noticed", why.toStdString() );

    // The language (20.11.2026): without a "language" key the system's decides -- German on a German system,
    // English everywhere else -- and a value in the file stays as it is.
    printf( "\nlanguage (Strings::fromSetting)\n" );
    const char *de_names[] = { "de", "de-DE", "de_AT", "DE-ch", "de-Latn-DE" };
    const char *en_names[] = { "en-US", "en_GB", "fr-FR", "nl", "dsb-DE", "", nullptr };
    bool        de_ok = true, en_ok = true;
    for ( const char *n : de_names )
        de_ok = de_ok && Strings::fromLocaleName( n ) == LangE::DE;
    for ( const char *n : en_names )
        en_ok = en_ok && Strings::fromLocaleName( n ) == LangE::EN;
    check( de_ok, "German locale names give German (de, de-DE, de_AT, DE-ch, de-Latn-DE)" );
    check( en_ok, "every other name gives English (en-US, en_GB, fr-FR, nl, dsb-DE -- Lower Sorbian --, empty)" );
    const QByteArray had_env = qgetenv( "KALEIDO_LOCALE" );
    const bool       env_set = qEnvironmentVariableIsSet( "KALEIDO_LOCALE" );
    qputenv( "KALEIDO_LOCALE", "en_US" );
    const LangE en_sys = Strings::fromSetting( "" );
    const LangE en_set = Strings::fromSetting( "de" );
    qputenv( "KALEIDO_LOCALE", "de_DE" );
    const LangE de_sys = Strings::fromSetting( nullptr );
    const LangE de_set = Strings::fromSetting( "en" );
    if ( env_set )
        qputenv( "KALEIDO_LOCALE", had_env );
    else
        qunsetenv( "KALEIDO_LOCALE" );
    check( en_sys == LangE::EN && de_sys == LangE::DE, "a file without 'language' follows the system's locale" );
    check( en_set == LangE::DE && de_set == LangE::EN, "a language in the file wins over the system's" );
    // The exit writes back only what the session changed: the language the system chose is the session's start
    // value, so a file without the key stays without it.
    {
        QSettings s( path, QSettings::IniFormat );
        s.remove( "selftest/language" );
    }
    SettingsFile::remember( "selftest/language", QString::fromLatin1( Strings::toCode( LangE::EN ) ) );
    {
        QSettings s( path, QSettings::IniFormat );
        SettingsFile::store( s, "selftest/language", QString::fromLatin1( Strings::toCode( LangE::EN ) ), false );
    }
    check( !QSettings( path, QSettings::IniFormat ).contains( "selftest/language" ),
           "the system's language is not written into the file at the exit" );
}

/**  A kick pattern: kicks (the drum track's thump) at the given beat positions of every 4-beat bar, over a tone.
 *
 * @param rate     Sample rate in Hz. (in)
 * @param bpm      Tempo. (in)
 * @param beats    Kick positions in beats within the bar. (in)
 * @param seconds  Length in seconds. (in)
 *
 * @return
 *   Mono samples.
 **/
std::vector<float> kickPattern( int rate, double bpm, const std::vector<double> &beats, double seconds )
{
    std::vector<float> pcm( static_cast<size_t>( rate * seconds ), 0.f );
    const double       spb = 60.0 / bpm;
    for ( size_t i = 0; i < pcm.size(); ++i )
        pcm[i] = static_cast<float>( 0.12 * std::sin( 6.283185307 * 660.0 * static_cast<double>( i ) / rate ) );
    for ( double bar = 0.0; bar * 4.0 * spb < seconds; bar += 1.0 )
        for ( double b : beats )
        {
            const size_t at = static_cast<size_t>( ( bar * 4.0 + b ) * spb * rate );
            for ( size_t k = 0; k < static_cast<size_t>( 0.25 * rate ) && at + k < pcm.size(); ++k )
            {
                const double t = static_cast<double>( k ) / rate;
                double       v = 0.8 * std::exp( -t * 18.0 ) * std::sin( 6.283185307 * 55.0 * t );
                if ( t < 0.004 )
                    v += 0.5 * ( ( ( ( at + k ) * 2654435761u ) >> 16 ) % 2000 / 1000.0 - 1.0 );
                pcm[at + k] += static_cast<float>( v );
            }
        }
    return pcm;
}

/**  The kick tempo (16.10.2026): the period that explains the kick intervals as multiples, not the mean of
 * per-interval BPMs folded into 70-180 -- which read a boom-bap 90 as 110 and a two-step 174 as about 128.
 **/
void rhythmChecks()
{
    printf( "\nkick tempo (AudioAnalyzer::ioiPeriod)\n" );
    const int rate = 48000;
    struct Case
    {
        const char         *name;
        double              bpm;
        std::vector<double> beats;
    };
    const Case cases[] = { { "boom-bap", 90.0, { 0.0, 1.5, 2.5 } },
                           { "two-step", 174.0, { 0.0, 2.5 } },
                           { "four to the floor", 128.0, { 0.0, 1.0, 2.0, 3.0 } } };
    for ( const Case &c : cases )
    {
        const std::vector<float>         pcm = kickPattern( rate, c.bpm, c.beats, 20.0 );
        const std::vector<AudioFeatures> tl =
            AudioAnalyzer::analyzeSamples( pcm.data(), static_cast<int>( pcm.size() ), 1, rate );
        const AudioFeatures &f = tl.back();
        const float          bpm = 40.f + 160.f * f.estimatedBPM;
        check( std::fabs( bpm - static_cast<float>( c.bpm ) ) < 2.f && f.rhythmStrength > 0.5f,
               ( std::string( c.name ) + " " + std::to_string( static_cast<int>( c.bpm ) )
                 + " BPM is read as its tempo, and as a rhythm" )
                   .c_str(),
               std::to_string( bpm ).substr( 0, 5 ) + " BPM, rhythm "
                   + std::to_string( f.rhythmStrength ).substr( 0, 4 ) );
    }
}

/**  The melody's voicing (16.10.2026): drums alone are no melody, a tone is one -- the old pitch was always
 * "there", so the melody ring drew a glissando through every drum break.
 **/
void melodyChecks()
{
    printf( "\nmelody voicing (AudioAnalyzer: melodyConf, melodyNote)\n" );
    const int          rate = 48000, n = rate * 8;
    std::vector<float> drums( static_cast<size_t>( n ), 0.f ), tune( static_cast<size_t>( n ), 0.f );
    unsigned           rng = 2463534242u; // xorshift32: noise (a multiplicative hash of i is a sawtooth -- a tone)
    for ( int i = 0; i < n; ++i )
    {
        const double t = static_cast<double>( i ) / rate, k = std::fmod( t, 0.5 );
        double       v = 0.8 * std::exp( -k * 18.0 ) * std::sin( 6.283185307 * 55.0 * k );
        // a snare on the off-beat: noise, decaying
        rng ^= rng << 13;
        rng ^= rng >> 17;
        rng ^= rng << 5;
        const double s = std::fmod( t + 0.25, 0.5 );
        v += 0.35 * std::exp( -s * 20.0 ) * ( ( rng >> 8 ) / 8388608.0 - 1.0 );
        drums[static_cast<size_t>( i )] = static_cast<float>( v );
        // a tune: a note every half second, A4 C5 E5 G5, three harmonics
        const int    notes[4] = { 69, 72, 76, 79 };
        const double f = 440.0 * std::pow( 2.0, ( notes[static_cast<int>( t / 0.5 ) % 4] - 69 ) / 12.0 );
        double       u = 0.0;
        for ( int h = 1; h <= 3; ++h )
            u += 0.15 / h * std::sin( 6.283185307 * f * h * t );
        tune[static_cast<size_t>( i )] = static_cast<float>( u );
    }
    const std::vector<AudioFeatures> td = AudioAnalyzer::analyzeSamples( drums.data(), n, 1, rate );
    const std::vector<AudioFeatures> tt = AudioAnalyzer::analyzeSamples( tune.data(), n, 1, rate );
    float                            d_conf = 0.f, d_note = 0.f, t_conf = 1.f;
    int                              t_notes = 0;
    for ( size_t i = 200; i < td.size(); ++i ) // after the first two seconds
    {
        d_conf = std::max( d_conf, td[i].melodyConf );
        d_note = std::max( d_note, td[i].melodyNote );
    }
    for ( size_t i = 200; i < tt.size(); ++i )
    {
        t_conf = std::min( t_conf, tt[i].melodyConf );
        t_notes += tt[i].melodyNote > 0.f ? 1 : 0;
    }
    check( d_conf < 0.2f && d_note == 0.f, "drums alone are no melody (confidence and note stay 0)",
           "confidence at most " + std::to_string( d_conf ).substr( 0, 4 ) );
    check( t_conf > 0.8f && t_notes > static_cast<int>( tt.size() - 200 ) * 9 / 10, "a tune is one, note by note",
           "confidence at least " + std::to_string( t_conf ).substr( 0, 4 ) );
}

/**  The external clock (16.10.2026): beat cues and MIDI clock set tempo and phase while they come, the analysis
 * keeps the time again two seconds after the last one.  Real time (the analysis' clock is the wall clock).
 **/
void clockChecks()
{
    printf( "\nexternal clock (AudioAnalyzer::externalBeat, MidiInput clock)\n" );
    const int                rate = 48000, block = 480;
    const std::vector<float> zeros( block, 0.f );
    auto                     nowRef = []()
    {
        QElapsedTimer t;
        t.start();
        return t.msecsSinceReference();
    };
    AudioAnalyzer::M_ExternalClock = true;
    AudioAnalyzer::M_ClockDelay = 0.06f;
    {
        AudioAnalyzer az;
        const qint64  last = nowRef();
        for ( int k = 4; k >= 0; --k ) // five cues at 120 BPM, the last one now
            az.externalBeat( "test cues", last - k * 500, 0.f, true );
        az.feedBlock( zeros.data(), block, 1, rate );
        const AudioFeatures f = az.getFeatures();
        const double        want = std::fmod( ( nowRef() - last - 60 ) / 500.0 + 1.0, 1.0 ); // heard 60 ms later
        const double        dph = std::fabs( std::remainder( f.beatPhase - want, 1.0 ) );
        check( std::fabs( 40.f + 160.f * f.estimatedBPM - 120.f ) < 0.5f && dph < 0.04 && f.rhythmStrength >= 0.85f,
               "beat cues set the tempo and the phase (placed clockDelay after they arrive)",
               std::to_string( 40.f + 160.f * f.estimatedBPM ).substr( 0, 5 ) + " BPM, phase off by "
                   + std::to_string( dph ).substr( 0, 5 ) );
        std::this_thread::sleep_for( std::chrono::milliseconds( 2100 ) );
        az.feedBlock( zeros.data(), block, 1, rate );
        check( az.getFeatures().estimatedBPM < 0.01f,
               "two seconds after the last beat the analysis keeps the time again" );
        AudioAnalyzer::M_ExternalClock = false;
        az.externalBeat( "test cues", nowRef(), 140.f, true );
        az.feedBlock( zeros.data(), block, 1, rate );
        check( az.getFeatures().estimatedBPM < 0.01f, "externalClock=false: beats from outside change nothing" );
        AudioAnalyzer::M_ExternalClock = true;
    }
    // MIDI clock: Start, then 49 real ticks at 120 BPM (20.83 ms apart, waited out actively: a sleep is too coarse).
    {
        MidiInput mi;
        mi.handleMessage( 0xFA );
        const auto t0 = std::chrono::steady_clock::now();
        for ( int i = 0; i < 49; ++i )
        {
            while ( std::chrono::steady_clock::now() - t0 < std::chrono::microseconds( 20833 * i ) )
            {
            }
            mi.handleMessage( 0xF8 );
        }
        std::vector<MidiInput::Event> beats;
        for ( const MidiInput::Event &e : mi.drain() )
            if ( e.type == 0xF8 )
                beats.push_back( e );
        check( beats.size() == 2 && beats[0].data1 == 1 && std::fabs( beats.back().bpm - 120.f ) < 2.f,
               "MIDI clock after Start: a beat every 24 ticks, with the phase, at the clock's tempo",
               std::to_string( beats.size() ) + " beats, "
                   + ( beats.empty() ? std::string( "-" ) : std::to_string( beats.back().bpm ).substr( 0, 5 ) )
                   + " BPM" );
    }
}

/**  The QR code encoder (16.10.2026): versions, the fixed patterns, and a pinned matrix.  KALEIDO_QR_DUMP=(a folder)
 * writes the codes as PNG files for an independent decoder -- OpenCV's read all of them back when this was written.
 **/
void qrChecks()
{
    printf( "\nQR code (QrCode)\n" );
    const std::string texts[] = { "http://192.168.178.20:18091/", "HELLO",
                                  std::string( 100, 'x' ) + "-" + std::string( 60, 'y' ),
                                  "http://[fe80::1]:18091/ " + std::string( 150, 'z' ) };
    const int         versions[] = { 3, 1, 9, 9 };
    const QString     dump = qEnvironmentVariable( "KALEIDO_QR_DUMP" );
    bool              sizes_ok = true, finders_ok = true;
    std::string       hashes;
    for ( int t = 0; t < 4; ++t )
    {
        const QrCode q = QrCode::encode( texts[t] );
        sizes_ok &= q.version() == versions[t] && q.size() == 17 + 4 * versions[t];
        // The three finders: dark centre, light ring at distance 2, dark ring at 3.
        for ( const auto &c : { std::pair<int, int>( 3, 3 ), std::pair<int, int>( q.size() - 4, 3 ),
                                std::pair<int, int>( 3, q.size() - 4 ) } )
            finders_ok &= q.dark( c.first, c.second ) && !q.dark( c.first + 2, c.second )
                          && q.dark( c.first + 3, c.second ) && !q.dark( c.first, c.second - 2 );
        unsigned h = 2166136261u; // FNV-1a over the modules
        for ( int y = 0; y < q.size(); ++y )
            for ( int x = 0; x < q.size(); ++x )
                h = ( h ^ ( q.dark( x, y ) ? 1u : 0u ) ) * 16777619u;
        char hex[16];
        snprintf( hex, sizeof( hex ), "%08x ", h );
        hashes += hex;
        if ( !dump.isEmpty() )
        {
            printf( "  qr_%d: version %d, mask %d\n", t, q.version(), q.mask() );
            const int scale = 8, quiet = 4, side = ( q.size() + 2 * quiet ) * scale;
            QImage    img( side, side, QImage::Format_RGB32 );
            img.fill( Qt::white );
            for ( int y = 0; y < q.size(); ++y )
                for ( int x = 0; x < q.size(); ++x )
                    if ( q.dark( x, y ) )
                        for ( int dy = 0; dy < scale; ++dy )
                            for ( int dx = 0; dx < scale; ++dx )
                                img.setPixel( ( x + quiet ) * scale + dx, ( y + quiet ) * scale + dy, 0xFF000000u );
            img.save( QDir( dump ).filePath( QString( "qr_%1.png" ).arg( t ) ) );
        }
    }
    if ( !dump.isEmpty() ) // a sweep over the lengths, for the decoder
        for ( int len = 5; len <= 210; len += 5 )
        {
            std::string s;
            for ( int i = 0; i < len; ++i )
                s += "http://[fe80::1]:18091/ abcXYZ-_.~"[i % 34];
            const QrCode q = QrCode::encode( s );
            const int    scale = 8, quiet = 4, side = ( q.size() + 2 * quiet ) * scale;
            QImage       img( side, side, QImage::Format_RGB32 );
            img.fill( Qt::white );
            for ( int y = 0; y < q.size(); ++y )
                for ( int x = 0; x < q.size(); ++x )
                    if ( q.dark( x, y ) )
                        for ( int dy = 0; dy < scale; ++dy )
                            for ( int dx = 0; dx < scale; ++dx )
                                img.setPixel( ( x + quiet ) * scale + dx, ( y + quiet ) * scale + dy, 0xFF000000u );
            img.save( QDir( dump ).filePath(
                QString( "sweep_%1_v%2_m%3.png" ).arg( len ).arg( q.version() ).arg( q.mask() ) ) );
        }
    check( sizes_ok, "each text in the smallest version that holds it (3, 1, 9, 9), 17 + 4 v modules a side" );
    check( finders_ok, "the three finder patterns where they belong" );
    check( QrCode::encode( std::string( 300, 'x' ) ).size() == 0, "a text too long for version 10 gives no code" );
    check( hashes == "aae90744 0547cb39 885af438 0c437ae2 ",
           "the matrices are the ones an independent decoder (OpenCV) read back", hashes );
}

/**  The video export's frame clock (EngineClock, WallClock) and its command line (-g, -j).
 *
 * Runs last: it switches this process's engine clock to virtual time for good.
 **/
void exportChecks()
{
    printf( "\nvideo export (coreclock.h, VideoExport.h)\n" );
    const auto before = EngineClock::now();
    EngineClock::startVirtual();
    const auto origin = EngineClock::now();
    check( EngineClock::isVirtual() && origin >= before, "virtual time starts at the wall-clock moment of the switch" );
    WallClock stopwatch; // started at the origin
    std::this_thread::sleep_for( std::chrono::milliseconds( 20 ) );
    check( EngineClock::now() == origin && stopwatch.elapsed() == 0,
           "between two frames the engine clock stands still" );
    EngineClock::setVirtualSeconds( 90.0 / 60.0 );
    const double frame90 = std::chrono::duration<double>( EngineClock::now() - origin ).count();
    check( std::fabs( frame90 - 1.5 ) < 1e-9, "frame 90 at 60 fps is 1.5 s of engine time", std::to_string( frame90 ) );
    check( stopwatch.elapsed() == 1500, "a stopwatch on the engine clock measures frames, not the wall",
           std::to_string( stopwatch.elapsed() ) + " ms" );
    const double epoch0 = EngineClock::epochSeconds();
    EngineClock::setVirtualSeconds( 3600.0 * 24.0 / 24.0 ); // frame 86400 at 24 fps
    const double hour = std::chrono::duration<double>( EngineClock::now() - origin ).count();
    check( std::fabs( hour - 3600.0 ) < 1e-6, "an hour of 24 fps frames lands on the hour: set per frame, no drift" );
    check( std::fabs( EngineClock::epochSeconds() - epoch0 - 3598.5 ) < 1e-3,
           "the calendar time the class memory stamps moves with the frames" );

    VideoExport::Settings &st = VideoExport::M_Settings;
    check( VideoExport::parseSize( "4k" ) && st.width == 3840 && st.height == 2160, "-g 4k is 3840x2160" );
    check( VideoExport::parseSize( "1920x1080" ) && st.width == 1920 && st.height == 1080, "-g 1920x1080" );
    check( !VideoExport::parseSize( "1921x1080" ) && !VideoExport::parseSize( "8x8" ) && !VideoExport::parseSize( "x" )
               && st.width == 1920,
           "odd, tiny and garbled sizes are refused and change nothing" );
    check( VideoExport::parseOptions( "hevc,blur,nofade,title,q=compact,cq=20" ) && st.codec == "hevc" && st.motionBlur
               && !st.fade && st.title && st.qualityStep == 4 && st.quality == 20,
           "-j hevc,blur,nofade,title,q=compact,cq=20" );
    check( !VideoExport::parseOptions( "sharpen" ), "an unknown -j option is reported" );
    // Stereo for headsets (20.11.2026): -g is one eye in the full formats, the file name carries the layout.
    st.stereo = 4;
    const bool fsbs = VideoExport::frameWidth() == 3840 && VideoExport::frameHeight() == 1080;
    st.stereo = 5;
    const bool ftb = VideoExport::frameWidth() == 1920 && VideoExport::frameHeight() == 2160;
    st.stereo = 1;
    const bool hsbs = VideoExport::frameWidth() == 1920 && VideoExport::frameHeight() == 1080;
    check( fsbs && ftb && hsbs, "full side by side doubles the width, full top-bottom the height, half keeps -g" );
    check( std::string( VideoExport::stereoTag( 1 ) ) == "_SBS" && std::string( VideoExport::stereoTag( 2 ) ) == "_TB"
               && std::string( VideoExport::stereoTag( 4 ) ) == "_SBSF"
               && std::string( VideoExport::stereoTag( 5 ) ) == "_TBF" && VideoExport::stereoTag( 0 )[0] == '\0'
               && VideoExport::stereoTag( 3 )[0] == '\0',
           "the stereo file tags: _SBS, _TB, _SBSF, _TBF; none for mono and anaglyph" );
    check( RenderPipeline::stereoSideBySide( 1 ) && RenderPipeline::stereoSideBySide( 4 )
               && RenderPipeline::stereoTopBottom( 2 ) && RenderPipeline::stereoTopBottom( 5 )
               && !RenderPipeline::stereoFull( 1 ) && RenderPipeline::stereoFull( 4 ) && RenderPipeline::stereoFull( 5 )
               && !RenderPipeline::stereoSideBySide( 3 ) && !RenderPipeline::stereoTopBottom( 3 ),
           "the six stereo modes: 1/4 side by side, 2/5 top-bottom, 4/5 full, 3 anaglyph neither" );
    RenderPipeline::setStereoMode( 5 );
    const int five = RenderPipeline::stereoMode();
    RenderPipeline::cycleStereo();
    const int wrapped = RenderPipeline::stereoMode();
    RenderPipeline::setStereoMode( 6 );
    const int six = RenderPipeline::stereoMode();
    RenderPipeline::setStereoMode( 0 );
    check( five == 5 && wrapped == 0 && six == 0, "'z' runs through all six modes and wraps; a mode beyond 5 is off" );
    st = VideoExport::Settings(); // nothing left behind: this run is no export
}

/**  Natural scene changes on the 8-bar phrase (16.10.2026): with a confident beat and a drop of this song anchoring
 * the phrase grid, a natural change starts its four-beat fade four beats before the boundary.  The scheduler alone,
 * with synthetic ticks at 120 BPM, on the engine clock's virtual time -- exportChecks() switched it, so the
 * scheduler's timers follow the ticks.
 **/
void phraseChecks()
{
    printf( "\nscene changes on the phrase (SceneScheduler: phrase wait)\n" );
    {
        // glideClock(): the shown bar after its count jumped by three tenths of a bar -- a drop that re-anchors it.
        // The phase never jumps and never runs back, and since 04.12.2026 its pace does not jump either.
        float       show = 0.2f, pace = 1.f, target = 0.2f;
        const float dt = 1.f / 60.f, rate = 0.333f;
        float       max_step = 0.f, max_bend = 0.f, min_step = 1.f, prev_step = dt * rate;
        for ( int i = 0; i < 600; ++i )
        {
            target += dt * rate;
            target -= floorf( target );
            if ( i == 60 )
                target = fmodf( target + 0.3f, 1.f );
            const float was = show;
            show = AudioConditioner::glideClock( show, target, true, rate, 3.f, dt, pace );
            float step = show - was;
            step -= floorf( step + 0.5f );
            max_step = std::max( max_step, step );
            min_step = std::min( min_step, step );
            max_bend = std::max( max_bend, fabsf( step - prev_step ) );
            prev_step = step;
        }
        float e = target - show;
        e -= floorf( e + 0.5f );
        check( min_step > 0.f && max_step <= 2.001f * dt * rate,
               "the shown bar never runs back and at most twice its pace",
               std::to_string( min_step ) + " .. " + std::to_string( max_step ) );
        check( max_bend < 0.08f * dt * rate, "its pace changes by less than a twelfth of itself from frame to frame",
               std::to_string( max_bend / ( dt * rate ) ) );
        check( fabsf( e ) < 0.01f, "and it has caught up after ten seconds", std::to_string( e ) );
    }
    // Never deleted: their destructor frees GL objects, and -q has no GL context.
    static std::vector<EffectShader *> tex, fx, trans;
    if ( tex.empty() )
    {
        for ( int i = 0; i < 4; ++i )
            tex.push_back( new EffectShader( 3, 4, 1, 2 ) );
        fx.push_back( new EffectShader( 600, 601, 1, 2 ) );
    }
    // The phraseSecsLeft at every natural fade start after the first six seconds.
    auto run = [&]( bool anchored, double t0 )
    {
        SceneScheduler sched;
        sched.attach( &tex, &fx, &trans );
        double clock = t0;
        EngineClock::setVirtualSeconds( clock );
        sched.reset();
        std::vector<float> starts;
        int                prev = sched.texState();
        const float        dt = 1.f / 60.f;
        for ( int f = 0; f < 60 * 120; ++f )
        {
            const float s = static_cast<float>( f ) * dt;
            clock += dt;
            EngineClock::setVirtualSeconds( clock );
            SceneScheduler::Tick t{};
            t.dt = dt;
            t.gateSmooth = 1.f;
            t.timingScale = 1.f;
            t.musicPresence = 1.f;
            t.rhythmStrength = 0.8f;
            t.estimatedBPM = 0.5f; // 120 BPM: a beat is 0.5 s, a bar 2 s, a phrase 16 s
            t.dropCount = anchored && s > 2.f ? 1 : 0;
            const float in = std::fmod( s + 14.f, 16.f ); // the grid runs from the drop at 2 s
            t.phraseSecsLeft = 16.f - in;
            t.downbeatTick = std::fmod( in, 2.f ) < dt;
            sched.tick( t );
            if ( sched.texState() == 1 && prev == 0 && s > 6.f )
                starts.push_back( t.phraseSecsLeft );
            prev = sched.texState();
        }
        return starts;
    };
    const std::vector<float> on = run( true, 200000.0 ), off = run( false, 300000.0 );
    int                      on_phrase = 0, off_phrase = 0;
    for ( float left : on )
        on_phrase += left > 1.45f && left <= 2.05f ? 1 : 0;
    for ( float left : off )
        off_phrase += left > 1.45f && left <= 2.05f ? 1 : 0;
    check( on.size() >= 4 && on_phrase == static_cast<int>( on.size() ),
           "with a drop as anchor every natural change starts four beats before the 8-bar boundary",
           std::to_string( on_phrase ) + " of " + std::to_string( on.size() ) );
    check( off.size() > on.size() && off_phrase < static_cast<int>( off.size() ),
           "without one it waits for the next bar's one as before",
           std::to_string( off.size() ) + " changes, " + std::to_string( off_phrase ) + " on the phrase" );
}

/**  A new section neither cuts in the drop's run-up nor right after a change (SceneScheduler, 16.10.2026): the scene
 * plan run found both cutting a scene away two or three seconds after it came.
 **/
void runUpChecks()
{
    printf( "\nno section cut in the drop's run-up or right after a change (SceneScheduler)\n" );
    // Never deleted: their destructor frees GL objects, and -q has no GL context.
    static std::vector<EffectShader *> tex, fx, trans;
    if ( tex.empty() )
    {
        for ( int i = 0; i < 4; ++i )
            tex.push_back( new EffectShader( 60, 61, 1, 2 ) ); // a minute's solo: no change by the timer here
        fx.push_back( new EffectShader( 600, 601, 1, 2 ) );
    }
    // Seconds from a new section to the next fade start; -1 if none within 3 s.  120 BPM (16 beats = 8 s), the
    // build-up and the seconds to the phrase held as given; manual_at >= 0: a manual change at that moment first.
    auto cut_after = [&]( float build_up, float phrase_left, double section_at, double manual_at, double t0 )
    {
        SceneScheduler sched;
        sched.attach( &tex, &fx, &trans );
        EngineClock::setVirtualSeconds( t0 );
        sched.reset();
        const float dt = 1.f / 60.f;
        int         prev = sched.texState();
        for ( int f = 1; f < 60 * 40; ++f )
        {
            const double s = f * static_cast<double>( dt );
            EngineClock::setVirtualSeconds( t0 + s );
            if ( manual_at >= 0.0 && s >= manual_at && s < manual_at + dt )
                sched.forceScene( static_cast<int>( ( sched.actTexture() + 1 ) % tex.size() ) );
            SceneScheduler::Tick t{};
            t.dt = dt;
            t.gateSmooth = 1.f;
            t.timingScale = 1.f;
            t.musicPresence = 1.f;
            t.rhythmStrength = 0.8f;
            t.estimatedBPM = 0.5f;
            t.buildUp = build_up;
            t.phraseSecsLeft = phrase_left;
            t.sectionCount = s >= section_at ? 1 : 0;
            sched.tick( t );
            if ( s >= section_at && s < section_at + 3.0 && prev == 0 && sched.texState() == 1 )
                return static_cast<float>( s - section_at );
            prev = sched.texState();
        }
        return -1.f;
    };
    const float held = cut_after( 0.5f, 2.f, 30.0, -1.0, 400000.0 );
    const float calm = cut_after( 0.3f, 2.f, 30.0, -1.0, 410000.0 );
    const float distant = cut_after( 0.5f, 20.f, 30.0, -1.0, 420000.0 );
    check( held < 0.f && calm >= 0.f && calm < 0.2f && distant >= 0.f && distant < 0.2f,
           "a section in the last half phrase of a build-up waits for the drop; without the build-up, or a phrase "
           "away, it cuts at once",
           std::to_string( held ) + " / " + std::to_string( calm ) + " / " + std::to_string( distant ) + " s" );
    // A manual change at 20 s fades in 0.8 s: a section 1.2 s after its end was answered by it, one 4.7 s after cuts.
    const float answered = cut_after( 0.3f, 2.f, 22.0, 20.0, 430000.0 );
    const float later = cut_after( 0.3f, 2.f, 25.5, 20.0, 440000.0 );
    check( answered < 0.f && later >= 0.f && later < 0.2f,
           "a section within 4 s after a change was answered by it; later it cuts",
           std::to_string( answered ) + " / " + std::to_string( later ) + " s" );

    // The spectacle reserve: a build-up every 30 s, a phrase (10 s) away, and no drop -- music that builds and never
    // drops.  Two reserves, then none until a drop comes (at 130 s), then again.
    static std::vector<EffectShader *> show;
    if ( show.empty() )
        for ( int i = 0; i < 4; ++i )
        {
            show.push_back( new EffectShader( 600, 601, 1, 2 ) );
            show.back()->setInterest( 9 );
        }
    SceneScheduler sched;
    sched.attach( &show, &fx, &trans );
    EngineClock::setVirtualSeconds( 450000.0 );
    sched.reset();
    int         before = 0, after = 0;
    bool        was = false;
    const float dt = 1.f / 60.f;
    for ( int f = 1; f < 60 * 170; ++f )
    {
        const double s = f * static_cast<double>( dt );
        EngineClock::setVirtualSeconds( 450000.0 + s );
        SceneScheduler::Tick t{};
        t.dt = dt;
        t.gateSmooth = 1.f;
        t.timingScale = 1.f;
        t.musicPresence = 1.f;
        t.rhythmStrength = 0.8f;
        t.estimatedBPM = 0.5f;
        t.buildUp = std::fmod( s, 30.0 ) >= 10.0 ? 0.6f : 0.3f;
        t.phraseSecsLeft = 10.f;
        t.dropCount = s >= 130.0 ? 1 : 0;
        sched.tick( t );
        if ( sched.spectacleReserved() && !was )
            ++( s < 130.0 ? before : after );
        was = sched.spectacleReserved();
    }
    check( before == 2 && after >= 1, "the spectacle reserve rests after two predicted drops that did not come, until "
                                      "a drop comes",
           std::to_string( before ) + " before the drop, " + std::to_string( after ) + " after" );

    // The drop's own pick: two plain scenes (interest 3) and two spectacles (9), of which only #3 is built.  Short
    // solos; the drop comes the first time the next scene is a plain roll.  Then the fade goes to #3 -- or, with
    // nothing built, stays on the plain one.
    static std::vector<EffectShader *> mix;
    if ( mix.empty() )
        for ( int i = 0; i < 4; ++i )
        {
            mix.push_back( new EffectShader( 3, 4, 1, 2 ) );
            mix.back()->setInterest( i < 2 ? 3 : 9 );
        }
    auto drop_to = [&]( bool any_ready, double t0 )
    {
        SceneScheduler s;
        s.attach( &mix, &fx, &trans );
        s.setReadyCallback( [any_ready]( unsigned int i )
        { return any_ready && i == 3; } );
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        int  drops = 0, prev = s.texState();
        bool armed = false;
        for ( int f = 1; f < 60 * 120; ++f )
        {
            const double sec = f / 60.0;
            EngineClock::setVirtualSeconds( t0 + sec );
            SceneScheduler::Tick t{};
            t.dt = 1.f / 60.f;
            t.gateSmooth = 1.f;
            t.timingScale = 1.f;
            t.musicPresence = 1.f;
            t.rhythmStrength = 0.8f;
            t.estimatedBPM = 0.5f;
            // the drop lands once the next scene is a plain roll -- and the built spectacle is not the one on screen
            // (a scene is never cut to itself)
            if ( !armed && s.texState() == 0 && std::strcmp( s.nextHow(), "roll" ) == 0 && s.nextTexture() < 2
                 && s.actTexture() != 3 )
                armed = true, drops = 1;
            t.dropCount = drops;
            s.tick( t );
            s.tickFx( t, false );
            if ( armed && prev == 0 && s.texState() == 1 )
                return std::strcmp( s.changeWhy(), "drop" ) == 0 ? static_cast<int>( s.nextTexture() ) : -2;
            prev = s.texState();
        }
        return -1;
    };
    // The scheduler rolls with rand(), seeded elsewhere: in some sequences the next scene is never a plain roll while
    // the built spectacle is off screen within the 120 s, and drop_to() returns -1 -- no drop happened, nothing was
    // tested (126 of 127 once on the Linux CI job, 20.11.2026).  An inconclusive run is repeated with the next of
    // eight fixed seeds; only a drop that cut wrong fails.
    auto conclusive = [&]( bool any_ready, double t0 )
    {
        int r = -1;
        for ( unsigned int seed = 1; seed <= 8 && r == -1; ++seed )
        {
            srand( seed );
            r = drop_to( any_ready, t0 );
        }
        return r;
    };
    const int built = conclusive( true, 460000.0 ), none = conclusive( false, 470000.0 );
    check(
        built == 3 && none >= 0 && none < 2,
        "a drop whose next scene is a plain roll cuts to a built spectacle instead; with none built it keeps the roll",
        "to #" + std::to_string( built ) + " / #" + std::to_string( none ) );
}

/**  Nothing to fade to (SceneScheduler, 02.12.2026): a change whose scene to come is the one on screen -- a preset
 * with one scene, a jump to the scene on screen, an overlay that follows itself -- starts no fade and rolls nothing
 * anew; the entry keeps running and its solo starts over.  Until then the entry cross-faded into itself and was
 * rolled anew at the end of that fade: the whole picture jumped once per solo.  The scheduler alone, with synthetic
 * ticks at 120 BPM on the engine clock's virtual time.
 **/
void stayChecks()
{
    printf( "\nnothing to fade to: the scene or the overlay on screen keeps running (SceneScheduler)\n" );
    // An entry that counts how often it is rolled anew (the scheduler does that at the end of a fade, to the entry
    // that went out).
    struct Counted : EffectShader
    {
        Counted( unsigned int lo, unsigned int hi )
            : EffectShader( lo, hi, 1, 2 )
        {
        }
        void resetParameters() override
        {
            ++rolls;
            EffectShader::resetParameters();
        }
        int rolls = 0;
    };
    // What a run saw: fades started, fades onto the entry on screen, restarts of the scene's solo clock, and when an
    // overlay began to run on (fxRunsOn()).
    struct Seen
    {
        int                 fades = 0, self = 0, restarts = 0, fxFades = 0, fxSelf = 0;
        std::vector<double> fxOn;
    };
    // Never deleted: their destructor frees GL objects, and -q has no GL context.
    static std::vector<Counted *>      c_one, c_four, c_fx;
    static std::vector<EffectShader *> one, four, fx_long, fx_one, fx_two, trans;
    if ( one.empty() )
    {
        c_one.push_back( new Counted( 3, 4 ) );
        for ( int i = 0; i < 4; ++i )
            c_four.push_back( new Counted( 60, 61 ) ); // a minute's solo: no change by the timer here
        for ( int i = 0; i < 2; ++i )
            c_fx.push_back( new Counted( 3, 4 ) );
        one.assign( c_one.begin(), c_one.end() );
        four.assign( c_four.begin(), c_four.end() );
        fx_long.push_back( new EffectShader( 600, 601, 1, 2 ) );
        fx_one.push_back( c_fx[0] );
        fx_two.assign( c_fx.begin(), c_fx.end() );
    }
    // Runs the scheduler for `secs` of its own time (60 fps, a bar every 2 s); `act` is called before each tick with
    // the frame's number.
    auto run =
        [&]( SceneScheduler &s, double t0, int secs, Seen &seen, const std::function<void( int )> &act = nullptr )
    {
        int   prev = s.texState(), fx_prev = s.fxState();
        bool  on_prev = s.fxRunsOn();
        float age = s.actElapsedSec();
        for ( int f = 1; f <= secs * 60; ++f )
        {
            EngineClock::setVirtualSeconds( t0 + f / 60.0 );
            if ( act )
                act( f );
            SceneScheduler::Tick t{};
            t.dt = 1.f / 60.f;
            t.gateSmooth = 1.f;
            t.timingScale = 1.f;
            t.musicPresence = 1.f;
            t.rhythmStrength = 0.8f;
            t.estimatedBPM = 0.5f;
            t.downbeatTick = f % 120 == 0;
            s.tick( t );
            s.tickFx( t, false );
            if ( prev == 0 && s.texState() == 1 )
            {
                ++seen.fades;
                seen.self += s.nextTexture() == s.actTexture() ? 1 : 0;
            }
            if ( fx_prev == 0 && s.fxState() == 1 )
            {
                ++seen.fxFades;
                seen.fxSelf += s.nextFx() == s.actFx() ? 1 : 0;
            }
            if ( s.fxRunsOn() && !on_prev )
                seen.fxOn.push_back( f / 60.0 );
            on_prev = s.fxRunsOn();
            if ( s.texState() == 0 && prev == 0 && s.actElapsedSec() < age - 0.5f )
                ++seen.restarts;
            age = s.actElapsedSec();
            prev = s.texState();
            fx_prev = s.fxState();
        }
    };

    // One scene, by the timer -- and on the review bench (a Test* preset), whose walk has one entry to step to.
    for ( int review = 0; review < 2; ++review )
    {
        SceneScheduler s;
        s.attach( &one, &fx_long, &trans );
        s.setReviewMode( review != 0 );
        const double t0 = 500000.0 + 10000.0 * review;
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        const int rolls = c_one[0]->rolls;
        Seen      seen;
        run( s, t0, 60, seen );
        s.setReviewMode( false ); // the span it published is a static of EffectShader
        check( seen.fades == 0 && c_one[0]->rolls == rolls && seen.restarts >= 10,
               review ? "on the review bench too (the alphabetical walk of one scene)"
                      : "a preset with one scene never fades into itself: nothing is rolled anew, the solo starts over",
               std::to_string( seen.fades ) + " fades, " + std::to_string( c_one[0]->rolls - rolls ) + " rolls, "
                   + std::to_string( seen.restarts ) + " solos in 60 s" );
    }

    // A hidden Test* preset parsed after the one that runs (26.12.2026: every scene's progress ended after 25 seconds).
    {
        SceneScheduler s, bench;
        s.attach( &four, &fx_long, &trans );
        const double t0 = 515000.0;
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        bench.setReviewMode( true );
        Seen seen;
        run( s, t0, 1, seen );
        const float span = EffectShader::M_ReviewSolo;
        bench.setReviewMode( false );
        check( span == 0.f, "a test preset beside the show does not set the span of the show's scenes",
               std::to_string( span ) + " s" );
    }

    // A jump to the scene on screen (the remote's scene browser, a sweep) leaves it running.
    {
        SceneScheduler s;
        s.attach( &four, &fx_long, &trans );
        const double t0 = 520000.0;
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        const unsigned int on = s.actTexture();
        const int          rolls = c_four[on]->rolls;
        Seen               seen;
        run( s, t0, 12, seen, [&]( int f )
        {
            if ( f == 5 * 60 )
                s.forceScene( static_cast<int>( on ) );
        } );
        check( seen.fades == 0 && s.actTexture() == on && c_four[on]->rolls == rolls && seen.restarts == 1,
               "a jump to the scene on screen starts no fade either",
               std::to_string( seen.fades ) + " fades, " + std::to_string( c_four[on]->rolls - rolls ) + " rolls, "
                   + std::to_string( seen.restarts ) + " new solo" );
    }

    // A second jump to a scene while it is still fading in (two taps): it stays, and is not cut away to the entry
    // after it 0.6 s later.
    {
        SceneScheduler s;
        s.attach( &four, &fx_long, &trans );
        const double t0 = 530000.0;
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        const unsigned int to = ( s.actTexture() + 1 ) % 4;
        const int          rolls = c_four[to]->rolls;
        Seen               seen;
        run( s, t0, 12, seen, [&]( int f )
        {
            if ( f == 300 || f == 318 ) // at 5.0 s, and 0.3 s into the 0.8-s fade
                s.forceScene( static_cast<int>( to ) );
        } );
        check( seen.fades == 1 && seen.self == 0 && s.actTexture() == to && c_four[to]->rolls == rolls,
               "a second jump to a scene that is still fading in keeps that scene (it cut to the next entry)",
               std::to_string( seen.fades ) + " fade(s), on screen #" + std::to_string( s.actTexture() ) + ", asked #"
                   + std::to_string( to ) );
    }

    // One overlay: it follows itself at every change.  It runs on for the fade's time (1 s: the entries' interpolation
    // time, under the four beats), then its solo (3 s) begins; it ends a frame after a downbeat, and the change waits
    // for the next one (every 2 s): a change every 6 s, as with the fade it no longer needs.
    {
        SceneScheduler s;
        s.attach( &four, &fx_one, &trans );
        const double t0 = 540000.0;
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        const int rolls = c_fx[0]->rolls;
        Seen      seen;
        run( s, t0, 50, seen );
        bool every6 = seen.fxOn.size() >= 7;
        for ( size_t i = 1; i < seen.fxOn.size(); ++i )
            every6 = every6 && std::fabs( seen.fxOn[i] - seen.fxOn[i - 1] - 6.0 ) < 0.02;
        check( seen.fxFades == 0 && c_fx[0]->rolls == rolls && every6,
               "an overlay that follows itself keeps running, through the fade's time and a new solo",
               std::to_string( seen.fxFades ) + " fades, " + std::to_string( c_fx[0]->rolls - rolls ) + " rolls, "
                   + std::to_string( seen.fxOn.size() ) + " changes 6 s apart" );
    }

    // Two overlays: the roll falls on the other one or on the one on screen (some forty rolls in 200 s).  Every fade
    // goes to the other one, and only an overlay that went out is rolled anew; the scenes change by their timer
    // meanwhile (a minute each), each to another scene.
    {
        SceneScheduler s;
        s.attach( &four, &fx_two, &trans );
        const double t0 = 550000.0;
        EngineClock::setVirtualSeconds( t0 );
        s.reset();
        const int rolls = c_fx[0]->rolls + c_fx[1]->rolls;
        Seen      seen;
        run( s, t0, 200, seen );
        const int rolled = c_fx[0]->rolls + c_fx[1]->rolls - rolls;
        check( seen.fxFades >= 1 && seen.fxSelf == 0 && rolled >= seen.fxFades - 1 && rolled <= seen.fxFades
                   && seen.fades >= 2 && seen.self == 0,
               "with two overlays every fade goes to the other one, and the scenes beside them change as before",
               std::to_string( seen.fxFades ) + " overlay fades, " + std::to_string( seen.fxSelf ) + " onto itself, "
                   + std::to_string( rolled ) + " rolls; " + std::to_string( seen.fades ) + " scene fades" );
    }
}

/**  The feature delay (FeatureDelay.h, docs/PLAN_2026-11-26.md Z1): every feature arrives exactly the set time later,
 * the counters never step back while the delay changes, and at zero nothing is different.
 **/
void delayChecks()
{
    printf( "\nthe feature delay (FeatureDelay.h: the latency below zero)\n" );
    // The ring on its own: snapshots numbered by their block, 10 ms each, a delay of 0.30 s set before the first.
    {
        FeatureDelay d;
        d.setTarget( 0.30f, true );
        d.setSilenceFirst( true );
        bool exact = true, silent = true;
        for ( int k = 0; k < 200; ++k )
        {
            AudioFeatures f;
            f.beatCount = k;
            f.overallLevel = 0.001f * static_cast<float>( k );
            d.push( f, 0.01 );
            const AudioFeatures &o = d.delayed();
            if ( k >= 30 )
                exact = exact && o.beatCount == k - 30 && o.overallLevel == 0.001f * static_cast<float>( k - 30 );
            else
                silent = silent && o.beatCount == 0 && o.overallLevel == 0.f;
        }
        check( exact, "a delay of 0.30 s set before the music hands out block k-30 at block k, exactly" );
        check( silent, "and before 0.30 s of music a silent snapshot -- nothing has reached the ear yet" );

        // Changed during the show: it slews (0.5 s a second), the delayed counter never goes back, and it settles.
        int  prev = -1, last = 0;
        bool monotone = true;
        d.setTarget( 0.10f );
        for ( int k = 200; k < 400; ++k )
        {
            AudioFeatures f;
            f.beatCount = k;
            d.push( f, 0.01 );
            monotone = monotone && d.delayed().beatCount >= prev;
            prev = last = d.delayed().beatCount;
        }
        d.setTarget( 0.45f );
        for ( int k = 400; k < 700; ++k )
        {
            AudioFeatures f;
            f.beatCount = k;
            d.push( f, 0.01 );
            monotone = monotone && d.delayed().beatCount >= prev;
            prev = last = d.delayed().beatCount;
        }
        check( monotone, "a change of the delay never runs the counters backwards (no beat, section or track out of "
                         "nowhere)" );
        check( last == 699 - 45, "and after the slew it is the new delay, exactly",
               "block " + std::to_string( last ) + " at block 699" );
        d.setTarget( 0.f );
        for ( int k = 700; k < 900; ++k )
        {
            AudioFeatures f;
            f.beatCount = k;
            d.push( f, 0.01 );
        }
        check( !d.active(), "back at zero it lets go: the reader takes the newest snapshot again" );
        d.setTarget( 0.2f ); // on again mid-show: it slews in from the newest snapshot, never a silent one
        bool resumed = true;
        prev = 899;
        for ( int k = 900; k < 1000; ++k )
        {
            AudioFeatures f;
            f.beatCount = k;
            d.push( f, 0.01 );
            resumed = resumed && d.delayed().beatCount >= prev;
            prev = d.delayed().beatCount;
        }
        check( resumed && prev == 999 - 20, "switched on again during the show it slews in, no silence, no step back" );
        FeatureDelay  off;
        AudioFeatures f;
        off.push( f, 0.01 );
        check( !off.active(), "a delay never set stores nothing" );
        // WASAPI's 1-ms packets: a slot per 2 ms, so the ring still covers the longest delay.
        FeatureDelay tiny;
        tiny.setTarget( 0.5f, true );
        tiny.setSilenceFirst( true );
        for ( int k = 0; k < 1500; ++k )
        {
            AudioFeatures g;
            g.beatCount = k;
            tiny.push( g, 0.001 );
        }
        check( std::abs( tiny.delayed().beatCount - ( 1499 - 500 ) ) <= 2,
               "1-ms blocks: 0.5 s back is still in the ring (to the 2 ms a slot holds)",
               std::to_string( tiny.delayed().beatCount ) );
    }

    // The analyzer end to end: the same kick track through two analyzers, one with 0.30 s of delay.  At 48 kHz a
    // block is 480 frames, 10 ms: the delayed one hands out at block k what the other handed out at block k-30.
    {
        const int                rate = 48000;
        const std::vector<float> pcm = kickPattern( rate, 128.0, { 0.0, 1.0, 2.0, 3.0 }, 12.0 );
        AudioAnalyzer            plain, held;
        held.setFeatureDelay( 0.30f );
        std::vector<AudioFeatures> a, b;
        for ( size_t at = 0; at + 480 <= pcm.size(); at += 480 )
        {
            plain.feedBlock( pcm.data() + at, 480, 1, rate );
            held.feedBlock( pcm.data() + at, 480, 1, rate );
            a.push_back( plain.getFeatures() );
            b.push_back( held.getFeatures() );
        }
        int  same = 0, n = 0, beats = 0;
        bool silent = true;
        for ( size_t k = 0; k < b.size(); ++k )
        {
            if ( k < 30 )
            {
                silent = silent && b[k].beatCount == 0 && b[k].overallLevel == 0.f;
                continue;
            }
            const AudioFeatures &x = a[k - 30], &y = b[k];
            ++n;
            same += x.beatCount == y.beatCount && x.onsetCount == y.onsetCount && x.overallLevel == y.overallLevel
                            && x.bassLevel == y.bassLevel && x.beatPhase == y.beatPhase
                            && x.estimatedBPM == y.estimatedBPM && x.onsetKick == y.onsetKick
                            && x.dropCount == y.dropCount && x.sectionCount == y.sectionCount
                            && std::memcmp( x.spectrum, y.spectrum, sizeof( x.spectrum ) ) == 0
                            && std::memcmp( x.wave, y.wave, sizeof( x.wave ) ) == 0
                        ? 1
                        : 0;
            beats = y.beatCount;
        }
        check( n > 1000 && same == n && beats > 10,
               "a kick track through the analyzer with 0.30 s of delay: every block's features are those of 30 blocks "
               "(0.300 s) before",
               std::to_string( same ) + " of " + std::to_string( n ) + " blocks, " + std::to_string( beats )
                   + " beats" );
        check( silent, "and the first 0.30 s are silence" );
        const AudioFeatures p = plain.getFeatures(), q = plain.liveFeatures();
        check( p.beatCount == q.beatCount && p.overallLevel == q.overallLevel && p.beatPhase == q.beatPhase
                   && std::memcmp( p.spectrum, q.spectrum, sizeof( p.spectrum ) ) == 0,
               "without a delay getFeatures() is the newest snapshot, as before" );
    }

    // The setting: one number with a sign, the old key's range kept above zero.
    {
        const float lat = RenderPipeline::latency();
        const bool  headless = EffectShader::M_Headless;
        const float step = RenderPipeline::M_FrameStep;
        EffectShader::M_Headless = false;
        RenderPipeline::M_FrameStep = 0.f;
        RenderPipeline::setLatency( -0.2f );
        const float d1 = RenderPipeline::featureDelay();
        RenderPipeline::setLatency( 0.05f );
        const float d2 = RenderPipeline::featureDelay();
        RenderPipeline::setLatency( -0.9f );
        const float d3 = RenderPipeline::featureDelay();
        RenderPipeline::M_FrameStep = 1.f / 60.f;
        const float d4 = RenderPipeline::featureDelay();
        RenderPipeline::M_FrameStep = 0.f;
        EffectShader::M_Headless = true;
        const float d5 = RenderPipeline::featureDelay();
        EffectShader::M_Headless = headless;
        RenderPipeline::M_FrameStep = step;
        RenderPipeline::setLatency( lat );
        check( d1 == 0.2f && d2 == 0.f && d3 == 0.5f,
               "latency -0.2 s is a delay of 0.2 s, +0.05 s none (the lead as before), -0.9 s is held at -0.5 s" );
        check( d4 == 0.f && d5 == 0.f, "a video export and the scene plan are never delayed (their audio is a file)" );
    }

    // Score cues wait as long as the analysis; a beat still reaches the external clock at once.
    {
        ScoreCues &cues = ScoreCues::instance();
        cues.reset();
        int beats = 0;
        cues.setBeatListener( [&beats]( qint64 )
        { ++beats; } );
        cues.setDelay( 0.08f );
        ScoreCue s;
        decodes( dropMessage(), s );
        cues.apply( s );
        decodes( intMessage( "/phos/beat", 3 ), s );
        cues.apply( s );
        ScoreCues::Frame f = cues.drain( 0.016f );
        const bool       early = !f.drop;
        std::this_thread::sleep_for( std::chrono::milliseconds( 120 ) );
        f = cues.drain( 0.016f );
        check( early && f.drop && f.live, "with 80 ms of delay a cue drop lands 80 ms after it arrived, not at once" );
        check( beats == 1,
               "and a beat cue reaches the analysis' clock on arrival (the analysis is delayed as a whole)" );
        cues.setBeatListener( nullptr );
        cues.reset();

        const QString path = QDir::temp().filePath( "kaleido_cuedelay.tsv" );
        {
            QFile cf( path );
            if ( cf.open( QIODevice::WriteOnly | QIODevice::Truncate ) )
                cf.write( "0.0\t/phos/bar\t0\n1.0\t/phos/drop\n" );
        }
        ScoreCueFile &file = ScoreCueFile::instance();
        file.load( path );
        cues.setDelay( 0.08f );
        file.setClock( 1.01 );
        const int  went = file.feed();
        const bool soon = cues.drain( 0.016f ).drop;
        std::this_thread::sleep_for( std::chrono::milliseconds( 120 ) );
        const bool then = cues.drain( 0.016f ).drop;
        file.reset();
        cues.reset();
        QFile::remove( path );
        check( went == 2 && !soon && then,
               "a cue file's drop waits for the same 80 ms after the WAV has reached it, and no longer" );
    }
}

/**  The modulation (Modulation.h, ShaderModScan.h, docs/engine-internals.md (74)): the scan sorts knobs and constants
 * by what they reach, the modulators never jump, the patch fades in.
 **/
void modulationChecks()
{
    printf( "\nthe modulation (Modulation.h, ShaderModScan.h)\n" );
    using modscan::ClassE;
    auto cls = []( const std::string &body, const char *knob )
    {
        const std::string src = "#version 330 core\nout vec4 fragColor;\nuniform float sceneTime;\nuniform float k;\n"
                                "uniform float audioAdvance;\n"
                                + body;
        return modscan::Scan( src ).classifyName( knob );
    };
    check( cls( "void main(){ float n = floor( 3.0 + 6.0 * k ); fragColor = vec4( n ); }", "k" ) == ClassE::DISC,
           "a knob in floor(): a step" );
    check( cls( "void main(){ fragColor = vec4( sin( sceneTime * k ) ); }", "k" ) == ClassE::TIME,
           "a knob times the clock: a jump in the phase" );
    check( cls( "void main(){ float s = k * 2.0; float ph = 0.1 * sceneTime * s; fragColor = vec4( sin( ph ) ); }",
                "k" )
               == ClassE::TIME,
           "a knob that reaches the clock through a variable: the same" );
    check( cls( "void main(){ fragColor = vec4( sin( 0.3 * sceneTime + k ) ); }", "k" ) == ClassE::CONT,
           "a knob added to a moving phase: free" );
    check( cls( "void main(){ vec3 c = vec3( 0.0 ); if ( k > 0.5 ) c = vec3( 1.0 ); fragColor = vec4( c, 1.0 ); }",
                "k" )
               == ClassE::DISC,
           "a knob compared for the whole frame: a switch" );
    check( cls( "void main(){ float d = length( gl_FragCoord.xy ) - k; vec3 c = vec3( 0.0 );"
                " if ( d < 0.0 ) c = vec3( 1.0 ); fragColor = vec4( c, 1.0 ); }",
                "k" )
               == ClassE::CONT,
           "a knob compared pixel by pixel: an edge that moves, free" );
    check(
        cls( "void main(){ vec2 c = floor( gl_FragCoord.xy / 20.0 );"
             " float h = fract( sin( dot( c, vec2( 12.9, 78.2 ) ) ) * 43758.5 ); fragColor = vec4( step( k, h ) ); }",
             "k" )
            == ClassE::DISC,
        "a threshold on a cell's hash: a switch per cell, not an edge" );
    check(
        cls( "void main(){ vec2 c = floor( gl_FragCoord.xy / 20.0 ); fragColor = vec4( fract( ( c.x + c.y ) * k ) ); }",
             "k" )
            == ClassE::DISC,
        "a cell's value wrapped by fract(): each cell jumps on its own" );
    check( cls( "void main(){ vec2 p = gl_FragCoord.xy / 100.0; fragColor = vec4( fract( p.x * k ) ); }", "k" )
               == ClassE::CONT,
           "a coordinate wrapped by fract(): stripes that move, free" );
    check( cls( "void main(){ vec2 p = gl_FragCoord.xy / 100.0; float d = length( fract( p * 4.0 ) - 0.5 );"
                " fragColor = vec4( step( k, d ) ); }",
                "k" )
               == ClassE::CONT,
           "a threshold on the distance inside a cell: a circle's edge that moves, free" );
    check( cls( "float hash11( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }\n"
                "void main(){ vec2 p = gl_FragCoord.xy / 100.0; fragColor = vec4( hash11( floor( p.y ) + k ) ); }",
                "k" )
               == ClassE::DISC,
           "a knob in a hash's argument: another number every frame it moves" );
    check( cls( "float f( float x ) { return floor( x * 4.0 ); }\nvoid main(){ fragColor = vec4( f( k ) ); }", "k" )
               == ClassE::DISC,
           "a knob handed to a function that steps it: a step" );
    check( cls( "float gK;\nvoid walk( float s ) { gK = floor( s * 4.0 ); }\n"
                "void main(){ walk( k * 83.0 ); fragColor = vec4( gK ); }",
                "k" )
               == ClassE::DISC,
           "a knob handed to a function that returns nothing and steps it into a global (labWalk): a step" );
    check( cls( "float gP;\nvoid walk( float s ) { gP = s * sceneTime; }\n"
                "void main(){ walk( k ); fragColor = vec4( sin( gP ) ); }",
                "k" )
               == ClassE::TIME,
           "a knob handed to a function that returns nothing and multiplies it with the clock: a jump" );
    check( cls( "void main(){ float a = 0.0; for ( int i = 0; i < int( k * 8.0 ); i++ ) a += 0.1;"
                " fragColor = vec4( a ); }",
                "k" )
               == ClassE::DISC,
           "a knob in a loop bound: a step" );
    check( cls( "void main(){ vec3 ro = vec3( cos( 0.03 * sceneTime ), 0.0, 1.0 ); float d = length( ro ) * k;"
                " fragColor = vec4( d ); }",
                "k" )
               == ClassE::CONT,
           "a knob times a camera that circles with the clock (a bounded path): free" );
    check( cls( "void main(){ fragColor = vec4( mod( sceneTime, k ) ); }", "k" ) == ClassE::TIME,
           "a knob as the period of the clock: a jump" );
    check( cls( "void main(){ fragColor = vec4( 1.0 ); }", "k" ) == ClassE::UNUSED, "a knob never read: unused" );
    // The labs' labActs(), 24.12.2026: the overload with more parameters hands the seed on to the other one.
    check( cls( "float hash11( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }\n"
                "float roll( float s ) { return hash11( s + 0.7 ); }\n"
                "float roll( float s, float w ) { return w * roll( s ); }\n"
                "void main(){ fragColor = vec4( roll( k * 83.0, 0.5 ) ); }",
                "k" )
               == ClassE::DISC,
           "a seed that one overload of a function hands on to another, which hashes it: a step" );
    {
        // clockUses(): a factor of a growing clock, whatever else the value reaches (CyberRibbonHighway's twist,
        // 04.12.2026: compared once like every knob -- DISC -- and then multiplied with the distance flown)
        auto use = []( const std::string &body )
        {
            return modscan::Scan( "#version 330 core\nout vec4 fragColor;\nuniform float time;\nuniform float k;\n"
                                  "uniform float audioAdvance;\nin vec4 attrA;\n"
                                  + body )
                .clockUses( "k" );
        };
        const std::string
            fly = "void main(){ float tws = ( k > 0.0 ) ? k : 1.0; float cam_z = time * 8.0 + audioAdvance;"
                  " float z_rel = attrA.x * 180.0; float z_abs = z_rel + cam_z;";
        check( !use( fly + " fragColor = vec4( sin( z_abs * ( 0.025 * tws ) ) ); }" ).empty(),
               "a knob compared once and then multiplied with the distance flown: a factor of the clock" );
        check( use( fly + " fragColor = vec4( sin( cam_z * 0.03 + z_rel * ( 0.025 * tws ) ) ); }" ).empty(),
               "the same knob on the stretch before the eye only: none" );
        check( use( "void main(){ fragColor = vec4( sin( 0.3 * time ) * k ); }" ).empty(),
               "a knob times a bounded function of the clock: none" );
    }
    {
        const std::string src =
            "#version 330 core\nout vec4 fragColor;\nuniform float sceneTime;\n"
            "float hash11( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }\n"
            "void main(){ const float C = 0.37; vec2 p = gl_FragCoord.xy / 100.0;\n"
            "  float a = sin( p.x * 6.3 ) + 0.42 * cos( 0.7 * sceneTime ) + 0.36 * sin( 6.28 * p.y + 1.57 );\n"
            "  fragColor = vec4( a * 0.8 + hash11( p.y ) * C, 0.0, 0.0, 1.0 ); }\n";
        const modscan::Scan                 sc( src );
        const std::vector<modscan::Literal> lit = sc.literals();
        auto                                find = [&]( const char *t ) -> const modscan::Literal *
        {
            for ( const modscan::Literal &l : lit )
                if ( sc.tokens()[l.tok].s == t )
                    return &l;
            return nullptr;
        };
        const modscan::Literal *freq = find( "6.3" ), *speed = find( "0.7" ), *amp = find( "0.42" );
        check( freq && freq->cls == ClassE::CONT && freq->score >= 3.f,
               "a constant that scales a coordinate: free, ranked first" );
        check( speed && speed->cls == ClassE::TIME, "a constant times the clock (a speed): not free" );
        check( amp && amp->cls == ClassE::CONT && amp->score < 3.f, "an amplitude: free, ranked lower" );
        check( !find( "127.1" ) && !find( "0.37" ) && !find( "100.0" ),
               "no candidates in a hash, a const declaration, or a huge value",
               std::to_string( lit.size() ) + " candidates" );
        check( !find( "6.28" ) && !find( "1.57" ),
               "a turn and its quarter in short are where a wave begins: no candidates" );
        const std::vector<modscan::Literal> pick = sc.pickLiterals( 6 );
        const std::string                   re = sc.rewrite( pick );
        check( !pick.empty()
                   && re.find( "uniform float kmodC_[" + std::to_string( modscan::Scan::slotsOf( pick ) ) + "];" )
                          != std::string::npos
                   && re.find( "(6.3*(1.0+kmodC_[" ) != std::string::npos
                   && re.find( "#version 330 core\nuniform float kmodC_" ) != std::string::npos,
               "the rewrite declares the slots after #version and wraps the chosen constants" );
    }
    {
        // a hash written out where it is used, and a square's number that reaches it through a call: KaleidoCubeUnfold
        // had the 7.0 and 13.0 of its squares' numbers moved, and every square but the one numbered 0 showed another
        // kaleidoscope every frame (04.12.2026).  A wave's frequency beside it stays free.
        const std::string src =
            "#version 330 core\nout vec4 fragColor;\n"
            "float pick( vec2 f, float id ) { return fract( sin( id * 12.9898 ) * 43758.5453 ) + f.x\n"
            "  + 437.5 * cos( id * 3.7 ); }\n"
            "void main(){ vec2 p = gl_FragCoord.xy / 100.0;\n"
            "  float h = pick( fract( p ), dot( floor( p ), vec2( 7.0, 13.0 ) ) );\n"
            "  fragColor = vec4( h, sin( p.x * 6.3 ), 0.0, 1.0 ); }\n";
        const modscan::Scan                 sc( src );
        const std::vector<modscan::Literal> lit = sc.literals();
        auto                                find = [&]( const char *t ) -> const modscan::Literal *
        {
            for ( const modscan::Literal &l : lit )
                if ( sc.tokens()[l.tok].s == t )
                    return &l;
            return nullptr;
        };
        auto isFree = [&]( const char *t )
        {
            const modscan::Literal *l = find( t );
            return l && l->cls == ClassE::CONT;
        };
        check( !isFree( "12.9898" ) && !isFree( "3.7" ), "a sine scaled by a huge factor is a hash: its constants stay",
               find( "12.9898" ) ? sc.explainLiteral( find( "12.9898" )->tok ) : std::string( "not a candidate" ) );
        check( !isFree( "7.0" ) && !isFree( "13.0" ), "a number that reaches such a hash through a call stays",
               find( "7.0" ) ? sc.explainLiteral( find( "7.0" )->tok ) : std::string( "not a candidate" ) );
        check( isFree( "6.3" ), "a wave's frequency beside it: free",
               find( "6.3" ) ? sc.explainLiteral( find( "6.3" )->tok ) : std::string( "not a candidate" ) );
    }
    {
        // mod()'s period and a factor of an angle from atan() stay (04.12.2026): the 12 of the pitch classes moved
        // switched cells one by one, QuantumSlipstream's sin( a * 12.0 ) moved cut a seam where atan() wraps.  A
        // wave's frequency and the amplitude of the angle's sine stay free.
        const std::string                   src = "#version 330 core\nout vec4 fragColor;\n"
                                                  "void main(){ vec2 p = gl_FragCoord.xy / 100.0; float a = atan( p.y, p.x );\n"
                                                  "  float c = mod( floor( p.x * 3.0 ) + p.y, 12.0 );\n"
                                                  "  fragColor = vec4( 0.45 * sin( a * 5.0 ), c, sin( p.x * 6.3 ), 1.0 ); }\n";
        const modscan::Scan                 sc( src );
        const std::vector<modscan::Literal> lit = sc.literals();
        auto                                find = [&]( const char *t ) -> const modscan::Literal *
        {
            for ( const modscan::Literal &l : lit )
                if ( sc.tokens()[l.tok].s == t )
                    return &l;
            return nullptr;
        };
        auto isFree = [&]( const char *t )
        {
            const modscan::Literal *l = find( t );
            return l && l->cls == ClassE::CONT;
        };
        auto why = [&]( const char *t )
        { return find( t ) ? sc.explainLiteral( find( t )->tok ) : std::string( "not a candidate" ); };
        {
            // nothing in a field's step: WaveSpeedPhotoTank's wave speed moved past the grid's limit (04.12.2026)
            const modscan::Scan st(
                "#version 330 core\nout vec4 fragColor;\nuniform int statePass;\n"
                "vec4 stateStep(){ vec2 p = gl_FragCoord.xy; return vec4( 0.45 * sin( p.x * 0.7 ) ); }\n"
                "void main(){ if ( statePass == 1 ) { fragColor = stateStep(); return; }\n"
                "  fragColor = vec4( sin( gl_FragCoord.x * 6.3 ) ); }\n" );
            bool inStep = false, wave = false;
            for ( const modscan::Literal &l : st.literals() )
            {
                inStep = inStep || l.where == "stateStep";
                wave = wave || st.tokens()[l.tok].s == "6.3";
            }
            check( !inStep && wave, "no constant of a field's step is a candidate; main's are" );
        }
        check( !isFree( "12.0" ), "mod()'s period stays", why( "12.0" ) );
        check( !isFree( "5.0" ), "a factor of an angle from atan() stays", why( "5.0" ) );
        check( isFree( "6.3" ) && isFree( "0.45" ), "a wave's frequency and the angle's sine's amplitude: free",
               why( "6.3" ) + " | " + why( "0.45" ) );
    }
    {
        // a constant that is a field's whole value over a region (the field has other values elsewhere): compared
        // there it switches the whole region, it moves no edge -- CollatzFractalTreeAbyss' interior, iter_count = 24.0
        // beside iter_count = float( i ) - ..., changed colour in one frame (03.12.2026).  A constant that is a
        // variable's only value, compared with a coordinate, still moves an edge.
        const std::string
                                            src = "#version 330 core\nout vec4 fragColor;\n"
                                                  "void main(){ vec2 p = gl_FragCoord.xy / 100.0; float n = 0.0;\n"
                                                  "  for ( int i = 0; i < 8; ++i ) { if ( p.x * float( i ) > 3.0 ) { n = float( i ) - p.y; "
                                                  "break; } }\n"
                                                  "  if ( n == 0.0 ) n = 24.0;\n"
                                                  "  float r = 0.65;\n"
                                                  "  float g = n >= 23.5 ? 0.2 : 1.0;\n"
                                                  "  fragColor = vec4( g, length( p ) < r ? 1.0 : 0.0, 0.0, 1.0 ); }\n";
        const modscan::Scan                 sc( src );
        const std::vector<modscan::Literal> lit = sc.literals();
        auto                                find = [&]( const char *t ) -> const modscan::Literal *
        {
            for ( const modscan::Literal &l : lit )
                if ( sc.tokens()[l.tok].s == t )
                    return &l;
            return nullptr;
        };
        const modscan::Literal *fall = find( "24.0" ), *rad = find( "0.65" );
        check( fall && fall->cls == ClassE::DISC, "a region's whole value that reaches a threshold: a switch, not free",
               fall ? sc.explainLiteral( fall->tok ) : std::string( "not a candidate" ) );
        check( rad && rad->cls == ClassE::CONT, "a variable's only value compared with a coordinate (an edge): free",
               rad ? sc.explainLiteral( rad->tok ) : std::string( "not a candidate" ) );
    }
    {
        // a real scene: FlatTorusUnfold's grid count steps, its sheet's thickness decides inside/outside for the whole
        // frame (the ray starts in or out of it), its photo share only blends
        const std::string src = textFileRead( "..\\Scene2D\\FlatTorusUnfold.frag" );
        if ( !src.empty() )
        {
            const modscan::Scan sc( src );
            check( sc.classifyName( "gridP" ) == ClassE::DISC && sc.classifyName( "thickP" ) == ClassE::DISC
                       && sc.classifyName( "photoP" ) == ClassE::CONT,
                   "FlatTorusUnfold: gridP steps, thickP switches, photoP is free",
                   std::string( modscan::className( sc.classifyName( "gridP" ) ) ) + " "
                       + modscan::className( sc.classifyName( "thickP" ) ) + " "
                       + modscan::className( sc.classifyName( "photoP" ) ) + " | thickP " + sc.explainName( "thickP" )
                       + " | photoP " + sc.explainName( "photoP" ) );
        }
    }
    // the modulators: two hours of made-up music at 60 frames a second -- never a jump, never out of range
    {
        modulation::Bank b;
        b.reset( 12345u, 1.f );
        modulation::MusicIn m;
        const float         dt = 1.f / 60.f;
        float               maxStep[modulation::FAMILY_COUNT] = {}, travel[modulation::FAMILY_COUNT] = {};
        float               prev[modulation::FAMILY_COUNT][4] = {};
        bool                finite = true, inRange = true;
        float               orderCalm = 0.f, orderWild = 0.f;
        const int           N = 2 * 3600 * 60;
        for ( int i = 0; i < N; ++i )
        {
            const float t = static_cast<float>( i ) * dt;
            // calm for the first hour, intense for the second; a swell every 40 s; silence now and then
            m.arousal = i < N / 2 ? 0.1f + 0.05f * std::sin( t * 0.1f ) : 0.9f + 0.05f * std::sin( t * 0.13f );
            m.swell = std::max( 0.f, std::sin( t * 6.2831853f / 40.f ) );
            m.level = 0.5f + 0.4f * std::sin( t * 0.7f );
            m.centroid = 0.5f + 0.3f * std::sin( t * 0.05f );
            m.chromaHue = 0.3f * t * 0.01f + ( ( i / 6000 ) % 2 ? 2.f : 0.f ); // the key jumps; its circle may not
            m.presence = ( i / 30000 ) % 5 == 4 ? 0.f : 1.f;
            m.section = i / 1200 + ( i / 7000 ) * 3; // a new section every 20 s, now and then several at once
            b.step( dt, m );
            for ( int fam = 0; fam < modulation::FAMILY_COUNT; ++fam )
                for ( int c = 0; c < modulation::channelsOf( fam ); ++c )
                {
                    const float v = b.out( fam, c );
                    finite = finite && std::isfinite( v );
                    inRange = inRange && v >= -1.0001f && v <= 1.0001f;
                    if ( i > 0 )
                    {
                        const float d = std::fabs( v - prev[fam][c] );
                        maxStep[fam] = std::max( maxStep[fam], d );
                        travel[fam] += d;
                    }
                    prev[fam][c] = v;
                }
            if ( i > N / 2 - 600 * 60 && i < N / 2 )
                orderCalm += b.kuramotoOrder();
            if ( i > N - 600 * 60 )
                orderWild += b.kuramotoOrder();
        }
        std::string steps, speeds;
        bool        smooth = true, moving = true;
        for ( int fam = 0; fam < modulation::FAMILY_COUNT; ++fam )
        {
            const float perSec = travel[fam] / ( 7200.f * static_cast<float>( modulation::channelsOf( fam ) ) );
            char        d[64];
            snprintf( d, sizeof d, "%s %.4f ", modulation::familyName( fam ), maxStep[fam] );
            steps += d;
            snprintf( d, sizeof d, "%s %.3f/s ", modulation::familyName( fam ), perSec );
            speeds += d;
            // the key's circle may turn as fast as the key's hue is smoothed; everything else at most 1/60 a frame
            smooth = smooth && maxStep[fam] < ( fam == modulation::CHROMA ? 0.03f : 0.02f );
            moving = moving
                     && ( fam == modulation::CHROMA || fam == modulation::MUSIC
                          || ( perSec > 0.008f && perSec < 0.25f ) );
        }
        check( finite && inRange, "two hours of every modulator: finite and within -1..1" );
        check( smooth, "no modulator jumps: the largest step a frame (1/60 s) under 0.02 (the range in 1.7 s)", steps );
        check( moving, "every modulator moves, slowly: its mean travel a second", speeds );
        check( orderWild > orderCalm * 1.15f, "the coupled oscillators fall into step with intense music",
               std::to_string( orderCalm / 36000.f ).substr( 0, 5 ) + " calm, "
                   + std::to_string( orderWild / 36000.f ).substr( 0, 5 ) + " intense" );
    }
    // the patch: within its bounds, nothing without an amount, a fade-in that starts at 0
    {
        modulation::Rng rng;
        rng.s = 777u;
        bool ok = true;
        for ( int k = 0; k < 200; ++k )
        {
            modulation::Patch p;
            p.wire( rng, 3, 2, 1.f );
            ok = ok && !p.routes.empty() && p.routes.size() <= 5;
            for ( const modulation::Route &r : p.routes )
                ok = ok && r.depth > 0.f
                     && ( r.isConst ? r.depth <= 0.4f && r.target < 2 : r.depth <= 0.9f && r.target < 3 )
                     && r.channel < modulation::channelsOf( r.family );
        }
        modulation::Patch none;
        none.wire( rng, 3, 2, 0.f );
        modulation::Patch p;
        p.wire( rng, 1, 0, 1.f );
        check( ok && none.routes.empty(), "the patch keeps its bounds; no amount, no routes" );
        check( p.ramp( 0.f ) == 0.f && p.ramp( 1.f ) == 0.f && p.ramp( p.fadeIn + 1.f ) == 1.f
                   && p.ramp( 3.f ) < p.ramp( 6.f ),
               "the patch fades in from nothing over its first seconds" );
    }
}

/**  The scene as an instrument (MusicPatch.h), docs/engine-internals.md (120): what two tiny pictures tell about a
 * place, what is heard as a voice, and which voice gets which place.
 **/
void musicPatchChecks()
{
    printf( "\nthe scene as an instrument (MusicPatch.h)\n" );
    namespace mp = musicpatch;
    // A picture of soft shapes, and what happens to it when a place moves by k: u, v in screen heights from the middle.
    constexpr int W = 120, H = 68;
    const auto    paint = [&]( const std::function<void( float &, float & )> &warp, float gain )
    {
        std::vector<float> p( static_cast<size_t>( W * H * 4 ), 1.f );
        for ( int y = 0; y < H; ++y )
            for ( int x = 0; x < W; ++x )
            {
                float u = ( static_cast<float>( x ) + 0.5f - 0.5f * W ) / H,
                      v = ( static_cast<float>( y ) + 0.5f - 0.5f * H ) / H;
                warp( u, v );
                const float l = 0.45f + 0.16f * std::sin( 9.f * u + 2.f * v )
                                + 0.14f * std::sin( 11.f * v - 3.f * u + 1.f ) + 0.1f * std::sin( 17.f * u + 13.f * v );
                for ( size_t c = 0; c < 3; ++c )
                    p[static_cast<size_t>( 4 * ( y * W + x ) ) + c] = l * gain;
            }
        return p;
    };
    const auto effect = [&]( const std::function<void( float &, float &, float )> &warp, float gain )
    {
        const float k = 0.01f;
        const auto  a = paint( [&]( float &u, float &v )
        { warp( u, v, k ); }, 1.f + gain * k );
        const auto  b = paint( [&]( float &u, float &v )
        { warp( u, v, -k ); }, 1.f - gain * k );
        return mp::measure( a.data(), b.data(), W, H, k );
    };
    // The measuring run's judgement of a sweep (PlaceProbe.h): what moves on is smooth, however sharp its edges and
    // however fast it is; a tile that turns its colour at one step jumps there, at whatever part of the step, and ends
    // the way; a picture that is another one at every step is found by the steps of a sixteenth.  And a wave round the
    // centre looks the same wherever its angle jumps by a whole turn, until its number is no longer whole.
    {
        constexpr int PW = 160, PH = 96, Steps = 24;
        const auto    sweep = []( const std::function<float( float, float, float )> &light, bool all = false )
        {
            return placeprobe::sweep(
                [&]( const std::vector<float> &at, const std::function<void( const unsigned char * )> &look )
            {
                std::vector<unsigned char> px;
                px.reserve( static_cast<size_t>( PW * PH * 4 ) * at.size() );
                for ( float k : at )
                    for ( int y = 0; y < PH; ++y )
                        for ( int x = 0; x < PW; ++x )
                        {
                            const float l = light( static_cast<float>( x ), static_cast<float>( y ), k );
                            const auto  b = static_cast<unsigned char>( 255.f * std::clamp( l, 0.f, 1.f ) );
                            px.insert( px.end(), { b, b, b, 255 } );
                        }
                look( px.data() );
            },
                0.5f * Steps, Steps, PW, PH, all ); // a step is 1
        };
        const auto tile = []( float x, float y )
        { return static_cast<int>( std::floor( x / 13.f ) ) * 7 + static_cast<int>( std::floor( y / 13.f ) ); };
        const placeprobe::SweepS soft = sweep( []( float x, float y, float at )
        { return 0.5f + 0.4f * std::sin( 0.3f * ( x + 0.8f * at ) ) * std::sin( 0.23f * y + 0.05f * at ); } );
        const placeprobe::SweepS sharp = sweep( [&]( float x, float y, float at )
        { return ( tile( x + 0.7f * at, y + 0.3f * at ) & 1 ) ? 0.9f : 0.1f; } );
        const placeprobe::SweepS fast = sweep( []( float x, float, float at )
        {
            const float u = ( x + 17.f * at ) / 90.f; // farther in a step than a step's neighbourhood reaches
            return u - std::floor( u ) < 0.5f ? 0.9f : 0.1f;
        } );
        const placeprobe::SweepS pops = sweep( [&]( float x, float y, float at )
        { return tile( x, y ) == 23 && at > 3.6f ? 0.8f : 0.3f + 0.005f * at; } );
        const placeprobe::SweepS chaos = sweep( [&]( float x, float y, float at )
        {
            const float n = std::sin( static_cast<float>( tile( x, y ) ) * 12.9898f * ( 1.f + 0.05f * at ) )
                            * 43758.547f;
            return n - std::floor( n );
        } );
        const auto               round = []( float whole, float cut )
        {
            std::vector<unsigned char> px;
            px.reserve( static_cast<size_t>( PW * PH * 4 ) );
            for ( int y = 0; y < PH; ++y )
                for ( int x = 0; x < PW; ++x )
                {
                    const float angle = std::atan2( static_cast<float>( y ) - 0.5f * PH + 0.5f,
                                                    static_cast<float>( x ) - 0.5f * PW + 0.5f );
                    const float turned = angle < 3.1415927f * ( cut - 1.f ) ? angle + 6.2831853f : angle;
                    const auto  b = static_cast<unsigned char>( 127.5f + 120.f * std::sin( whole * turned ) );
                    px.insert( px.end(), { b, b, b, 255 } );
                }
            return px;
        };
        const auto differs = [&]( float whole )
        {
            const std::vector<unsigned char> left = round( whole, 0.f ), right = round( whole, 1.f );
            return placeprobe::differs( left.data(), right.data(), PW, PH );
        };
        const int whole = differs( 12.f ), seam = differs( 12.4f );
        char      j[300];
        snprintf(
            j, sizeof j,
            "free %.0f waves, %.0f sharp tiles, %.0f fast bars (%d looked at), %.2f one tile that turns (%d texels), "
            "chaos %d (stays %.2f), seam %d against %d",
            soft.free, sharp.free, fast.free, fast.looked, pops.free, pops.hard, chaos.fine, chaos.stay, seam, whole );
        check( soft.free == 12.f && soft.fine == 0 && soft.stay < 0.12f && sharp.free == 12.f && sharp.fine == 0
                   && fast.free == 12.f && fast.looked > 0 && std::fabs( pops.free - 3.55f ) < 0.1f && pops.hard > 80
                   && pops.fine == 0 && chaos.fine > 1000 && chaos.stay > 0.5f && seam > 500 && whole == 0,
               "a sweep tells what moves on from what jumps", j );
        // Stars of three texels: one after the other goes on, or all of them wander.
        const auto star = [&]( float x, float y, float at, bool wander )
        {
            float l = 0.2f;
            for ( int k = 0; k < 24; ++k )
            {
                const float sx = 14.f + 19.f * static_cast<float>( k % 8 ) + ( wander ? 0.9f * at : 0.f ),
                            sy = 18.f + 27.f * static_cast<float>( k / 8 ),
                            r = std::max( std::fabs( x - sx ), std::fabs( y - sy ) );
                if ( r < 1.5f && ( wander || at > static_cast<float>( k ) - 11.5f ) )
                    l = 0.9f;
            }
            return l;
        };
        const placeprobe::SweepS blink = sweep( [&]( float x, float y, float at )
        { return star( x, y, at, false ); } );
        const placeprobe::SweepS wander = sweep( [&]( float x, float y, float at )
        { return star( x, y, at, true ); } );
        // A net of thin lines that wanders, one that springs once by six texels, and tiles that wander and spring.
        const auto net = []( float x, float y )
        { return std::fmod( x + 400.f, 23.f ) < 1.f || std::fmod( y + 400.f, 19.f ) < 1.f ? 0.8f : 0.1f; };
        const placeprobe::SweepS wanders = sweep( [&]( float x, float y, float at )
        { return net( x + 0.6f * at, y + 0.4f * at ); } );
        const placeprobe::SweepS springs = sweep( [&]( float x, float y, float at )
        { return net( x + ( at > 5.3f ? 6.f : 0.f ), y ); } );
        const placeprobe::SweepS both = sweep( [&]( float x, float y, float at )
        { return ( tile( x + 0.7f * at + ( at > 5.3f ? 6.f : 0.f ), y + 0.3f * at ) & 1 ) ? 0.9f : 0.1f; } );
        snprintf( j, sizeof j, "free %.0f a net that wanders, %.2f one that springs, %.2f tiles that do both",
                  wanders.free, springs.free, both.free );
        check( wanders.free == 12.f && std::fabs( springs.free - 5.25f ) < 0.1f && std::fabs( both.free - 5.25f ) < 0.1f
                   && std::fabs( springs.ends - 5.3f ) < 0.1f,
               "thin lines that spring are found, and a jump in the middle of a motion", j );
        // A knob that switches twice.
        const placeprobe::SweepS twice = sweep( [&]( float x, float y, float at )
        { return at > 3.6f && x < 60.f ? 0.8f : at < -7.4f && y < 40.f ? 0.7f
                                                                       : 0.3f + 0.005f * at; }, true );
        snprintf( j, sizeof j, "%d dots go on (24), %d of those that wander; %d jumps of a knob, at %.2f and %.2f",
                  blink.pops, wander.pops, static_cast<int>( twice.cuts.size() ),
                  twice.cuts.empty() ? 0.f : *std::min_element( twice.cuts.begin(), twice.cuts.end() ),
                  twice.cuts.empty() ? 0.f : *std::max_element( twice.cuts.begin(), twice.cuts.end() ) );
        check( blink.pops > 18 && blink.pops < 30 && wander.pops < 3 && twice.cuts.size() == 2
                   && std::fabs( std::max( twice.cuts[0], twice.cuts[1] ) - 3.6f ) < 0.08f
                   && std::fabs( std::min( twice.cuts[0], twice.cuts[1] ) + 7.4f ) < 0.08f,
               "dots that blink are told from dots that move, and every jump of a knob is found", j );
    }
    // What the scan says for the measuring run: the clock's round, the two ends of a ramp, what scales the photo.
    {
        const std::string                   src = "#version 330 core\n"
                                                  "out vec4 FragColor;\n"
                                                  "uniform vec2 resolution;\n"
                                                  "uniform float sceneTime;\n"
                                                  "uniform sampler2D tex0;\n"
                                                  "vec3 img( vec2 uv ) { return texture( tex0, uv ).rgb; }\n"
                                                  "void main()\n"
                                                  "{\n"
                                                  "    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;\n"
                                                  "    vec3 c = img( p * 0.83 + 0.5 );\n"
                                                  "    float a = atan( p.y, p.x );\n"
                                                  "    float s = fract( 0.21 * sceneTime + length( p ) * 1.37 );\n"
                                                  "    c *= smoothstep( 0.31, 0.62, s ) * ( 0.7 + 0.23 * sin( 3.0 * a ) );\n"
                                                  "    FragColor = vec4( c, 1.0 );\n"
                                                  "}\n";
        const modscan::Scan                 scan( src );
        const std::vector<modscan::Literal> lits = scan.allNumbers( 72 );
        const auto                          slot = [&]( double v )
        {
            for ( const modscan::Literal &l : lits )
                if ( std::fabs( l.value - v ) < 1e-6 )
                    return l.slot;
            return -1;
        };
        const auto view = [&]( double v )
        {
            for ( const modscan::Literal &l : lits )
                if ( std::fabs( l.value - v ) < 1e-6 && scan.movesView( l.tok ) )
                    return true;
            return false;
        };
        const auto        rivals = scan.rivals( lits );
        const auto        sites = scan.sites();
        const std::string text = scan.rewrite( lits, true );
        const auto        has = [&]( const char *what )
        { return text.find( what ) != std::string::npos; };
        check( view( 0.83 ) && !view( 1.37 ) && !view( 0.23 ), "a number that scales the photo is known as one" );
        check( rivals.size() == 1 && slot( 0.31 ) >= 0
                   && rivals[0] == std::pair<int, int>( std::minmax( slot( 0.31 ), slot( 0.62 ) ) ),
               "the two ends of a ramp are known as rivals" );
        check( sites.size() == 1 && has( "kmodAtan( p.y, p.x )" ) && has( "fract( kmodSite( " ) && has( ", 1.0, 1 ))" )
                   && has( "void kmodMain()" ) && has( "FragColor = kmodSeen" )
                   && scan.rewrite( {} ) == src,
               "the measuring run's handles stand in the source", sites.empty() ? "" : sites[0].text );
    }
    // A knob is still the knob behind a clamp(), a sine or an ease, and inside a function; a pattern of the place is
    // not.
    {
        const modscan::Scan scan(
            "#version 330 core\n"
            "out vec4 FragColor;\n"
            "uniform vec2 resolution;\n"
            "uniform float zoomP;\n"
            "uniform float turnP;\n"
            "uniform float bendP;\n"
            "uniform float edgeP;\n"
            "uniform sampler2D tex0;\n"
            "vec3 img( vec2 uv ) { return texture( tex0, uv ).rgb; }\n"
            "float part( float x ) { return clamp( x, 0.0, 1.0 ); }\n"
            "mat2 turned( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, -s, s, c ); }\n"
            "vec3 cell( vec2 q ) { return img( q * 0.77 + 0.5 ); }\n"
            "void main()\n"
            "{\n"
            "    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;\n"
            "    vec2 q = turned( 0.5 * part( turnP ) ) * p * ( 1.0 + 0.4 * part( zoomP ) );\n"
            "    q += 0.02 * sin( 7.0 * p.yx * ( 1.0 + part( bendP ) ) );\n"
            "    vec3 c = img( q ) * part( 9.0 * ( length( p ) - 0.2 * part( edgeP ) ) );\n"
            "    FragColor = vec4( 0.5 * c + 0.5 * cell( p ), 1.0 );\n"
            "}\n" );
        const auto view = [&]( const char *n )
        { return scan.movesView( size_t( -1 ), n ); };
        bool inside = false;
        for ( const modscan::Literal &l : scan.allNumbers( 72 ) )
            inside = inside || ( std::fabs( l.value - 0.77 ) < 1e-6 && scan.movesView( l.tok ) );
        check( view( "zoomP" ) && view( "turnP" ) && !view( "bendP" ) && !view( "edgeP" ) && inside,
               "a knob that zooms or turns the photo through a clamp or a sine is known, inside a function too",
               std::string( view( "zoomP" ) ? "zoom " : "" ) + ( view( "turnP" ) ? "turn " : "" )
                   + ( view( "bendP" ) ? "bend " : "" ) + ( view( "edgeP" ) ? "edge " : "" )
                   + ( inside ? "0.77" : "" ) );
    }
    // What is a factor of a position that starts anew at its end has to come out whole there.
    {
        const modscan::Scan scan( "#version 330 core\n"
                                  "out vec4 FragColor;\n"
                                  "uniform vec2 resolution;\n"
                                  "uniform float sceneTime;\n"
                                  "uniform float audioPhrasePos;\n"
                                  "void main()\n"
                                  "{\n"
                                  "    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;\n"
                                  "    float turn = 6.2831853 * 3.1 * audioPhrasePos;\n"
                                  "    float front = fract( 0.21 * sceneTime ) * 1.43 - 0.7;\n"
                                  "    float soft = 0.4 + 0.3 * sin( 6.2831853 * audioPhrasePos );\n"
                                  "    float s = sin( p.x * 7.3 + turn ) + exp( -( p.y - front ) * ( p.y - front ) );\n"
                                  "    FragColor = vec4( vec3( s * soft ), 1.0 );\n"
                                  "}\n" );
        const auto          offered = [&]( double v )
        {
            for ( const modscan::Literal &l : scan.pickLiterals( 12 ) )
                if ( std::fabs( l.value - v ) < 1e-6 )
                    return true;
            return false;
        };
        check( offered( 7.3 ) && offered( 0.3 ) && !offered( 3.1 ) && !offered( 1.43 ),
               "a factor of what starts anew at its end stays as it is" );
        const char *end = nullptr;
        bool        same_number = true;
        for ( const char *s : { "0.42", "43758.5453", "-2.5E2", ".5", "3.", "1e-3", "6.2831853", "0.0001", "12" } )
            same_number = same_number && modscan::number( s, &end ) == atof( s ) && *end == 0;
        check( same_number && modscan::number( "0.38z", &end ) == 0.38 && *end == 'z',
               "numbers are read alike in every language" );
        placeprobe::KnownS::KnobS knob;
        knob.cuts = { -0.5f, 0.6f };
        float lo = 0.f, hi = 0.f, low = 0.f, high = 0.f;
        knob.span( 0.1f, lo, hi );
        knob.span( 0.59f, low, high );
        float       wide = 0.9f, little = 0.1f;
        const float middle = knob.rest( 0.5f, wide ), aside = knob.rest( 0.5f, little );
        check( lo > -0.5f && lo < -0.4f && hi < 0.6f && hi > 0.5f && low == lo && high == 0.59f
                   && std::fabs( middle - 0.05f ) < 1e-3f && std::fabs( middle + wide - hi ) < 1e-3f && little == 0.1f
                   && std::fabs( aside + little - hi ) < 1e-3f,
               "a knob knows the jumps to either side of it, and makes room between them" );
    }
    // A scene with a geometry of its own: the clock comes to the fragments through what the corners hand on, the two
    // stages share the slots, and in front of the picture only what moves the eye or turns the bodies is the view.
    {
        const std::string   solid = "#version 330 core\n"
                                    "layout( location = 0 ) in vec4 attrA;\n"
                                    "uniform mat4 projM;\n"
                                    "uniform mat4 viewM;\n"
                                    "uniform float sceneTime;\n"
                                    "uniform float bulgeP;\n"
                                    "uniform float camDistP;\n"
                                    "uniform float spinP;\n"
                                    "uniform float restP;\n"
                                    "out vec3 vPos;\n"
                                    "out float vGlow;\n"
                                    "flat out int vWho;\n"
                                    "void main()\n"
                                    "{\n"
                                    "    float yaw = spinP * 0.35 * sin( 0.2 * sceneTime );\n"
                                    "    vec3 q = attrA.xyz * ( 1.0 + 0.27 * bulgeP * sin( attrA.w * 5.3 ) );\n"
                                    "    q.xz = mat2( cos( yaw ), -sin( yaw ), sin( yaw ), cos( yaw ) ) * q.xz;\n"
                                    "    vec3 cam = vec3( 0.0, 0.0, 4.7 * camDistP );\n"
                                    "    vPos = q + vec3( 0.0, 0.0, 0.6 * sceneTime );\n"
                                    "    vGlow = 0.5 + 0.41 * sin( attrA.w );\n"
                                    "    vWho = gl_VertexID / 3;\n"
                                    "    gl_Position = projM * viewM * vec4( q - cam, 1.0 );\n"
                                    "}\n";
        const std::string   surface = "#version 330 core\n"
                                      "in vec3 vPos;\n"
                                      "in float vGlow;\n"
                                      "out vec4 FragColor;\n"
                                      "void main()\n"
                                      "{\n"
                                      "    float a = sin( vPos.z * 3.3 );\n"
                                      "    float b = smoothstep( 0.17, 0.83, vGlow * 1.7 );\n"
                                      "    FragColor = vec4( vec3( a * b ), 1.0 );\n"
                                      "}\n";
        const modscan::Scan corners( solid );
        const auto          clocks = corners.clockOuts();
        const modscan::Scan fed( surface, true, clocks ), alone( surface );
        const auto          offered = []( const modscan::Scan &sc, double v, bool as_view )
        {
            for ( const modscan::Literal &l : sc.allNumbers( 72 ) )
                if ( std::fabs( l.value - v ) < 1e-6 )
                    return !as_view || sc.movesView( l.tok );
            return false;
        };
        const auto view = [&]( const char *n )
        { return corners.movesView( size_t( -1 ), n ); };
        check( clocks == std::vector<std::string>{ "vPos" } && !offered( fed, 3.3, false )
                   && offered( fed, 1.7, false ) && offered( alone, 3.3, false ),
               "a clock is followed from the corners to the fragments",
               clocks.empty() ? "nothing carries it" : clocks[0] );
        check( view( "camDistP" ) && view( "spinP" ) && !view( "bulgeP" ) && corners.uses( "bulgeP" )
                   && !corners.uses( "restP" ) && offered( corners, 0.35, true ) && offered( corners, 4.7, true )
                   && offered( corners, 0.27, false ) && !offered( corners, 0.27, true )
                   && offered( corners, 5.3, false ) && !offered( corners, 5.3, true ),
               "in front of the picture only the eye and the turning are the view",
               std::string( view( "camDistP" ) ? "eye " : "" ) + ( view( "spinP" ) ? "turn " : "" )
                   + ( view( "bulgeP" ) ? "bulge" : "" ) );
        std::string              name, hash;
        const placeprobe::KnownS line = placeprobe::KnownS::of(
            "Scene3D/Bulge\t0123\t0.27:0.31/2/0.1/0/0.3 v0.27:0.12z/4/0.2/0/0.1 1.7:0.45/1/0/0/0.9\tbulgeP:0.80@0.250",
            name, hash );
        const std::vector<double> of_surface = line.values(), of_shape = line.values( true );
        const auto                in_shape = corners.numbers( of_shape ), in_surface = fed.numbers( of_surface );
        const std::string text = corners.rewrite( in_shape, false, 3 ), other = fed.rewrite( in_surface, false, 3 );
        check( name == "Scene3D/Bulge" && line.numbers.size() == 3 && line.numbers[1].shape && line.numbers[1].still
                   && !line.numbers[0].shape && line.numbers[2].gain == 0.9f && of_surface.size() == 3
                   && of_shape.size() == 3 && in_shape.size() == 1 && in_shape[0].slot == 1 && in_surface.size() == 1
                   && in_surface[0].slot == 2
                   && text.find( "uniform float kmodC_[3]" ) != std::string::npos
                   && text.find( "(0.27*(1.0+kmodC_[1]))" ) != std::string::npos
                   && other.find( "uniform float kmodC_[3]" ) != std::string::npos
                   && other.find( "(1.7*(1.0+kmodC_[2]))" ) != std::string::npos,
               "the stages of a scene share the table's line and its slots" );
        // A scene that stands in the table is only read in the show, not judged.
        const modscan::Scan quick( solid, false ), quick_surface( surface, false );
        check( quick.clockOuts().empty() && quick.rewrite( quick.numbers( of_shape ), false, 3 ) == text
                   && quick_surface.rewrite( quick_surface.numbers( of_surface ), false, 3 ) == other,
               "a scene of the table moves the same numbers without being judged" );
    }
    const mp::EffectS shift = effect( []( float &u, float &, float k )
    { u += 0.5f * k; }, 0.f );
    const mp::EffectS zoom = effect( []( float &u, float &v, float k )
    { u *= 1.f + k; v *= 1.f + k; }, 0.f );
    const mp::EffectS bright = effect( []( float &, float &, float ) {}, 1.f );
    const mp::EffectS waves = effect( []( float &u, float &v, float k )
    {
        const float du = 0.5f * k * std::sin( 21.f * v ), dv = 0.5f * k * std::sin( 19.f * u );
        u += du;
        v += dv;
    }, 0.f );
    const mp::EffectS none = effect( []( float &, float &, float ) {}, 0.f );
    // A picture that is zoomed behind rings that stand still, and a small thing that moves in a picture that does.
    const auto behind = [&]( float k, bool rings )
    {
        std::vector<float> a = paint( [&]( float &u, float &v )
        {
            const float zoom = rings || ( std::fabs( u - 0.4f ) < 0.12f && std::fabs( v ) < 0.12f ) ? 1.f + k : 1.f;
            u *= zoom;
            v *= zoom;
        }, 1.f );
        for ( int y = 0; y < H && rings; ++y )
            for ( int x = 0; x < W; ++x )
            {
                const float u = ( static_cast<float>( x ) + 0.5f - 0.5f * W ) / H,
                            v = ( static_cast<float>( y ) + 0.5f - 0.5f * H ) / H;
                if ( std::fmod( std::sqrt( u * u + v * v ), 0.12f ) < 0.035f )
                    for ( size_t c = 0; c < 3; ++c )
                        a[static_cast<size_t>( 4 * ( y * W + x ) ) + c] = 0.95f;
            }
        return a;
    };
    const auto judged = [&]( bool rings )
    {
        const auto a = behind( 0.01f, rings ), b = behind( -0.01f, rings );
        return mp::measure( a.data(), b.data(), W, H, 0.01f );
    };
    const mp::EffectS ringed = judged( true ), small_part = judged( false );
    // The same with a picture as rough as a photo, taken as the audition takes it: four points a texel.  All of it goes
    // behind thin rings that stand; tiles of it go, each its own way; waves bend it.
    const auto noise = []( float x, float y )
    {
        const int  i = static_cast<int>( std::floor( x ) ), j = static_cast<int>( std::floor( y ) );
        const auto dot = []( int a, int b )
        {
            uint32_t r = static_cast<uint32_t>( a ) * 374761393u + static_cast<uint32_t>( b ) * 668265263u;
            r = ( r ^ ( r >> 13 ) ) * 1274126177u;
            return static_cast<float>( ( r ^ ( r >> 16 ) ) & 0xffffu ) / 65535.f;
        };
        float fx = x - static_cast<float>( i ), fy = y - static_cast<float>( j );
        fx *= fx * ( 3.f - 2.f * fx );
        fy *= fy * ( 3.f - 2.f * fy );
        const float a = dot( i, j ) + ( dot( i + 1, j ) - dot( i, j ) ) * fx,
                    b = dot( i, j + 1 ) + ( dot( i + 1, j + 1 ) - dot( i, j + 1 ) ) * fx;
        return a + ( b - a ) * fy;
    };
    const auto rough = [&]( float k, int kind )
    {
        const bool         rings = kind == 0;
        std::vector<float> a( static_cast<size_t>( W ) * H * 4, 0.f );
        for ( int y = 0; y < 2 * H; ++y )
            for ( int x = 0; x < 2 * W; ++x )
            {
                float       u = ( static_cast<float>( x ) + 0.5f - W ) / ( 2 * H ),
                            v = ( static_cast<float>( y ) + 0.5f - H ) / ( 2 * H );
                const float r = std::fmod( std::sqrt( u * u + v * v ), 0.12f );
                const int   tile = static_cast<int>( std::floor( u / 0.12f ) ) * 7
                                   + static_cast<int>( std::floor( v / 0.12f ) ) * 3;
                const float along = kind == 1 ? std::sin( 2.4f * static_cast<float>( tile ) ) : std::sin( 21.f * v ),
                            down = kind == 1 ? std::cos( 2.4f * static_cast<float>( tile ) ) : std::sin( 19.f * u );
                u = rings ? u * ( 1.f + k ) : u + 0.5f * k * along;
                v = rings ? v * ( 1.f + k ) : v + 0.5f * k * down;
                float light = 0.f, much = 0.42f;
                for ( float f : { 5.f, 11.f, 23.f, 47.f } )
                {
                    light += much * noise( f * u + 90.f, f * v + 70.f );
                    much *= 0.62f;
                }
                for ( size_t c = 0; c < 4; ++c )
                    a[static_cast<size_t>( 4 * ( y / 2 * W + x / 2 ) ) + c] +=
                        0.25f * ( rings && r < 0.02f ? 0.95f : light );
            }
        return a;
    };
    const auto rough_effect = [&]( int kind )
    {
        const auto a = rough( 0.012f, kind ), b = rough( -0.012f, kind );
        return mp::measure( a.data(), b.data(), W, H, 0.012f );
    };
    const mp::EffectS photo = rough_effect( 0 ), tiles = rough_effect( 1 ), bent = rough_effect( 2 );
    char              d[200];
    snprintf( d, sizeof d, "shift %.2f (0.5) as a whole %.2f, zoom as a whole %.2f, waves %.2f as a whole %.2f",
              shift.whole, shift.glob, zoom.glob, waves.disp, waves.glob );
    check( std::fabs( shift.whole - 0.5f ) < 0.1f && shift.glob > 0.85f && zoom.glob > 0.85f && waves.glob < 0.6f
               && waves.disp > 0.1f && waves.disp < 0.9f,
           "a place that shifts or zooms the whole picture is told from one that moves things in it", d );
    snprintf( d, sizeof d, "behind rings %.2f as a whole by %.2f, a small part %.2f, its way %.2f", ringed.glob,
              ringed.whole, small_part.glob, small_part.disp );
    check( ringed.glob > 0.6f && small_part.glob < 0.35f && small_part.disp > 0.15f && small_part.disp < 0.8f,
           "a zoom of the picture is known behind things that stand still, a small thing's way by itself", d );
    snprintf( d, sizeof d, "behind rings %.2f as a whole, tiles that go each its own way %.2f, waves %.2f", photo.glob,
              tiles.glob, bent.glob );
    check( photo.glob > 0.5f && tiles.glob < 0.25f && bent.glob < 0.25f,
           "and so it is with a picture as rough as a photo", d );
    {
        mp::PlaceS q;
        q.effect.vis = 2.f;
        q.effect.whole = 0.1f;
        q.effect.glob = 0.9f;
        q.effect.mean = 0.4f;
        mp::PlaceS more = q;
        q.look( none );
        more.look( shift );
        check( std::fabs( q.effect.vis - 1.6f ) < 1e-4f && q.effect.glob == 0.9f && q.effect.mean == 0.4f
                   && more.effect.vis >= shift.vis && more.effect.whole >= shift.whole && more.shows == shift.vis
                   && mp::Patch::reach( mp::FAST, q ) == 0.f,
               "an empty picture does not open the way for a place" );
    }
    snprintf( d, sizeof d, "light %.2f by %.2f, nothing %.3f", bright.light, bright.gain, none.vis );
    check( bright.light > 0.9f && std::fabs( bright.gain - 1.f ) < 0.15f && bright.disp < 0.1f && none.vis < 1e-4f
               && shift.light < 0.3f,
           "a place that only changes the light is known as one", d );
    {
        const mp::EffectS back = effect( []( float &u, float &, float k )
        { u -= 0.2f * k; }, 0.f );
        const mp::EffectS up = effect( []( float &, float &v, float k )
        { v += 0.5f * k; }, 0.f );
        const float       same = mp::alike( shift, back ),
                          other = std::max( mp::alike( shift, bright ), mp::alike( waves, up ) );
        snprintf( d, sizeof d,
                  "a shift and a slower one back %.2f, a shift and light, waves and another shift at most %.2f", same,
                  other );
        check( same > 0.9f && other < 0.35f && mp::alike( shift, none ) == 0.f,
               "two places that do the same are told from two that do different things", d );
    }
    {
        const auto good = paint( []( float &, float & ) {}, 1.f ), dark = paint( []( float &, float & ) {}, 0.2f ),
                   black = paint( []( float &, float & ) {}, 0.f );
        check( mp::tried( good.data(), good.data(), good.data(), W, H ) == mp::HOLDS
                   && mp::tried( good.data(), dark.data(), good.data(), W, H ) == mp::EMPTIES
                   && mp::tried( dark.data(), dark.data(), dark.data(), W, H ) == mp::HOLDS
                   && mp::tried( black.data(), black.data(), black.data(), W, H ) == mp::DARK,
               "a picture that goes dark at the end of a place's way does not hold; one that is dark by itself does" );
    }
    {
        auto              up = paint( []( float &u, float & )
        { u += 0.005f; }, 1.f ),
                          down = paint( []( float &u, float & )
        { u -= 0.005f; }, 1.f );
        const mp::EffectS clean = mp::measure( up.data(), down.data(), W, H, 0.01f );
        up[4000] = std::nanf( "" );
        down[8001] = -std::nanf( "" );
        const mp::EffectS e = mp::measure( up.data(), down.data(), W, H, 0.01f );
        snprintf( d, sizeof d, "shows %.3f, without it %.3f", e.vis, clean.vis );
        check( std::isfinite( e.vis ) && std::isfinite( e.glob ) && std::fabs( e.vis - clean.vis ) < 0.5f * clean.vis,
               "a texel that is no number does not spoil what a place says", d );
    }
    check( mp::ownVoices( "uniform float audioKick;\nuniform float audioSnare;\nfloat x = audioKick + audioKickX;" )
               == 1u << mp::KICK,
           "a uniform that is only declared does not count as shown" );

    // Forty minutes of made-up music: a beat with a tune (parts A B A B ...), then a drone without drums, then silence.
    const float   dt = 1.f / 60.f;
    mp::Voices    v;
    AudioFeatures f;
    float         prev[mp::VOICE_COUNT] = {}, step[3] = {}, most = 0.f;
    const auto    hear = [&]( int i )
    {
        const float t = static_cast<float>( i ) * dt;
        const bool  beat = t < 1200.f, quiet = t > 2100.f;
        f = AudioFeatures();
        f.musicPresence = quiet ? 0.f : 1.f;
        f.calm = beat ? 0.f : 1.f;
        const float in_beat = std::fmod( t, 0.5f );
        f.kickVis = beat ? std::exp( -in_beat / 0.12f ) : 0.f;
        f.snareVis = beat ? std::exp( -std::fmod( t + 0.5f, 1.f ) / 0.12f ) : 0.f;
        f.hatVis = beat ? 0.7f * std::exp( -std::fmod( t + 0.25f, 0.5f ) / 0.08f ) : 0.f;
        const int note = i / 45; // jumps every 0.75 s
        f.melodyConf = beat ? 0.9f : 0.f;
        f.melodyLean = beat ? static_cast<float>( ( note * 7 ) % 5 - 2 ) * 0.4f : 0.f;
        const int chord = i / 300; // a chord every 5 s
        for ( int n : { 0, 4, 7 } )
            f.chromaSlow[( n + 5 * chord ) % 12] = 0.8f;
        f.centroidLean = 0.8f * std::sin( t * 0.21f );
        f.roughness = 0.3f + 0.1f * std::sin( t * 0.17f );
        f.stereoBalance = quiet ? 0.f : 0.3f * std::sin( t * 0.11f );
        f.stereoWidth = 0.4f;
        f.phrasePos = beat ? std::fmod( t, 16.f ) / 16.f : 0.f;
        f.swell = 0.5f + 0.2f * std::sin( t * 0.09f );
        f.sectionCount = i / ( 60 * 60 );
        f.sectionId = f.sectionCount % 2;
        f.sectionKnown = f.sectionCount > 1;
    };
    // Places: one shifts the picture, four move things in it, one changes the light, one does nothing, one is kept
    // from the music.
    std::vector<mp::PlaceS> places( 8 );
    for ( size_t i = 0; i < places.size(); ++i )
    {
        places[i].index = static_cast<int>( i );
        places[i].effect.vis = i == 6 ? 0.f : 2.f;
        places[i].effect.disp = i == 5 ? 0.02f : 0.12f;
        places[i].effect.glob = i == 0 ? 0.9f : 0.15f;
        places[i].effect.whole = i == 0 ? 0.3f : 0.02f;
        places[i].effect.gain = i == 5 ? 0.6f : 0.05f;
        places[i].still = i == 7;
    }
    mp::Patch p, off;
    p.start( 4711u, 1.f );
    off.start( 4711u, 0.f );
    p.setPlaces( places, 0u );
    off.setPlaces( places, 0u );
    float            at[8] = {}, jump = 0.f, beat_kick = 0.f, drone_kick = 0.f, still = 0.f, drone_routes = 0.f;
    bool             camera = false, same = true, bounded = true, silent = true, mixed = false;
    int              left = -1; // drums that still have a place forty seconds after the last one
    std::vector<int> first[2];
    const auto       wiring = [&]()
    {
        std::vector<int> w;
        for ( const mp::RouteS &r : p.routes() )
            if ( r.on )
                w.push_back( r.voice * 100 + r.place );
        std::sort( w.begin(), w.end() );
        return w;
    };
    for ( int i = 0; i < 60 * 2400; ++i )
    {
        hear( i );
        v.step( f, dt );
        p.step( v, f, dt );
        off.step( v, f, dt );
        for ( int k = 0; k < mp::VOICE_COUNT; ++k )
        {
            const float x = v.value( k );
            step[mp::voice( k ).speed] = std::max( step[mp::voice( k ).speed], std::fabs( x - prev[k] ) );
            most = std::max( most, std::fabs( x ) );
            prev[k] = x;
        }
        for ( int k = 0; k < 8; ++k )
        {
            const float x = p.at( k, v );
            // (what a place's step does to the picture: a hit may change its contrast by a twelfth in a frame)
            jump = std::max( jump, std::fabs( x - at[k] ) * places[static_cast<size_t>( k )].effect.vis );
            bounded = bounded && std::fabs( x ) <= places[static_cast<size_t>( k )].most + 1e-5f;
            silent = silent && off.at( k, v ) == 0.f;
            at[k] = x;
        }
        for ( const mp::RouteS &r : p.routes() )
            camera = camera || r.place == 0 || r.place >= 6;
        const int sec = i / 60;
        if ( i % 60 == 0 && sec % 60 == 50 && sec < 1200 ) // ten seconds before each part ends
        {
            const std::vector<int> w = wiring();
            std::vector<int>      &kept = first[f.sectionId];
            if ( kept.empty() )
                kept = w;
            same = same && kept == w;
        }
        if ( i == 60 * 1190 || i == 60 * 1240 )
        {
            int kinds[3] = {};
            for ( const mp::RouteS &r : p.routes() )
                kinds[mp::voice( r.voice ).speed] += r.on ? 1 : 0;
            if ( i == 60 * 1190 )
            {
                beat_kick = v.alive( mp::KICK );
                mixed = kinds[mp::FAST] > 0 && kinds[mp::MEDIUM] > 0 && kinds[mp::SLOW] > 0;
            }
            else
                left = kinds[mp::FAST];
        }
        if ( i == 60 * 2090 )
        {
            drone_kick = v.alive( mp::KICK );
            for ( const mp::RouteS &r : p.routes() )
                drone_routes += r.on && r.voice <= mp::MELODY ? 1.f : 0.f;
        }
        if ( i > 60 * 2160 )
            for ( float x : at )
                still = std::max( still, std::fabs( x ) );
    }
    snprintf( d, sizeof d, "largest step a frame: hits %.3f, notes %.3f, slow %.4f; largest value %.2f", step[0],
              step[1], step[2], most );
    check( step[0] < 0.24f && step[1] < 0.06f && step[2] < 0.011f && most <= 1.001f,
           "no voice jumps, though notes, chords and parts do", d );
    snprintf(
        d, sizeof d,
        "kick %.2f with a beat, %.2f in the drone; routes of drums left after forty seconds %d, of drums and tune in "
        "the end %.0f",
        beat_kick, drone_kick, left, drone_routes );
    check( beat_kick > 0.8f && drone_kick < 0.05f && left == 0 && drone_routes == 0.f,
           "a voice that falls silent gives its place to one that lives", d );
    check( mixed, "a beat, a tune and something slow each have a place" );
    snprintf( d, sizeof d,
              "largest change by one place in a frame %.3f of the contrast, after the music has ended %.4f", jump,
              still );
    check( jump < 0.09f && bounded && still < 0.01f,
           "the places move without a jump, within their bounds, and rest in silence", d );
    check( !camera,
           "nothing plays the place that shifts the whole picture, the one that does nothing, the one held back" );
    check( same && !first[0].empty() && first[0] != first[1],
           "every part has its own wiring, and brings it back when it returns",
           std::to_string( first[0].size() ) + " and " + std::to_string( first[1].size() ) + " routes, "
               + std::to_string( p.wirings() ) + " wirings" );
    check( silent, "no amount, no movement" );
    // A place that plays is drawn in: the picture did not hold at the end of a longer way.
    {
        mp::PlaceS one;
        one.effect.vis = 1.f;
        one.effect.disp = 0.1f;
        one.most = one.sure = 0.4f;
        mp::Patch q;
        q.start( 99u, 1.f );
        q.setPlaces( { one }, 0u );
        mp::Voices w;
        float      was = 0.f, step1 = 0.f, step2 = 0.f, before = 0.f, after = 0.f;
        for ( int i = 0; i < 60 * 120; ++i )
        {
            hear( i );
            f.sectionCount = f.sectionId = 0;
            if ( i == 60 * 80 )
            {
                one.most = one.sure = 0.05f;
                q.setPlace( 0, one );
            }
            w.step( f, dt );
            q.step( w, f, dt );
            const float x = q.at( 0, w ), d1 = std::fabs( x - was );
            was = x;
            if ( i > 60 * 40 && i < 60 * 80 )
            {
                step1 = std::max( step1, d1 );
                before = std::max( before, std::fabs( x ) );
            }
            else if ( i >= 60 * 80 && i < 60 * 81 )
                step2 = std::max( step2, d1 );
            else if ( i > 60 * 100 )
                after = std::max( after, std::fabs( x ) );
        }
        snprintf( d, sizeof d, "up to %.3f by %.4f a frame; drawn in to %.3f, by %.4f a frame at first", before, step1,
                  after, step2 );
        check( before > 0.08f && after < 0.0501f && step2 < 1.2f * step1 + 1e-4f,
               "a place whose way is cut short comes back without a jump", d );
    }
}

/**  Calm music in its own range (AudioConditioner) and the music's light (MusicLight.h), docs/engine-internals.md
 * (114): a made-up drone and a made-up beat, and pictures that answer the drums, answer nothing, or move by themselves.
 **/
void musicLightChecks()
{
    printf( "\ncalm music and the music's light (AudioConditioner, MusicLight.h)\n" );
    const float dt = 1.f / 60.f;
    // A drone that swells between 0.40 and 0.48 every 20 s, a chord change every 12 s that a dance track would not
    // call one, no drums; and the same signals called a beat.
    struct Seen
    {
        float lo = 1.f, hi = 0.f, low_share = 0.f, step = 0.f, kick = 0.f, spread_lo = 1.f, spread_hi = 0.f;
        int   chords = 0;
    };
    const auto hear = [&]( float ambient )
    {
        Seen                      s;
        AudioConditioner          cond;
        AudioConditioner::Context ctx;
        AudioFeatures             in;
        in.musicPresence = 1.f;
        in.ambientFactor = ambient;
        float prev = 0.f, prev_kick = 0.f;
        int   n = 0;
        bool  up = false;
        for ( int i = 0; i < 60 * 150; ++i )
        {
            const float t = i * dt;
            ctx.globalTime = t;
            in.overallLevel = 0.44f + 0.04f * std::sin( 6.2831853f * t / 20.f );
            in.spectralSpread = 0.12f + 0.03f * std::sin( 6.2831853f * t / 27.f );
            const float c = std::fmod( t, 12.f );
            in.harmonicChange = 0.04f + ( c < 0.6f ? 0.22f * std::sin( 3.14159265f * c / 0.6f ) : 0.f );
            const AudioFeatures f = cond.update( in, dt, ctx );
            if ( t > 60.f )
            {
                s.lo = std::min( s.lo, f.swell );
                s.hi = std::max( s.hi, f.swell );
                s.low_share += f.swell < 0.02f ? 1.f : 0.f;
                s.spread_lo = std::min( s.spread_lo, f.spectralSpread );
                s.spread_hi = std::max( s.spread_hi, f.spectralSpread );
                s.step = std::max( { s.step, std::fabs( f.swell - prev ), std::fabs( f.kickVis - prev_kick ) } );
                s.kick = std::max( s.kick, f.kickVis );
                if ( f.kickVis > 0.4f && !up )
                    ++s.chords;
                up = f.kickVis > 0.4f || ( up && f.kickVis > 0.2f );
                ++n;
            }
            prev = f.swell;
            prev_kick = f.kickVis;
        }
        s.low_share /= static_cast<float>( n );
        return s;
    };
    const Seen drone = hear( 1.f ), beat = hear( 0.f );
    check( drone.lo < 0.1f && drone.hi > 0.9f && drone.low_share < 0.3f,
           "a drone's swell uses its own range: a rise and fall of 0.08 in the loudness spans 0 to 1",
           "from " + std::to_string( drone.lo ) + " to " + std::to_string( drone.hi ) );
    check( drone.spread_hi - drone.spread_lo > 1.5f * ( beat.spread_hi - beat.spread_lo )
               && beat.spread_hi - beat.spread_lo < 0.065f,
           "its timbre is widened, a beat's is not",
           std::to_string( drone.spread_hi - drone.spread_lo ) + " against "
               + std::to_string( beat.spread_hi - beat.spread_lo ) );
    check( drone.chords >= 7 && drone.chords <= 8 && beat.kick == 0.f,
           "a drone's chord changes light what the kick lights, one pulse each; without a drone none",
           std::to_string( drone.chords ) + " in 90 s" );
    check( drone.step < 2.f * dt, "and all of it rises over half a second, never in a frame",
           "largest step " + std::to_string( drone.step ) );

    // The light: 120 BPM, kick and snare in turn; the picture's sample comes back 12 frames late, as in the app.
    struct Lit
    {
        float kick = 0.f, snare = 0.f, step = 0.f, most = 0.f;
    };
    const auto light = [&]( const std::function<float( const AudioFeatures &, float )> &picture, bool strict )
    {
        Lit                l;
        MusicLight         m;
        AudioFeatures      f;
        std::vector<float> lum;
        MusicLight::Out    was;
        for ( int i = 0; i < 60 * 60; ++i )
        {
            const float t = i * dt, b = std::fmod( t, 1.f );
            f.kickVis = b < 0.5f ? 0.8f * std::exp( -b / 0.12f ) * std::min( b / 0.08f, 1.f ) : 0.f;
            f.snareVis = b >= 0.5f ? 0.8f * std::exp( -( b - 0.5f ) / 0.12f ) * std::min( ( b - 0.5f ) / 0.08f, 1.f )
                                   : 0.f;
            m.step( f, dt, 1.f, strict );
            lum.push_back( picture( f, t ) );
            if ( i % 6 == 0 && i >= MusicLight::Lag )
            {
                const float v = lum[static_cast<size_t>( i - MusicLight::Lag )], rgb[3] = { v, v, v };
                m.sample( rgb, 1, 6.f * dt, true );
            }
            l.step = std::max(
                { l.step, std::fabs( m.out().kick - was.kick ), std::fabs( m.out().snare - was.snare ) } );
            l.most = std::max( { l.most, m.out().kick, m.out().snare } );
            was = m.out();
        }
        l.kick = m.share( 0 );
        l.snare = m.share( 1 );
        return l;
    };
    const Lit deaf = light( []( const AudioFeatures &, float )
    { return 0.3f; }, false );
    const Lit full = light( []( const AudioFeatures &f, float )
    { return 0.3f * std::exp( 0.14f * f.kickVis ); }, false );
    const Lit busy = light(
        []( const AudioFeatures &, float t )
    { return 0.3f * std::exp( 0.06f * std::sin( 3.1f * t ) * std::sin( 0.7f * t ) ); },
        false );
    const Lit strict = light( []( const AudioFeatures &, float )
    { return 0.3f; }, true );
    check( deaf.kick > 0.95f && deaf.snare > 0.95f, "a scene that shows no drum gets the whole light",
           std::to_string( deaf.kick ) + " / " + std::to_string( deaf.snare ) );
    check( full.kick < 0.05f && full.snare > 0.8f, "one that answers the kick gets none for it, but the snare's",
           std::to_string( full.kick ) + " / " + std::to_string( full.snare ) );
    check( busy.kick > 0.6f && busy.snare > 0.6f,
           "one that changes its brightness by itself is not taken for an answer",
           std::to_string( busy.kick ) + " / " + std::to_string( busy.snare ) );
    check( strict.most == 0.f && deaf.most > 0.03f && deaf.most < 0.12f && deaf.step < 0.03f,
           "the light stays small and rises over several frames; none on the drums under the strict light protection",
           "at most " + std::to_string( deaf.most ) + ", largest step " + std::to_string( deaf.step ) );
    // The parts of a piece: a new one has another light than the one before, the known one its own again, over seconds.
    {
        MusicLight    m;
        AudioFeatures f;
        const int     id[5] = { 0, 1, 2, 0, 1 };
        float         seen[5][3] = {}, step = 0.f, was[3] = {};
        for ( int p = 0; p < 5; ++p )
        {
            f.sectionCount = p + 1;
            f.sectionId = id[p];
            f.sectionKnown = p >= 3;
            for ( int i = 0; i < 60 * 25; ++i )
            {
                m.step( f, dt, 1.f );
                for ( int k = 0; k < 3; ++k )
                {
                    step = std::max( step, std::fabs( m.out().part[k] - was[k] ) );
                    was[k] = m.out().part[k];
                }
            }
            std::copy( was, was + 3, seen[p] );
        }
        const auto apart = [&]( int a, int b )
        {
            return std::fabs( seen[a][0] - seen[b][0] ) + std::fabs( seen[a][1] - seen[b][1] )
                   + std::fabs( seen[a][2] - seen[b][2] );
        };
        check( apart( 0, 1 ) > 0.05f && apart( 1, 2 ) > 0.05f && apart( 2, 3 ) > 0.05f && apart( 0, 3 ) < 1e-3f
                   && apart( 1, 4 ) < 1e-3f && step < 0.002f,
               "each part of a piece has its own light, a returning part the light it had, and it comes over seconds",
               "largest step " + std::to_string( step ) );
    }
    // The hi-hats light the four groups of glints in turn; the timbre of calm music sharpens or softens the picture.
    {
        MusicLight    m, bright, dark;
        AudioFeatures f, hi, lo;
        float         step = 0.f, was[4] = {}, most[4] = {};
        int           turns = 0, last = -1;
        for ( int i = 0; i < 60 * 8; ++i )
        {
            const float c = std::fmod( i * dt, 0.25f );
            f.hatVis = std::min( c / 0.05f, 1.f ) * std::exp( -c / 0.08f );
            m.step( f, dt, 1.f );
            const float *g = m.out().glint;
            const int    top = static_cast<int>( std::max_element( g, g + 4 ) - g );
            turns += last >= 0 && top == ( last + 1 ) % 4 ? 1 : last >= 0 && top != last ? -100
                                                                                         : 0;
            last = top;
            for ( int k = 0; k < 4; ++k )
            {
                step = std::max( step, std::fabs( g[k] - was[k] ) );
                was[k] = g[k];
                most[k] = std::max( most[k], g[k] );
            }
        }
        hi.calm = lo.calm = 1.f;
        hi.centroidLean = 1.f;
        lo.centroidLean = -1.f;
        for ( int i = 0; i < 60 * 8; ++i )
        {
            bright.step( hi, dt, 1.f );
            dark.step( lo, dt, 1.f );
        }
        check( turns >= 28 && *std::min_element( most, most + 4 ) > 0.1f && step < 0.5f * MusicLight::GlintMost && bright.out().clear > 0.8f
                   && dark.out().clear < -0.3f && bright.out().glint[0] == 0.f,
               "each hi-hat lights the next group of glints; a bright timbre brings the fine structure out",
               std::to_string( turns ) + " turns, step " + std::to_string( step ) + ", clear "
                   + std::to_string( bright.out().clear ) + " / " + std::to_string( dark.out().clear ) );
    }
    // Calm music: a chord sends one ring, which comes from nothing and goes to nothing; the light leans to the sound.
    {
        MusicLight    m;
        AudioFeatures f;
        f.calm = 1.f;
        f.stereoBalance = 0.3f;
        float most = 0.f, step = 0.f, prev = 0.f, lean = 0.f;
        int   rings = 0;
        for ( int i = 0; i < 60 * 40; ++i )
        {
            const float t = i * dt, c = std::fmod( t, 10.f );
            f.chordPulse = std::min( c / 0.5f, 1.f ) * std::exp( -c / 2.f );
            m.step( f, dt, 1.f );
            const float now = std::max( m.out().wave[0][3], m.out().wave[1][3] );
            if ( now > 0.f && prev == 0.f )
                ++rings;
            most = std::max( most, now );
            step = std::max( step, std::fabs( now - prev ) );
            prev = now;
            lean = m.out().leanX;
        }
        check( rings == 4 && most > 0.09f && step < 0.004f && lean > 0.05f && m.out().kick == 0.f,
               "a chord change sends one soft ring of light, and the light leans to where the sound comes from",
               std::to_string( rings ) + " rings, at most " + std::to_string( most ) + ", step "
                   + std::to_string( step ) + ", lean " + std::to_string( lean ) );
    }
}

/**  The picture guard (PictureGuard.h, docs/PLAN_2026-11-26.md W1): a black and a frozen scene with made-up samples,
 * against the scenes that must never trigger it -- and the scheduler's early change on the phrase.
 **/
void guardChecks()
{
    printf( "\nthe picture guard (PictureGuard.h)\n" );
    // The default (the user's decision of 27.11.2026): on in a show, off in a scripted run, KALEIDO_GUARD first.
    check( RenderPipeline::DefaultPictureGuard
               && RenderPipeline::guardModeFor( QByteArray(), RenderPipeline::DefaultPictureGuard, false ) == 1
               && RenderPipeline::guardModeFor( QByteArray(), RenderPipeline::DefaultPictureGuard, true ) == 0
               && RenderPipeline::guardModeFor( " On ", false, true ) == 1
               && RenderPipeline::guardModeFor( "log", true, false ) == 2
               && RenderPipeline::guardModeFor( "0", true, false ) == 0,
           "the guard is on by default, off in scripted runs; KALEIDO_GUARD=0|1|log decides first" );
    // 16-bit intermediates (27.11.2026): the setting, on by default; KALEIDO_HDR_BUFFERS=0|1 decides first.
    check( RenderPipeline::DefaultHdrBuffers
               && RenderPipeline::hdrBuffersFor( QByteArray(), RenderPipeline::DefaultHdrBuffers )
               && !RenderPipeline::hdrBuffersFor( "0", true ) && RenderPipeline::hdrBuffersFor( "1", false )
               && !RenderPipeline::hdrBuffersFor( "yes", false ),
           "16-bit intermediates on by default; KALEIDO_HDR_BUFFERS=0|1 decides first" );
    // A lab that shows nothing goes on (RenderPipeline::updateEmptyLab(), 24.12.2026): haze with a soft gradient,
    // bright or dark, is empty; dark forms on black and colours of one brightness side by side are not.
    {
        auto there = []( auto &&texel )
        {
            std::vector<float> v;
            for ( int y = 0; y < 8; ++y )
                for ( int x = 0; x < 15; ++x )
                    for ( int c = 0; c < 3; ++c )
                        v.push_back( texel( x, y, c ) );
            return PictureGuard::structure( v.data(), 15, 8 );
        };
        const float haze = there( []( int x, int y, int c )
        { return 0.5f + 0.004f * x + 0.006f * y + 0.02f * c; } );
        const float dark = there( []( int x, int y, int )
        { return 0.05f + 0.0005f * x + 0.0005f * y; } );
        const float dim = there( []( int x, int y, int )
        { return ( x / 3 + y / 2 ) % 2 ? 0.05f : 0.005f; } );
        const float hues = there( []( int x, int, int c )
        { return ( x / 4 ) % 3 == c ? 0.4f : 0.1f; } );
        check( haze < RenderPipeline::EmptyStructure && dark < RenderPipeline::EmptyStructure
                   && dim > 2.f * RenderPipeline::EmptyStructure && hues > 2.f * RenderPipeline::EmptyStructure,
               "an empty lab: bright and dark haze count as nothing, dim forms and plain colours do not",
               std::to_string( haze ) + ", " + std::to_string( dark ) + "; " + std::to_string( dim ) + ", "
                   + std::to_string( hues ) );
    }
    // The next world of a lab, tried out of sight (ChainLab::stepTrial(), 24.12.2026): both photos should show it,
    // after three rolls one of them is enough, and on a photo that shows nothing in any world the best of twelve is
    // taken.
    {
        using V = WorldJudge::VerdictE;
        WorldJudge both, one, none;
        const bool at_once = both.judge( 0.3f, 0.2f ) == V::TAKE && both.isBest() && both.tries() == 1;
        const bool waits = one.judge( 0.3f, 0.01f ) == V::AGAIN && one.judge( 0.02f, 0.4f ) == V::AGAIN
                           && one.judge( 0.01f, 0.01f ) == V::AGAIN && !one.isBest()
                           && one.judge( 0.2f, 0.01f ) == V::TAKE && one.isBest();
        int        best = 0, rolls = 0;
        V          v = V::AGAIN;
        for ( ; v == V::AGAIN && rolls < 20; ++rolls )
        {
            v = none.judge( rolls == 2 ? 0.05f : 0.01f, 0.01f );
            best = none.isBest() ? rolls : best;
        }
        none.restart();
        check( at_once && waits && v == V::BEST && rolls == WorldJudge::MaxTries && best == 2 && none.tries() == 0,
               "a lab's next world: taken when both photos show it, later when one does, else the best of twelve",
               std::to_string( rolls ) + " rolls, the best was number " + std::to_string( best + 1 ) );
    }
    // The labs that play in acts (LabActs.h, 24.12.2026), four minutes at 30 frames a second with a section every 50 s.
    // `there` says how much a look shows.  Whatever can be in the picture was judged before, and keeps its roll.
    {
        struct Run
        {
            int   looks = 0;    // looks that were in the picture
            int   nothing = 0;  // of them, looks that show nothing
            int   changed = 0;  // frames in which a look in the picture changed its roll
            float latest = 0.f; // the longest a new section waited, seconds
            int   left = 0;     // looks that gave way
            int   judged = 0;   // rolls judged
            float weak = 0.f;   // seconds in which the look that fills the picture shows nothing
        };
        const auto play = []( const std::function<float( const LabActs::LookS &, float )> &there )
        {
            Run                                  r;
            LabActs                              lab;
            LabActs::JobS                        job;
            std::map<std::pair<float, int>, int> shown;
            const float                          dt = 1.f / 30.f, pace = 1.f / 26.f;
            int                                  wait = 0;
            float                                due = -1.f;
            for ( int k = 0; k < 240 * 30; ++k )
            {
                const float t = static_cast<float>( k ) * dt;
                const int   section = static_cast<int>( t / 50.f ) % 3;
                lab.step( k ? dt : 0.f, 0.2 + static_cast<double>( t * pace ), section );
                const auto judge = [&]()
                {
                    const float s = there( job.look, t );
                    lab.judged( job, s, s );
                };
                if ( k == 0 )
                {
                    for ( int n = 0; n < 12 && lab.nextJob( pace, job ); ++n )
                        judge();
                    lab.seen();
                }
                else if ( wait > 0 && --wait == 0 )
                    judge();
                else if ( wait == 0 && lab.nextJob( pace, job ) )
                    wait = job.shown ? 5 : 7; // two looks a frame, and four frames until they are read back
                if ( k > 0 && static_cast<int>( ( t - dt ) / 50.f ) % 3 != section )
                    due = t;
                if ( due >= 0.f && lab.now() == static_cast<float>( section ) )
                {
                    r.latest = std::max( r.latest, t - due );
                    due = -1.f;
                }
                if ( lab.come() >= 1.f )
                    r.weak += there( { lab.now(), lab.act(), lab.roll( lab.now(), lab.act() ) }, t ) < WorldJudge::Shows
                                  ? dt
                                  : 0.f;
                for ( int i = 0; i < 4; ++i )
                {
                    const float sec = i < 2 ? lab.before() : lab.now();
                    const int   act = lab.act() + i % 2;
                    if ( ( i < 2 && lab.come() >= 1.f ) || ( i % 2 && lab.into() < 0.4f ) )
                        continue; // not in the picture
                    const int roll = lab.roll( sec, act );
                    if ( const auto it = shown.find( { sec, act } ); it != shown.end() )
                        r.changed += it->second != roll ? 1 : 0;
                    else
                    {
                        ++r.looks;
                        r.nothing += there( { sec, act, roll }, t ) < WorldJudge::Shows ? 1 : 0;
                    }
                    shown[{ sec, act }] = roll;
                }
            }
            r.left = lab.left();
            r.judged = lab.rollsJudged();
            return r;
        };
        const auto text = []( const Run &r )
        {
            return std::to_string( r.looks ) + " looks, " + std::to_string( r.nothing ) + " of nothing, "
                   + std::to_string( r.changed ) + " changed, " + std::to_string( r.judged ) + " rolls judged, "
                   + std::to_string( r.left ) + " gave way, a section waited " + std::to_string( r.latest ) + " s, "
                   + std::to_string( r.weak ) + " s of nothing";
        };
        const Run good = play( []( const LabActs::LookS &, float )
        { return 0.3f; } );
        const Run some = play( []( const LabActs::LookS &l, float )
        {
            const float h = 0.61803f * static_cast<float>( 7 * l.act + 3 * l.roll ) + 0.37f * l.section;
            return h - std::floor( h ) < 0.5f ? 0.02f : 0.25f;
        } );
        const Run none = play( []( const LabActs::LookS &, float )
        { return 0.01f; } );
        // At 60 s a photo comes that shows nothing in the music's own looks, only in those the lab brings itself.
        const Run photo = play( []( const LabActs::LookS &l, float t )
        { return t > 60.f && t < 75.f && l.section < 30.f ? 0.02f : 0.3f; } );
        check( good.nothing == 0 && good.changed == 0 && good.left == 0 && good.latest < 1.f && good.looks >= 12
                   && good.judged < 2 * good.looks,
               "a lab in acts: every look is judged before it comes", text( good ) );
        check( some.nothing == 0 && some.changed == 0 && some.judged > good.judged && some.latest < LabActs::WaitSecs,
               "a lab in acts: looks that show nothing are rolled again, unseen", text( some ) );
        check( none.changed == 0 && none.looks >= 12 && none.latest < LabActs::WaitSecs + 0.1f,
               "a lab in acts: on a photo that shows nothing in any look the acts go on", text( none ) );
        check( photo.left >= 1 && photo.left <= 3 && photo.changed == 0,
               "a lab in acts: a look that a new photo has emptied gives way", text( photo ) );
        // The music's own looks are all thin with this photo, not empty: the best of them is a stopgap.
        const Run thin = play( []( const LabActs::LookS &l, float )
        { return l.section < 30.f ? 0.07f : 0.3f; } );
        check( thin.left >= 4 && thin.changed == 0 && thin.weak < 60.f && none.weak > 180.f,
               "a lab in acts: the best of a bad lot gives way to a look that shows something", text( thin ) );
    }
    // The continuity watch (ContinuityWatch.h, 03.12.2026): the bench's rules on made-up pictures of 30 x 17 texels,
    // thirty a second.  A pattern that drifts evenly is nothing; a leap of it is one jump, three frames of one colour
    // are three flat frames, one frame half as bright again is one flicker frame; nothing is judged across a gap.
    {
        const int wn = 30 * 17;
        auto      pic = [&]( float shift, float gain, bool flat )
        {
            std::vector<float> v( static_cast<size_t>( 3 * wn ) );
            for ( int i = 0; i < wn; ++i )
            {
                const float x = static_cast<float>( i % 30 ) / 30.f, y = static_cast<float>( i / 30 ) / 17.f;
                const float l = flat ? 0.5f
                                     : 0.5f
                                           + 0.3f * std::sin( 6.2831853f * ( 2.f * x + shift ) )
                                                 * std::cos( 6.2831853f * ( y + 0.5f * shift ) );
                v[static_cast<size_t>( 3 * i )] = v[static_cast<size_t>( 3 * i + 1 )] =
                    v[static_cast<size_t>( 3 * i + 2 )] = gain * l;
            }
            return v;
        };
        auto run = [&]( const std::function<std::vector<float>( int )> &frame, int frames, int gap_at = -1 )
        {
            ContinuityWatch w;
            for ( int k = 0; k < frames; ++k )
            {
                if ( k == gap_at )
                    w.gap();
                const std::vector<float> f = frame( k );
                w.sample( f.data(), wn, 1.f / 30.f );
            }
            return w.found();
        };
        const ContinuityWatch::Found steady = run( [&]( int k )
        { return pic( 0.004f * k, 1.f, false ); }, 300 );
        const ContinuityWatch::Found leap =
            run( [&]( int k )
        { return pic( 0.004f * k + ( k >= 150 ? 0.37f : 0.f ), 1.f, false ); }, 300 );
        const ContinuityWatch::Found wall =
            run( [&]( int k )
        { return pic( 0.004f * k, 1.f, k >= 150 && k < 153 ); }, 300 );
        const ContinuityWatch::Found flash =
            run( [&]( int k )
        { return pic( 0.004f * k, k == 150 ? 1.5f : 1.f, false ); }, 300 );
        const ContinuityWatch::Found cut = run( [&]( int k )
        { return pic( 0.004f * k, 1.f, false ); }, 80, 40 );
        check( steady.secs > 7.f && steady.jumps == 0 && steady.flat == 0 && steady.flicker == 0,
               "the watch: a picture that drifts evenly is nothing",
               std::to_string( steady.secs ) + " s, " + std::to_string( steady.jumps ) + " / "
                   + std::to_string( steady.flat ) + " / " + std::to_string( steady.flicker ) );
        check( leap.jumps == 1 && leap.worst > 5.f && leap.flat == 0,
               "the watch: one leap of the pattern is one jump",
               std::to_string( leap.jumps ) + " jumps, worst " + std::to_string( leap.worst ) );
        check( wall.flat == 3, "the watch: three frames of one colour between ordinary ones are three flat frames",
               std::to_string( wall.flat ) + " flat" );
        check( flash.flicker == 1 && flash.flat == 0, "the watch: one frame half as bright again is one flicker frame",
               std::to_string( flash.flicker ) + " flicker" );
        check( cut.secs == 0.f && cut.jumps == 0, "the watch: nothing is judged across a gap" );
        check( RenderPipeline::watchModeFor( QByteArray(), true, false ) == 1
                   && RenderPipeline::watchModeFor( QByteArray(), true, true ) == 0
                   && RenderPipeline::watchModeFor( "log", false, true ) == 2
                   && RenderPipeline::watchModeFor( " 0 ", true, false ) == 0,
               "the watch counts by default, not in scripted runs; KALEIDO_WATCH=0|1|log decides first" );
    }
    const int          n = 15 * 8; // the mip of a 1080p frame
    std::vector<float> black( 3 * n, 0.f ), still( 3 * n ), dim( 3 * n, 0.004f ), lit( 3 * n );
    for ( int i = 0; i < 3 * n; ++i )
        still[i] = 0.3f + 0.4f * static_cast<float>( ( i * 37 ) % 11 ) / 11.f;
    // BlackHole by design: a ring of a few lit texels on black (its frame means 0.016..0.023 after the exposure)
    for ( int i = 50; i < 58; ++i )
        dim[3 * i] = dim[3 * i + 1] = dim[3 * i + 2] = 0.06f;
    const float dt = 0.1f; // a sample every 6th frame at 60 Hz
    // Runs samples for the given seconds; returns the times of the actions and what they were.
    struct Hit
    {
        float                 at;
        PictureGuard::ActionE a;
        PictureGuard::CauseE  why;
    };
    auto run = [&]( PictureGuard &g, float secs, const std::function<const float *( int )> &frame, bool armed = true,
                    PictureGuard::PhotoE photo = PictureGuard::PhotoE::READY, float t0 = 0.f )
    {
        std::vector<Hit> hits;
        const int        steps = static_cast<int>( secs / dt + 0.5f );
        for ( int k = 0; k < steps; ++k )
        {
            const PictureGuard::ActionE a = g.sample( frame( k ), n, dt, armed, photo );
            if ( a != PictureGuard::ActionE::NONE )
                hits.push_back( { t0 + ( k + 1 ) * dt, a, g.cause() } );
        }
        return hits;
    };
    auto constant = []( const std::vector<float> &v )
    { return [&v]( int )
      { return v.data(); }; };
    // A scene that moves slowly: every texel 0.002 brighter a sample, 0.02 a second (the anchor moves on after seven
    // samples); the catalogue's stillest scenes change their 32 x 18 blocks by 0.001-0.002 in 0.2 s (.screen).
    std::vector<float> moving = still;
    auto               drift = [&moving]( int )
    {
        for ( float &v : moving )
            v = std::fmod( v + 0.002f, 1.f );
        return moving.data();
    };
    std::vector<float> dimMoving = dim;
    auto               dimDrift = [&dimMoving]( int k )
    {
        const int i = 50 + ( k % 8 );
        dimMoving[3 * i] = 0.05f + 0.01f * static_cast<float>( ( k / 8 ) % 3 );
        return dimMoving.data();
    };

    {
        PictureGuard g;
        const auto   h = run( g, 60.f, constant( black ) );
        std::string  at;
        for ( const Hit &x : h )
            at += std::to_string( x.at ).substr( 0, 5 ) + " s ";
        check( h.size() >= 2 && h[0].a == PictureGuard::ActionE::PHOTO && h[0].why == PictureGuard::CauseE::DARK
                   && std::fabs( h[0].at - 20.f ) < 0.15f && h[1].a == PictureGuard::ActionE::SCENE
                   && std::fabs( h[1].at - 35.f ) < 0.25f,
               "a black scene with music: a new photo after 20 s, a scene change 15 s later", at );
    }
    {
        PictureGuard g;
        const auto   h = run( g, 60.f, constant( still ) );
        check( h.size() >= 2 && h[0].a == PictureGuard::ActionE::PHOTO && h[0].why == PictureGuard::CauseE::FROZEN
                   && std::fabs( h[0].at - 20.f ) < 0.15f && h[1].a == PictureGuard::ActionE::SCENE,
               "a frozen scene: the same two stages, for standing still",
               h.empty() ? "nothing" : std::to_string( h[0].at ) );
    }
    {
        PictureGuard g;
        check( run( g, 180.f, drift ).empty(),
               "a scene that only drifts slowly (0.02 a second) never counts as frozen" );
        PictureGuard d;
        check( run( d, 180.f, dimDrift ).empty(), "a dark scene by design (BlackHole: a lit ring on black) never "
                                                  "counts as black" );
    }
    {
        PictureGuard g;
        const bool   quiet = run( g, 120.f, constant( black ), false ).empty();
        check( quiet, "not armed (silence, blackout, a fade, a DJ stop, a freeze ...) nothing counts" );
        PictureGuard p;
        auto         a = run( p, 10.f, constant( black ) );
        auto         b = run( p, 60.f, constant( black ), false );
        auto         c = run( p, 10.2f, constant( black ) );
        check( a.empty() && b.empty() && c.size() == 1 && c[0].a == PictureGuard::ActionE::PHOTO,
               "a pause holds the clock: 10 s black, a minute paused, 10 s black again is the first stage" );
        PictureGuard s;
        auto         x = run( s, 15.f, constant( black ) );
        s.sceneChanged();
        auto y = run( s, 15.f, constant( black ) );
        check( x.empty() && y.empty(), "a new scene starts the clock over" );
    }
    {
        PictureGuard g;
        auto         h = run( g, 20.1f, constant( black ) );
        auto         fine = run( g, 40.f, drift );
        check( h.size() == 1 && fine.empty() && g.stage() == 0,
               "the photo was it: the scene stays, and after 30 s of a good picture the guard starts over" );
        PictureGuard np;
        auto         s = run( np, 20.1f, constant( black ), true, PictureGuard::PhotoE::NONE );
        check( s.size() == 1 && s[0].a == PictureGuard::ActionE::SCENE,
               "without photos to change (a live picture) the scene change comes at once" );
        // A photo that began to fade in two seconds before the 20 s is waited for (here it ends a second later);
        // one that has faded in for 8 s and changed nothing is not the cure: the scene change at once.
        PictureGuard busy;
        auto         a1 = run( busy, 18.f, constant( black ) );
        auto         a2 = run( busy, 3.f, constant( black ), true, PictureGuard::PhotoE::BUSY );
        auto         a3 = run( busy, 1.f, constant( black ) );
        check( a1.empty() && a2.empty() && a3.size() == 1 && a3[0].a == PictureGuard::ActionE::PHOTO,
               "a photo just beginning to fade in is waited for; still black after it, the first stage comes" );
        PictureGuard slow;
        auto         b = run( slow, 30.f, constant( black ), true, PictureGuard::PhotoE::BUSY );
        check( b.size() == 1 && b[0].a == PictureGuard::ActionE::SCENE && std::fabs( b[0].at - 20.f ) < 0.15f,
               "a photo fading in for 8 s without curing it is not the cause: at 20 s the scene change comes" );
        PictureGuard r;
        auto         again = run( r, 120.f, constant( black ) );
        check( again.size() >= 3 && again[2].a == PictureGuard::ActionE::SCENE && again[2].at - again[1].at > 44.f,
               "a scene change that does not come is asked for again, not every sample",
               again.size() >= 3 ? std::to_string( again[2].at - again[1].at ) + " s later" : "no third" );
    }

    // The scheduler's side: requestGuardChange() ends the solo like the timer would -- with a phrase grid, so that its
    // fade starts four beats before the 8-bar boundary; a pin holds it.
    static std::vector<EffectShader *> tex, fx, trans;
    if ( tex.empty() )
    {
        for ( int i = 0; i < 4; ++i )
            tex.push_back( new EffectShader( 60, 61, 1, 2 ) ); // a minute's solo: no change by the timer here
        fx.push_back( new EffectShader( 600, 601, 1, 2 ) );
    }
    auto change_at = [&]( bool pinned, double t0 )
    {
        SceneScheduler sched;
        sched.attach( &tex, &fx, &trans );
        EngineClock::setVirtualSeconds( t0 );
        sched.reset();
        const float dt60 = 1.f / 60.f;
        int         prev = sched.texState();
        for ( int f = 1; f < 60 * 50; ++f )
        {
            const float s = static_cast<float>( f ) * dt60;
            EngineClock::setVirtualSeconds( t0 + s );
            if ( f == 60 * 10 )
                sched.requestGuardChange();
            SceneScheduler::Tick t{};
            t.dt = dt60;
            t.gateSmooth = 1.f;
            t.timingScale = 1.f;
            t.musicPresence = 1.f;
            t.rhythmStrength = 0.8f;
            t.estimatedBPM = 0.5f;
            t.pinned = pinned;
            t.dropCount = s > 2.f ? 1 : 0; // the grid is anchored by a drop at 2 s
            const float in = std::fmod( s + 14.f, 16.f );
            t.phraseSecsLeft = 16.f - in;
            t.downbeatTick = std::fmod( in, 2.f ) < dt60;
            sched.tick( t );
            if ( prev == 0 && sched.texState() == 1 && s > 6.f )
                return std::make_pair( s, t.phraseSecsLeft );
            prev = sched.texState();
        }
        return std::make_pair( -1.f, 0.f );
    };
    const auto on = change_at( false, 480000.0 ), held = change_at( true, 490000.0 );
    check( on.first > 10.f && on.first < 27.f && on.second > 1.45f && on.second <= 2.05f,
           "the guard's scene change comes early and on the phrase (four beats before the 8-bar boundary)",
           std::to_string( on.first ) + " s, " + std::to_string( on.second ) + " s before the boundary" );
    check( held.first < 0.f, "and a pin holds it" );
}

/** The class tables of the chain labs, and the tile a photo goes on with beyond its edge. */
void chainTableChecks()
{
    // Every lab names the classes it draws: a name per branch of the shader (25.12.2026: four labs had listed all the
    // classes there are, so the overlay, the likes and the novelty went by the wrong names).
    static const char *Lab[5] = { "Scene2D\\ChainLab2D", "Scene2D\\ChainLabTunnel", "Scene2D\\ChainLab3D",
                                  "Scene2D\\ChainSlice3D", "FX\\FxChain" };
    int                stages = 0;
    std::string        wrong;
    for ( const char *lab : Lab )
    {
        const ChainSource &src = ChainSource::of( std::string( "..\\" ) + lab + ".frag", std::string() );
        for ( int s = 0; s < WalkN; ++s )
        {
            const int n = static_cast<int>( src.branches( s ).size() );
            stages += n > 0;
            const bool known = s == LookStage || s == OrderStage; // no classes of the shader's: they have no branches
            if ( !known && src.count( s ) != n )
                wrong += std::string( " " ) + lab + " " + kWalkKnob[s] + " " + std::to_string( src.count( s ) )
                         + " names for " + std::to_string( n ) + " branches;";
        }
        if ( !src.hasChain() )
            wrong += std::string( " " ) + lab + " has no chain;";
    }
    check( stages == 30 && wrong.empty(), "every lab names the classes it has branches for",
           wrong.empty() ? std::to_string( stages ) + " stages" : wrong );

    // A photo whose sides do not match (a ramp from left to right with some grain): beyond its edge it goes on, and the
    // step from one texel to the next is nowhere what the photo's own edge would be, 200 of 255.
    const int            n = 256;
    std::vector<uint8_t> photo( static_cast<size_t>( n * n * 4 ) );
    for ( int y = 0; y < n; ++y )
        for ( int x = 0; x < n; ++x )
            for ( int c = 0; c < 4; ++c )
                photo[static_cast<size_t>( ( y * n + x ) * 4 + c )] =
                    static_cast<uint8_t>( 20 + 200 * x / n + ( x * 7919 + y * 104729 ) % 13 );
    const PhotoQuilt::Subject none = {};
    const PhotoQuilt::Tile    t = PhotoQuilt::build( photo.data(), n, n, static_cast<size_t>( n ) * 4, none );
    int                       step = 0;
    for ( int y = 0; y < t.h; ++y )
        for ( int x = 0; x < t.w; ++x )
        {
            const auto at = [&]( int i, int j )
            { return static_cast<int>( t.px[static_cast<size_t>( ( j % t.h ) * t.w + i % t.w ) * 4] ); };
            step = std::max(
                { step, std::abs( at( x + 1, y ) - at( x, y ) ), std::abs( at( x, y + 1 ) - at( x, y ) ) } );
        }
    check( t.w == 2 * n && t.h == 2 * n && step < 100, "the tile of a photo repeats without the photo's edge",
           "largest step " + std::to_string( step ) );
}

/**  Even triangles (MeshImport.h): a slab of twelve triangles becomes thousands, closed as before, of the same area,
 * none of them long.
 **/
void evenTriangleChecks()
{
    const float        size[3] = { 2.f, 0.2f, 1.f };
    std::vector<float> mesh;
    for ( int face = 0; face < 6; ++face )
    {
        const int   axis = face / 2, u = ( axis + 1 ) % 3, v = ( axis + 2 ) % 3;
        const float side = face % 2 ? 1.f : -1.f;
        const float corner[6][2] = { { -1, -1 }, { 1, -1 }, { 1, 1 }, { -1, -1 }, { 1, 1 }, { -1, 1 } };
        for ( const float *c : corner )
        {
            float p[8] = {};
            p[axis] = side * size[axis];
            p[u] = c[0] * size[u];
            p[v] = c[1] * size[v];
            p[4 + axis] = side;
            mesh.insert( mesh.end(), p, p + 8 );
        }
    }
    const size_t count = evenOutTriangles( mesh, 3000 );

    using Point = std::array<float, 3>;
    std::map<std::pair<Point, Point>, int> edges;
    double                                 area = 0.0, longest = 0.0;
    for ( size_t t = 0; t < count; ++t )
    {
        Point p[3];
        for ( int i = 0; i < 3; ++i )
            for ( int k = 0; k < 3; ++k )
                p[i][k] = mesh[t * 24 + i * 8 + k] + 0.f;
        const float a[3] = { p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2] };
        const float b[3] = { p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2] };
        area += 0.5 * std::hypot( a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0] );
        for ( int i = 0; i < 3; ++i )
        {
            const Point &q = p[i], &r = p[( i + 1 ) % 3];
            ++edges[std::minmax( q, r )];
            longest = std::max( longest, static_cast<double>( std::hypot( q[0] - r[0], q[1] - r[1], q[2] - r[2] ) ) );
        }
    }
    const bool closed = std::all_of( edges.begin(), edges.end(), []( const auto &e )
    { return e.second == 2; } );
    check( mesh.size() == count * 24 && count > 2000 && count < 9000,
           "a slab of twelve triangles is cut into even ones", std::to_string( count ) );
    check( closed, "without a crack: every edge has two triangles" );
    check( std::fabs( area - 20.8 ) < 0.01, "of the same area", std::to_string( area ) );
    check( longest <= std::sqrt( 20.8 / ( 0.24 * 3000 ) ) + 1e-4, "none of them long", std::to_string( longest ) );
}

/**  The list of extra content (ContentPacks.h): what is missing of an archive, and which files of earlier editions may
 * go
 * -- not before their replacement is there, not a file of another length, not one a preset names.
 **/
void contentChecks()
{
    QTemporaryDir dir;
    const QString root = dir.path();
    for ( const char *d : { "Models", "Presets", "Images/.depth" } )
        QDir( root ).mkpath( d );
    auto put = [&root]( const char *path, const QByteArray &what )
    {
        QFile f( root + "/" + path );
        if ( f.open( QIODevice::WriteOnly ) )
            f.write( what );
    };
    put( "list.txt", "# a list\n"
                     "=1000|aa|objects|m-1|Models|kept.zip\n5|Bust.glb\n"
                     "=2000|bb|objects|m-2|Models|new.zip\n7|DeepSquid.glb\n6|Lion.glb\n"
                     "=3000|cc|images|i-1|Images|photos.zip\n4|a.jpg\n0|.depth/a.png\n"
                     "-4|objects|Models/Squid.glb\n-4|objects|Models/Gong.glb\n-4|objects|Models/Fish.glb\n" );
    const ContentList list = readContentList( root + "/list.txt" );
    check( list.archives.size() == 3 && list.old.size() == 3 && list.archives[1].files.size() == 2
               && list.archives[1].tag == "m-2" && list.archives[1].bytes == 2000,
           "the list of extra content reads: archives, their files, the old ones" );
    if ( list.archives.size() != 3 )
        return;
    put( "Models/Bust.glb", "12345" );
    put( "Models/Lion.glb", "too long" );
    put( "Models/Squid.glb", "1234" );
    put( "Models/Gong.glb", "1234" );
    put( "Models/Fish.glb", "somebody's own" );
    put( "Images/a.jpg", "1234" );
    check( missingFiles( list.archives[0], root ) == 0 && missingFiles( list.archives[1], root ) == 2,
           "an archive that is here is not fetched, one with a file missing or of another length is" );
    check( missingFiles( list.archives[2], root ) == 1, "a map only has to be there, but it has to" );
    put( "Images/.depth/a.png", "any" );
    check( missingFiles( list.archives[2], root ) == 0, "of whatever length" );
    check( oldFiles( list, "objects", root ).isEmpty(), "nothing old goes before what replaces it is there" );
    put( "Models/Lion.glb", "123456" );
    put( "Models/DeepSquid.glb", "1234567" );
    put( "Presets/Show.xml", "model=\"..\\Models\\DeepSquid.glb\"" );
    qint64 bytes = 0;
    check( oldFiles( list, "objects", root, &bytes ) == QStringList( { "Models/Squid.glb", "Models/Gong.glb" } )
               && bytes == 8,
           "then the old ones go, but not a file of another length" );
    put( "Presets/Mine.xml", "model=\"..\\Models\\gong.glb\"" );
    check( oldFiles( list, "objects", root ) == QStringList( { "Models/Squid.glb" } ),
           "and not one that a preset of the user's names" );
    check( oldFiles( list, "ships", root ).isEmpty() && readContentList( root + "/none.txt" ).archives.isEmpty(),
           "without a list or a group there is nothing to do" );
}

/**  The photo's depth (PhotoDepth.h, plan T1): a photo with a map, one without, one the table marks flat; the map in
 * the alpha channel, mirrored and stretched like the colour, the colour untouched; the table's columns; the
 * switches KALEIDO_DEPTH_DIR and KALEIDO_NO_DEPTH.
 **/
void depthChecks()
{
    printf( "\nthe photo's depth (PhotoDepth.h)\n" );
    QTemporaryDir tmp;
    if ( !tmp.isValid() )
    {
        check( false, "a temporary folder for the depth checks" );
        return;
    }
    const QString root = tmp.path(), ddir = root + "/.depth", env_dir = root + "/flat";
    QDir().mkpath( ddir );
    QDir().mkpath( env_dir );
    // Photos 64 x 32 (PNG: exact colours), red falling from the top row to the bottom one; maps 32 x 16 with the
    // same fall in grey (255 = near at the top): wherever the colour lands after prepareImage(), the depth must too.
    auto ramp = []( int w, int h, bool grey )
    {
        QImage im( w, h, QImage::Format_RGB32 );
        for ( int y = 0; y < h; ++y )
            for ( int x = 0; x < w; ++x )
            {
                const int v = 255 - ( 255 * y ) / ( h - 1 );
                im.setPixel( x, y, grey ? qRgb( v, v, v ) : qRgb( v, 40, 200 ) );
            }
        return im;
    };
    for ( const char *name : { "withmap", "nomap", "flatone" } )
        ramp( 64, 32, false ).save( root + "/" + name + ".png" );
    ramp( 32, 16, true ).save( ddir + "/withmap.png" );
    ramp( 32, 16, true ).save( ddir + "/flatone.png" );
    {
        QFile f( ddir + "/photo_info.tsv" );
        if ( !f.open( QIODevice::WriteOnly ) )
        {
            check( false, "the depth checks' photo_info.tsv can be written" );
            return;
        }
        f.write( "file\trelief\tslope\tflat\tfx\tfy\tthr\tconf\tmodel\n"
                 "withmap.png\t0.2\t0.3\t0\t0.25\t0.2\t0.6\t0.8\tdav2s\n"
                 "flatone.png\t0.01\t0.0\t1\t-\t-\t-\t-\tdav2s\n" );
    }
    qunsetenv( "KALEIDO_NO_DEPTH" );
    qunsetenv( "KALEIDO_DEPTH_DIR" );

    const QImage     plain = prepareImage( QImage( root + "/withmap.png" ) );
    QImage           with = plain;
    PhotoDepth::Info d = PhotoDepth::applyToAlpha( with, root + "/withmap.png" );
    check( d.map && with.size() == QSize( 1024, 1024 ), "a photo with a map: the map goes into the alpha channel" );
    bool rgb_same = true, alpha_follows = true;
    int  worst = 0;
    for ( int y = 0; y < 1024; y += 7 )
        for ( int x = 0; x < 1024; x += 13 )
        {
            const QRgb a = plain.pixel( x, y ), b = with.pixel( x, y );
            rgb_same = rgb_same && ( a & 0xffffffu ) == ( b & 0xffffffu );
            // prepareImage() swapped red and blue: the photo's red ramp is the blue byte now
            worst = std::max( worst, std::abs( qAlpha( b ) - qBlue( b ) ) );
        }
    alpha_follows = worst <= 12; // two ramps of different size (32 and 16 rows), each smoothed by its own stretch
    check( rgb_same, "and the colour bytes stay exactly what prepareImage() made" );
    check( alpha_follows, "and the depth is mirrored and stretched like the colour (alpha follows the red ramp)",
           "worst difference " + std::to_string( worst ) + " of 255" );
    check( qAlpha( with.pixel( 512, 1023 ) ) > 240 && qAlpha( with.pixel( 512, 0 ) ) < 15,
           "and the near top of the picture is the last row of the mirrored upload (texture v = 1)" );
    check( std::fabs( d.focusU - 0.25f ) < 1e-6f && std::fabs( d.focusV - 0.8f ) < 1e-6f,
           "the table's subject centre (x 0.25, y 0.2 down) becomes texture coordinates (0.25, 0.8)" );
    check( std::fabs( d.thr - 0.6f ) < 1e-6f && std::fabs( d.conf - 0.8f ) < 1e-6f,
           "and its threshold and confidence pass through" );

    QImage no = prepareImage( QImage( root + "/nomap.png" ) );
    d = PhotoDepth::applyToAlpha( no, root + "/nomap.png" );
    bool opaque = true;
    for ( int y = 0; y < 1024; y += 31 )
        for ( int x = 0; x < 1024; x += 31 )
            opaque = opaque && qAlpha( no.pixel( x, y ) ) == 255;
    check( !d.map && opaque && d.focusU == 0.5f && d.focusV == 0.5f && d.conf == 0.f,
           "a photo without a map: alpha stays 255, no depth, the subject in the centre with no confidence" );

    QImage fl = prepareImage( QImage( root + "/flatone.png" ) );
    d = PhotoDepth::applyToAlpha( fl, root + "/flatone.png" );
    check( !d.map && qAlpha( fl.pixel( 512, 1023 ) ) == 255, "a photo the table marks flat gets no depth" );

    // KALEIDO_DEPTH_DIR: the same files flat, before the photo's folder
    {
        QImage c( 8, 8, QImage::Format_RGB32 );
        c.fill( qRgb( 77, 77, 77 ) );
        c.save( env_dir + "/withmap.png" );
    }
    qputenv( "KALEIDO_DEPTH_DIR", env_dir.toUtf8() );
    QImage e = prepareImage( QImage( root + "/withmap.png" ) );
    d = PhotoDepth::applyToAlpha( e, root + "/withmap.png" );
    check( d.map && qAlpha( e.pixel( 300, 700 ) ) == 77 && d.conf == 0.f,
           "KALEIDO_DEPTH_DIR comes first (its map, and its table: none there, so no subject)" );
    qunsetenv( "KALEIDO_DEPTH_DIR" );

    qputenv( "KALEIDO_NO_DEPTH", "1" );
    QImage off = prepareImage( QImage( root + "/withmap.png" ) );
    d = PhotoDepth::applyToAlpha( off, root + "/withmap.png" );
    check( !d.map && off == plain, "KALEIDO_NO_DEPTH=1: the photo is what it was before the depth" );
    qunsetenv( "KALEIDO_NO_DEPTH" );

    // The editor's loader keeps RGBA8888 and the photo's own size.
    QImage ed = QImage( root + "/withmap.png" ).convertToFormat( QImage::Format_RGBA8888 ).mirrored( false, true );
    d = PhotoDepth::applyToAlpha( ed, root + "/withmap.png" );
    check( d.map && ed.size() == QSize( 64, 32 ) && ed.constBits()[3] < 15
               && ed.constScanLine( 31 )[4 * 10 + 3] > 240,
           "the editor's RGBA8888 image gets the same depth at its own size" );

    const QHash<QString, PhotoDepth::Row> t = PhotoDepth::parseTable(
        "model\tconf\tfile\tfx\tthr\tfy\tflat\tmask\n-\t0.5\tA.JPG\t0.1\t0.7\t0.9\tyes\t0.75\n\tx\tb.jpg\t\t\t\t0\n" );
    check( t.size() == 2 && t.value( "a.jpg" ).flat && t.value( "a.jpg" ).hasFocus && t.value( "a.jpg" ).fy == 0.9f
               && t.value( "a.jpg" ).mask == 0.75f && !t.value( "b.jpg" ).flat && !t.value( "b.jpg" ).hasFocus
               && !t.value( "b.jpg" ).hasSubject && t.value( "b.jpg" ).mask == 0.f,
           "photo_info.tsv: columns by their names (mask last, or missing), file names without case, '-'/empty/text "
           "are no numbers" );
    check( PhotoDepth::isDepthFolder( ".depth" ) && QFileInfo( ddir ).baseName().isEmpty(),
           "the photo walk skips .depth by name (before, only because its baseName is empty)" );

    // KALEIDO_DEPTH_BENCH=<photo folder>|<maps folder>: the loader's time per photo, without and with its map (plan
    // T1: load time before and after) -- the first 40 photos of the folder that have a map, each loaded three times.
    if ( const char *bench = getenv( "KALEIDO_DEPTH_BENCH" ) )
    {
        const QStringList parts = QString::fromLocal8Bit( bench ).split( QLatin1Char( '|' ) );
        if ( parts.size() == 2 )
        {
            qputenv( "KALEIDO_DEPTH_DIR", parts[1].toLocal8Bit() );
            QStringList photos;
            for ( const QFileInfo &fi : QDir( parts[0] ).entryInfoList( { "*.jpg" }, QDir::Files, QDir::Name ) )
            {
                PhotoDepth::Row r;
                const bool      flat = PhotoDepth::row( parts[1], fi.fileName(), r ) && r.flat;
                if ( photos.size() < 40 && !flat && !PhotoDepth::mapPath( fi.absoluteFilePath() ).isEmpty() )
                    photos << fi.absoluteFilePath();
            }
            double        plain_ms = 0.0, depth_ms = 0.0;
            int           with_map = 0;
            QElapsedTimer clock;
            for ( int rep = 0; rep < 3; ++rep )
                for ( const QString &p : photos )
                {
                    clock.start();
                    QImage a = prepareImage( QImage( p ) );
                    plain_ms += clock.nsecsElapsed() * 1e-6;
                    clock.start();
                    QImage           b = prepareImage( QImage( p ) );
                    PhotoDepth::Info i = PhotoDepth::applyToAlpha( b, p );
                    depth_ms += clock.nsecsElapsed() * 1e-6;
                    with_map += i.map ? 1 : 0;
                }
            const int n = 3 * static_cast<int>( photos.size() );
            printf( "  depth bench: %d loads of %d photos, %d with a map: %.1f ms without, %.1f ms with the map "
                    "(per photo)\n",
                    n, static_cast<int>( photos.size() ), with_map, n ? plain_ms / n : 0.0,
                    n ? depth_ms / n : 0.0 );
            qunsetenv( "KALEIDO_DEPTH_DIR" );
        }
    }
}

} // namespace

int runCueSelfTest()
{
    if ( const char *capture = getenv( "KALEIDO_CUE_DECODE" ) )
        return decodeCapture( capture );

    printf( "score cues (CueReceiver.h)\n" );

    // ---------------------------------------------------------------- the five messages
    ScoreCue                c;
    const std::vector<char> bar = intMessage( "/phos/bar", 258 );
    check( bar.size() == 20, "a hand-built /phos/bar is 20 bytes (12 address + 4 tags + 4 argument)",
           std::to_string( bar.size() ) );
    check( decodes( bar, c ) && c.kind == ScoreCue::KindE::BAR && c.index == 258,
           "/phos/bar i decodes, most significant byte first" );

    check( decodes( intMessage( "/phos/beat", 7 ), c ) && c.kind == ScoreCue::KindE::BEAT && c.index == 7,
           "/phos/beat i decodes" );

    const std::vector<char> sec = sectionMessage( "Drop", 0.75f );
    check( sec.size() == 32, "a hand-built /phos/section is 32 bytes (16 + 4 + 8 + 4)",
           std::to_string( sec.size() ) );
    check( decodes( sec, c ) && c.kind == ScoreCue::KindE::SECTION
               && c.section == static_cast<int>( CueSectionE::DROP ) && c.energy == 0.75f,
           "/phos/section s f decodes, type by name and energy as a float32" );

    check( decodes( keyMessage( "F# Phrygian" ), c ) && c.kind == ScoreCue::KindE::KEY && c.keyPc == 6,
           "/phos/key s decodes and F# is pitch class 6" );
    check( decodes( keyMessage( "Bb Aeolian" ), c ) && c.keyPc == 10, "and Bb is pitch class 10" );
    check( decodes( keyMessage( "C Dorian" ), c ) && c.keyPc == 0, "and C is pitch class 0" );

    const std::vector<char> drop = dropMessage();
    check( drop.size() == 16 && decodes( drop, c ) && c.kind == ScoreCue::KindE::DROP,
           "/phos/drop carries the empty type tag string and decodes",
           std::to_string( drop.size() ) + " bytes" );

    // A section name this build does not know is still a section: the cue arrives, the type is -1,
    // and the scheduler gets its change. A new category in the generator must not silence the bridge.
    check( decodes( sectionMessage( "Interlude", 0.5f ), c ) && c.kind == ScoreCue::KindE::SECTION
               && c.section == -1,
           "an unknown section name still decodes, with type -1" );

    // ---------------------------------------------------------------- what must be refused
    {
        std::vector<char> b = intMessage( "/phos/bar", 1 );
        b.pop_back();
        check( !decodes( b, c ), "a length that is not a multiple of four is refused" );
    }
    {
        std::vector<char> b = intMessage( "/phos/bar", 1 );
        b[10] = 'x'; // the address's padding, which must be nulls
        check( !decodes( b, c ), "padding that is not nulls is refused" );
    }
    {
        std::vector<char> b;
        putString( b, "/phos/bar" );
        putString( b, ",f" );
        putFloat( b, 1.0f );
        check( !decodes( b, c ), "the right address with the wrong type tag is refused" );
    }
    {
        std::vector<char> b;
        putString( b, "/phos/bar" );
        putString( b, ",i" );
        check( !decodes( b, c ), "a message whose argument is missing is refused" );
    }
    {
        std::vector<char> b = intMessage( "/phos/bar", 1 );
        putInt( b, 99 );
        check( !decodes( b, c ), "a message with an argument too many is refused" );
    }
    check( !decodes( intMessage( "/other/thing", 1 ), c ), "an address that is not ours is not ours" );
    check( !decodeScoreCue( nullptr, 0, c ) && !decodeScoreCue( "", 0, c ),
           "an empty datagram is refused" );

    // ---------------------------------------------------------------- the tick is untouched when off
    //
    // The one property the whole feature rests on. memcpy rather than a copy constructor, so the
    // padding bytes are compared as well and "identical" means identical.
    {
        ScoreCues::instance().reset();
        SceneScheduler::Tick t = sampleTick();
        SceneScheduler::Tick before;
        memcpy( &before, &t, sizeof( before ) );
        ScoreCueBridge         bridge;
        const ScoreCues::Frame quiet = ScoreCues::instance().drain( 0.016f );
        check( !quiet.live, "with no sender the cues are not live" );
        applyScoreCues( quiet, bridge, t );
        check( memcmp( &before, &t, sizeof( before ) ) == 0,
               "and a scheduler tick comes out of applyScoreCues byte for byte as it went in" );
    }

    // ---------------------------------------------------------------- the accumulator
    {
        ScoreCues &cues = ScoreCues::instance();
        cues.reset();
        ScoreCue s;
        decodes( sectionMessage( "Break", 0.3f ), s );
        cues.apply( s );
        ScoreCues::Frame f = cues.drain( 0.016f );
        check( f.live && f.section && f.sectionType == static_cast<int>( CueSectionE::BREAK )
                   && f.energy > 0.29f && f.energy < 0.31f,
               "a section cue arrives once, with its energy" );
        f = cues.drain( 0.016f );
        check( f.live && !f.section, "and is not repeated on the next frame" );

        // The generator stops. After the timeout the audio analysis has to take over again -- a
        // scheduler left waiting for a boundary that will never come is worse than no cues at all.
        f = cues.drain( ScoreCues::LiveSecs );
        check( !f.live, "after the silence timeout the cues stop steering the scheduler" );
    }

    // ---------------------------------------------------------------- the counters
    {
        ScoreCues::instance().reset();
        ScoreCueBridge       bridge;
        SceneScheduler::Tick t = sampleTick(); // sectionCount 17, dropCount 4, from the audio
        applyScoreCues( ScoreCues::instance().drain( 0.016f ), bridge, t );
        check( t.sectionCount == 17 && t.dropCount == 4, "the audio's counters pass through untouched" );

        ScoreCue s;
        decodes( sectionMessage( "Drop", 1.0f ), s );
        ScoreCues::instance().apply( s );
        decodes( dropMessage(), s );
        ScoreCues::instance().apply( s );
        SceneScheduler::Tick u = sampleTick();
        applyScoreCues( ScoreCues::instance().drain( 0.016f ), bridge, u );
        check( u.sectionCount == 18 && u.dropCount == 5,
               "the first cue continues the audio's numbering, so the rising edge is still one",
               "section " + std::to_string( u.sectionCount ) + ", drop " + std::to_string( u.dropCount ) );
        check( !u.sectionKnown && u.sectionId == -1,
               "a cue-driven section is never 'known': the LRU id it would need does not exist" );

        SceneScheduler::Tick v = sampleTick();
        applyScoreCues( ScoreCues::instance().drain( 0.016f ), bridge, v );
        check( v.sectionCount == 18 && v.dropCount == 5, "and a frame with no cue does not move them" );

        // Back to the audio, and back again: the numbers must never go backwards, because the
        // scheduler reads a DIFFERENCE and a step of anything but one is a cue thrown away.
        SceneScheduler::Tick w = sampleTick();
        applyScoreCues( ScoreCues::instance().drain( ScoreCues::LiveSecs ), bridge, w );
        check( w.sectionCount == 17, "when the sender goes quiet the audio's own counter is back" );
        decodes( sectionMessage( "Groove", 0.5f ), s );
        ScoreCues::instance().apply( s );
        SceneScheduler::Tick x = sampleTick();
        applyScoreCues( ScoreCues::instance().drain( 0.016f ), bridge, x );
        check( x.sectionCount == 18, "and a sender that comes back still moves it by exactly one",
               std::to_string( x.sectionCount ) );
    }

    // ---------------------------------------------------------------- calmer sections (22.10.2026)
    {
        ScoreCues::instance().reset();
        ScoreCueBridge bridge;
        auto           section = [&]( const char *type, float energy, bool drop )
        {
            ScoreCue s;
            decodes( sectionMessage( type, energy ), s );
            ScoreCues::instance().apply( s );
            if ( drop )
            {
                decodes( dropMessage(), s );
                ScoreCues::instance().apply( s );
            }
            SceneScheduler::Tick t = sampleTick();
            applyScoreCues( ScoreCues::instance().drain( 0.016f ), bridge, t );
            return t.sectionFalls;
        };
        check( !section( "Groove", 0.6f, false ), "the first section has nothing to be calmer than" );
        check( !section( "Drop", 0.9f, true ), "a drop never falls" );
        check( section( "Break", 0.8f, false ), "a break falls by its type, whatever its energy" );
        check( !section( "Build", 0.7f, false ), "a build with a little less energy does not" );
        check( section( "Groove", 0.5f, false ), "a groove with 0.2 less energy does" );
    }

    // ---------------------------------------------------------------- the family's dialects (02.10.2026)
    {
        ScoreCue d;
        check( decodes( dialectMessage( "/tot/bar", ",i", "", 12, 0.f ), d ) && d.kind == ScoreCue::KindE::BAR
                   && d.index == 12,
               "Totality's bar line is a bar line" );
        check( decodes( dialectMessage( "/tot/beat", ",if", "", 49, 130.f ), d ) && d.kind == ScoreCue::KindE::BEAT
                   && d.index == 49,
               "and its beat a beat" );
        check( decodes( dialectMessage( "/tot/block", ",s", "Block 3", 0, 0.f ), d )
                   && d.kind == ScoreCue::KindE::SECTION && d.section == static_cast<int>( CueSectionE::GROOVE )
                   && !d.drop,
               "its plateau ('Block 3') a groove" );
        check( decodes( dialectMessage( "/tot/block", ",s", "Return", 0, 0.f ), d )
                   && d.section == static_cast<int>( CueSectionE::DROP ) && d.drop,
               "and its Return a drop" );
        check( decodes( dialectMessage( "/tot/key", ",s", "8A", 0, 0.f ), d ) && d.kind == ScoreCue::KindE::KEY
                   && d.keyPc == 9,
               "a Camelot label: 8A is A" );
        check( decodes( dialectMessage( "/parh/key", ",s", "8B", 0, 0.f ), d ) && d.keyPc == 0
                   && decodes( dialectMessage( "/parh/key", ",s", "1A", 0, 0.f ), d ) && d.keyPc == 8,
               "8B is C, 1A is G#" );
        check( decodes( dialectMessage( "/parh/block", ",s", "Breakdown", 0, 0.f ), d )
                   && d.section == static_cast<int>( CueSectionE::BREAK ),
               "Parhelion's breakdown a break" );
        check( decodes( dialectMessage( "/parh/op", ",s", "add lead", 0, 0.f ), d )
                   && d.kind == ScoreCue::KindE::UNKNOWN,
               "and an operation traffic, nothing more" );
        check( decodes( dialectMessage( "/eph/beat", ",if", "", 36, 124.f ), d ) && d.kind == ScoreCue::KindE::BAR
                   && d.index == 9 && decodes( dialectMessage( "/eph/beat", ",if", "", 37, 124.f ), d )
                   && d.kind == ScoreCue::KindE::BEAT,
               "Ephemeris' every fourth beat is a bar line" );
        check( decodes( dialectMessage( "/eph/phase", ",si", "PEAK", 5, 0.f ), d )
                   && d.section == static_cast<int>( CueSectionE::DROP ) && d.drop,
               "its PEAK a drop" );
        check( decodes( dialectMessage( "/eph/key", ",s", "F#", 0, 0.f ), d ) && d.keyPc == 6, "its key a root" );
        check( decodes( dialectMessage( "/noct/scene", ",sf", "Somnus Field", 0, 0.3f ), d )
                   && d.kind == ScoreCue::KindE::SECTION && d.energy > 0.29f && d.energy < 0.31f,
               "Noctuary's scene a section at its energy" );
        check( !decodes( dialectMessage( "/tot/block", ",i", "", 3, 0.f ), d )
                   && !decodes( dialectMessage( "/eph/bar", ",i", "", 3, 0.f ), d ),
               "and a dialect's message of the wrong shape is refused" );
        ScoreCues::instance().reset();
        decodes( dialectMessage( "/tot/block", ",s", "Return", 0, 0.f ), d );
        ScoreCues::instance().apply( d );
        const ScoreCues::Frame fr = ScoreCues::instance().drain( 0.016f );
        check( fr.live && fr.section && fr.drop, "a Return reaches the scheduler as a section and a drop at once" );
        ScoreCues::instance().reset();
    }

    // ---------------------------------------------------------------- a cue file (-k, 02.10.2026)
    {
        double   at = 0.0;
        ScoreCue line;
        check( parseScoreCueLine( "12.5\t/phos/bar\t7", at, line ) == 1 && at == 12.5
                   && line.kind == ScoreCue::KindE::BAR && line.index == 7,
               "a cue file's bar line reads as the bar it names" );
        check( parseScoreCueLine( "0\t/phos/section\tDrop\t0.9\r", at, line ) == 1
                   && line.kind == ScoreCue::KindE::SECTION && line.section == static_cast<int>( CueSectionE::DROP )
                   && line.energy > 0.89f && line.energy < 0.91f,
               "and a section with its energy, a carriage return or not" );
        check( parseScoreCueLine( "3\t/phos/key\tF# Phrygian", at, line ) == 1 && line.keyPc == 6,
               "and a key with a space in it" );
        check( parseScoreCueLine( "4\t/phos/drop", at, line ) == 1 && line.kind == ScoreCue::KindE::DROP,
               "and a drop without arguments" );
        check( parseScoreCueLine( "# seconds address arguments", at, line ) == 0
                   && parseScoreCueLine( "", at, line ) == 0,
               "comments and blank lines are neither cues nor errors" );
        check( parseScoreCueLine( "1\t/phos/bar", at, line ) < 0
                   && parseScoreCueLine( "1\t/phos/drop\tnow", at, line ) < 0
                   && parseScoreCueLine( "x\t/phos/bar\t1", at, line ) < 0
                   && parseScoreCueLine( "1\t/other\t1", at, line ) < 0,
               "a line whose time, address or arguments do not fit is refused" );

        // The clock: nothing before the WAV plays, each cue once when it is reached.
        const QString path = QDir::temp().filePath( "kaleido_cuetest.tsv" );
        {
            QFile f( path );
            if ( f.open( QIODevice::WriteOnly | QIODevice::Truncate ) )
                f.write(
                    "# a test\n2.0\t/phos/drop\n0.0\t/phos/section\tIntro\t0.2\n0.0\t/phos/bar\t0\n1.0\t/phos/bar\t1\n" );
        }
        ScoreCues::instance().reset();
        ScoreCueFile &file = ScoreCueFile::instance();
        check( file.load( path ) == 4 && file.active(), "a cue file loads its four cues" );
        check( file.feed() == 0, "nothing goes in before the WAV plays" );
        file.setClock( 0.5 );
        check( file.feed() == 2, "at 0.5 s the two cues at zero go in" );
        ScoreCues::Frame f = ScoreCues::instance().drain( 0.016f );
        check( f.live && f.section && f.downbeat && f.bar == 0 && !f.drop,
               "and the scheduler sees them as it would from the socket" );
        check( file.feed() == 0, "a cue goes in once" );
        file.setClock( 2.0 );
        check( file.feed() == 2, "at 2 s the bar and the drop follow" );
        f = ScoreCues::instance().drain( 0.016f );
        check( f.drop && f.bar == 1, "the drop lands" );
        file.reset();
        ScoreCues::instance().reset();
        QFile::remove( path );
    }

    // ---------------------------------------------------------------- a real socket
    {
        ScoreCues::instance().reset();
        const int   port = 9333;
        CueReceiver receiver( nullptr, "127.0.0.1", port );
        check( receiver.listening(), "the receiver binds its port" );
        if ( receiver.listening() )
        {
            QUdpSocket                     out;
            const QHostAddress             to( QString( "127.0.0.1" ) );
            std::vector<std::vector<char>> messages;
            messages.push_back( intMessage( "/phos/bar", 40 ) );
            messages.push_back( sectionMessage( "Drop", 0.9f ) );
            messages.push_back( dropMessage() );
            messages.push_back( keyMessage( "A Aeolian" ) );
            messages.push_back( intMessage( "/phos/beat", 160 ) );
            for ( const std::vector<char> &m : messages )
                out.writeDatagram( m.data(), static_cast<qint64>( m.size() ), to, static_cast<quint16>( port ) );
            const char junk[] = "not osc at all!!"; // 16 bytes: a legal length, an illegal message
            out.writeDatagram( junk, 16, to, static_cast<quint16>( port ) );

            // Loopback is fast but not instant; give the event loop up to a second to deliver.
            QElapsedTimer clock;
            clock.start();
            while ( ScoreCues::instance().accepted() + ScoreCues::instance().rejected() < 6
                    && clock.elapsed() < 1000 )
                QCoreApplication::processEvents( QEventLoop::AllEvents, 10 );

            check( ScoreCues::instance().accepted() == 5, "all five messages arrived over the loopback",
                   std::to_string( ScoreCues::instance().accepted() ) + " accepted" );
            check( ScoreCues::instance().rejected() == 1,
                   "and the datagram that was not ours was counted, not acted on",
                   std::to_string( ScoreCues::instance().rejected() ) + " rejected" );
            const ScoreCues::Frame f = ScoreCues::instance().drain( 0.016f );
            check( f.live && f.downbeat && f.section && f.drop && f.bar == 40
                       && f.sectionType == static_cast<int>( CueSectionE::DROP ) && f.keyPc == 9,
                   "and one frame carries the bar line, the section, the drop and the key" );

            // What sounds comes the same way (ScoreNotes.h).
            for ( const std::vector<char> &m : { soundMessage( "/noct/note", 17, 45.f, 0.6f, "drone" ),
                                                 soundMessage( "/noct/layer", 3, 0.5f, 0.2f, "Air" ) } )
                out.writeDatagram( m.data(), static_cast<qint64>( m.size() ), to, static_cast<quint16>( port ) );
            clock.restart();
            while ( ScoreCues::instance().accepted() < 7 && clock.elapsed() < 1000 )
                QCoreApplication::processEvents( QEventLoop::AllEvents, 10 );
            ScoreCues::instance().drain( 0.2f );
            const ScoreNotes       &sound = ScoreCues::instance().notes();
            const ScoreNotes::Note *drone = noteOf( sound, 17 );
            check( drone != nullptr && drone->sender == 4 && drone->pitch == 45.f && drone->level > 0.5f
                       && sound.layerAt( 3 ).level > 0.2f,
                   "a note and a layer over the same socket sound" );
        }
    }

    noteWireChecks();
    noteCueChecks();
    noteStateChecks();
    noteHarmonyChecks();
    soundLayerChecks();
    noteGuessChecks();
    longRunChecks();
    voyageChecks();
    longRouteChecks();
    storyChecks();
    labJourneyChecks();
    harmonyChecks();
    inputChecks();
    drumChecks();
    outputChecks();
    settingsChecks();
    rhythmChecks();
    melodyChecks();
    clockChecks();
    qrChecks();
    exportChecks();
    phraseChecks(); // after exportChecks(): it needs the virtual engine clock
    runUpChecks();
    stayChecks();
    delayChecks();
    guardChecks();
    musicLightChecks();
    musicPatchChecks();
    modulationChecks();
    depthChecks();
    contentChecks();
    evenTriangleChecks();
    chainTableChecks();
    analysisChecks( check );

    printf( "\n%d passed, %d failed\n", g_passed, g_failed );
    return g_failed == 0 ? 0 : 1;
}
