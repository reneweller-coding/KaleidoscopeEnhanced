#version 330 core
/*****************************************************************************\
 *                              BioluminescentCombJellyCydippid.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to BioluminescentCombJellyCydippid.frag -- see that file's header for this scene's
 *  description.
 *
 *  A single cydippid sat as one small oval in the middle of a black frame.  The
 *  300 segments of every ribbon are now split into SIX runs: five of them draw
 *  one meridional ctene row on each of five drifting jellies, spread over the
 *  frustum so the bloom reaches all four corners, and the sixth draws the long
 *  trailing tentacle each ribbon streams from its jelly, out past the picture
 *  edge.  Every jelly still carries all twenty comb rows.
 *
 *  Because each ribbon segment is its own pair of triangles, the runs can jump
 *  between jellies freely -- the one quad that straddles a boundary is pinched
 *  to zero width and zero brightness by the pole taper (which is also how a
 *  real ctene row ends, short of the poles), so no strand is ever drawn across
 *  the gap.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< x = t [0,1], y = side (-1/+1), z = 0, w = ribbon index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;        ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vSide;      ///< Which side of a strip (from the vertex stage).
out float vRibbonID;  ///< Ribbon ID (from the vertex stage).
out vec3  vCol;       ///< Colour (from the vertex stage).
out float vCiliaWave; ///< Cilia wave (from the vertex stage).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float bodyScaleP;   ///< Body scale knob, 0.8..2.
uniform float ribbonWidthP; ///< Ribbon width knob, 0.02..0.1.
uniform float beatSpeedP;   ///< Beat speed knob, 1..4.

// The scene projection: 55 deg vertical FOV (see Scene3DShader::draw).
const float TanY = 0.5206; ///< Tangent of half the vertical field of view (the scene projection's 55 degrees).
const float Jelly = 5.0;   ///< jellies in the bloom (runs 0..4; run 5 = tentacles)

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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Tints a colour toward the house palette at t, keeping its brightness.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
}

/**  Where jelly `gi` hangs, and how big it is.
 *
 * @param gi      Index of the jelly. (in)
 * @param aspect  Aspect of the screen. (in)
 * @param ctr     Receives the centre. (out)
 * @param bScale  Receives the body half-radius. (out)
 *
 * Placed in FRUSTUM coordinates (x,y scaled by depth) so the bloom stays evenly spread across the picture however deep
 * each animal sits -- the fix for the classic "dense in the middle, empty at the edges" look.  Returns the body
 * half-radius as bScale.
 **/
void jellyRig( float gi, float aspect, out vec3 ctr, out float bScale )
{
    float jz = 3.8 + fract( gi * 0.371 + 0.19 ) * 8.4; // depth 3.8 .. 12.2
    // NOT named `half`: that is a RESERVED word in the GLSL spec. NVIDIA's
    // compiler accepts it as an identifier anyway, so this went unnoticed
    // for as long as the catalogue only ever met that one driver; Mesa
    // rejects it and the whole scene failed to compile.
    float half_h = jz * TanY; // frustum half-height there

    // Stratified across x, golden-ratio scattered up the y axis, so five
    // animals cannot clump into one corner.
    float sx = ( gi + 0.5 ) / Jelly;
    float sy = fract( gi * 0.618034 + 0.31 );
    vec2  sxy = vec2( sx - 0.5, sy - 0.5 ) * 1.74;

    // Each animal sculls along its own slow loop.
    float ph = time * 0.11 + gi * 2.4;
    sxy += vec2( cos( ph ), sin( ph * 0.83 ) ) * 0.085;

    ctr = vec3( sxy.x * half_h * aspect, sxy.y * half_h, jz );
    bScale = ( 0.30 + 0.17 * fract( gi * 0.727 + 0.55 ) ) * half_h / 0.95;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t_coord = attrA.x;
    float side = attrA.y;
    float r_index = attrA.w;

    vSide = side;
    vRibbonID = r_index;

    float aspect = ( resolution.y > 0.5 ) ? resolution.x / resolution.y : 1.7778;

    float t = time * 0.35 + audioAdvance * 0.3;

    // Which run of the ribbon this vertex belongs to, and where along it.
    float g = min( floor( t_coord * 6.0 ), 5.0 );
    float u = clamp( t_coord * 6.0 - g, 0.0, 1.0 );

    // Ctene rows stop short of both poles; the taper is exactly zero at the
    // run's ends, which also pinches away the quad that bridges two runs.
    float taper = smoothstep( 0.02, 0.16, u ) * ( 1.0 - smoothstep( 0.84, 0.98, u ) );

    // bodyScaleP keeps behaving as a multiplier around its 1.2 default.
    float bp = ( bodyScaleP > 0.01 ? bodyScaleP : 1.2 ) / 1.2;
    float w_base = ( ribbonWidthP > 0.001 ? ribbonWidthP : 0.055 )
                   * ( 1.0 + 0.3 * audioSwell );

    vUV = vec2( u, side * 0.5 + 0.5 );

    vec3  world_pos;
    vec3  irid_col = vec3( 0.2, 0.85, 0.95 );
    float hue_pos;

    if ( g < 4.5 )
    {
        // ---- One meridional comb row on jelly `g` ---------------------
        vec3  ctr;
        float bScale;
        jellyRig( g, aspect, ctr, bScale );
        bScale *= bp;

        float ctene_angle = r_index * 0.31415927; // 20 ctene rows

        // Meridional ellipse profile from oral to aboral pole
        float theta = ( u - 0.5 ) * 3.14159265;
        float r_body = cos( theta ) * 0.95 * bScale;
        float z_body = sin( theta ) * 1.6 * bScale;

        // Hydrodynamic swimming pulsation
        r_body += sin( t * 1.5 + g * 1.9 ) * 0.07 * bScale;

        vec3 center_pos = vec3( cos( ctene_angle ) * r_body,
                                sin( ctene_angle ) * r_body,
                                z_body );

        vec3 tangent = normalize( vec3( -cos( ctene_angle ) * sin( theta ),
                                        -sin( ctene_angle ) * sin( theta ),
                                        cos( theta ) ) );
        vec3 binormal = normalize( cross( tangent,
                                          vec3( cos( ctene_angle ), sin( ctene_angle ), 0.0 ) ) );

        float width = w_base * ( bScale / 1.2 ) * taper;
        vec3  lp = center_pos + binormal * ( side * width );

        // Each animal turns on its own axis and hangs at its own tilt.
        float ra = t * 0.15 + g * 1.27;
        lp = vec3( lp.x * cos( ra ) - lp.z * sin( ra ), lp.y, lp.x * sin( ra ) + lp.z * cos( ra ) );
        float rb = 0.35 * sin( t * 0.09 + g * 2.1 );
        lp = vec3( lp.x, lp.y * cos( rb ) - lp.z * sin( rb ), lp.y * sin( rb ) + lp.z * cos( rb ) );

        world_pos = ctr + lp;

        // Metachronal ciliary comb plate beating waves
        float v_beat = ( beatSpeedP > 0.01 ? beatSpeedP : 2.5 );
        float cilia = sin( u * 28.0 - t * v_beat + r_index * 0.4 + g * 1.1 );
        vCiliaWave = pow( cilia * 0.5 + 0.5, 3.0 ) * ( 1.0 + 3.0 * audioKick ) * taper;

        hue_pos = fract( u * 0.4 + r_index * 0.125 + g * 0.13 + audioCentroid );
    }
    else
    {
        // ---- The trailing tentacle ------------------------------------
        // A cydippid streams two long, sticky tentacles behind it; four
        // strands per animal here, drifting out well past the frame edge.
        // These are what carry the empty water between the jellies.
        float j_idx = floor( mod( r_index, Jelly ) );
        vec3  ctr;
        float bScale;
        jellyRig( j_idx, aspect, ctr, bScale );

        float seed = fract( r_index * 0.61803398 + j_idx * 0.317 );

        // Trailing mostly downward and behind, fanned out either side.
        float ang0 = -1.5707963 + ( seed - 0.5 ) * 2.6;
        vec2  dir = vec2( cos( ang0 ), sin( ang0 ) );
        vec2  nrm = vec2( -dir.y, dir.x );

        // Long enough to leave the picture from wherever the animal hangs.
        float L = 1.75 * ctr.z * TanY;
        float cph = time * 0.25 + r_index * 0.9 + audioAdvance * 0.2;
        float curl = sin( u * 6.5 + cph ) * 0.26 * u
                     + sin( u * 2.1 - cph * 0.6 ) * 0.12 * u;

        vec2 off = dir * ( u * L ) + nrm * ( curl * L );
        // Hair-thin, and thinning further towards the tip.
        float width = w_base * ( bScale / 1.2 ) * 0.42 * taper * ( 1.0 - 0.55 * u );

        world_pos = ctr
                    + vec3( off.x + nrm.x * side * width, off.y + nrm.y * side * width,
                            0.35 * bScale * sin( u * 3.0 + cph * 0.4 ) );

        // Tentilla: the fine side-branches read as a bead pattern of light.
        float tentilla = 0.35 + 0.65 * pow( 0.5 + 0.5 * sin( u * 90.0 + r_index * 2.3 ), 2.0 );
        vCiliaWave = tentilla * 0.22 * ( 1.0 + 1.6 * audioKick ) * taper * ( 1.0 - 0.4 * u );

        hue_pos = fract( u * 0.25 + r_index * 0.125 + audioCentroid );
        irid_col = vec3( 0.18, 0.62, 0.90 );
    }

    // Translucent comb plate diffraction iridescence
    vCol = palTint( irid_col, hue_pos, 0.28 ) * taper;

    // Camera Transform (V3) -- the rig above already works in view space.
    vec3 vp = world_pos;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
