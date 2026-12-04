#version 330 core
/*****************************************************************************\
 *                              VoronoiShatter.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The photograph fracturing along a Voronoi diagram: each cell is a
 *
 *         rigid shard that samples the photo through its own shifted, rotated
 *         transform so the seams stop lining up once the shards move.
 *
 *  A "blast" amount (how far shards fly outward from frame centre and spin
 *  about their own centre) is driven mainly by audioDrop (a full blow-apart)
 *  and audioBuildUp (loosening in advance), with smaller contributions from
 *  audioKick and audioSubBass; audioAdvance slowly drifts the Voronoi seed
 *  positions so the fracture pattern is never the same twice. The crack lines
 *  between shards stay dark while touching and glow (via imgPalette, a
 *  photo-sampled arc driven by audioChromaHue/audioAdvance/audioValence) once
 *  they part, brightened by audioHigh; audioBeat and audioLevel add a final
 *  overall pulse.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// -----------------------------------------------------------------------
// A Voronoi diagram is what a real fracture pattern looks like, because both
// come from the same rule: every point belongs to the nearest seed / the
// nearest crack nucleus.  So the cells here are not a decoration on top of the
// image — they ARE the break.
//
// Each cell then samples the photo through its OWN transform: shifted, rotated
// and scaled about its own centre.  That is the difference between a shattered
// picture and a picture with cracks drawn on it: a real shard carries its piece
// of the image away with it, and the seams stop lining up.
// -----------------------------------------------------------------------

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioBuildUp;   ///< Build-up toward a drop, 0..1.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float cellsP;        ///< preset: shard count
uniform float flyP;          ///< preset: how far shards travel
uniform float edgeP;         ///< Edge knob, 0.4..1.
uniform float audioValence;  ///< preset: crack brightness
uniform float audioDropSlow; ///< The drop's envelope with an eased rise (half a second), 0..1: geometry may follow it
                             ///< (rule V7d).

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
    return fract( sin( p ) * 43758.5453 );
}

/**  A hue as a colour (the house palette).
 *
 * @param h  The hue, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 hue2rgb( float h )
{
    return imgPalette( h ) * 1.35; // photo-arc palette (house standard), was HSV rainbow
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = gl_FragCoord.xy / resolution;
    float aspect = resolution.x / max( resolution.y, 1.0 );
    vec2  p = vec2( uv.x * aspect, uv.y );

    float scale = 4.0 + 16.0 * cellsP;
    vec2  gp = p * scale;
    vec2  gi = floor( gp );
    vec2  gf = fract( gp );

    // Find the nearest seed AND the second nearest.  The second is what makes
    // the crack: the difference between the two distances is small exactly on
    // the boundary between cells, and nowhere else.
    vec2  best_seed = vec2( 0.0 ), best_off = vec2( 0.0 );
    float d1 = 1e9, d2 = 1e9;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2 o = vec2( float( x ), float( y ) );
            vec2 h = hash22( gi + o );
            // Seeds drift slowly, so the fracture pattern is never the same twice.
            vec2  seed = o + 0.5 + 0.42 * sin( audioAdvance * 0.25 + 6.2831853 * h );
            float d = length( seed - gf );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best_seed = gi + o;
                best_off = seed;
            }
            else if ( d < d2 )
                d2 = d;
        }

    vec2 cell_centre = ( gi + best_off - gf + gp ) / scale;
    cell_centre.x /= aspect;

    vec4 rnd = vec4( hash22( best_seed ), hash22( best_seed + 17.3 ) );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // How far this frame has thrown the shards.  Drops blow it wide open and
    // a build-up loosens everything in advance; the kick only nudges it --
    // it used to jolt as hard as a drop, so the shards re-shattered on every
    // single beat instead of holding together between the real dramatic
    // moments.
    float blast = flyP * ( 0.05 + 0.55 * audioDrop + 0.12 * audioSwell + 0.30 * audioBuildUp + 0.06 * audioSwell );
    // (a slow twin for what places things: rule V7d, 03.12.2026)
    float blast_s = flyP
                    * ( 0.05 + 0.55 * audioDropSlow + 0.12 * audioSwell + 0.30 * audioBuildUp + 0.06 * audioSwell );

    // Each shard flies outward from the frame's centre, spins about its own
    // centre, and drifts back.  Flying along a shared direction would slide the
    // whole image; radial motion is what reads as breaking apart.
    vec2 dir = normalize( cell_centre - vec2( 0.5 ) + 1e-4 );
    vec2 offset = dir * blast_s * ( 0.35 + 1.2 * rnd.x )
                  + ( rnd.zw - 0.5 ) * blast_s * 0.6;

    float spin = blast_s * ( rnd.y - 0.5 ) * 2.0;
    float cs = cos( spin ), sn = sin( spin );
    mat2  rot = mat2( cs, -sn, sn, cs );

    // Sample the photo through the shard's own frame: undo the shard's motion,
    // so the image travels WITH the piece.
    vec2 local = uv - cell_centre;
    local.x *= aspect;
    local = rot * local * ( 1.0 - 0.10 * blast_s );
    local.x /= aspect;
    vec2 suv = cell_centre + local - offset;

    // Outside the frame there is no photo; mirroring keeps the shard filled
    // with plausible content instead of clamping to a smear of edge pixels.
    vec2 muv = abs( fract( suv * 0.5 ) * 2.0 - 1.0 );

    // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
    // (02.12.2026, Tools/check_photo_fade.py)
    vec3 col = img( muv );

    // Shade each shard by its own tilt, so the field reads as solid pieces
    // catching light rather than as a flat collage.
    float facet = 0.75 + 0.45 * sin( rnd.y * 12.0 + spin * 1.7 );
    col *= facet;

    // The crack.  d2 - d1 is the distance to the cell boundary.
    float edge = d2 - d1;
    float crack = 1.0 - smoothstep( 0.0, 0.055 + 0.05 * blast_s, edge );

    // Cracks are dark where the shards still touch and GLOW once they part —
    // the gap between them is where the light behind gets through.
    vec3 glow = hue2rgb( fract( 0.06 + 0.12 * sin( audioChromaHue ) + 0.2 * rnd.x ) );
    col = mix( col, vec3( 0.02 ), crack * 0.85 * ( 1.0 - min( blast * 3.0, 1.0 ) ) );
    col += glow * crack * min( blast * 3.0, 1.0 )
           * ( 0.6 + 1.6 * edgeP ) * ( 0.5 + 1.4 * audioHigh );

    col *= 1.0 + 0.20 * audioBeat + 0.15 * audioLevel;
    col = col / ( 1.0 + col * 0.18 );
    fragColor = vec4( col, interpolation );
}
