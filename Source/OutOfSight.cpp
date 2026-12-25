//---------------------------------------------------------------------------
//                              OutOfSight
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Implementation of OutOfSight (see the header).
 *
 *  @author René Weller
 */

#include <algorithm>

#include "glcore.h"
#include "OutOfSight.h"
#include "PictureGuard.h"

#ifndef GL_STREAM_READ
#define GL_STREAM_READ 0x88E1 ///< Usage hint for the read-back buffer: written once by the GPU, read once by the CPU.
#endif

/**  The empty vertex array the triangle that covers the picture is drawn with (RenderPipeline.cpp, the editor's
 * PreviewWidget.cpp).
 *
 * @return
 *   The vertex array.
 **/
extern GLuint fullscreenVAO();

static const GLenum TinyUnit = GL_TEXTURE0 + 41; ///< The unit the tiny picture is bound to: a chain lab's pass input,
                                                 ///< bound anew by every pass.

void OutOfSight::begin()
{
    StateS &s = m_was;
    glGetIntegerv( GL_VIEWPORT, s.viewport );
    glGetIntegerv( 0x8CA6 /* GL_DRAW_FRAMEBUFFER_BINDING */, &s.drawFb );
    glGetIntegerv( 0x8CAA /* GL_READ_FRAMEBUFFER_BINDING */, &s.readFb );
    glGetIntegerv( 0x84E0 /* GL_ACTIVE_TEXTURE */, &s.activeTex );
    glGetIntegerv( 0x85B5 /* GL_VERTEX_ARRAY_BINDING */, &s.vao );
    glGetIntegerv( 0x88ED /* GL_PIXEL_PACK_BUFFER_BINDING */, &s.pack );
    s.blend = glIsEnabled( GL_BLEND );
    s.depth = glIsEnabled( GL_DEPTH_TEST );
    s.scissor = glIsEnabled( GL_SCISSOR_TEST );
    if ( !m_tex )
    {
        glActiveTexture( TinyUnit );
        glGenTextures( 1, &m_tex );
        glBindTexture( GL_TEXTURE_2D, m_tex );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA16F, W, H, 0, GL_RGBA, GL_FLOAT, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glGenFramebuffers( 1, &m_fbo );
        glBindFramebuffer( GL_FRAMEBUFFER, m_fbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, m_tex, 0 );
        glGenBuffers( 1, &m_pbo );
        glBindBuffer( GL_PIXEL_PACK_BUFFER, m_pbo );
        glBufferData( GL_PIXEL_PACK_BUFFER, static_cast<GLsizeiptr>( static_cast<size_t>( m_looks ) * lookBytes() ),
                      nullptr, GL_STREAM_READ );
    }
    glBindFramebuffer( GL_FRAMEBUFFER, m_fbo );
    glViewport( 0, 0, W, H );
}

void OutOfSight::shoot( int slot )
{
    glDisable( GL_BLEND );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_SCISSOR_TEST );
    glBindVertexArray( fullscreenVAO() );
    glDrawArrays( GL_TRIANGLES, 0, 3 );
    keep( slot );
}

void OutOfSight::keep( int slot )
{
    glActiveTexture( TinyUnit );
    glBindTexture( GL_TEXTURE_2D, m_tex );
    glGenerateMipmap( GL_TEXTURE_2D );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, m_pbo );
    glGetTexImage( GL_TEXTURE_2D, m_level, GL_RGBA, GL_FLOAT,
                   reinterpret_cast<void *>( static_cast<size_t>( slot ) * lookBytes() ) );
}

void OutOfSight::end()
{
    const StateS &s = m_was;
    glBindBuffer( GL_PIXEL_PACK_BUFFER, static_cast<GLuint>( s.pack ) );
    glBindFramebuffer( GL_DRAW_FRAMEBUFFER, static_cast<GLuint>( s.drawFb ) );
    glBindFramebuffer( GL_READ_FRAMEBUFFER, static_cast<GLuint>( s.readFb ) );
    glViewport( s.viewport[0], s.viewport[1], s.viewport[2], s.viewport[3] );
    if ( s.blend )
        glEnable( GL_BLEND );
    if ( s.depth )
        glEnable( GL_DEPTH_TEST );
    if ( s.scissor )
        glEnable( GL_SCISSOR_TEST );
    glBindVertexArray( static_cast<GLuint>( s.vao ) );
    glActiveTexture( static_cast<GLenum>( s.activeTex ) );
}

std::vector<float> OutOfSight::texels( int slot ) const
{
    if ( !m_pbo )
        return {};
    const size_t       n = static_cast<size_t>( columns() * rows() );
    std::vector<float> rgb( 3 * n, 0.f );
    GLint              pack = 0;
    glGetIntegerv( 0x88ED /* GL_PIXEL_PACK_BUFFER_BINDING */, &pack );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, m_pbo );
    if ( const float *p = static_cast<const float *>( glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) ) )
    {
        p += static_cast<size_t>( slot ) * n * 4;
        for ( size_t i = 0; i < n; ++i )
            for ( size_t c = 0; c < 3; ++c )
                rgb[3 * i + c] = std::max( 0.f, std::min( p[4 * i + c], 1.f ) );
        glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
    }
    glBindBuffer( GL_PIXEL_PACK_BUFFER, static_cast<GLuint>( pack ) );
    return rgb;
}

float OutOfSight::structure( int slot ) const
{
    const std::vector<float> rgb = texels( slot );
    return rgb.empty() ? 1.f : PictureGuard::structure( rgb.data(), columns(), rows() );
}

void OutOfSight::release()
{
    if ( m_tex )
    {
        glDeleteTextures( 1, &m_tex );
        glDeleteFramebuffers( 1, &m_fbo );
        glDeleteBuffers( 1, &m_pbo );
    }
    m_tex = m_fbo = m_pbo = 0;
}
