#version 330 core
/*****************************************************************************\
 *                              ScrollPockets.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCROLL POCKETS: the inside of a scroll compressor, over the whole picture.
 *
 *  Two spiral walls stand in each other; one stands still, the other goes round in a small circle without ever
 *  turning, and where the two touch they shut crescent-shaped pockets between them.  With every round each pocket
 *  slides one turn further inwards, narrower and narrower, and new ones close outside: a whirl in which nothing
 *  rotates.  Every pocket holds a piece of the photo's world of its own and takes it along, pressed together on the
 *  way.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance, audioPhase -> the round of the moving spiral (integrated)
 *    audioSwell               -> the walls grow thinner: wider pockets
 *    audioBassSlow            -> how far the pockets bulge
 *
 *  Knobs: armsP (one to three spirals side by side), pitchP (how wide the channels are), wallP (how thick the walls
 *  are), hueP.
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

uniform float armsP;  ///< Arms knob: one to three spirals side by side, 0..1.
uniform float pitchP; ///< Pitch knob, 0..1.
uniform float wallP;  ///< Wall knob: how thick the walls are, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() - 0.09 * vec2( cos( 0.021 * sceneTime + 6.2831853 * startSeed.x ), sin( 0.017 * sceneTime ) );
    float arms = 1.0 + floor( 2.99 * clamp( armsP, 0.0, 1.0 ) );
    float pitch = 0.23 + 0.11 * clamp( pitchP, 0.0, 1.0 );
    float slope = arms * pitch / 6.2831853; // how far a wall climbs per radian
    float wall = pitch * ( 0.075 + 0.05 * clamp( wallP, 0.0, 1.0 ) - 0.03 * clamp( audioSwell, 0.0, 1.0 ) );
    float orbit = 0.5 * pitch - wall; // so far the moving spiral goes until it touches
    float run = 0.32 * sceneTime + 0.52 * audioAdvance + 0.2 * audioPhase + 6.2831853 * startSeed.y;
    vec2  e = orbit * vec2( cos( run ), -sin( run ) );
    float th = atan( p.y, p.x ), r = length( p );
    vec2  m = p - e;
    float tm = atan( m.y, m.x ), rm = length( m );
    tm += 6.2831853 * floor( ( th - tm ) / 6.2831853 + 0.5 ); // on the same turn as the standing one
    float f = ( r - slope * th ) / pitch, g = ( rm - slope * tm ) / pitch + 0.5;
    float steep = 1.0 / sqrt( 1.0 + pow( slope / max( r, 0.02 ), 2.0 ) ),
          steep_m = 1.0 / sqrt( 1.0 + pow( slope / max( rm, 0.02 ), 2.0 ) );
    float d_f = abs( fract( f + 0.5 ) - 0.5 ) * pitch * steep, d_g = abs( fract( g + 0.5 ) - 0.5 ) * pitch * steep_m;
    float lane = floor( f ), side = floor( g ) - lane; // 0: below the moving wall, 1: above it
    float strand = lane - arms * floor( ( lane + 0.5 ) / arms );
    float along = th + 6.2831853 * floor( ( lane + 0.5 ) / arms ); // the angle, counted on along the channel
    float shut = side < 0.5 ? 0.5 : 0.0;                           // where the pocket's two ends are
    float w = ( along + run ) / 6.2831853 - shut;
    float id = floor( w ), s = fract( w ); // the pocket, and the place along it
    float who = id * 3.0 + strand + 17.0 * side;
    // across the pocket: 0 at the standing wall, 1 at the moving one
    float a = d_f / max( d_f + d_g, 1e-4 );
    float room = d_f + d_g - 2.0 * wall;
    float px = 1.0 / resolution.y;
    float fh = famHue();
    vec2  own = vec2( hash11( who * 0.37 + 1.3 ), hash11( who * 0.71 + 5.1 ) );
    // the pocket's picture goes along with the pocket's middle and turns with it, unstretched: laid along the channel
    // it was drawn out five times, and every small jerk of the running world with it
    float mid_r = slope * ( 6.2831853 * ( id + 0.5 + shut ) - run ) + ( strand + 0.5 ) * pitch;
    vec2  turned = vec2( cos( run ) * p.x - sin( run ) * p.y, sin( run ) * p.x + cos( run ) * p.y );
    float dense = 0.55 + 0.6 * exp( -3.0 * max( mid_r, 0.0 ) ); // smaller, the nearer the middle
    vec2  uv = own + dense * ( turned - mid_r * vec2( shut > 0.25 ? 1.0 : -1.0, 0.0 ) );
    vec3  photo = richOf( uv, clamp( log2( 1024.0 * dense / resolution.y ) + 0.9, 0.8, 4.0 ) );
    vec3  tint = side < 0.5 ? famCol( fh, 0.1 + 0.8 * hash11( who + 0.7 ) )
                            : famCol( fract( fh + 0.45 ), 0.1 + 0.8 * hash11( who + 0.2 ) );
    vec3  col = mix( photo, tint * ( 0.3 + 1.0 * luma( photo ) ), 0.62 );
    float press = smoothstep( 0.75, 0.05, r ); // nearer the middle the pockets are tighter, and glow
    col *= 0.66 + 0.6 * press;
    float bulge = 4.0 * a * ( 1.0 - a ); // the filling stands up between the walls
    col *= 0.42 + ( 0.62 + 0.3 * clamp( audioBassSlow, 0.0, 1.0 ) ) * sqrt( max( bulge, 0.0 ) );
    col *= smoothstep( 0.0, 0.05, s ) * smoothstep( 1.0, 0.95, s ) * 0.4 + 0.6;
    col *= 0.45 + 0.55 * smoothstep( 0.0, 0.035, room );
    // the walls: a standing one of dark metal, a moving one that catches the light
    vec2  n_f = r > 1e-3 ? p / r : vec2( 1.0, 0.0 ), n_g = rm > 1e-3 ? m / rm : vec2( 1.0, 0.0 );
    vec2  lamp = vec2( -0.55, 0.835 );
    float up_f = ( fract( f + 0.5 ) - 0.5 ) * pitch / wall, up_g = ( fract( g + 0.5 ) - 0.5 ) * pitch / wall;
    vec3  m_f = mix( famLight( fh, 0.5, 0.25 ), photo, 0.25 )
                * ( 0.36 + 0.34 * dot( n_f, lamp ) * clamp( up_f, -1.0, 1.0 ) );
    vec3 m_g = famLight( fract( fh + 0.08 ), 0.5, 0.6 ) * ( 0.78 + 0.42 * dot( n_g, lamp ) * clamp( up_g, -1.0, 1.0 ) );
    col = mix( col, m_f, smoothstep( wall + px, wall - px, d_f ) );
    col = mix( col, m_g, smoothstep( wall + px, wall - px, d_g ) );
    col = mix( col, m_g * 1.1, smoothstep( 1.3 * wall, 0.9 * wall, min( r, rm ) ) );
    finish( col );
}
