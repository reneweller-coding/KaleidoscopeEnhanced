//---------------------------------------------------------------------------
//                              Audition
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The bench of the music patch's audition (Audition.h).
 *
 *  @author René Weller
 */

#include "Audition.h"

#include "glcore.h"

#include <cstring>

GLuint   Audition::s_tex = 0;
GLuint   Audition::s_fbo = 0;
GLuint   Audition::s_pbo[Audition::Pairs] = {};
unsigned Audition::s_next = 0;

/** The one empty vertex array of all fullscreen passes (RenderPipeline.cpp). */
extern GLuint fullscreenVAO();

namespace
{
/** Texture unit the bench may bind while it works. */
constexpr int BenchUnit = 41;
/** Bytes of one picture as it is read back. */
constexpr size_t PictureBytes = static_cast<size_t>( Audition::ReadW ) * Audition::ReadH * 4 * sizeof( float );
} // namespace

unsigned Audition::begin( StateS &s )
{
    glGetIntegerv( GL_VIEWPORT, s.viewport );
    glGetIntegerv( 0x8CA6 /* GL_DRAW_FRAMEBUFFER_BINDING */, &s.drawFb );
    glGetIntegerv( 0x8CAA /* GL_READ_FRAMEBUFFER_BINDING */, &s.readFb );
    glGetIntegerv( 0x84E0 /* GL_ACTIVE_TEXTURE */, &s.activeTex );
    glGetIntegerv( 0x85B5 /* GL_VERTEX_ARRAY_BINDING */, &s.vao );
    glGetIntegerv( 0x88ED /* GL_PIXEL_PACK_BUFFER_BINDING */, &s.pack );
    s.blend = glIsEnabled( GL_BLEND );
    s.depth = glIsEnabled( GL_DEPTH_TEST );
    s.scissor = glIsEnabled( GL_SCISSOR_TEST );
    glActiveTexture( GL_TEXTURE0 + BenchUnit );
    glGetIntegerv( GL_TEXTURE_BINDING_2D, &s.unitTex );
    if ( !s_tex )
    {
        glGenTextures( 1, &s_tex );
        glBindTexture( GL_TEXTURE_2D, s_tex );
        glTexImage2D( GL_TEXTURE_2D, 0, GL_RGBA16F, W, H, 0, GL_RGBA, GL_FLOAT, nullptr );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR );
        glTexParameteri( GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR );
        glGenFramebuffers( 1, &s_fbo );
        glBindFramebuffer( GL_FRAMEBUFFER, s_fbo );
        glFramebufferTexture2D( GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, s_tex, 0 );
        addDepth( W, H );
        glGenBuffers( Pairs, s_pbo );
        for ( GLuint b : s_pbo )
        {
            glBindBuffer( GL_PIXEL_PACK_BUFFER, b );
            glBufferData( GL_PIXEL_PACK_BUFFER, static_cast<GLsizeiptr>( Sides * PictureBytes ), nullptr,
                          0x88E1 /* GL_STREAM_READ */ );
        }
    }
    glDisable( GL_BLEND );
    glDisable( GL_DEPTH_TEST );
    glDisable( GL_SCISSOR_TEST );
    glBindVertexArray( fullscreenVAO() );
    glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( s.unitTex ) );
    return s_next++;
}

void Audition::addDepth( int w, int h )
{
    GLuint depth = 0;
    glGenRenderbuffers( 1, &depth );
    glBindRenderbuffer( GL_RENDERBUFFER, depth );
    glRenderbufferStorage( GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, w, h );
    glFramebufferRenderbuffer( GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, depth );
    glBindRenderbuffer( GL_RENDERBUFFER, 0 );
}

void Audition::shoot( unsigned pair, int side, const std::function<void()> &paint )
{
    glBindFramebuffer( GL_FRAMEBUFFER, s_fbo );
    glViewport( 0, 0, W, H );
    paint();
    GLint unit_tex = 0;
    glActiveTexture( GL_TEXTURE0 + BenchUnit );
    glGetIntegerv( GL_TEXTURE_BINDING_2D, &unit_tex );
    glBindTexture( GL_TEXTURE_2D, s_tex );
    glGenerateMipmap( GL_TEXTURE_2D );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, s_pbo[pair % Pairs] );
    glGetTexImage( GL_TEXTURE_2D, Level, GL_RGBA, GL_FLOAT,
                   reinterpret_cast<void *>( static_cast<size_t>( side ) * PictureBytes ) );
    glBindTexture( GL_TEXTURE_2D, static_cast<GLuint>( unit_tex ) );
}

void Audition::end( const StateS &s )
{
    glBindBuffer( GL_PIXEL_PACK_BUFFER, static_cast<GLuint>( s.pack ) );
    glBindFramebuffer( 0x8CA9 /* GL_DRAW_FRAMEBUFFER */, static_cast<GLuint>( s.drawFb ) );
    glBindFramebuffer( 0x8CA8 /* GL_READ_FRAMEBUFFER */, static_cast<GLuint>( s.readFb ) );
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

bool Audition::read( unsigned pair, int sides, std::vector<float> &rgba )
{
    if ( !s_tex || s_next - pair > static_cast<unsigned>( Pairs ) )
        return false;
    const size_t bytes = static_cast<size_t>( sides ) * PictureBytes;
    rgba.resize( bytes / sizeof( float ) );
    GLint pack = 0;
    glGetIntegerv( 0x88ED /* GL_PIXEL_PACK_BUFFER_BINDING */, &pack );
    glBindBuffer( GL_PIXEL_PACK_BUFFER, s_pbo[pair % Pairs] );
    bool good = false;
    if ( const void *p = glMapBuffer( GL_PIXEL_PACK_BUFFER, GL_READ_ONLY ) )
    {
        std::memcpy( rgba.data(), p, bytes );
        glUnmapBuffer( GL_PIXEL_PACK_BUFFER );
        good = true;
    }
    glBindBuffer( GL_PIXEL_PACK_BUFFER, static_cast<GLuint>( pack ) );
    return good;
}
