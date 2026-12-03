#version 330 core
/*****************************************************************************\
 *                              GirihStrapwork.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GIRIH STRAPWORK: Islamic strapwork by Hankin's polygons-in-contact method -- from the middle of every edge of an
 *  underlying tiling two straps leave at an angle, meet the straps from the neighbouring edges and weave stars and
 *  rosettes.
 *
 *  The contact angle turns continuously, so the pattern re-weaves itself: stars sharpen, open into rosettes, close
 *  into lattices.  The fields between the straps hold the photo; the straps over-and-under in alternate shades.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each section switches the underlying tiling between squares and hexagons (crossfaded)
 *    audioPhase      -> the contact angle turns, the weave drifts and turns slowly (integrated)
 *    audioKick       -> the straps flash (light)
 *
 *  Knobs: sizeP (cell size), strapP (strap width), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float strapP; ///< Strap knob: strap width, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/**  The strapwork in one cell of a regular tiling: the distance to the nearest strap, where straps leave every edge
 * midpoint at the contact angle.
 *
 * @param l      The point relative to the cell's centre (cell circumradius 1). (in)
 * @param n      The polygon's sides (4 or 6). (in)
 * @param theta  The contact angle (from the edge). (in)
 *
 * @return
 *   The distance to the nearest strap, and which strap family (for the over-under shade).
 **/
vec2 straps( vec2 l, float n, float theta )
{
    float best = 1e9, fam = 0.0;
    float apo = cos( 3.14159265 / n ); // the inradius: edge midpoints lie on it
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= n )
            break;
        float a = 6.2831853 * ( float( i ) + 0.5 ) / n;
        vec2  m = apo * vec2( cos( a ), sin( a ) ); // the edge's midpoint
        vec2  t = vec2( -sin( a ), cos( a ) );      // along the edge
        for ( int s = 0; s < 2; ++s )
        {
            float sg = s == 0 ? 1.0 : -1.0;
            // the strap leaves the midpoint into the cell, at theta from the edge
            vec2  d = normalize( t * sg * cos( theta ) - vec2( cos( a ), sin( a ) ) * sin( theta ) );
            vec2  v = l - m;
            float along = clamp( dot( v, d ), 0.0, 1.5 );
            float dist = length( v - d * along );
            if ( dist < best )
            {
                best = dist;
                fam = mod( float( i ) + ( s == 0 ? 0.0 : 0.5 ), 2.0 );
            }
        }
    }
    return vec2( best, fam );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sz = 0.12 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    vec2  x = rot2( 0.01 * audioPhase + 0.004 * sceneTime ) * p / sz + vec2( 0.05, 0.03 ) * sceneTime; // the weave
                                                                                                       // drifts and
                                                                                                       // turns
    float theta = 0.35 + 0.35 * sin( 0.03 * audioPhase + 0.02 * sceneTime ) + 0.2;
    float w = 0.07 + 0.07 * clamp( strapP, 0.0, 1.0 );
    float k = max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float now = mod( k, 2.0 ), before = mod( max( audioSectionPrev, 0.0 ), 2.0 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    vec3  col = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        float hex = j == 0 ? now : before;
        float wt = j == 0 ? m : 1.0 - m;
        if ( wt < 0.001 )
            continue;
        vec2  l, id;
        float n;
        if ( hex > 0.5 )
        {
            vec2 a = vec2( 1.0, 1.7320508 );
            vec2 h1 = mod( x, a ) - 0.5 * a, h2 = mod( x - 0.5 * a, a ) - 0.5 * a;
            l = dot( h1, h1 ) < dot( h2, h2 ) ? h1 : h2;
            id = x - l;
            l = rot2( 0.5235988 ) * l / 0.57735; // to circumradius 1, a vertex up
            n = 6.0;
        }
        else
        {
            id = floor( x + 0.5 );
            l = ( x - id ) * 1.4142136;
            l = rot2( 0.7853982 ) * l;
            n = 4.0;
        }
        vec2  s = straps( l, n, theta );
        float strap = 1.0 - smoothstep( w * 0.7, w, s.x );
        float hh = hash21( floor( id * 2.0 + 0.5 ) );
        vec2  uv = p * 0.6 + 0.5 + vec2( hh, fract( hh * 3.1 ) ) * 0.1;
        vec3  photo = imgLod( uv, 0.5 );
        vec3  tone = imgPalette( 0.1 + 0.4 * s.y + 0.03 * audioPhase );
        vec3  field = mix( photo, tone, 0.45 - 0.4 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.55 + 0.6 * hh );
        vec3  band = mix( tone, vec3( 1.0, 0.95, 0.85 ), 0.55 ) * ( s.y > 0.5 ? 1.25 : 0.85 )
                     * ( 0.8 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
        float edge = smoothstep( w * 0.7, w * 0.55, s.x ) * ( 1.0 - smoothstep( w * 0.4, w * 0.2, s.x ) );
        vec3  c = mix( field, band, strap ) * ( 1.0 - 0.6 * edge );
        col += wt * c;
    }
    finish( col );
}
