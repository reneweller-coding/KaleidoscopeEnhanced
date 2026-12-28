#version 330 core
/*****************************************************************************\
 *                              VicinalSteps.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VICINAL STEPS: a crystal that grows, seen from above.
 *
 *  Its face is a little tilted against the lattice, so it is a stair of terraces, each one block high; the blocks
 *  join at the edges of the steps, and so the edges flow across the whole plane, bunch up, part, run round hollows,
 *  and here and there an island opens on a terrace, spreads and meets the edge.  Nothing is laid on: every column's
 *  height is the whole part of a gliding, waved surface, and a column that is due rises by one block in its own
 *  time.  Seen along the space diagonal the picture is a tiling by rhombi in three directions.  Every terrace is
 *  one large piece of the photo's world.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the growth (integrated)
 *    audioSwell     -> how high the hollows and islands of the surface reach: more steps, deeper pits
 *    audioBassSlow  -> how long a block takes to rise: a soft ramp of blocks before every edge
 *
 *  Knobs: sizeP (the blocks' size), tiltP (how many steps), wildP (how broad the waves are), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP; ///< Size knob, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
uniform float wildP; ///< Wild knob: how broad the waves are, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

uniform vec3 startSeed; ///< Three random numbers of this appearance.
/**  The gliding surface that the columns count.
 *
 * @param c  The column. (in)
 *
 * @return
 *   The surface's height over the column, in blocks.
 **/
float surfaceAt( vec2 c )
{
    float tilt = 0.24 + 0.2 * clamp( tiltP, 0.0, 1.0 );
    float wide = 0.72 - 0.26 * clamp( wildP, 0.0, 1.0 );
    float t = 0.045 * sceneTime + 0.09 * audioAdvance;
    float high = 1.0 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    float w = sin( wide * dot( c, vec2( 1.0, 0.31 ) ) + 1.1 * t + 6.2831853 * startSeed.x )
              + sin( wide * dot( c, vec2( -0.42, 0.93 ) ) - 0.9 * t + 6.2831853 * startSeed.y )
              + 0.7 * sin( wide * dot( c, vec2( 0.74, -0.83 ) ) * 0.77 + 0.7 * t + 1.0 );
    return 0.62 * high * w - tilt * ( 1.5 * c.x + 0.5 * c.y ) + 0.16 * sceneTime + 0.42 * audioAdvance;
}

/**  A column: how high it stands now.
 *
 * @param c  The column. (in)
 *
 * @return
 *   x the height of its top, y the level it left or stands on, z how far it is on the way to the next, 0..1.
 **/
vec3 columnAt( vec2 c )
{
    float h = surfaceAt( c ), k = floor( h );
    float slow = 0.3 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 );
    float up = smoothstep( 1.0 - slow, 1.0, h - k );
    return vec3( k + up, k, up );
}

/**  The picture and the colour of a level.
 *
 * @param uv   The place on the level. (in)
 * @param k    The level. (in)
 * @param lod  The level of detail. (in)
 * @param fh   The colour family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 levelLook( vec2 uv, float k, float lod, float fh )
{
    float m = k - 4.0 * floor( k / 4.0 );
    vec3  photo = richOf( vec2( hash11( k * 0.37 + 0.2 ), hash11( k * 0.71 + 3.1 ) ) + uv, lod );
    vec3  tint = m < 0.5 ? famLight( fh, 0.4, 0.7 ) : m < 1.5 ? famCol( fh, 0.1 )
                                                  : m < 2.5   ? famCol( fract( fh + 0.45 ), 0.6 ) * 0.9
                                                              : famCol( fract( fh + 0.12 ), 0.9 );
    return mix( photo, tint * ( 0.2 + 1.2 * luma( photo ) ), 0.55 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float many = 8.6 - 2.8 * clamp( sizeP, 0.0, 1.0 ); // block edges over the screen's height
    vec2  p = screenP() * many + vec2( 0.05 * sceneTime, -0.13 * sceneTime - 0.2 * audioAdvance );
    // the ray of this pixel: the points base + s (1, 1, 1)
    float a = p.x / 0.8660254, b = -2.0 * p.y;
    vec2  base = 0.5 * vec2( b + a, b - a );
    // it starts above the highest that the surface can reach there
    float tilt = 0.24 + 0.2 * clamp( tiltP, 0.0, 1.0 );
    float top = 0.62 * ( 1.0 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) ) * 2.7 + 0.16 * sceneTime + 0.42 * audioAdvance
                + 1.0;
    float s = ( top - tilt * dot( base, vec2( 1.5, 0.5 ) ) ) / ( 1.0 + 2.0 * tilt ) + 0.6;
    vec2  c = floor( base + s );
    int   face = 0; // 0 the top, 1 the side toward x, 2 the side toward y
    vec3  h = vec3( 0.0 );
    for ( int i = 0; i < 22; ++i )
    {
        h = columnAt( c );
        if ( h.x >= s )
            break; // the ray came in through its side
        vec2  out1 = c - base;
        float next = max( out1.x, out1.y );
        if ( h.x >= next )
        {
            face = 0;
            s = h.x;
            break;
        }
        s = next;
        if ( out1.x > out1.y )
        {
            c.x -= 1.0;
            face = 1;
        }
        else
        {
            c.y -= 1.0;
            face = 2;
        }
    }
    vec2  g = base + s; // the place on the lattice
    vec2  f = g - c;
    float fh = famHue(), px = many / resolution.y;
    float uv_scale = 0.105;
    float lod = clamp( log2( 1024.0 * uv_scale * px ) + 0.6, 0.4, 5.0 );
    vec3  col;
    vec2  e; // the place on the face, 0..1 both ways
    if ( face == 0 )
    {
        vec3 low = levelLook( uv_scale * g, h.y, lod, fh ),
             up = levelLook( uv_scale * g, float( int( h.y ) + 1 ), lod, fh );
        col = mix( low, up, h.z ) * 1.12;
        e = f;
        // the walls behind throw their shade on the terrace
        float bx = columnAt( c - vec2( 1.0, 0.0 ) ).x - h.x, by = columnAt( c - vec2( 0.0, 1.0 ) ).x - h.x,
              bd = columnAt( c - vec2( 1.0, 1.0 ) ).x - h.x;
        float shade = clamp( bx, 0.0, 1.5 ) * exp( -2.6 * f.x ) + clamp( by, 0.0, 1.5 ) * exp( -2.6 * f.y )
                      + 0.6 * clamp( bd, 0.0, 1.5 ) * exp( -2.6 * length( f ) );
        col *= 1.0 / ( 1.0 + 1.3 * shade );
    }
    else
    {
        float k = ceil( s - 1e-3 ); // the block of the wall
        e = vec2( face == 1 ? f.y : f.x, s - k + 1.0 );
        vec3 look1 = levelLook( uv_scale * vec2( face == 1 ? c.y + f.y : c.x + f.x, 1.3 * s ), k, lod, fh );
        col = look1 * ( face == 1 ? 0.3 : 0.62 );
        col *= 0.55 + 0.45 * smoothstep( 0.0, 0.9, h.x - s < 0.0 ? 0.0 : 1.0 - 0.6 * smoothstep( 0.0, 2.0, h.x - s ) );
    }
    // the blocks' softly broken edges
    vec2  d = min( e, 1.0 - e );
    float rim = min( d.x, d.y );
    vec2  toward = d.x < d.y ? vec2( e.x < 0.5 ? -1.0 : 1.0, 0.0 ) : vec2( 0.0, e.y < 0.5 ? -1.0 : 1.0 );
    float edge = 1.0 - smoothstep( 0.02, 0.11, rim );
    col *= 1.0 + 0.4 * edge * ( face == 0 ? dot( toward, vec2( -0.75, -0.65 ) ) : toward.y );
    col *= 0.45 + 0.55 * smoothstep( 0.0, 0.02 + 1.3 * px, rim );
    finish( col );
}
