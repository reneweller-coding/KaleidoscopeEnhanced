#version 330 core
/*****************************************************************************\
 *                              FxLichtenstein.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FX LICHTENSTEIN: halftone-dot pop-art look -- the scene is quantized into a grid of circular dots (Ben-Day
 *  dots), flat grey outside each dot's radius.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     size;          ///< Size of the simulation grid in cells.
uniform float     audioBeat;     ///< dots pop on the beat
uniform float     audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).


// Size of the quad in pixels
// const float size = 12.0;

// Radius of the circle
// const float radius = size * 0.5 * 0.75;

/** Entry point of this shader stage (the file description says what it draws). */
void main( void )
{
    // normalize to the center
    // vec2 p;
    // p.x = gl_FragCoord.x;
    // p.y = gl_FragCoord.y;
    // p.x /= resolution.x;
    // p.y /= resolution.y;

    // (the beat at a twentieth, not a fifth: every dot of the frame grew and shrank with it -- 04.12.2026)
    float radius = size * 0.5 * ( 0.8 + 0.04 * audioBeat );

    // Current quad in pixels
    vec2 quad_pos = floor( gl_FragCoord.xy / size ) * size;
    // Center of the quad
    vec2 quad_center = ( quad_pos + size / 2.0 );
    // Distance to quad center
    float dist = length( quad_center - gl_FragCoord.xy );

    // Each dot the mean of its cell, read at the cell's centre from the mip level of the cell's size, with a soft rim:
    // one texel at the cell's corner changed the dot's colour whole as the picture moved under it, and the hard rim
    // blinked -- 18 jumps and 7 flat frames on the bench with the event piece (04.12.2026).
    vec2  quad_uv = quad_center / resolution.xy;
    float lod = log2( max( size * max( textureSize( tex0, 0 ).x / resolution.x, 1.0 ), 1.0 ) );
    vec4  texel = interpolation * textureLod( tex0, quad_uv, lod )
                  + ( 1.0 - interpolation ) * textureLod( tex1, quad_uv, lod );
    float dot_m = 1.0 - smoothstep( radius - 1.0, radius + 1.0, dist );
    fragColor = mix( vec4( 0.25 + 0.10 * audioSwell ), texel, dot_m );
}
