#version 330 core
/*****************************************************************************\
 *                              LuminoReflectorScreen.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LUMINO REFLECTOR SCREEN: after Nicolas Schoeffer's Lumino: a perforated, mirroring sculpture turns in front of
 *  coloured lamps, and on a translucent screen flowing shadows and reflections appear.
 *
 *  Each lamp throws the sculpture's shadow onto the screen from its own place, so the shadows are the sculpture's
 *  pattern, scaled and offset per lamp, overlapping in the lamps' colours; the mirror plates send bright streaks
 *  across.  The sculpture is a turning set of plates with holes, seen through each lamp's projection.  The lamps'
 *  colours are shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the lamps' colours change with the chord changes (cross-faded)
 *    audioAdvance     -> the sculpture turns (integrated)
 *    audioSwell       -> the reflections' brightness
 *
 *  Knobs: plateP (how many plates), holeP (how open the plates are), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float plateP; ///< Plate knob: how many plates, 0..1.
uniform float holeP;  ///< Hole knob: how open the plates are, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * It glides with the photos' cross-fade and never jumps.
 **/
float famHue()
{
    vec3 b = imgLod(
        vec2( 0.5 ) + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ), 7.0 );
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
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
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7, 1.0 ) );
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

/**  The sculpture's transmission seen from a lamp: plates turning about the centre, each with a row of holes.
 *
 * @param q       The point in the lamp's projection. (in)
 * @param plates  How many plates. (in)
 * @param open    How open the holes are. (in)
 * @param turn    The sculpture's turn. (in)
 * @param refl    Returns the plates' reflection streak. (out)
 *
 * @return
 *   How much of the lamp's light passes (0..1).
 **/
float sculpture( vec2 q, float plates, float open, float turn, out float refl )
{
    float pass = 1.0;
    refl = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        if ( fi >= plates )
            break;
        float a = turn * ( 0.7 + 0.2 * fi ) + 1.1 * fi;
        vec2  r = rot2( a ) * q;
        // a plate: a long strip seen edge-on as it turns; holes along it
        float w = 0.08 + 0.18 * abs( cos( a * 1.3 + fi ) );
        float on_plate = smoothstep( w, w - 0.02, abs( r.y ) ) * smoothstep( 0.75, 0.7, abs( r.x ) );
        float holes = smoothstep( open, open - 0.06,
                                  length( vec2( fract( r.x * 6.0 + fi * 0.3 ) - 0.5, r.y / max( w, 0.05 ) * 0.5 ) ) );
        pass *= 1.0 - on_plate * ( 1.0 - holes );
        refl += on_plate * pow( abs( sin( a * 1.3 + fi ) ), 8.0 );
    }
    return pass;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float plates = 3.0 + 3.0 * clamp( plateP, 0.0, 1.0 );
    float open = 0.18 + 0.2 * clamp( holeP, 0.0, 1.0 );
    float turn = 0.05 * sceneTime + 0.2 * audioAdvance;
    vec3  col = vec3( 0.0 );
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L );
        vec2  lamp = 0.35 * vec2( cos( 2.0944 * fl + 0.4 ), sin( 2.0944 * fl + 0.4 ) );
        vec2  q = ( p - lamp * 0.6 ) * ( 0.9 + 0.15 * fl );
        float refl;
        float pass = sculpture( q, plates, open, turn, refl );
        vec3 lamp_col = mix( famCol( fh, fract( 0.33 * ( fl + hk ) ) ), famCol( fh, fract( 0.33 * ( fl + hk + 1.0 ) ) ),
                             hm );
        col += lamp_col * pass * 0.45 * exp( -dot( p - lamp, p - lamp ) * 0.8 );
        col += famLight( fh, 0.5, 0.7 ) * refl * 0.12 * ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) );
    }
    // the screen: translucent, a soft falloff to its rim
    col *= smoothstep( 1.3, 0.5, length( p * vec2( 0.8, 1.0 ) ) );
    finish( col );
}
