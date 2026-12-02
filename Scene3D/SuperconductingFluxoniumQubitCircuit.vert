#version 330 core
/*****************************************************************************\
 *                              SuperconductingFluxoniumQubitCircuit.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SuperconductingFluxoniumQubitCircuit.frag -- see that file's header for this scene's
 *  description.
 *
 *  One fluxonium loop is one small ring, and one small ring in the middle of a
 *  black frame is what the catalogue scan measured.  A real device is a DIE: a
 *  lattice of qubits wired together by coplanar-waveguide traces.  So each
 *  ribbon's 300 segments are split into six runs -- five of them draw one
 *  z-layer of one of five qubit loops placed in FRUSTUM coordinates across the
 *  chip, the sixth draws that ribbon's readout trace meandering the full width
 *  or height of the picture.  Every loop still gets all twenty layers.
 *
 *  The ribbon tapers to exactly zero at both ends of every run, so the quad
 *  that bridges two runs collapses to zero area.  On the loops that taper is
 *  visible as the gap in the ring -- which is exactly where a fluxonium's
 *  single small Josephson junction interrupts the superinductance.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< x = t [0,1], y = side (-1/+1), z = 0, w = ribbon index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;         ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vSide;       ///< Which side of a strip (from the vertex stage).
out float vRibbonID;   ///< Ribbon ID (from the vertex stage).
out vec3  vCol;        ///< Colour (from the vertex stage).
out float vQubitPulse; ///< Qubit pulse (from the vertex stage).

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

uniform float circuitRadiusP;  ///< Circuit radius knob, 0.8..2.
uniform float ribbonWidthP;    ///< Ribbon width knob, 0.02..0.1.
uniform float arrayJunctionsP; ///< Array junctions knob, 8..24.

// The scene projection: 55 deg vertical FOV (see Scene3DShader::draw).
const float TanY = 0.5206; ///< Tangent of half the vertical field of view (the scene projection's 55 degrees).
const float Nqubit = 5.0;  ///< Number of qubits.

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

    // Six runs per ribbon: 0..4 = qubit loops, 5 = readout trace.
    float j = min( floor( t_coord * 6.0 ), 5.0 );
    float u = clamp( t_coord * 6.0 - j, 0.0, 1.0 );
    vUV = vec2( u, side * 0.5 + 0.5 );

    // Exactly zero at both ends of a run.
    float taper = smoothstep( 0.0, 0.06, u ) * ( 1.0 - smoothstep( 0.94, 0.98, u ) );

    float w_base = ( ribbonWidthP > 0.001 ? ribbonWidthP : 0.05 )
                   * ( 1.0 + 0.3 * audioSwell );

    vec3 vp;

    if ( j < 4.5 )
    {
        // ---- One z-layer of qubit loop `j` ---------------------------
        float depth = 4.0 + fract( j * 0.371 + 0.23 ) * 6.5; // 4.0 .. 10.5
        float half_h = depth * TanY;

        float sx = ( ( j + 0.5 ) / Nqubit - 0.5 ) * 2.0 * 0.98;
        float sy = ( fract( j * 0.618034 + 0.21 ) - 0.5 ) * 2.0 * 0.72;
        float dph = time * 0.12 + j * 1.9;
        sx += cos( dph ) * 0.05;
        sy += sin( dph * 0.79 ) * 0.07;
        vec3 ctr = vec3( sx * half_h * aspect, sy * half_h, depth );

        // circuitRadiusP still varies the die per activation, at half weight:
        // at full strength its top end swelled five loops into one blob.
        float c_s = mix( 1.0, ( circuitRadiusP > 0.01 ? circuitRadiusP : 1.2 ) / 1.2, 0.5 );
        // Loop radius as a fraction of the frustum half-height at its own
        // depth, so a far qubit is drawn as large as a near one.
        float r_loop = ( 0.30 + 0.09 * fract( j * 0.727 + 0.41 ) ) * half_h * c_s;
        float sc = r_loop / 1.2; // scale of the original 1.2 loop

        float loop_angle = u * 6.2831853;

        // Josephson junction array superinductance corrugations.  Capped:
        // a run is 50 segments long, and above ten corrugations per loop the
        // sine is sampled fewer than five times per period and beats into an
        // aliasing mess instead of reading as junctions.
        float n_junc = min( ( arrayJunctionsP > 0.01 ? arrayJunctionsP : 16.0 ), 10.0 );
        float junc_corrugation = sin( u * n_junc * 6.2831853 ) * 0.05 * sc;

        float r_current = r_loop + junc_corrugation;
        float z_layer = ( ( r_index - 9.5 ) * 0.07 + sin( loop_angle * 2.0 + t * 0.8 ) * 0.1 ) * sc;

        vec3 center_pos = vec3( cos( loop_angle ) * r_current,
                                sin( loop_angle ) * r_current,
                                z_layer );

        vec3 tangent = vec3( -sin( loop_angle ), cos( loop_angle ), 0.0 );
        vec3 binormal = normalize( cross( tangent, vec3( 0.0, 0.0, 1.0 ) ) );

        float width = w_base * sc * taper;
        vec3  lp = center_pos + binormal * ( side * width );

        // Each die site sits at its own attitude.
        float ra = t * 0.15 + j * 1.21;
        lp = vec3( lp.x * cos( ra ) - lp.z * sin( ra ), lp.y, lp.x * sin( ra ) + lp.z * cos( ra ) );
        float rb = 0.42 * sin( t * 0.10 + j * 2.3 );
        lp = vec3( lp.x, lp.y * cos( rb ) - lp.z * sin( rb ), lp.y * sin( rb ) + lp.z * cos( rb ) );

        vp = ctr + lp;

        // Quantum phase slip / microwave pulse traveling through qubit loop
        vQubitPulse = exp( -abs( fract( u * 2.0 - t * 3.0 + r_index * 0.2 + j * 0.31 ) - 0.5 ) * 16.0 )
                      * ( 1.0 + 3.0 * audioKick ) * taper;

        vCol = imgPalette( fract( r_index * 0.166 + u * 0.3 + j * 0.11 + audioCentroid ) ) * taper;
    }
    else
    {
        // ---- Coplanar-waveguide readout trace ------------------------
        // One meander per ribbon, half of them running the full width of the
        // die and half its full height.  These are what carry the chip
        // between the qubits instead of leaving it bare.
        float fs = fract( r_index * 0.618034 + 0.31 );
        float fd = 5.0 + fract( r_index * 0.371 + 0.17 ) * 14.0; // depth 5 .. 19
        float half_h = fd * TanY;

        float vert = step( 0.5, fract( r_index * 0.443 + 0.19 ) ); // 0 = across, 1 = down
        float a_tr = vert * 1.5707963;
        vec2  dir = vec2( cos( a_tr ), sin( a_tr ) );
        vec2  nrm = vec2( -dir.y, dir.x );

        float s = ( u - 0.5 ) * 2.0;
        float row = ( fract( r_index * 0.917 + 0.07 ) - 0.5 ) * 2.0
                    * mix( 1.02, 1.60, vert );
        // The characteristic meander of a readout resonator, drifting slowly.
        float mean = sin( s * ( 11.0 + 8.0 * fs ) + r_index * 1.3 + t * 0.55 )
                     * ( 0.045 + 0.045 * fs );

        vec2 sxy = dir * ( s * 2.4 ) + nrm * ( row + mean );

        float width = ( 0.008 + 0.005 * fs ) * half_h * ( 1.0 + 0.3 * audioSwell ) * taper;

        vp = vec3( sxy.x * half_h + nrm.x * side * width,
                   sxy.y * half_h + nrm.y * side * width,
                   fd );

        // Microwave gate pulse running down the trace.
        vQubitPulse = exp( -abs( fract( u - t * 0.35 + r_index * 0.13 ) - 0.5 ) * 14.0 )
                      * ( 1.0 + 3.0 * audioKick ) * taper * 0.55;

        // Wiring layer: clearly dimmer than the qubits, but bright enough
        // that no tile of the picture is ever empty.
        vCol = imgPalette( fract( r_index * 0.083 + u * 0.12 + audioCentroid ) ) * 0.50 * taper;
    }

    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    if ( vp.z < 0.4 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
}
