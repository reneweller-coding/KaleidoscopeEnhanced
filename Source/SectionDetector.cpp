/*****************************************************************************\
 *                              SectionDetector
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the section-change detector and the song-structure memory.
 *
 *  @author René Weller
 */

#include "SectionDetector.h"

#include <algorithm>
#include <cmath>
#include <cstring>

void SectionDetector::newSong()
{
    ++m_songEpoch;
    // The section windows start over: the last song is no section of this one.
    m_secFrames = 0;
    m_secNovN = 0;
    m_secNovPos = 0;
    m_secMedTick = 0;
    m_secCooldown = 0;
    m_secPending = false;
}

void SectionDetector::holdOff()
{
    m_secCooldown = std::max( m_secCooldown, 120 );
}

void SectionDetector::process( AudioFrame &frame, FILE *trace )
{
    // ---- Section-change detection (verse, chorus, a break, a drop) ----
    // Two adjacent windows of the last 15 s, every 0.1 s: the last 3 s against the 12 s before them, in the
    // 32 bands' LOG shape (dB, its mean over the bands removed) and the loudness, each difference measured in
    // the earlier window's own spread -- a two-sample test, the change against how much the section moved
    // within itself.  The novelty is then read against its own median of the last minute: a section change is
    // 2.5 times the music's ordinary novelty and at least 1.0 absolute (22.10.2026; 3 until 20.11.2026).
    //
    // 2.5 since 20.11.2026, measured on real music as well: 19 of the user's own tracks with the Harmonix Set's
    // hand-made sections (Tools/harmonix_key.py) beside the 43 demos.  Pop changes all the time, its ordinary
    // novelty is high, and three times of it was rarely reached: found 24 % -> 30 %, invented 48 % -> 44 % on the
    // real tracks; 37 % -> 40 % and 57 % -> 59 % on the demos (the user chose it, knowing that).  Other windows,
    // harmony and rhythm in the novelty, a spread-based threshold, peak picking and a learned combination did
    // not help (Tools/section_lab.py, docs/engine-internals.md section 68).
    //
    // Measured against the score cues of the generators' 43 demos (Tools/analyser_vs_cues.py; prototyped in
    // Python on the same bands, the round's scratch scripts).  The detector before compared a 2.5-s and an 18-s
    // EMA of the LINEAR band shares: the bass ruled them, so a hat, a pad or a lead coming in hardly moved
    // the cosine, and at the missed boundaries the novelty reached a median 54 % of the threshold.  And its
    // threshold was absolute: inside one track the novelty told the boundaries apart well (AUC 0.80-0.94 for
    // breakbeat, psytrance, techno, trance), across genres not at all (0.73), because cinematic and ritual
    // music move ten times as much between their sections as a techno groove.  Relative to its own median it
    // reads 0.79 across all.  Found boundaries 39 % -> 44 %, invented ones 61 % -> 55 %, at the same number of
    // detections (the held-out half of the tracks: F1 0.37 -> 0.45).  The four ambient pieces of the drift
    // fix (16.10.2026) stay at 0-2 sections each.
    float sum = 1e-6f;
    for ( int b = 0; b < NB; ++b )
        sum += frame.bands[b];
    // The fingerprint (a ~1 s EMA of the normalised shape) for the song-structure memory (recognise()).
    const float a_p = std::max( 0.01f, 1.f / static_cast<float>( m_secWarm + 1 ) );
    for ( int b = 0; b < NB; ++b )
        m_secPrint[b] += a_p * ( frame.bands[b] / sum - m_secPrint[b] );
    if ( m_secWarm < 1000000 )
        ++m_secWarm;

    // The 0.1-s frame: the band power averaged over its blocks.
    for ( int b = 0; b < NB; ++b )
        m_secAcc[b] += frame.bands[b] * frame.bands[b];
    ++m_secAccN;
    for ( int g = 0; g < 3; ++g )
        m_secOnsAcc[g] += frame.hits[g];
    m_secAccSecs += frame.seconds;
    if ( m_secAccSecs >= 0.1f && closeFrame( frame, sum, trace ) )
        recognise();

    frame.out.sectionCount = m_sectionCount;
    frame.out.sectionNovelty = m_secNovelty;
    frame.out.sectionThreshold = m_secThr;
    frame.out.sectionId = m_secCurId;
    frame.out.sectionKnown = m_secKnown;
}

bool SectionDetector::closeFrame( const AudioFrame &frame, float sum, FILE *trace )
{
    const int   drop_count = frame.out.dropCount;         // the last block's: DropDetector runs later,
    const float music_presence = frame.out.musicPresence; // SpeechGate too

    // A change found one frame ago stands now -- unless a drop came in between: the drop IS the change
    // (on the structure track the section and the drop fell into one block, and the scene plan counted
    // a section cut where the drop's own cut belonged).
    const bool trigger = m_secPending && drop_count == m_secPendingDrops;
    m_secPending = false;
    float *f = m_secRing[m_secRingPos];
    float  total = 1e-10f, mean_db = 0.f;
    for ( int b = 0; b < NB; ++b )
    {
        const float pw = m_secAcc[b] / static_cast<float>( m_secAccN );
        total += pw;
        f[b] = 10.f * std::log10( pw + 1e-10f );
        mean_db += f[b];
        m_secAcc[b] = 0.f;
    }
    mean_db /= static_cast<float>( NB );
    for ( int b = 0; b < NB; ++b )
        f[b] -= mean_db;                // the shape: loudness removed
    f[NB] = 10.f * std::log10( total ); // the loudness
    float ons[3];                       // the band groups' onset envelopes over the frame (for the trace)
    for ( int g = 0; g < 3; ++g )
    {
        ons[g] = m_secOnsAcc[g] / static_cast<float>( m_secAccN );
        m_secOnsAcc[g] = 0.f;
    }
    m_secAccN = 0;
    m_secAccSecs = 0.f;
    m_secRingPos = ( m_secRingPos + 1 ) % SecRingLen;
    if ( m_secFrames < 1000000 )
        ++m_secFrames;

    // The two windows: A the last SecA frames, B the SecB before them (mean and spread).
    float nov = 0.f;
    if ( m_secFrames >= SecRingLen )
    {
        float mean_a[SecDims] = {}, mean_b[SecDims] = {}, sq_b[SecDims] = {};
        for ( int k = 0; k < SecRingLen; ++k )
        {
            const float *g = m_secRing[( m_secRingPos + k ) % SecRingLen]; // oldest first
            for ( int d = 0; d < SecDims; ++d )
            {
                if ( k >= SecB )
                    mean_a[d] += g[d];
                else
                {
                    mean_b[d] += g[d];
                    sq_b[d] += g[d] * g[d];
                }
            }
        }
        float shape = 0.f, loud = 0.f;
        for ( int d = 0; d < SecDims; ++d )
        {
            mean_a[d] /= SecA;
            mean_b[d] /= SecB;
            const float sd = std::sqrt( std::max( sq_b[d] / SecB - mean_b[d] * mean_b[d], 0.f ) );
            const float z = ( mean_a[d] - mean_b[d] ) / ( sd + 1.f ); // dB, a floor of 1 dB of spread
            if ( d < NB )
                shape += z * z;
            else
                loud = std::fabs( z );
        }
        nov = std::sqrt( shape / NB ) + 0.5f * loud;
    }
    // Its median over the last minute, taken once a second.
    m_secNovHist[m_secNovPos] = nov;
    m_secNovPos = ( m_secNovPos + 1 ) % SecMedLen;
    m_secNovN = std::min( m_secNovN + 1, SecMedLen );
    if ( ++m_secMedTick >= 10 )
    {
        m_secMedTick = 0;
        float tmp[SecMedLen];
        std::copy( m_secNovHist, m_secNovHist + m_secNovN, tmp );
        std::nth_element( tmp, tmp + m_secNovN / 2, tmp + m_secNovN );
        m_secNovMed = tmp[m_secNovN / 2];
    }
    m_secNovelty = nov / ( m_secNovMed + 1e-3f );
    if ( m_secCooldown > 0 )
        --m_secCooldown;
    // At least 12 s in, music playing and not silence; sections at least 12 s apart.
    if ( m_secFrames >= 120 && m_secCooldown == 0 && music_presence > 0.5f && sum > 1e-3f
         && m_secNovelty > m_secThr && nov > 1.f )
    {
        m_secPending = true;
        m_secPendingDrops = drop_count;
        m_secCooldown = 120;
    }
    if ( trace )
    {
        float rec[55];
        rec[0] = static_cast<float>( frame.time ); // seconds: a block is not always 10 ms (44.1 kHz)
        std::copy( f, f + SecDims, rec + 1 );
        std::copy( frame.chroma, frame.chroma + 12, rec + 1 + SecDims );
        std::copy( ons, ons + 3, rec + 13 + SecDims );
        rec[16 + SecDims] = music_presence;
        rec[17 + SecDims] = sum;
        rec[18 + SecDims] = static_cast<float>( drop_count );
        rec[19 + SecDims] = nov;
        rec[20 + SecDims] = trigger ? 1.f : 0.f;
        rec[21 + SecDims] = m_secNovMed;
        fwrite( rec, sizeof( float ), 55, trace );
    }
    return trigger;
}

void SectionDetector::recognise()
{
    ++m_sectionCount;

    // ---- Song-structure memory: recognise returning sections ----
    // Match the ~1 s fingerprint against every stored section
    // print (cosine similarity).  A close match means this section
    // has been heard before (chorus #2 = chorus #1) -> same id;
    // otherwise store it as a new section (LRU replacement).
    int   best = -1;
    float best_sim = 0.f;
    float n_p = 1e-9f;
    for ( int b = 0; b < NB; ++b )
        n_p += m_secPrint[b] * m_secPrint[b];
    for ( int i = 0; i < m_secPrintN; ++i )
    {
        // Only this song's sections: a chorus of the last song is no chorus of this one (until
        // 16.10.2026 the prints were compared across songs, with no song boundary to stop them).
        if ( m_secPrintEpoch[i] != m_songEpoch )
            continue;
        float d = 0.f, n_q = 1e-9f;
        for ( int b = 0; b < NB; ++b )
        {
            d += m_secPrint[b] * m_secPrints[i][b];
            n_q += m_secPrints[i][b] * m_secPrints[i][b];
        }
        float sim = d / std::sqrt( n_p * n_q );
        if ( sim > best_sim )
        {
            best_sim = sim;
            best = i;
        }
    }
    if ( best >= 0 && best_sim > 0.988f )
    {
        // Returning section: refresh its print (running blend).
        m_secCurId = best;
        m_secKnown = true;
        for ( int b = 0; b < NB; ++b )
            m_secPrints[best][b] += 0.3f * ( m_secPrint[b] - m_secPrints[best][b] );
    }
    else
    {
        // New section: store (replace the least recently used).
        // The recycled slot's id is REUSED -- the host must
        // read sectionKnown (false here) to tell this apart
        // from a genuine return of whatever section used to
        // own that slot.
        int slot = m_secPrintN;
        if ( m_secPrintN < MaxSectionPrints )
            ++m_secPrintN;
        else
        {
            // An earlier song's print goes first, then the least recently used.
            slot = 0;
            for ( int i = 1; i < MaxSectionPrints; ++i )
            {
                const bool old_i = m_secPrintEpoch[i] != m_songEpoch;
                const bool old_s = m_secPrintEpoch[slot] != m_songEpoch;
                if ( ( old_i && !old_s )
                     || ( old_i == old_s && m_secPrintUse[i] < m_secPrintUse[slot] ) )
                    slot = i;
            }
        }
        std::memcpy( m_secPrints[slot], m_secPrint, sizeof( m_secPrint ) );
        m_secPrintEpoch[slot] = m_songEpoch;
        m_secCurId = slot;
        m_secKnown = false;
    }
    m_secPrintUse[m_secCurId] = m_sectionCount; // LRU stamp
    fprintf( stderr, "SECTION change #%d -> id %d (%s, sim %.3f, "
                     "novelty %.3f over %.3f, t=%.1fs)\n",
             m_sectionCount, m_secCurId,
             ( best >= 0 && best_sim > 0.988f ) ? "known" : "new",
             best_sim, m_secNovelty, m_secThr, static_cast<float>( m_secWarm ) * 0.01f );
}
