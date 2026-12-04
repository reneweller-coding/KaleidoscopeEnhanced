#version 330 core
/*****************************************************************************\
 *                              ChaoticTaffyMixer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAOTIC TAFFY MIXER: invisible stirring rods pull the photo like a taffy puller -- chaotic advection after Aref:
 *  the rods move along a braid (two pairs swapping in turn), a circle or a figure eight, the fluid they drag is
 *  stretched and folded, and the picture is drawn out into ever finer silky strands.
 *
 *  The field carries the photo's coordinates (not its colours), as a displacement from the plain photo so the torus
 *  has no seam, and the strands stay sharp; a slow pull back toward the plain photo lets a fresh picture flow in.
 *  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony switches the stirring protocol (the velocity fields crossfade)
 *    audioSwell      -> how hard the rods stir
 *    audioAdvance    -> the rods' progress along their paths (integrated)
 *    audioKick       -> the strands' highlights flash (light)
 *
 *  Knobs: rodsP (the first protocol), reachP (how much fluid a rod drags), freshP (how fast the photo returns),
 *  hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float rodsP;  ///< Rods knob: the first protocol, 0..1.
uniform float reachP; ///< Reach knob: how much fluid a rod drags, 0..1.
uniform float freshP; ///< Fresh knob: how fast the photo returns, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 216 120 32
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

/**  The position of a rod of a stirring protocol at a phase (field units: the field is 1.78 x 1).
 *
 * @param k    The protocol: 0 a braid of three rods, 1 four rods on a circle, 2 two rods on a figure eight. (in)
 * @param i    The rod. (in)
 * @param phi  The phase along the protocol. (in)
 *
 * @return
 *   The rod's position, or far away if the protocol has no such rod.
 **/
vec2 rodPos( int k, int i, float phi )
{
    vec2 c = vec2( 0.89, 0.5 );
    if ( k == 0 )
    {
        if ( i > 2 )
            return vec2( -9.0 );
        // sigma1 sigma2^-1: rods 0,1 swap clockwise, then rods 1,2 swap counter-clockwise
        float seg = floor( phi ), f = smoothstep( 0.0, 1.0, fract( phi ) );
        vec2  p0 = c + vec2( -0.3, 0.0 ), p1 = c, p2 = c + vec2( 0.3, 0.0 );
        // which rod sits where after seg segments: the braid permutes the slots
        int s = int( mod( seg, 4.0 ) );
        int slot = i;
        for ( int j = 0; j < 4; ++j )
        {
            if ( j >= s )
                break;
            if ( mod( float( j ), 2.0 ) < 0.5 )
                slot = slot == 0 ? 1 : ( slot == 1 ? 0 : slot );
            else
                slot = slot == 1 ? 2 : ( slot == 2 ? 1 : slot );
        }
        bool first = mod( seg, 2.0 ) < 0.5;
        vec2 home = slot == 0 ? p0 : ( slot == 1 ? p1 : p2 );
        bool moving = first ? slot < 2 : slot > 0;
        if ( !moving )
            return home;
        vec2  mid = first ? 0.5 * ( p0 + p1 ) : 0.5 * ( p1 + p2 );
        float a = 3.14159265 * f * ( first ? -1.0 : 1.0 );
        return mid + rot2( a ) * ( home - mid );
    }
    if ( k == 1 )
    {
        if ( i > 3 )
            return vec2( -9.0 );
        float a = 1.5707963 * float( i ) + 0.8 * phi;
        return c + vec2( 0.32 * cos( a ), 0.3 * sin( a ) );
    }
    if ( i > 1 )
        return vec2( -9.0 );
    float a = 1.2 * phi + 3.14159265 * float( i );
    return c + vec2( 0.45 * sin( a ), 0.25 * sin( 2.0 * a ) );
}
/**  The fluid velocity a protocol drags at a point: every rod pulls the fluid near it along with its own motion.
 *
 * @param k    The protocol. (in)
 * @param x    The point (field units). (in)
 * @param phi  The phase. (in)
 *
 * @return
 *   The velocity in field units per phase unit.
 **/
vec2 dragAt( int k, vec2 x, float phi )
{
    float w = 0.05 + 0.08 * clamp( reachP, 0.0, 1.0 );
    vec2  v = vec2( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        vec2 a = rodPos( k, i, phi ), b = rodPos( k, i, phi + 0.01 );
        if ( a.x < -5.0 )
            continue;
        vec2 d = x - a;
        d -= vec2( 1.7777778, 1.0 ) * floor( d / vec2( 1.7777778, 1.0 ) + 0.5 );
        v += ( b - a ) / 0.01 * exp( -dot( d, d ) / ( w * w ) );
    }
    return v;
}

/**  One semi-Lagrangian step of the photo coordinates for this cell (the state pass).
 *
 * @return
 *   The displacement of the photo coordinate this cell shows, 0, 1.
 *
 * The field holds the displacement D = uv - x / H, which is periodic where uv itself is not: uv_new(x) = uv(x - v)
 * becomes D_new(x) = D(x - v) - v / H.
 **/
vec4 stateStep()
{
    vec2 x = vec2( stCell() ) + 0.5;
    if ( stateFrame < 0.5 )
        return vec4( 0.0, 0.0, 0.0, 1.0 );
    float h = audioHarmAdvance + floor( clamp( rodsP, 0.0, 0.999 ) * 3.0 );
    int   k0 = int( mod( floor( h ), 3.0 ) ), k1 = int( mod( floor( h ) + 1.0, 3.0 ) );
    float wk = smoothstep( 0.3, 0.7, fract( h ) );
    float phi = 0.35 * sceneTime + 0.05 * audioAdvance;
    vec2  xf = x / stateRes.y;
    vec2  v = mix( dragAt( k0, xf, phi ), dragAt( k1, xf, phi ), wk );
    float speed = ( 0.0025 + 0.004 * clamp( audioSwell, 0.0, 1.0 ) ) * stateRes.y; // cells per step per unit
    // carried by the drag; a fresh photo flows back in, slowly
    return stCarry( v * speed, 0.0006 + 0.003 * clamp( freshP, 0.0, 1.0 ) );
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
    vec2  cc = stView( p, 1.0 );
    vec2  uv = stUV( cc );
    float lod = stLod( cc, resolution.y / stateRes.y );
    vec3  photo = imgLod( uv * 0.8 + 0.1, lod );
    float sheen = smoothstep( 2.0, 5.0, lod );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = photo * ( 1.0 + 0.15 * sheen )
                + mix( tone, vec3( 1.0 ), 0.5 ) * sheen * 0.15 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
