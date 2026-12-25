//---------------------------------------------------------------------------
//                              EndlessPhotos
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of EndlessPhotos (see the header).
 *
 *  @author René Weller
 */

#include "EndlessPhotos.h"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <utility>

static const int   StripRows = 128;     ///< Rows uploaded per frame: 1 MB.
static const float FadeIn = 2.f;        ///< Seconds a tile takes to come in where its photo is on screen already.
static const float OutlineLeast = 0.5f; ///< How well the depth has to outline the subject (PhotoDepth::Info::mask).
static const float OutlineConf = 0.4f;  ///< How sure its middle has to be beside that: many a texture has a depth step.
static const float MiddleConf = 0.5f;   ///< How sure the middle has to be where there is no such outline.

EndlessPhotos::~EndlessPhotos()
{
    m_maker.wait();
}

void EndlessPhotos::Maker::run()
{
    const auto    began = std::chrono::steady_clock::now();
    const QImage &p = m_job.photo;
    m_tile = PhotoQuilt::build( p.constBits(), p.width(), p.height(), static_cast<size_t>( p.bytesPerLine() ),
                                m_job.subject );
    static const bool FrameLog = qEnvironmentVariableIsSet( "KALEIDO_FRAME_LOG" );
    if ( FrameLog )
        fprintf( stderr, "[photo] endless in %.0f ms (%s, joints %.1f)\n",
                 std::chrono::duration<double, std::milli>( std::chrono::steady_clock::now() - began ).count(),
                 m_tile.whole ? "the whole photo repeats" : "patches beside it", m_tile.joint );
}

void EndlessPhotos::begin( int slot, const QImage &photo, const PhotoDepth::Info &depth )
{
    SlotS &s = m_slot[slot];
    s.job = JobS();
    s.tile = PhotoQuilt::Tile();
    s.rows = 0;
    s.done = false;
    s.share = 0.f;
    static const bool Off = qEnvironmentVariableIntValue( "KALEIDO_NO_ENDLESS" ) != 0;
    if ( Off || photo.isNull() || photo.depth() != 32 )
        return;
    s.job.photo = photo;
    s.job.ticket = ++m_tickets;
    PhotoQuilt::Subject &to = s.job.subject;
    to.outline = depth.map && depth.mask >= OutlineLeast && depth.conf >= OutlineConf;
    to.thr = depth.thr;
    to.middle = !to.outline && depth.conf >= MiddleConf;
    to.u = depth.focusU;
    to.v = depth.focusV;
}

bool EndlessPhotos::feed()
{
    if ( m_making && !m_maker.isFinished() )
        return true;
    if ( m_making )
    {
        m_making = false;
        for ( SlotS &s : m_slot ) // (none: the photo was replaced meanwhile)
            if ( s.job.ticket == m_maker.m_job.ticket )
                s.tile = std::move( m_maker.m_tile );
        m_maker.m_job = JobS();
        m_maker.m_tile = PhotoQuilt::Tile();
    }
    for ( SlotS &s : m_slot )
        if ( !s.job.photo.isNull() )
        {
            m_maker.m_job = s.job;
            s.job.photo = QImage();
            m_making = true;
            m_maker.start( QThread::LowPriority );
            return true;
        }
    return false;
}

void EndlessPhotos::upload( SlotS &s, int rows )
{
    const PhotoQuilt::Tile &t = s.tile;
    glActiveTexture( GL_TEXTURE0 + Unit );
    if ( s.tex == 0 )
    {
        glGenTextures( 1, &s.tex );
        glBindTexture( GL_TEXTURE_2D, s.tex );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, t.w, t.h, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT );
    }
    else
        glBindTexture( GL_TEXTURE_2D, s.tex );
    if ( s.rows < t.h )
    {
        const int n = std::min( rows, t.h - s.rows );
        glPixelStorei( GL_UNPACK_ALIGNMENT, 4 );
        glTexSubImage2D( GL_TEXTURE_2D, 0, 0, s.rows, t.w, n, GL_RGBA, GL_UNSIGNED_BYTE,
                         t.px.data() + static_cast<size_t>( s.rows ) * static_cast<size_t>( t.w ) * 4 );
        s.rows += n;
    }
    else
    {
        glGenerateMipmap( GL_TEXTURE_2D );
        s.tile = PhotoQuilt::Tile();
        s.done = true;
    }
    glActiveTexture( GL_TEXTURE0 );
}

void EndlessPhotos::step( float dt, bool wait )
{
    while ( feed() && wait )
        m_maker.wait();
    for ( SlotS &s : m_slot )
        if ( s.tile.w > 0 )
        {
            do
                upload( s, wait ? s.tile.h : StripRows );
            while ( wait && !s.done );
            if ( !wait )
                break; // one strip of one tile a frame
        }
    for ( SlotS &s : m_slot )
        if ( s.done )
            s.share = wait ? 1.f : std::min( s.share + dt / FadeIn, 1.f );
}

void EndlessPhotos::swapped()
{
    std::swap( m_slot[ACT], m_slot[NEXT] );
}

void EndlessPhotos::toSecond( int slot )
{
    std::swap( m_slot[SECOND + slot], m_slot[NEXT] );
}

void EndlessPhotos::bind() const
{
    for ( int i = 0; i < SLOTS; ++i )
    {
        glActiveTexture( GL_TEXTURE0 + Unit + i );
        glBindTexture( GL_TEXTURE_2D, m_slot[i].tex ? m_slot[i].tex : glcoreDummyTex2D() );
    }
    glActiveTexture( GL_TEXTURE0 );
}

void EndlessPhotos::release()
{
    for ( SlotS &s : m_slot )
        if ( s.tex )
        {
            glDeleteTextures( 1, &s.tex );
            s.tex = 0;
            s.done = false;
            s.share = 0.f;
        }
}
