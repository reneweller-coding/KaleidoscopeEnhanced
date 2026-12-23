//---------------------------------------------------------------------------
//                              FrameParts
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of FrameParts (see the header).
 *
 *  @author René Weller
 */

#include <algorithm>
#include <chrono>
#include <utility>
#include <vector>

#include "glcore.h"
#include "FrameParts.h"

#ifndef GL_STREAM_READ
#define GL_STREAM_READ 0x88E1 ///< Usage hint for the read-back buffers: written once by the GPU, read once by the CPU.
#endif

void FrameParts::upload( GLuint &tex, const PhotoParts::Map &map )
{
    const bool fresh = tex == 0;
    if ( fresh )
        glGenTextures( 1, &tex );
    glBindTexture( GL_TEXTURE_2D, tex );
    glPixelStorei( GL_UNPACK_ALIGNMENT, 4 );
    if ( fresh )
    {
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, map.w, map.h, 0, GL_RGBA, GL_UNSIGNED_BYTE, map.rgba.data() );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE );
    }
    else
        glTexSubImage2D( GL_TEXTURE_2D, 0, 0, 0, map.w, map.h, GL_RGBA, GL_UNSIGNED_BYTE, map.rgba.data() );
}

void FrameParts::request( int slot, GLuint tex, int w, int h )
{
    Slot &s = m_slot[slot];
    if ( s.job.valid() )
        s.job.wait(); // a cut given up a moment ago; at most some 40 ms, and only when fades follow each other that
                      // fast
    s.job = std::future<PhotoParts::Map>();
    s.stage = IDLE;
    s.dropped = false;
    s.known = false;
    if ( tex == 0 || w < 8 || h < 8 || !glcore_glBlitFramebuffer )
        return;

    const int step_w[Steps] = { 4 * PhotoParts::GridW, 2 * PhotoParts::GridW, PhotoParts::GridW };
    const int step_h[Steps] = { 4 * PhotoParts::GridH, 2 * PhotoParts::GridH, PhotoParts::GridH };
    const int bytes = PhotoParts::GridW * PhotoParts::GridH * 4;
    glActiveTexture( GL_TEXTURE0 );
    if ( m_srcFbo == 0 )
    {
        glGenFramebuffers( 1, &m_srcFbo );
        glGenTextures( Steps, m_stepTex );
        glGenFramebuffers( Steps, m_stepFbo );
        for ( int i = 0; i < Steps; ++i )
        {
            glBindTexture( GL_TEXTURE_2D, m_stepTex[i] );
            glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA8, step_w[i], step_h[i], 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR );
            glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
            glBindFramebuffer( GL_FRAMEBUFFER, m_stepFbo[i] );
            glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_stepTex[i], 0 );
        }
    }
    if ( s.pbo == 0 )
    {
        glGenBuffers( 1, &s.pbo );
        glBindBuffer( GL_PIXEL_PACK_BUFFER, s.pbo );
        glBufferData( GL_PIXEL_PACK_BUFFER, bytes, nullptr, GL_STREAM_READ );
    }

    glBindFramebuffer( GL_READ_FRAMEBUFFER, m_srcFbo );
    glFramebufferTexture2D( GL_READ_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0 );
    int from_w = w, from_h = h;
    for ( int i = 0; i < Steps; ++i )
    {
        glBindFramebuffer( GL_DRAW_FRAMEBUFFER, m_stepFbo[i] );
        glBlitFramebuffer( 0, 0, from_w, from_h, 0, 0, step_w[i], step_h[i], GL_COLOR_BUFFER_BIT, GL_LINEAR );
        glBindFramebuffer( GL_READ_FRAMEBUFFER, m_stepFbo[i] );
        from_w = step_w[i];
        from_h = step_h[i];
    }
    glBindBuffer( GL_PIXEL_PACK_BUFFER, s.pbo );
    glPixelStorei( GL_PACK_ALIGNMENT, 4 );
    glReadPixels( 0, 0, PhotoParts::GridW, PhotoParts::GridH, GL_BGRA, GL_UNSIGNED_BYTE, nullptr );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, 0 );
    s.age = 0;
    glBindFramebuffer( GL_FRAMEBUFFER, 0 );
    s.stage = COPIED;
}

bool FrameParts::poll( bool wait )
{
    bool done = true;
    for ( Slot &s : m_slot )
    {
        if ( s.stage == COPIED )
        {
            if ( ++s.age < ReadAfter && !wait )
            {
                done = false;
                continue;
            }
            std::vector<uint8_t> small_( static_cast<size_t>( PhotoParts::GridW * PhotoParts::GridH * 4 ) );
            glBindBuffer( GL_PIXEL_PACK_BUFFER, s.pbo );
            if ( const void *p = glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) )
            {
                const uint8_t *b = static_cast<const uint8_t *>( p );
                std::copy( b, b + small_.size(), small_.begin() );
                glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
            }
            glBindBuffer( GL_PIXEL_PACK_BUFFER, 0 );
            s.job = std::async( std::launch::async, [px = std::move( small_ )]()
            {
                return PhotoParts::frameMap( px.data(), PhotoParts::GridW, PhotoParts::GridH,
                                             static_cast<size_t>( PhotoParts::GridW ) * 4 );
            } );
            s.stage = CUTTING;
        }
        if ( s.stage == CUTTING )
        {
            if ( !wait && s.job.wait_for( std::chrono::seconds( 0 ) ) != std::future_status::ready )
            {
                done = false;
                continue;
            }
            const PhotoParts::Map map = s.job.get();
            s.stage = IDLE;
            if ( !s.dropped )
            {
                glActiveTexture( GL_TEXTURE0 );
                upload( s.tex, map );
                s.known = true;
            }
        }
    }
    return done;
}

void FrameParts::drop()
{
    for ( Slot &s : m_slot )
        if ( s.stage != IDLE )
            s.dropped = true;
}

void FrameParts::clear()
{
    drop();
    for ( Slot &s : m_slot )
        s.known = false;
}

GLuint FrameParts::texture( int slot )
{
    if ( m_slot[slot].known )
        return m_slot[slot].tex;
    if ( m_neutral == 0 )
    {
        glActiveTexture( GL_TEXTURE0 );
        upload( m_neutral, PhotoParts::frameMap( nullptr, 0, 0, 0 ) );
    }
    return m_neutral;
}
