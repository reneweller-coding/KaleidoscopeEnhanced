#version 330 core
/*****************************************************************************\
 *                              DipolePartners.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIPOLE PARTNERS: whirls that turn opposite ways go in pairs: each carries the other along, and the pair runs
 *  straight across the plane, like a mushroom seen from above.
 *
 *  When two pairs run into each other they change partners, and the new pairs leave in new directions; a slanting
 *  blow only bends their ways.  Six whirls move by exactly that law, each driven by all the others, on a plane that
 *  closes on itself at its borders.  The fluid takes the photo's world and broad coloured bands along, and rolls
 *  them into caps and stems and long bridges; slowly the fresh pattern comes up again below, so nothing ends as
 *  mush.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioLevel    -> the whirls' strength, and with it the pace of the whole dance (integrated in the field)
 *    audioAdvance  -> the bands move on through the fluid (integrated)
 *    audioBassSlow -> how much of the plane the light bands take
 *    audioSwell    -> how high the bands stand
 *
 *  Knobs: bandP (how many bands), freshP (how soon the fresh pattern returns), hueP.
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

uniform float bandP;  ///< Band knob, 0..1.
uniform float freshP; ///< Fresh knob: how soon the fresh pattern returns.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 216 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The field filtered at a coordinate in cells (linear, wrapped).
 *
 * @param c  The coordinate in cells (cell centres at .5). (in)
 *
 * @return
 *   The interpolated state.
 *
 * Outside the state pass it lies between the step before and the newest by the share of the next step already due
 * (stateFrac): the field takes its steps at its own rate, and shown as the newest alone it moved on unevenly -- one
 * step in one frame, two in the next (WaveSpeedPhotoTank, the shimmer measure 0.85 on the catalogue bench, 04.12.2026).
 **/
vec4 stLin( vec2 c )
{
    vec4 now = texture( texState, c / stateRes );
    return statePass == 1 ? now : mix( texture( texStatePrev, c / stateRes ), now, clamp( stateFrac, 0.0, 1.0 ) );
}
/**  Where the screen shows the field: a screen point (screenP()) mapped to field cells, the field's height filling
 * the screen's height divided by zoom; the field repeats beyond it.
 *
 * @param p     The screen point. (in)
 * @param zoom  How many field heights the screen shows. (in)
 *
 * @return
 *   The coordinate in cells.
 **/
vec2 stView( vec2 p, float zoom )
{
    return ( p * zoom + vec2( 0.5 * stateRes.x / stateRes.y, 0.5 ) ) * stateRes.y;
}
/**  The photo carried by a flow, one step (state pass).
 *
 * @param vel    The fluid's displacement at this cell this step, in cells. (in)
 * @param fresh  The share pulled back toward the plain photo this step. (in)
 *
 * @return
 *   The new displacement (rg) and the carried b, a.
 *
 * The field's rg hold the displacement D = uv - x / H of the photo coordinate each cell shows: periodic where uv itself
 * is not, so the torus has no seam.  Moving the fluid by vel gives D_new(x) = D(x - vel) - vel / H (traced back,
 * linearly filtered); fresh pulls it back toward the plain photo.  b and a travel along with the fluid.
 **/
vec4 stCarry( vec2 vel, float fresh )
{
    vec4 c = stLin( vec2( stCell() ) + 0.5 - vel );
    c.rg = ( c.rg - vel / stateRes.y ) * ( 1.0 - fresh );
    return c;
}
/**  The photo coordinate the frame shows at a field coordinate (a field carried by stCarry()).
 *
 * @param cc  The coordinate in cells. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 stUV( vec2 cc )
{
    return cc / stateRes.y + stLin( cc ).rg;
}
/**  The mip level for a carried photo: how much the map stretches one screen pixel (strands finer than a pixel are
 * averaged, not aliased).
 *
 * @param cc      The coordinate in cells. (in)
 * @param cellPx  Screen pixels per cell. (in)
 *
 * @return
 *   The mip level, 0..6.
 **/
float stLod( vec2 cc, float cellPx )
{
    vec2 d0 = stLin( cc ).rg;
    vec2 ux = stLin( cc + vec2( 1.0, 0.0 ) ).rg - d0 + vec2( 1.0 / stateRes.y, 0.0 );
    vec2 uy = stLin( cc + vec2( 0.0, 1.0 ) ).rg - d0 + vec2( 0.0, 1.0 / stateRes.y );
    return clamp( log2( max( max( length( ux ), length( uy ) ) * 1024.0 / max( cellPx, 1e-3 ), 1.0 ) ), 0.0, 6.0 );
}

uniform vec3 startSeed;  ///< Three random numbers of this appearance.
const int    Whirls = 6; ///< Three pairs.

/**  The velocity a whirl gives, on a plane that repeats after one height up and after stateRes.x / stateRes.y across.
 *
 * @param d     From the whirl to the place, in field heights. (in)
 * @param core  The size of its core. (in)
 *
 * @return
 *   The velocity for a whirl of strength one.
 **/
vec2 whirlFlow( vec2 d, float core )
{
    float wide = stateRes.x / stateRes.y;
    d.x -= wide * floor( d.x / wide + 0.5 );
    float a = 6.2831853 * d.x, b = 6.2831853 * d.y;
    float down = cosh( a ) - cos( b ) + 0.5 * pow( 6.2831853 * core, 2.0 );
    return 0.5 * vec2( -sin( b ) / down, sinh( a ) / down - 2.0 * d.x / wide );
}

/**  Where a whirl is, from the field's store.
 *
 * @param k  Which. (in)
 *
 * @return
 *   Its place, in field heights.
 **/
vec2 whirlAt( int k )
{
    return texelFetch( texState, ivec2( k, 0 ), 0 ).ba;
}

/**  A whirl's strength.
 *
 * @param k  Which: even ones turn left, odd ones right. (in)
 *
 * @return
 *   The strength.
 **/
float whirlForce( int k )
{
    return ( k % 2 == 0 ? 1.0 : -1.0 ) * 0.2;
}

/**  One step of the field: the world's displacement is carried, and the first cells hold the whirls' places.
 *
 * @return
 *   The displacement (rg), a whirl's place (ba, in the first cells).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float wide = stateRes.x / stateRes.y;
    bool  store = ip.y == 0 && ip.x < Whirls;
    if ( stateFrame < 0.5 )
    {
        if ( !store )
            return vec4( 0.0 );
        float n = float( ip.x / 2 ), an = 2.1 * n + 0.6 + 5.0 * hash11( n + 17.0 * startSeed.x );
        vec2  middle = vec2( ( 0.2 + 0.3 * n ) * wide, 0.3 + 0.35 * mod( n, 2.0 ) );
        return vec4( 0.0, 0.0, middle + ( ip.x % 2 == 0 ? 0.085 : -0.085 ) * vec2( cos( an ), sin( an ) ) );
    }
    float pace = ( 0.65 + 1.1 * clamp( audioLevel, 0.0, 1.0 ) ) / 60.0;
    vec2  at = store ? whirlAt( ip.x ) : ( vec2( ip ) + 0.5 ) / stateRes.y, vel = vec2( 0.0 );
    for ( int k = 0; k < Whirls; ++k )
    {
        if ( store && k == ip.x )
            continue;
        vel += whirlForce( k ) * whirlFlow( at - whirlAt( k ), store ? 0.045 : 0.055 );
    }
    vec4 c = vec4( 0.0 );
    vec2 place = at + vel * pace;
    if ( store )
    {
        vel = vec2( 0.0 );
        vec2 cell = ( vec2( ip ) + 0.5 ) / stateRes.y;
        for ( int k = 0; k < Whirls; ++k )
            vel += whirlForce( k ) * whirlFlow( cell - whirlAt( k ), 0.055 );
    }
    c = stCarry( vel * pace * stateRes.y, 0.0022 + 0.004 * clamp( freshP, 0.0, 1.0 ) );
    c.ba = vec2( 0.0 );
    if ( store )
        c.ba = vec2( place.x - wide * floor( place.x / wide ), place.y - floor( place.y ) );
    return c;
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
    vec2  cc = stView( p + 0.02 * vec2( sceneTime, 0.4 * sceneTime ), 0.92 );
    vec2  uv = stUV( cc );
    float lod = stLod( cc, resolution.y / ( 0.92 * stateRes.y ) );
    float pinch = exp2( lod ); // how far the fluid has pulled the world together
    float run = 0.05 * sceneTime + 0.14 * audioAdvance;
    float bands = 2.2 + 1.4 * clamp( bandP, 0.0, 1.0 );
    vec2  ax = vec2( cos( 6.2831853 * startSeed.y ), sin( 6.2831853 * startSeed.y ) );
    float x = bands * dot( uv, ax ) + 0.22 * sin( 4.0 * dot( uv, vec2( -ax.y, ax.x ) ) ) + run, k = floor( x ),
          f = x - k;
    float fh = famHue(), wide = 0.5 + 0.22 * ( clamp( audioBassSlow, 0.0, 1.0 ) - 0.3 );
    vec3  photo = richOf( 0.8 * uv, max( lod, 1.6 ) );
    photo *= 1.4 / ( 0.45 + luma( photo ) ); // its lights stay below white
    float l = luma( photo ), px = bands * pinch / 1024.0 * 1.5;
    float who = mod( k, 3.0 );
    vec3  one = who < 0.5 ? famCol( fh, 0.2 ) : who < 1.5 ? famLight( fract( fh + 0.1 ), 0.5, 0.7 )
                                                          : famCol( fract( fh + 0.12 ), 0.9 );
    vec3  two = famCol( fract( fh + 0.5 ), 0.3 + 0.2 * who );
    float soft = max( px, 0.012 ), on = smoothstep( -soft, soft, f ) * smoothstep( wide + soft, wide - soft, f )
                                        + smoothstep( 1.0 - soft, 1.0 + soft, f );
    float in1 = on > 0.5 ? min( f, wide - f ) / wide : min( f - wide, 1.0 - f ) / ( 1.0 - wide );
    vec3  col = mix( photo, one * ( 0.25 + 1.15 * l ), 0.6 ), low = mix( photo, two * ( 0.1 + 0.95 * l ), 0.6 ) * 0.6;
    float high = 0.45 + 0.4 * clamp( audioSwell, 0.0, 1.0 ), crisp = smoothstep( 0.3, 0.05, px );
    col *= mix( 0.95, 1.12 - high * exp( -max( in1, 0.0 ) / 0.16 ), crisp );
    low *= mix( 0.9, 0.5 + 0.6 * smoothstep( 0.0, 0.35, in1 ), crisp );
    col = mix( low, col, clamp( on, 0.0, 1.0 ) );
    finish( col );
}
