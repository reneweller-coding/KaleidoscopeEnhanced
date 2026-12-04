#version 330 core
/*****************************************************************************\
 *                              LaserConeTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LASER CONE TUNNEL: a tunnel of laser light in haze, as in a club: sheets of laser fanned out of many beams form
 *  a turning polygon round the flight, two cones of light open from the far end, and the whole tunnel narrows as
 *  the music swells; it turns with the tempo.
 *
 *  A sheet is a plane beside the flight: a ray meets it at the depth where its distance is reached, and the haze
 *  there glows by how steeply the ray crosses it; the beams within a sheet are stripes across it, scanning.  A cone
 *  from the far apex is met at one depth for every distance from the middle.  The polygon turns by the beats
 *  counted in a small field of the scene's own (a turn every sixteen beats), which also smooths the swell for the
 *  narrowing.  Two shades of one colour family from the photo, alternating.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase -> the tunnel turns with the tempo (beats counted)
 *    audioSwell     -> the tunnel narrows (smoothed)
 *    audioAdvance   -> the flight (integrated)
 *    audioOnset     -> the haze flashes softly (light)
 *
 *  Knobs: sheetP (how many sheets), beamP (how many beams a sheet has), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.

uniform float sheetP; ///< Sheet knob: how many sheets, 0..1.
uniform float beamP;  ///< Beam knob: how many beams a sheet has, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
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


/**  The state pass: the beats counted by summing the beat phase's steps, and the swell smoothed.
 *
 * @return
 *   x the beats so far, y the last beat phase, z the smoothed swell, 1.
 **/
vec4 stateStep()
{
    float bp = clamp( audioBeatPhase, 0.0, 1.0 ), sw = clamp( audioSwell, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( 0.0, bp, sw, 1.0 );
    vec4  old = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float d = fract( bp - old.y + 1.0 );
    if ( d > 0.5 )
        d = 0.0;
    return vec4( mod( old.x + d, 4096.0 ), bp, mix( old.z, sw, 0.02 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float fh = famHue();
    float fly = 0.3 * sceneTime + 1.1 * audioAdvance;
    vec4  st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float dl = fract( clamp( audioBeatPhase, 0.0, 1.0 ) - st.y + 1.0 );
    float beats = st.x + ( dl < 0.5 ? dl : 0.0 ); // the count carried on to this frame
    float NS = floor( 5.0 + 3.0 * clamp( sheetP, 0.0, 1.0 ) );
    float nb = 6.0 + 10.0 * clamp( beamP, 0.0, 1.0 );
    float dist = 0.5 * ( 1.0 - 0.35 * st.z ); // the polygon's inradius
    float rot = 6.2831853 * beats / 16.0;
    vec3  l_a = famLight( fh, 0.25, 0.6 ), l_b = famLight( fh, 0.75, 0.6 );
    float rlen = sqrt( dot( p, p ) + 1.0 );
    vec3  col = vec3( 0.0 );
    // the nearest sheet is the tunnel's wall and shows its polygon; the sheets behind it glow fainter
    float zmin = 1e9;
    for ( int i = 0; i < 8; ++i )
    {
        float an = rot + float( i ) * 6.2831853 / NS;
        float np = dot( vec2( cos( an ), sin( an ) ), p );
        if ( float( i ) < NS && np > 0.0 )
            zmin = min( zmin, dist / np );
    }
    for ( int i = 0; i < 8; ++i )
    {
        float fi = float( i );
        if ( fi >= NS )
            break;
        float an = rot + fi * 6.2831853 / NS;
        vec2  n = vec2( cos( an ), sin( an ) );
        float np = dot( n, p );
        if ( np <= 0.0 )
            continue;
        float z = dist / np; // where the ray meets this sheet
        if ( z > 40.0 )
            continue;
        float side = dot( vec2( -n.y, n.x ), p ) * z; // across the sheet
        float beams = pow( 0.5 + 0.5 * cos( 6.2831853 * ( side * nb * 0.5 + 0.3 * beats ) ), 16.0 );
        // the scan lines: rings along the flight, drawn as polygons where the sheets are the wall
        float u = ( z + fly ) / 1.2;
        float du = z * z / ( dist * 1.2 ) / resolution.y;
        float scan = exp( -pow( ( 0.5 - abs( fract( u ) - 0.5 ) ) / ( 1.5 * du + 0.01 ), 2.0 ) );
        float front = 0.3 + 0.7 * exp( -( z - zmin ) * 1.5 );
        float steep = min( rlen / ( np * 25.0 ), 1.0 ); // grazing rays gather more haze
        float fade = exp( -0.07 * z );
        col += ( mod( fi, 2.0 ) < 0.5 ? l_a : l_b ) * ( beams * 0.18 + 0.06 + 1.1 * scan ) * ( 0.3 + steep ) * fade
               * front;
    }
    // two cones opening from the far apex
    float r = length( p );
    for ( int c = 0; c < 2; ++c )
    {
        float tb = c == 0 ? 0.08 : 0.16; // the cones' half-angle tangents
        float Z0 = 30.0;
        float z = Z0 * tb / ( r + tb );
        float a = atan( p.y, p.x ) - rot * ( c == 0 ? 0.5 : -0.5 );
        float beams = pow( 0.5 + 0.5 * cos( a * ( c == 0 ? 12.0 : 18.0 ) ), 16.0 );
        col += ( c == 0 ? l_b : l_a ) * beams * exp( -0.07 * z ) * 0.5 * smoothstep( 0.0, 0.05, r );
    }
    col += mix( l_a, l_b, 0.5 ) * ( 0.04 + 0.08 * clamp( audioOnset, 0.0, 1.0 ) ) * exp( -r * 1.5 ); // the haze
    col += mix( l_a, l_b, 0.5 ) * exp( -r * 12.0 ) * 0.6;                                            // the far apex
    finish( col );
}
