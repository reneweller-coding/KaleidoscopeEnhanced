//---------------------------------------------------------------------------
//                              SongMemory
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of SongMemory (see the header).
 *
 *  @author René Weller
 */

#include "SongMemory.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>

namespace fs = std::filesystem;

std::string SongMemory::M_Folder;

static const char Magic[4] = { 'K', 'S', 'M', '1' }; ///< A sketch's first bytes; another layout gets another number.
static const char    *Ending = ".sketch";                ///< The files' ending: nothing else in the folder is touched.
static const float    QuantCode = 127.f / 0.7f;          ///< The codes' unit (no weighted component is above 0.65).
static const uint32_t MostSteps = 1u << 16;              ///< A longer sketch is a broken file.

void SongMemory::setFolder( const std::string &path )
{
    M_Folder = path;
}

const std::string &SongMemory::folder()
{
    static const std::string Folder = []
    {
        const char       *env = getenv( "KALEIDO_SONG_MEMORY" );
        const std::string f = env ? ( strcmp( env, "0" ) == 0 ? "" : env ) : M_Folder;
        std::error_code   ec;
        if ( !f.empty() )
            fs::create_directories( fs::u8path( f ), ec );
        if ( ec )
            fprintf( stderr, "SONGS: no folder for the sketches (%s)\n", ec.message().c_str() );
        return ec ? std::string() : f;
    }();
    return Folder;
}

SongMemory::~SongMemory()
{
    if ( m_loading.valid() )
        m_pieces = m_loading.get();
    learn();
}

void SongMemory::encode( const int8_t *raw, float *slow, int &seen, int8_t *out )
{
    float shape[Shape], moved[Shape], pitch[12];
    float len_s = 0.f, len_m = 0.f, len_p = 0.f, mean = 0.f;
    seen = std::min( seen + 1, static_cast<int>( 20.f / Step ) );
    for ( int i = 0; i < Shape; ++i )
    {
        shape[i] = 0.5f * raw[i];
        slow[i] += ( shape[i] - slow[i] ) / static_cast<float>( seen );
        moved[i] = shape[i] - slow[i];
        len_s += shape[i] * shape[i];
        len_m += moved[i] * moved[i];
    }
    for ( int i = 0; i < 12; ++i )
        mean += raw[Shape + i] / 12.f;
    for ( int i = 0; i < 12; ++i )
    {
        pitch[i] = raw[Shape + i] - mean;
        len_p += pitch[i] * pitch[i];
    }
    // (6 dB: where hardly anything moved, the little that did says nothing)
    const float ws = std::sqrt( 0.25f ) / ( 1e-3f + std::sqrt( len_s ) );
    const float wm = std::sqrt( 0.35f ) / ( 6.f + std::sqrt( len_m ) );
    const float wp = std::sqrt( 0.40f ) / ( 0.1f + std::sqrt( len_p ) );
    for ( int i = 0; i < Shape; ++i )
    {
        out[i] = static_cast<int8_t>( std::lround( shape[i] * ws * QuantCode ) );
        out[Shape + i] = static_cast<int8_t>( std::lround( moved[i] * wm * QuantCode ) );
    }
    for ( int i = 0; i < 12; ++i )
        out[2 * Shape + i] = static_cast<int8_t>( std::lround( pitch[i] * wp * QuantCode ) );
}

// ------------------------------------------------------------------------------------------------------- the files

std::vector<SongMemory::PieceS> SongMemory::load( std::string path )
{
    std::vector<std::pair<fs::file_time_type, fs::path>> files;
    std::error_code                                      ec;
    for ( const fs::directory_entry &e : fs::directory_iterator( fs::u8path( path ), ec ) )
        if ( e.path().extension() == Ending )
            files.emplace_back( e.last_write_time( ec ), e.path() );
    std::sort( files.begin(), files.end(), []( const auto &a, const auto &b )
    { return a.first > b.first; } );
    // the ones not heard for longest
    for ( size_t i = MostPieces; i < files.size(); ++i )
        fs::remove( files[i].second, ec );
    files.resize( std::min( files.size(), MostPieces ) );

    std::vector<PieceS> pieces;
    pieces.reserve( files.size() );
    for ( const auto &f : files )
    {
        std::ifstream in( f.second, std::ios::binary );
        char          magic[4] = {};
        uint32_t      steps = 0, turns = 0, plays = 0;
        in.read( magic, 4 );
        in.read( reinterpret_cast<char *>( &steps ), 4 );
        in.read( reinterpret_cast<char *>( &turns ), 4 );
        in.read( reinterpret_cast<char *>( &plays ), 4 );
        if ( !in || memcmp( magic, Magic, 4 ) != 0 || steps == 0 || steps > MostSteps || turns > steps )
            continue;
        PieceS p;
        p.file = f.second.u8string();
        p.plays = plays;
        p.raw.resize( static_cast<size_t>( steps ) * Raw );
        in.read( reinterpret_cast<char *>( p.raw.data() ), static_cast<std::streamsize>( p.raw.size() ) );
        for ( uint32_t k = 0; k < turns; ++k )
        {
            TurnS t;
            in.read( reinterpret_cast<char *>( &t.at ), 4 );
            in.read( reinterpret_cast<char *>( &t.rise ), 4 );
            in.read( reinterpret_cast<char *>( &t.drop ), 1 );
            p.turns.push_back( t );
        }
        if ( !in )
            continue;
        float slow[Shape] = {};
        int   seen = 0;
        p.code.resize( static_cast<size_t>( steps ) * Code );
        for ( uint32_t s = 0; s < steps; ++s )
            encode( &p.raw[s * Raw], slow, seen, &p.code[s * Code] );
        p.run.assign( steps, 0.f );
        pieces.push_back( std::move( p ) );
    }
    return pieces;
}

void SongMemory::save( PieceS &p )
{
    if ( folder().empty() )
        return;
    if ( p.file.empty() )
    {
        // a name that says nothing about the piece
        const long long now = std::chrono::system_clock::now().time_since_epoch().count();
        char            name[40];
        snprintf( name, sizeof( name ), "%016llx%s", static_cast<unsigned long long>( now ), Ending );
        p.file = ( fs::u8path( folder() ) / name ).u8string();
    }
    const fs::path to = fs::u8path( p.file ), draft = fs::u8path( p.file + ".new" );
    {
        std::ofstream  out( draft, std::ios::binary | std::ios::trunc );
        const uint32_t head[3] = { static_cast<uint32_t>( p.steps() ), static_cast<uint32_t>( p.turns.size() ),
                                   p.plays };
        out.write( Magic, 4 );
        out.write( reinterpret_cast<const char *>( head ), sizeof( head ) );
        out.write( reinterpret_cast<const char *>( p.raw.data() ), static_cast<std::streamsize>( p.raw.size() ) );
        for ( const TurnS &t : p.turns )
        {
            out.write( reinterpret_cast<const char *>( &t.at ), 4 );
            out.write( reinterpret_cast<const char *>( &t.rise ), 4 );
            out.write( reinterpret_cast<const char *>( &t.drop ), 1 );
        }
        if ( !out )
        {
            fprintf( stderr, "SONGS: a sketch could not be written\n" );
            return;
        }
    }
    std::error_code ec;
    fs::rename( draft, to, ec ); // (whole or not at all)
}

// ------------------------------------------------------------------------------------------------------ the learning

void SongMemory::findTurns( PieceS &p, const std::vector<float> &drops )
{
    p.turns.clear();
    const int n = p.steps();
    const int side = static_cast<int>( 16.f / Step );
    // what a step is like: the colour with the loudness in it, the loudness, the pitch classes
    static const int   Dims = Shape + 1 + 12;
    std::vector<float> x( static_cast<size_t>( n ) * Dims );
    for ( int s = 0; s < n; ++s )
    {
        const int8_t *r = &p.raw[static_cast<size_t>( s ) * Raw];
        float        *v = &x[static_cast<size_t>( s ) * Dims];
        const float   level = 0.5f * r[Raw - 1];
        for ( int i = 0; i < Shape; ++i )
            v[i] = ( 0.5f * r[i] + level ) / 6.f;
        v[Shape] = level / 4.f;
        for ( int i = 0; i < 12; ++i )
            v[Shape + 1 + i] = 3.f * r[Shape + i] / 127.f;
    }
    // a band far below its loudest moment is silent, however far
    for ( int i = 0; i < Shape; ++i )
    {
        float top = -1e9f;
        for ( int s = 0; s < n; ++s )
            top = std::max( top, x[static_cast<size_t>( s ) * Dims + i] );
        for ( int s = 0; s < n; ++s )
            x[static_cast<size_t>( s ) * Dims + i] = std::max( x[static_cast<size_t>( s ) * Dims + i],
                                                               top - 45.f / 6.f );
    }
    std::vector<float> weight( side );
    for ( int i = 0; i < side; ++i )
        weight[i] = std::exp( -0.5f * ( i + 0.5f ) * ( i + 0.5f ) / ( 0.2025f * side * side ) );
    // mean and variance of the steps before (to = -1) or after (+1) a line
    const auto window = [&]( int line, int to, float mean[Dims], float var[Dims] )
    {
        std::fill( mean, mean + Dims, 0.f );
        std::fill( var, var + Dims, 0.f );
        float sum = 0.f;
        for ( int i = 0; i < side; ++i )
        {
            const int s = to > 0 ? line + i : line - 1 - i;
            if ( s < 0 || s >= n )
                break;
            sum += weight[i];
            for ( int d = 0; d < Dims; ++d )
            {
                const float v = x[static_cast<size_t>( s ) * Dims + d];
                mean[d] += weight[i] * v;
                var[d] += weight[i] * v * v;
            }
        }
        for ( int d = 0; d < Dims; ++d )
        {
            mean[d] /= sum;
            var[d] = std::max( var[d] / sum - mean[d] * mean[d], 0.f );
        }
    };
    std::vector<float> change( n, 0.f ), rise( n, 0.f );
    for ( int s = static_cast<int>( 6.f / Step ); s < n - static_cast<int>( 6.f / Step ); ++s )
    {
        float ma[Dims], va[Dims], mb[Dims], vb[Dims], sum = 0.f;
        window( s, -1, ma, va );
        window( s, 1, mb, vb );
        for ( int d = 0; d < Dims; ++d )
            sum += ( mb[d] - ma[d] ) * ( mb[d] - ma[d] ) / ( 0.25f + 0.5f * ( va[d] + vb[d] ) );
        change[s] = std::sqrt( sum / Dims );
        rise[s] = 4.f * ( mb[Shape] - ma[Shape] );
    }
    for ( const float at : drops )
    {
        const int s = std::clamp( static_cast<int>( at / Step ), 0, n - 1 );
        p.turns.push_back( { at, rise[s], 1 } );
    }
    std::vector<int> order( n );
    for ( int s = 0; s < n; ++s )
        order[s] = s;
    std::sort( order.begin(), order.end(), [&]( int a, int b )
    { return change[a] > change[b]; } );
    std::vector<float> sorted;
    for ( const float c : change )
        if ( c > 0.f )
            sorted.push_back( c );
    if ( !sorted.empty() )
    {
        std::nth_element( sorted.begin(), sorted.begin() + sorted.size() / 2, sorted.end() );
        const float  least = 1.25f * std::max( sorted[sorted.size() / 2], 0.25f );
        const size_t most = static_cast<size_t>( n * Step / TurnEvery ) + drops.size();
        for ( const int s : order )
        {
            if ( change[s] < least || p.turns.size() >= most )
                break;
            const float at = s * Step;
            if ( std::none_of( p.turns.begin(), p.turns.end(), [at]( const TurnS &t )
            { return std::fabs( t.at - at ) < 12.f; } ) )
                p.turns.push_back( { at, rise[s], 0 } );
        }
    }
    std::sort( p.turns.begin(), p.turns.end(), []( const TurnS &a, const TurnS &b )
    { return a.at < b.at; } );
}

void SongMemory::learn()
{
    const int steps = std::min( m_musicTo, m_now.steps() );
    if ( folder().empty() || steps * Step < LeastPiece )
        return;
    m_now.raw.resize( static_cast<size_t>( steps ) * Raw );
    m_now.code.resize( static_cast<size_t>( steps ) * Code );
    // Known through half of its time it was this piece; a stranger that sounded like one for a moment is learnt.
    // Between the two it is neither: two sketches of one piece would stand in each other's way for ever (a song that
    // repeats itself all the time was known after two minutes only, 26.12.2026).
    const auto most = std::max_element( m_pieces.begin(), m_pieces.end(), []( const PieceS &a, const PieceS &b )
    { return a.taken < b.taken; } );
    PieceS    *known = most != m_pieces.end() && 2 * most->taken > steps ? &*most : nullptr;
    if ( !known && most != m_pieces.end() && 7 * most->taken > steps )
        return;
    if ( known && steps < known->steps() + static_cast<int>( 20.f / Step ) )
    {
        ++known->plays; // nothing new; the file's date says it was heard
        save( *known );
        return;
    }
    if ( known )
    {
        m_now.file = known->file;
        m_now.plays = known->plays + 1;
    }
    findTurns( m_now, m_drops );
    m_now.run.assign( static_cast<size_t>( steps ), 0.f );
    save( m_now );
    fprintf( stderr, "SONGS: %s, %.0f s, %zu turns\n", known ? "a piece heard further than before" : "a new piece",
             steps * Step, m_now.turns.size() );
    if ( known )
        *known = std::move( m_now );
    else
        m_pieces.push_back( std::move( m_now ) );
}

void SongMemory::newSong()
{
    learn();
    m_now = PieceS();
    m_drops.clear();
    std::fill( std::begin( m_slow ), std::end( m_slow ), 0.f );
    m_slowSeen = m_musicTo = 0;
    std::fill( std::begin( m_power ), std::end( m_power ), 0. );
    std::fill( std::begin( m_chroma ), std::end( m_chroma ), 0.f );
    m_blocks = 0;
    m_secs = 0.f;
    m_fromStart = true;
    m_at = m_pieces.size(); // no step is waiting to be compared
    m_norm = 0.f;
    m_piece = m_place = -1;
    m_sureFor = 0;
    m_told = false;
    for ( PieceS &p : m_pieces )
    {
        std::fill( p.run.begin(), p.run.end(), 0.f );
        p.taken = 0;
    }
}

// ------------------------------------------------------------------------------------------------------- the search

void SongMemory::closeStep()
{
    float  dB[2 * Shape], mean = 0.f;
    double total = 0.;
    for ( int b = 0; b < 2 * Shape; ++b )
    {
        dB[b] = 10.f * static_cast<float>( std::log10( m_power[b] / m_blocks + 1e-10 ) );
        total += m_power[b] / m_blocks;
        mean += dB[b] / ( 2 * Shape );
    }
    float all = 1e-9f;
    for ( const float c : m_chroma )
        all += c;
    int8_t raw[Raw];
    for ( int i = 0; i < Shape; ++i )
        raw[i] = static_cast<int8_t>(
            std::clamp( std::lround( dB[2 * i] + dB[2 * i + 1] - 2.f * mean ), -127l, 127l ) );
    for ( int i = 0; i < 12; ++i )
        raw[Shape + i] = static_cast<int8_t>( std::lround( 127.f * std::sqrt( std::max( m_chroma[i], 0.f ) / all ) ) );
    raw[Raw - 1] = static_cast<int8_t>(
        std::clamp( std::lround( 20. * std::log10( total + 1e-10 ) ), -127l, 127l ) );
    std::fill( std::begin( m_power ), std::end( m_power ), 0. );
    std::fill( std::begin( m_chroma ), std::end( m_chroma ), 0.f );
    m_blocks = 0;

    int8_t code[Code];
    encode( raw, m_slow, m_slowSeen, code );
    m_now.raw.insert( m_now.raw.end(), raw, raw + Raw );
    m_now.code.insert( m_now.code.end(), code, code + Code );
    m_norm = m_norm * ( 1.f - Step / Forget ) + 1.f;
    m_at = 0;
}

void SongMemory::search( size_t pieces )
{
    if ( m_at >= m_pieces.size() || m_now.code.empty() )
        return;
    const int8_t *now = &m_now.code[m_now.code.size() - Code];
    const float   keep = 1.f - Step / Forget, unit = 1.f / ( QuantCode * QuantCode );
    const size_t  to = std::min( m_at + pieces, m_pieces.size() );
    for ( ; m_at < to; ++m_at )
    {
        PieceS       &p = m_pieces[m_at];
        const int8_t *c = p.code.data();
        for ( int s = p.steps() - 1; s >= 0; --s ) // (from behind: a step takes what its neighbour had)
        {
            const int8_t *v = c + static_cast<size_t>( s ) * Code;
            int           sum = 0;
            for ( int i = 0; i < Code; ++i )
                sum += now[i] * v[i];
            p.run[s] = ( s > 0 ? p.run[s - 1] * keep : 0.f ) + sum * unit;
        }
    }
    if ( m_at >= m_pieces.size() )
        judge();
}

void SongMemory::judge()
{
    const int heard = m_now.steps();
    int       best = -1, place = -1;
    float     top = -1.f, second = -1.f;
    for ( size_t k = 0; k < m_pieces.size(); ++k )
    {
        const std::vector<float> &run = m_pieces[k].run;
        // the place that began with the piece, where it was heard from its beginning
        const auto  at = std::max_element( run.begin(), run.end() );
        const float score = *at / m_norm;
        if ( score > top )
        {
            second = top;
            top = score;
            best = static_cast<int>( k );
            place = static_cast<int>( at - run.begin() );
        }
        else
            second = std::max( second, score );
    }
    second = std::max( second, Stranger );
    const bool still = best >= 0 && best == m_piece; // once known, it may waver a little
    const bool known = best >= 0 && heard * Step >= 8.f && top >= KnownScore - ( still ? 0.06f : 0.f )
                       && top - second >= KnownLead * ( still ? 0.5f : 1.f );
    if ( !known )
    {
        m_piece = m_place = -1;
        m_sureFor = 0;
        return;
    }
    m_piece = best;
    ++m_pieces[static_cast<size_t>( best )].taken;

    // Where in it?  The diagonals apart by more than three seconds are other places.
    const std::vector<float> &run = m_pieces[static_cast<size_t>( best )].run;
    const auto                value = [&]( int s )
    {
        const bool begun = m_fromStart && std::abs( s - ( heard - 1 ) ) <= static_cast<int>( 3.f / Step );
        return run[static_cast<size_t>( s )] / m_norm + ( begun ? StartBonus : 0.f );
    };
    for ( int s = 0; s < static_cast<int>( run.size() ); ++s )
        if ( value( s ) > value( place ) )
            place = s;
    float other = -1.f;
    for ( int s = 0; s < static_cast<int>( run.size() ); ++s )
        if ( std::abs( s - place ) > static_cast<int>( 3.f / Step ) )
            other = std::max( other, value( s ) );
    const bool same = m_place >= 0 && std::abs( place - ( m_place + 1 ) ) <= 1;
    const bool sure = heard * Step >= 12.f && value( place ) - other >= SureLead * ( same ? 0.3f : 1.f );
    m_sureFor = sure ? m_sureFor + 1 : 0;
    m_place = sure ? place : -1;
    if ( sure && !m_told )
    {
        m_told = true;
        fprintf( stderr, "SONGS: known again after %.0f s, at %.0f s of %.0f (heard %u times, %.2f against %.2f)\n",
                 heard * Step, place * Step, run.size() * Step, m_pieces[static_cast<size_t>( best )].plays, top,
                 second );
    }
}

void SongMemory::process( AudioFrame &frame )
{
    AudioFeatures &out = frame.out;
    out.pieceKnown = 0.f;
    out.turnIn = out.dropIn = -1.f;
    out.turnRise = 0.f;
    if ( folder().empty() )
        return;
    if ( !m_started )
    {
        m_started = true;
        m_loading = std::async( std::launch::async, load, folder() );
    }
    if ( m_loading.valid() && m_loading.wait_for( std::chrono::seconds( 0 ) ) == std::future_status::ready )
    {
        m_pieces = m_loading.get();
        m_at = m_pieces.size();
        m_norm = 0.f;
        fprintf( stderr, "SONGS: %zu pieces remembered\n", m_pieces.size() );
    }

    // Before the first music there is nothing to sketch: a piece begins with its first sound.
    const bool music = out.musicPresence > 0.3f;
    if ( m_now.raw.empty() && m_blocks == 0 && !music )
        return;
    for ( int b = 0; b < 2 * Shape; ++b )
        m_power[b] += static_cast<double>( frame.bands[b] ) * frame.bands[b];
    for ( int i = 0; i < 12; ++i )
        m_chroma[i] += frame.chroma[i];
    ++m_blocks;
    m_secs += frame.seconds;
    if ( out.dropCount != m_dropCount )
    {
        if ( m_dropCount >= 0 )
            m_drops.push_back( m_now.steps() * Step + m_secs );
        m_dropCount = out.dropCount;
    }
    if ( m_secs >= Step )
    {
        search( m_pieces.size() ); // (the last step's rest, on a slow machine or in an export)
        m_secs -= Step;
        closeStep();
        if ( music )
            m_musicTo = m_now.steps();
    }
    else
        search( m_pieces.size() / 40 + 1 );
    if ( m_now.steps() * Step >= LongestPiece )
        newSong();

    // What comes.
    if ( m_piece < 0 )
        return;
    out.pieceKnown = m_place >= 0 ? 1.f : 0.5f;
    if ( m_place < 0 || m_sureFor < 4 )
        return;
    const float here = ( m_place + 1 ) * Step + m_secs;
    for ( const TurnS &t : m_pieces[static_cast<size_t>( m_piece )].turns )
    {
        if ( t.at <= here )
            continue;
        if ( out.turnIn < 0.f )
        {
            out.turnIn = t.at - here;
            out.turnRise = t.rise;
        }
        if ( t.drop )
        {
            out.dropIn = t.at - here;
            break;
        }
    }
}
