#version 330 core
/*****************************************************************************\
 *                              Rig2D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Applies a 2D camera rig (roll, zoom, pan) as an extra fullscreen pass over an already-rendered 2D scene frame.
 *
 *  Samples tex at a UV transformed by rigRoll (rotation), rigZoom, and rigPan,
 *  driven per-preset by the rig2Roll/rig2Zoom/rig2X/rig2Y formulas plus their
 *  host-integrated rate channels; this is the 2D counterpart of the Scene3D
 *  projM camera rig and is inserted by FilterShader only while such a formula
 *  is active, before the combine stage consumes the frame. The frame is
 *  enlarged by as much as its turn and its shift would open at the edges, so
 *  that no border shows a strip of its own mirror image. What still lies
 *  outside (a formula that zooms out) is mirror-folded (fract-then-reflect)
 *  rather than clamped or wrapped.
 *  Reads UV from gl_FragCoord rather than a texcoord varying because the
 *  preset editor's fullscreen vertex stage supplies none, while the main
 *  engine's does; gl_FragCoord works under both.
 *
 *  @author René Weller
 */
// frame before the combine stage consumes it.  Driven per preset by formulas
// named rig2Roll (radians), rig2Zoom (>0 = closer), rig2X/rig2Y (pan, UV
// units) plus host-INTEGRATED rig2…V rate channels — the 2D counterpart of
// the Scene3D projM rig, applied by FilterShader as an extra fullscreen pass
// only while a formula is active.  Out-of-frame samples are MIRROR-FOLDED
// (the house seamless technique); since 29.12.2026 a turn opens no edge any
// more: the shared preset "flat" turns 2218 scenes by up to 2 degrees, and
// each of them showed a strip of up to 17 of 960 pixels of its own mirror
// image along its borders -- pointed lenses and kinked rims.
// UV from gl_FragCoord, NOT from a vUV varying: the editor preview's
// fullscreen vert provides no texcoords, the engine's Fullscreen.vert does —
// gl_FragCoord works identically under both.
uniform sampler2D tex;        ///< The input picture.
uniform vec2      resolution; ///< Size of the render target in pixels.
uniform float     rigRoll;    ///< Roll of the 2D camera rig (radians).
uniform float     rigZoom;    ///< Zoom of the 2D camera rig.
uniform vec2      rigPan;     ///< Pan of the 2D camera rig.
out vec4          fragColor;  ///< The pixel's colour (output).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = gl_FragCoord.xy / resolution - 0.5;
    float s = sin( -rigRoll ), c = cos( -rigRoll );
    p = mat2( c, -s, s, c ) * p;
    // The turned and shifted frame has to cover the picture: a corner reaches |cos| + |sin| as far as the edge.  The
    // small term under the root rounds the point the zoom would have where the turn changes its direction.
    float cover = abs( c ) + sqrt( s * s + 1e-4 ) + 2.0 * max( abs( rigPan.x ), abs( rigPan.y ) );
    p /= max( ( 1.0 + rigZoom ) * cover, 0.05 );
    p += 0.5 - rigPan;
    // Mirror fold, IDENTITY inside [0,1] (p=0 -> 0, p=1 -> 1) and seamlessly
    // mirrored beyond -- the plain abs(fract(...)) form would flip the frame.
    p = 1.0 - abs( fract( p * 0.5 ) * 2.0 - 1.0 );
    fragColor = texture( tex, p );
}
