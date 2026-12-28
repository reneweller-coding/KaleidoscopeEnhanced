#version 330 core
/*****************************************************************************\
 *                              ColourLamellae.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLOUR LAMELLAE: three pictures on one relief.
 *
 *  Thin coloured fins stand upright on a painted ground; the first picture is painted on the ground between them,
 *  the second on their left sides, the third on their right sides.  Which of them is seen depends on the angle of
 *  view alone, and that changes over the plane and with the eye that wanders before it: large shapes come out of
 *  the strips, mix with others and vanish.  The fins let light through, so each throws its colour on the ground
 *  beside it, and there colours stand that nobody painted.  The geometry is true: every ray is followed from the
 *  eye down between the fins.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the shapes of the three pictures glide (integrated)
 *    audioBassSlow -> the fins rise, and hide more of the ground
 *    audioSwell    -> the shapes grow
 *
 *  Knobs: pitchP (how close the fins stand), heightP (how high they are), slantP (how far the fins lean on the
 *  wall), hueP.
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

uniform float pitchP;  ///< Pitch knob, 0..1.
uniform float heightP; ///< Height knob, 0..1.
uniform float slantP;  ///< Slant knob: how far the fins lean on the wall.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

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

/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the
 * picture's mean by no more than a ninth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull goes by the sine of the way between the two hues: nothing when they are the same or opposite, so it never
 * flips.  famHue() beside a mirror world works the same way about the hue knob; here the hue is the appearance's own
 * and the harmony moves it only a little, since every colour of the frame hangs on it.
 **/
float steadyHue()
{
    vec3  a = textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, b = textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb;
    float own = 6.2831853 * fract( 7.3 * pitchP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  One of the three pictures: large flat shapes that glide.
 *
 * @param q      The place on the wall. (in)
 * @param which  The picture: 0 the ground, 1 the left sides, 2 the right sides. (in)
 * @param odd    0 or 1: which of the two colours this strip has. (in)
 * @param way    How far the shapes have glided. (in)
 * @param h      The family's hue. (in)
 * @param grow   How large the shapes are, about 1. (in)
 *
 * @return
 *   The colour.
 *
 * Like the ground of a print it holds only pure colours; two of them take turns from fin to fin, and the eye mixes
 * them.  Every picture has shapes and ground in opposite hues, one light and one dark: whichever of the three wins the
 * frame, the frame is never of one colour.
 **/
vec3 paintedAt( vec2 q, int which, float odd, float way, float h, float grow )
{
    float s;
    vec3  a, b;
    if ( which == 0 )
    { // rings about wandering middles
        vec2 g = q * 0.95 + vec2( 0.11 * way, 0.05 * way );
        g.y += 0.5 * mod( floor( g.x ), 2.0 );
        vec2 f = fract( g ) - 0.5;
        s = smoothstep( 0.006, -0.006, abs( length( f ) / grow - 0.27 ) - 0.13 );
        a = hsv2rgb( vec3( fract( h + 0.55 + 0.05 * odd ), 0.85, 0.2 + 0.25 * odd ) );
        b = odd > 0.5 ? mix( vec3( 1.0, 0.95, 0.85 ), hsv2rgb( vec3( fract( h + 0.1 ), 0.6, 1.0 ) ), 0.25 )
                      : hsv2rgb( vec3( fract( h + 0.12 ), 0.85, 1.0 ) );
    }
    else if ( which == 1 )
    { // broad waves
        float w = q.y + 0.14 * sin( 3.1 * q.x + 0.5 * way ) + 0.16 * way;
        s = smoothstep( -0.03, 0.03, sin( 7.5 * w ) + 1.2 * ( grow - 1.0 ) );
        a = hsv2rgb( vec3( fract( h - 0.05 + 0.07 * odd ), 0.92, 0.95 - 0.35 * odd ) );
        b = odd > 0.5 ? mix( vec3( 0.9, 0.97, 1.0 ), hsv2rgb( vec3( fract( h + 0.45 ), 0.6, 1.0 ) ), 0.35 )
                      : hsv2rgb( vec3( fract( h + 0.45 ), 0.7, 0.85 ) );
    }
    else
    { // lozenges
        vec2 g = rot2( 0.7853982 ) * q * 1.5 + vec2( -0.13 * way, 0.09 * way );
        vec2 f = abs( fract( g ) - 0.5 );
        s = smoothstep( 0.008, -0.008, max( f.x, f.y ) - 0.34 * grow );
        a = hsv2rgb( vec3( fract( h + 0.6 - 0.05 * odd ), 0.86, 0.62 - 0.3 * odd ) );
        b = odd > 0.5 ? hsv2rgb( vec3( fract( h + 0.02 ), 0.88, 0.95 ) )
                      : hsv2rgb( vec3( fract( h + 0.11 ), 0.75, 1.0 ) );
    }
    float l = min( luma( richOf( 0.5 + 0.55 * q + vec2( 0.31, 0.17 ) * float( which ) + 0.03 * way, 2.6 ) ), 2.0 );
    return mix( a, b, s ) * ( 0.74 + 0.36 * l );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float lean = 0.7 * ( clamp( slantP, 0.0, 1.0 ) - 0.5 );
    vec2  q = rot2( lean ) * p; // the fins stand along q.y
    float pitch = 0.045 + 0.025 * clamp( pitchP, 0.0, 1.0 );
    float way = 0.55 * sceneTime + 1.1 * audioAdvance, fh = steadyHue();
    float drift = 0.012 * sceneTime, grow = 0.85 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float x = q.x + drift;
    float t = 0.16 * sceneTime + 0.2 * audioAdvance;
    vec2  eye = vec2( 0.75 * sin( t + 5.0 * pitchP ), 0.6 ); // before the wall, and how far away
    // the ray's slope: from the eye's place, and from the wall itself, which bends to and fro in long waves
    float m = 0.75 * ( q.x - eye.x ) / eye.y + 0.85 * sin( 2.6 * q.y + 1.9 * q.x + 0.21 * way )
              + 0.4 * sin( 3.7 * q.x - 2.2 * q.y - 0.13 * way );
    m /= sqrt( 1.0 + 0.2 * m * m ); // never so flat that a ray would pass more than five fins
    float tall = pitch * ( 0.75 + 0.6 * clamp( heightP, 0.0, 1.0 ) + 0.75 * clamp( audioBassSlow, 0.0, 1.0 ) );
    float thick = 0.09 * pitch, px = 1.0 / resolution.y;
    // the fins a ray may meet, from the top down: the one it meets highest hides all others
    float k0 = floor( x / pitch ), side = m > 0.0 ? 1.0 : -1.0;
    float top_z = -1.0, at_k = 0.0, soft = 0.0;
    for ( int i = 0; i < 5; ++i )
    {
        float k = m > 0.0 ? k0 - float( i ) : k0 + 1.0 + float( i );
        float h = tall;
        float z = ( x - k * pitch ) / ( abs( m ) > 1e-3 ? m : side * 1e-3 );
        if ( z >= 0.0 && z < h && z > top_z )
        {
            top_z = z;
            at_k = k;
            soft = smoothstep( 0.0, abs( px / max( abs( m ), 0.05 ) ) * 1.5, h - z );
        }
    }
    // the ground: its own picture, stained by the light that came through the fins on both sides
    float in1 = x / pitch - k0;
    float odd = mod( k0, 2.0 );
    vec3  left = paintedAt( vec2( k0 * pitch - drift, q.y ), 2, odd, way, fh, grow ),
          right = paintedAt( vec2( ( k0 + 1.0 ) * pitch - drift, q.y ), 1, 1.0 - odd, way, fh, grow );
    vec3  floor1 = paintedAt( q, 0, odd, way, fh, grow );
    float cast_left = smoothstep( 0.75, 0.0, in1 ), cast_right = smoothstep( 0.55, 0.0, 1.0 - in1 );
    vec3  col = floor1 * ( 1.0 - 0.45 * cast_left - 0.35 * cast_right ) + 0.5 * left * cast_left
                + 0.45 * right * cast_right;
    col *= 0.4 + 0.6 * smoothstep( 0.0, 0.3, min( in1, 1.0 - in1 ) );
    if ( top_z >= 0.0 )
    {
        // a side is painted with its own slice of the picture, so the picture closes up when only sides are seen
        vec3 fin = paintedAt( vec2( ( at_k + side * ( top_z / tall - 0.5 ) ) * pitch - drift, q.y ), m > 0.0 ? 1 : 2,
                              mod( at_k, 2.0 ), way, fh, grow );
        fin *= 0.35 + 0.85 * smoothstep( 0.0, tall, top_z ); // deep down it is darker
        col = mix( col, fin, soft );
    }
    // the fins' upper edges
    float up = ( x - m * tall ) / pitch, rim = abs( up - floor( up + 0.5 ) ) * pitch;
    col = mix( col, famLight( fh, 0.5, 0.75 ) * 0.95, smoothstep( 0.5 * thick + px, 0.5 * thick - px, rim ) * 0.85 );
    finish( col );
}
