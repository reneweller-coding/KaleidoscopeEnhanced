#version 330 core
/*****************************************************************************\
 *                           CollisionCathedral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLLISION CATHEDRAL: a particle detector stands open at the end of a cavern, like the rose window of a nave.
 *
 *  Twelve sectors, sixteen metres across: from the beam's pipe outwards petals of silicon, a ring of crystals, brass
 *  cells with milky windows, the coil's steel, three rings of red iron with chambers and cables between them.  The
 *  collision point floats before the bowl.  With every beat something collides there: tracks shoot out, bend in the
 *  magnet's field and light the cells they end in; twelve times the same, so that a rosette opens.
 *
 *    audioBarPhase -> a collision on every beat; in calm music a slow clock of its own sets them off
 *    audioChroma   -> the twelve sectors are the twelve pitch classes: their tracks and their chambers' lamps
 *    audioSpectrum -> the cells: each ring a part of the spectrum, the bass outside (light only)
 *    audioSwell    -> the glow in the middle and the haze (light only)
 *    audioKick     -> the same, a little (light only)
 *    audioHat      -> the lamps of the electronics in the galleries (light only)
 *
 *  Per entry: viewP 0 along the cavern, 1 on the detector's axis, 2 over the bowl from the side, 3 from a gallery,
 *  4 low over the floor; orderP the tracks: 0 each sector its own, 1 the same in all, 2 mirrored in each as well;
 *  paintP turns the iron's red to another paint; nightP dims the cavern's lamps; hueP the tracks' and the cells'
 *  colours.
 *
 *  Models: Tools/workshop/detector.py.  Their sheets hold painted light: the lamps' in the colour's alpha, the share
 *  of the middle's glow a place sees in the normal's third number.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioHat;              ///< Hi-hat envelope, 0..1.
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioChroma[12];       ///< Loudness of the twelve pitch classes, 0..1.
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The sector's material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The bay's material.

uniform float orderP; ///< The tracks: 0 each sector its own, 1 the same in all twelve, 2 mirrored in each as well.
uniform float hueP;   ///< The tracks' colours, radians.
uniform float paintP; ///< Turns the iron's red to another hue, radians.
uniform float nightP; ///< How far the cavern's lamps are dimmed, 0..1.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position in the model's own frame, metres (a track: how far along it and across it).
in vec3      vTone;   ///< A track's light.
flat in int  vPart;   ///< 0 the dark behind the machine, 1 the detector, 2 a bay, 3 the end wall, 4 a track.
flat in int  vId;     ///< The sector's or the bay's number.
flat in vec3 vEye;    ///< The camera's place.

const float TURN = 6.2831853;                        ///< A full turn.
const float SPHERE = 3.50;                           ///< The tracks end this far from the collision point.
const vec4  AIM_LO = vec4( 0.39, 0.63, 0.80, 0.98 ); ///< The rings a sector's four tracks end in: from this angle,
const vec4  AIM_HI = vec4( 0.55, 0.78, 0.96, 1.14 ); ///< to that one off the beam, radians.
const vec4  BEND = vec4( 0.35, 1.30, 0.40, 0.085 );  ///< A track's bend from, to; its azimuth's range; its drift.
const vec4  LIFE = vec4( 0.55, 0.80, 1.80, 0.28 );   ///< A head arrives, a tail leaves, arrives; calm clock, Hz.
const float BEATS = 4.0;                             ///< Beats in a bar: so many different collisions.
const vec3  CALM = vec3( 0.35, 0.75, 0.8 );          ///< Where the slow clock takes over, from, to; its start.
const vec4  DICE = vec4( 3.77, 11.3, 5.31, 0.7 );    ///< Steps of chance: collision, track, sector; least drift.
const vec2  CLOCK = vec2( 1.9, 47.1 );               ///< Where chance starts: for the beats, for the slow clock.
const vec4  DYE = vec4( 0.23, 0.31, 2.1, 4.2 );      ///< Steps of hue: a track, by chance; lag of green, blue.
const vec4  CELL = vec4( 33.6, 67.6, 6.0, 5.0 );     ///< Brass cells: from, to this angle; rings, cells in a sector.
const vec4  GEM = vec4( 21.0, 33.0, 6.0, 10.0 );     ///< The crystals: likewise.
const float SLICE = 30.0;                            ///< A sector's angle, degrees.
const vec4  BOWL = vec4( 1.14, 3.45, -1.2, 6.98 );   ///< The bowl's inner, outer edge; its rim; the ring of lamps.
const float FLOOR = -9.2;                            ///< Height of the cavern's floor.
const float RACKS = 11.8;                            ///< The galleries' racks stand this far off the middle.

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/**  One of the collisions one sees at a time (the same function in the .vert).
 *
 * @param slot  0 the last beat's, 1 that of the beat before, 2 one of a slow clock of its own for calm music. (in)
 * @param pair  Which pair of its tracks, 0 or 1: on the slow clock they take turns, so it never gets dark. (in)
 * @param num   Its number. (out)
 *
 * @return
 *   Its age, 0..2 (one a beat), and its strength, 0..1.
 **/
vec2 collision( int slot, int pair, out float num )
{
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient );
    if ( slot == 2 )
    {
        float c = sceneTime * LIFE.w + CALM.z + 0.5 * float( pair );
        num = floor( c );
        return vec2( 2.0 * fract( c ), calm );
    }
    float b = audioBarPhase * BEATS, n = min( floor( b ), BEATS - 1.0 );
    num = mod( n + BEATS - float( slot ), BEATS );
    return vec2( b - n + float( slot ), 1.0 - calm );
}

/**  Where one of a sector's tracks ends and how it bends (the same function in the .vert).
 *
 * @param calm  Is it one of the slow clock's collisions? (in)
 * @param num   The collision's number. (in)
 * @param j     Which of the sector's tracks, 0..3. (in)
 * @param k     The sector. (in)
 *
 * @return
 *   The end's angle off the beam, its azimuth from the sector's middle, the bend, all radians; and a random number.
 **/
vec4 aim( bool calm, float num, int j, int k )
{
    int  pair = orderP > 1.5 ? j / 2 : j;
    vec3 h = dice( num * DICE.x + float( pair ) * DICE.y + ( calm ? CLOCK.y : CLOCK.x )
                   + ( orderP > 0.5 ? 0.0 : float( k ) * DICE.z ) );
    vec3 g = 0.5 + 0.5 * sin( sceneTime * BEND.w * ( DICE.w + h.yzx ) + TURN * h.zxy );
    int  ring = orderP > 1.5 ? 2 * pair + ( h.x > 0.5 ? 1 : 0 ) : j;
    vec4 r = vec4( mix( AIM_LO[ring], AIM_HI[ring], g.x ), ( g.y - 0.5 ) * BEND.z, mix( BEND.x, BEND.y, g.z ), h.x );
    return j % 2 == 0 ? r : vec4( r.x, orderP > 1.5 ? -r.y : r.y, -r.z, r.w );
}

/**  A track's colour.
 *
 * @param j  Which of the sector's tracks, 0..3. (in)
 * @param h  Its random number. (in)
 *
 * @return
 *   The colour.
 **/
vec3 dye( int j, float h )
{
    vec3 c = 0.5 + 0.5 * cos( hueP + TURN * ( DYE.x * float( j ) + DYE.y * h ) + vec3( 0.0, DYE.zw ) );
    return c * c;
}

/**  The flash of a collision over its life.
 *
 * @param age  Its age, 0..2. (in)
 *
 * @return
 *   Its light, 0..1, dark at both ends.
 **/
float flash( float age )
{
    return 1.25 * smoothstep( 0.0, 0.13, age ) * exp( -1.9 * age ) * ( 1.0 - smoothstep( 1.4, 2.0, age ) );
}

/**  How strongly a pitch class sounds, for lamps.
 *
 * @param k  The pitch class. (in)
 *
 * @return
 *   0..1.
 **/
float note( int k )
{
    return smoothstep( 0.10, 0.75, audioChroma[k] );
}

/**  A band of the spectrum, calm enough for a surface.
 *
 * @param b  The band. (in)
 *
 * @return
 *   0..1.
 **/
float band( int b )
{
    int i = clamp( b, 0, 31 );
    return 0.8 * audioSpectrumSlow[i] + 0.2 * audioSpectrum[i];
}

/**  The windows' coloured glass: from cobalt at the inner ring over violet and ruby to amber at the outer one.
 *
 * @param ring  The ring, 0 the innermost, 5 the outermost. (in)
 * @param side  How far the cell lies from its sector's middle, 0..2. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glass( float ring, float side )
{
    float k = clamp( ring + 0.45 * side - 0.4, 0.0, 5.0 );
    return k < 1.5   ? mix( vec3( 0.004, 0.10, 1.0 ), vec3( 0.050, 0.012, 1.0 ), k / 1.5 )
           : k < 3.0 ? mix( vec3( 0.050, 0.012, 1.0 ), vec3( 0.95, 0.004, 0.10 ), ( k - 1.5 ) / 1.5 )
                     : mix( vec3( 0.95, 0.004, 0.10 ), vec3( 1.0, 0.30, 0.004 ), ( k - 3.0 ) / 2.0 );
}

/**  Turns the hue of a colour round the grey axis.
 *
 * @param c  The colour. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 turned( vec3 c, float a )
{
    const vec3 AXIS = vec3( 0.57735 );
    return max( c * cos( a ) + cross( AXIS, c ) * sin( a ) + AXIS * dot( AXIS, c ) * ( 1.0 - cos( a ) ), 0.0 );
}

/**  The frame a normal map lies in, from the derivatives of position and texture coordinate.
 *
 * @param n   Surface normal (unit). (in)
 * @param p   Position. (in)
 * @param uv  Texture coordinate. (in)
 *
 * @return
 *   Tangent, bitangent and normal as columns.
 **/
mat3 cotangentFrame( vec3 n, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  a = cross( dp2, n ), b = cross( n, dp1 );
    vec3  t = a * du1.x + b * du2.x, q = a * du1.y + b * du2.y;
    float inv = inversesqrt( max( max( dot( t, t ), dot( q, q ) ), 1e-12 ) );
    return mat3( -t * inv, q * inv, n );
}

/**  The light of a cell or a crystal: its share of the spectrum, and the showers of the tracks that end near it.
 *
 * @param th    Its angle off the beam, degrees. (in)
 * @param ph    Its azimuth from the sector's middle, degrees. (in)
 * @param tint  The colour it has lit by the spectrum. (in)
 * @param base  Its share of the spectrum, 0..1. (in)
 *
 * @return
 *   The light.
 **/
vec3 shower( float th, float ph, vec3 tint, float base )
{
    vec3 sum = tint * base;
    vec2 at = radians( vec2( th, ph ) );
    for ( int i = 0; i < 6; ++i ) // three collisions, each in its two halves
    {
        float num;
        int   slot = i / 2, pair = i % 2;
        vec2  c = collision( slot, pair, num );
        float hit = c.y * smoothstep( LIFE.x - 0.12, LIFE.x + 0.04, c.x ) * exp( -1.7 * max( c.x - LIFE.x, 0.0 ) )
                    * ( 1.0 - smoothstep( 1.5, 2.0, c.x ) );
        if ( hit > 0.004 )
            for ( int j = 2 * pair; j < 2 * pair + 2; ++j )
            {
                vec4 a = aim( slot == 2, num, j, vId );
                vec2 d = ( at - a.xy ) * vec2( 1.0, sin( a.x ) ) / 0.085;
                sum += hit * exp( -dot( d, d ) ) * ( 0.50 + 0.50 * note( vId ) ) * 3.4
                       * mix( dye( j, a.w ), vec3( 1.0 ), 0.25 );
            }
    }
    return sum;
}

/**  What the floor mirrors: the detector's front from afar, ring by ring.
 *
 * @param p     Place in its plane, metres from the axis. (in)
 * @param glow  The light in the middle. (in)
 * @param soft  How blurred the picture is, metres. (in)
 *
 * @return
 *   The light.
 **/
vec3 rose( vec2 p, float glow, float soft )
{
    float r = length( p ), f = 0.35 + soft;
    vec3  iron = turned( vec3( 0.30, 0.040, 0.022 ), paintP );
    vec3  c = vec3( 0.75, 0.85, 1.0 ) * glow * 3.0 * exp( -r * r / ( 0.35 + 2.0 * soft * soft ) );
    c += vec3( 0.03, 0.30, 0.95 ) * glow * ( smoothstep( 1.0 - f, 1.0 + f, r ) - smoothstep( 2.0 - f, 2.0 + f, r ) );
    c += turned( glass( ( r - 2.0 ) * 4.4, 0.0 ), hueP ) * glow * 1.5
         * ( smoothstep( 2.0 - f, 2.0 + f, r ) - smoothstep( 3.35 - f, 3.35 + f, r ) );
    c += iron * glow * 0.40 * ( smoothstep( 3.9 - f, 3.9 + f, r ) - smoothstep( 6.9 - f, 6.9 + f, r ) );
    c += vec3( 0.85, 0.92, 1.0 ) * 0.55 * exp( -( r - 7.3 ) * ( r - 7.3 ) / ( 0.02 + soft * soft ) ) * 0.20
         / ( 0.14 + soft );
    return c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), w = vEye + vPos;

    // the light in the middle: it glows with the music and flashes with every collision
    float num, burst = 0.0, far = smoothstep( 9.0, 30.0, length( vEye ) );
    vec3  mood = vec3( 0.0 );
    for ( int i = 0; i < 4; ++i ) // on the slow clock each half flashes for itself
    {
        int   slot = min( i, 2 );
        vec2  c = collision( slot, i / 3, num );
        float f = c.y * flash( c.x ) * ( slot == 2 ? 0.75 : 1.0 );
        burst += f;
        mood += f * dye( 1, dice( num * DICE.x + DICE.y + ( slot == 2 ? CLOCK.y : CLOCK.x ) ).x );
    }
    float glow = ( 0.62 + 0.55 * audioSwell ) * ( 0.86 + 0.30 * burst + 0.10 * audioKick );
    float lamps = ( 1.0 - 0.85 * nightP ) * ( 0.85 + 0.25 * audioSwell );
    vec3  hot = vec3( 1.0, 0.93, 0.82 ), cool = vec3( 0.72, 0.88, 1.0 ), gas = vec3( 0.36, 0.66, 1.0 );
    // what the coloured windows make of it
    vec3 dyed = mix( hot, ( turned( vec3( 1.0, 0.42, 0.20 ), hueP ) + 1.6 * mood ) / ( 1.0 + burst ), 0.55 );
    vec3 col = vec3( 0.0 );

    if ( vPart == 4 ) // a track
    {
        float across = 1.0 - vLocal.y * vLocal.y, core = across * across * across * across;
        col = vTone * ( 0.10 + 1.10 * across + 1.3 * core ) + dot( vTone, vec3( 0.33 ) ) * 0.9 * core * core;
        fragColor = vec4( pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) ) + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ),
                          1.0 );
        return;
    }
    if ( vPart > 0 )
    {
        vec4  t0 = vPart == 1 ? texture( texMeshMaterial, vec3( vUV, 0.0 ) )
                              : texture( texMeshMaterial2, vec3( vUV, 0.0 ) );
        vec3  mr = vPart == 1 ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                              : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
        vec3  m = vPart == 1 ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                             : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        vec3  base = pow( t0.rgb, vec3( 2.2 ) );
        float sight = m.z, lit = t0.a * t0.a;
        m.xy = m.xy * 2.0 - 1.0;
        m.z = sqrt( max( 1.0 - dot( m.xy, m.xy ), 0.0 ) );
        vec3 n0 = normalize( vNormal );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) ); // at its outline a surface is seen edge-on
        vec3 n = normalize( cotangentFrame( n0, vPos, vUV ) * m ), nx = dFdx( n0 ), ny = dFdy( n0 );
        // how far it turns within a pixel: the highlight on a thin pipe widens by as much
        float turn = min( 0.5 * ( dot( nx, nx ) + dot( ny, ny ) ), 0.5 );
        if ( vPart == 1 ) // the iron's paint
            base = mix( base, turned( base, paintP ), smoothstep( 0.02, 0.09, base.r - 1.6 * max( base.g, base.b ) ) );

        float rough = clamp( mr.g, 0.10, 1.0 ), metal = mr.b, nv = max( dot( n, -d ), 0.0 ), from = length( vLocal.xy );
        bool  bowl = vPart == 1 && vLocal.z < BOWL.z && from < BOWL.y && from > BOWL.x;
        bool  back = vPart == 2 && abs( vLocal.x ) > RACKS; // the racks along the galleries
        // the bowl throws the light back to the middle, not into our eyes; the racks' fronts are dull
        float shine = bowl ? 0.40 - 0.25 * mr.r : back ? 0.2
                                                       : 1.0;
        vec3  f0 = mix( vec3( 0.04 ), base, metal ), diff = base * ( 1.0 - 0.85 * metal );

        // the light in the middle, and its rest that the walls throw back
        vec3  l = -w;
        float r2 = dot( l, l );
        l /= sqrt( r2 );
        float gl = 2.0 / ( pow( rough, 4.0 ) + 0.004 + turn ), nl = dot( n, l );
        float sp = min( pow( max( dot( n, normalize( l - d ) ), 0.0 ), gl ) * ( gl + 2.0 ) * 0.125, 5.0 );
        vec3  e = ( vPart == 1 ? hot : dyed ) * glow
                  * ( vPart == 1 ? 17.0 * ( 1.0 + 0.8 * far ) / ( r2 + 2.0 ) : 300.0 / ( r2 + 90.0 ) );
        col += e * sight * ( diff * max( nl, 0.0 ) + f0 * sp * shine * smoothstep( 0.0, 0.12, nl ) );
        col += ( vec3( 0.0045, 0.0068, 0.011 ) * ( 1.0 + 1.4 * lamps )
                 + hot * glow * 0.026 * exp( -0.05 * length( w ) ) )
               * ( diff * ( 0.6 + 0.4 * n.y ) + f0 * ( 0.4 + 0.6 * pow( 1.0 - nv, 4.0 ) ) );

        if ( vPart == 1 )
        {
            float th = degrees( atan( from, -vLocal.z ) ), ph = degrees( atan( vLocal.x, vLocal.y ) );
            float tone = 0.25 + 1.15 * note( vId );
            // the lamps in the chambers sound with the sector's note, the ring at the wall burns steadily
            bool ring = from > BOWL.w;
            vec3 lamp = ring ? cool * ( 0.40 + 0.20 * audioSwell + 0.35 * note( vId ) )
                             : mix( cool, dye( 1, 0.3 ) * 1.6, 0.35 ) * tone;
            col += lamp * lit * 1.5 * ( base + 0.25 * f0 );
            if ( bowl )
            {
                bool  gem = th < CELL.x - 0.3;
                vec4  q = gem ? GEM : CELL;
                vec2  cell = floor( vec2( ( th - q.x ) / ( q.y - q.x ), ph / SLICE + 0.5 ) * q.zw );
                vec2  mid = ( ( cell + 0.5 ) / q.zw - vec2( 0.0, 0.5 ) ) * vec2( q.y - q.x, SLICE ) + vec2( q.x, 0.0 );
                float side = abs( cell.y - 0.5 * ( q.w - 1.0 ) );
                int   b = gem ? 19 + int( 5.0 - cell.x + side ) : 1 + int( 2.0 * ( 5.0 - cell.x ) + side * 1.5 );
                float loud = band( b );
                vec3  tint = gem ? vec3( 0.02, 0.30, 1.0 ) : glass( cell.x, side );
                float own = loud * loud * ( gem ? 1.5 : 2.6 ) + ( gem ? 0.09 : 0.36 );
                col += mr.r * shower( mid.x, mid.y, turned( tint, gem ? 0.0 : hueP ), own ) * ( 0.35 + 0.65 * nv )
                       * ( 1.0 + 2.2 * far );
            }
            else
                col += mr.r * base * lamp * ( ring ? 0.62 : 2.0 );
        }
        else
        {
            col += gas * lit * lamps * 0.46 * ( diff + 0.35 * f0 );
            if ( vPart == 3 ) // the ring of lamps shines on the wall round it
                col += cool * ( 0.5 + 0.4 * audioSwell ) * 0.24 / ( 0.30 + max( length( w.xy ) - 7.8, 0.0 ) ) * diff
                       * smoothstep( 7.6, 7.9, length( w.xy ) );
            if ( mr.r > 0.02 )
            {
                vec3 h = dice( dot( floor( vLocal.yz * vec2( 24.0, 28.0 ) ), vec2( 1.0, 57.0 ) ) + float( vId ) * 7.7 );
                float blink = 0.30
                              + 0.70 * smoothstep( -0.2, 0.5, sin( sceneTime * ( 0.8 + 3.0 * h.x ) + TURN * h.y ) );
                col += base * mr.r * ( back ? 3.6 * blink * ( 0.95 + 0.38 * audioHat ) : 2.6 * ( 0.25 + 0.75 * lamps ) )
                       * ( back ? vec3( 1.0 ) : cool );
            }
            if ( vPart == 2 && w.y < FLOOR + 0.12 && n0.y > 0.7 ) // the floor mirrors the detector
            {
                vec3 v = reflect( d, normalize( mix( n0, n, 0.35 ) ) );
                if ( v.z > 0.02 )
                {
                    float run = -w.z / v.z;
                    vec2  at = w.xy + v.xy * run;
                    col += rose( at, glow, 0.15 + rough * rough * 0.32 * run ) * ( 0.07 + 1.0 * pow( 1.0 - nv, 4.0 ) )
                           * smoothstep( 0.80, 0.25, rough );
                }
            }
        }
    }

    // the haze: the lamps along the galleries, the glow in the middle
    // the air thickens with the square of the distance: near things stay crisp
    float len = min( dist, 85.0 ), thick = vPart == 0 ? 0.1 : 1.0 - exp( -0.0004 * len * len );
    vec3  air = vec3( 0.007, 0.018, 0.040 ) * ( 0.35 + 1.1 * lamps ) + dyed * glow * 0.007;
    col = col * exp( -0.011 * len ) + air * thick;
    float b = -dot( d, vEye ), D = max( length( vEye + d * b ), 0.05 );
    float seen = ( atan( ( len - b ) / D ) + atan( b / D ) ) / D;
    vec3  off = vEye + d * b + 1e-5; // where the view passes the middle: twelve faint rays stand out from it
    float rays = 0.80 + 0.20 * cos( 12.0 * atan( off.x, off.y ) ) * smoothstep( 0.1, 1.2, D );
    col += vec3( 0.50, 0.70, 1.0 ) * glow * rays * ( 0.016 * seen + 0.0009 * seen * seen * step( 0.0, b ) );
    float wide = sqrt( D * D + 9.0 ); // the whole bowl shines into the haze
    col += mix( gas, dyed, 0.45 ) * glow * 0.052 * far * ( atan( ( len - b ) / wide ) + atan( b / wide ) ) / wide;

    fragColor = vec4( pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) ) + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 );
}
