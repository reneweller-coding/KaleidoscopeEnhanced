//@doc
 *
 * @brief Down a hollow trunk without an end: tier under tier of waved shelves, zoned like the turkey tail on a log, stand
 * from the wall toward the middle; one sinks past shelves as large as the picture to others as small as a fingernail,
 * and on every one the zones of velvet and satin wander from the foot to the bright lip.
 *
 * Why it works: a tier is a ring of six or seven shelves round a free middle, and every tier is the one above it, made
 * smaller by the same factor; so the way down never ends and a new tier is born where it is too small to be seen.
 * A shelf is what its growth has reached, fast to the front and slow to the back, and every line of equal time is a zone.
 * The upper tier always lies on the lower one and throws its shadow down on it.
 *
 * The music: the beat's energy lets us sink and pushes the zones outward (integrated); the slow bass ruffles the shelves
 * deeper; the swell broadens the bright lip.
 *
 * Knobs: sizeP how many shelves to a tier, ruffleP how ruffled, fineP how fine the zones, schemeP the palette.
//@params sizeP ruffleP fineP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.

const float TAU = 6.2831853;                                  ///< A turn.
const float STEP = 1.62;                                      ///< By which factor a tier is larger than the one below it.
const float WIDEST = 2.05;                                    ///< The free middle of the uppermost tier, in picture heights, when it is taken away.

/**  One shelf of one tier.
 *
 * @param tier  The tier's number; it keeps it as long as it lives. (in)
 * @param j     The shelf's place in the ring. (in)
 * @param many  How many the ring has. (in)
 * @param who   Its number. (out)
 * @param reach How far it has grown, the tier's free middle having the radius 1. (out)
 * @param dir   Which way it grows. (out)
 *
 * @return
 *   Its foot.
 **/
vec2 shelfAt(float tier, float j, float many, out float who, out float reach, out vec2 dir)
{
    who = hash21(vec2(mod(j + 4.0 * many, many) + 3.0, tier + 11.0));
    float a = (j + 0.5 + 0.34 * (fract(who * 31.0) - 0.5)) * TAU / many, b = a + 0.75 * (fract(who * 17.0) - 0.5) + 0.07 * sin(0.31 * sceneTime + 20.0 * who);
    reach = mix(1.35, 1.85, fract(who * 57.0)) * (1.0 + 0.045 * sin(0.37 * sceneTime + 0.12 * audioAdvance + 40.0 * who));
    dir = -vec2(cos(b), sin(b));
    return 2.55 * vec2(cos(a), sin(a));
}

/**  When the growth reached a place, as a length, and how that changes.
 *
 * @param q    The place from the foot. (in)
 * @param dir  The shelf's direction. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   The length, its change to the right and upward, and the ruffle there -1..1.
 **/
vec4 grownAt(vec2 q, vec2 dir, float who)
{
    float l = max(length(q), 1e-4), cr = dir.x * q.y - dir.y * q.x, th = atan(cr, dot(q, dir)), co = cos(th);
    float x = max(0.5 + 0.5 * co, 0.0), front = 0.40 + 0.60 * pow(x, 0.75);
    float dfront = -0.60 * 0.75 * pow(max(x, 1e-3), -0.25) * 0.5 * sin(th);
    float grow = smoothstep(0.1, 1.1, l), k = mix(0.45, 1.0, ruffleP), s1 = 6.28 * who, s2 = 40.0 * who;
    float ru = sin(6.0 * th + s1 + 1.2 * l) + 0.50 * sin(11.0 * th + s2 - 1.6 * l), dru = 6.0 * cos(6.0 * th + s1 + 1.2 * l) + 5.5 * cos(11.0 * th + s2 - 1.6 * l);
    float amp = 0.052 * k * grow, f = 1.0 / (front * (1.0 + amp * ru)), F = l * f;
    float dth = -F * (dfront / front + amp * dru / (1.0 + amp * ru));
    vec2  e = q / l;
    return vec4(F, e * f + vec2(-e.y, e.x) * dth / l, ru / 1.5);
}

/**  A palette's colour made fit for a large area: a pale one grows deeper and fuller, the others stay as they are.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour for an area.
 **/
vec3 fullOf(vec3 c)
{
    return c * mix(vec3(1.0), 0.86 * c / max(max(c.r, max(c.g, c.b)), 0.01), smoothstep(0.50, 0.85, luma(c)));
}

void main()
{
    float px = 1.0 / resolution.y, sink = (0.055 * sceneTime + 0.060 * audioAdvance) / log(STEP) + 50.0 * startSeed.z, whole = floor(sink), part = sink - whole;
    vec2  eye = vec2(0.30 * cos(0.045 * sceneTime + TAU * startSeed.x), 0.15 * sin(0.058 * sceneTime + TAU * startSeed.y)), p = screenP() - eye;
    float bBelow = -1.0, bWho = -1.0, bReach = 1.0, bTier = 0.0, bSize = 1.0, bTurn = 0.0, who, reach;
    vec4  bF = vec4(0.0, 1.0, 0.0, 0.0), f;
    vec2  bQ = vec2(0.0), bDir = vec2(1.0, 0.0), dir;
    // from the uppermost tier down to the first shelf that lies here; the tiers passed on the way throw their shadow
    float soft = 1.0, line = 1.0;
    for (int n = 0; n < 11; ++n)
    {
        float tier = float(int(whole) + n), size = WIDEST * exp((part - 1.0 - float(n)) * log(STEP)), h = hash11(tier + 0.7), many = 6.0 + floor(1.99 * fract(h * 7.0)) + floor(1.99 * sizeP);
        float turn = TAU * h + (mod(tier, 2.0) < 0.5 ? 0.030 : -0.022) * sceneTime, ct = cos(turn), st = sin(turn);
        mat2  M = mat2(ct, st, -st, ct);                                           // from the tier's axes to the screen
        vec2  P = p * M / size, L = P + vec2(-0.6, 0.8) * M * 0.26;
        float at = floor(atan(P.y, P.x) * many / TAU);
        if (length(P) > 3.75 || length(P) < 0.25) continue;
        float fade = n == 0 ? smoothstep(0.55, 0.98, part) : 0.0;                    // the uppermost takes its shadow away before it goes
        for (int i = -1; i <= 1; ++i)
        {
            vec2  foot = shelfAt(tier, at + float(i), many, who, reach, dir), q = P - foot;
            if (length(q) > 1.10 * reach) continue;
            f = grownAt(q, dir, who);
            if (f.x < reach && who > bWho) { bWho = who; bF = f; bReach = reach; bQ = q; bDir = dir; bTier = tier; bSize = size; bTurn = turn; bBelow = float(n); }
        }
        // once more for the shadows: of this tier's shelves above the one that was found, or of all of them
        for (int i = -1; i <= 1; ++i)
        {
            vec2  foot = shelfAt(tier, at + float(i), many, who, reach, dir);
            if (bBelow >= 0.0 && who <= bWho) continue;
            f = grownAt(P - foot, dir, who);
            float near0 = (f.x - reach) / max(length(f.yz), 0.5);
            f = grownAt(L - foot, dir, who);
            float over = (f.x - reach) / max(length(f.yz), 0.5);
            soft = min(soft, max(fade, mix(0.42, 1.0, smoothstep(-0.16, 0.16, over))));
            soft = min(soft, max(fade, 0.45 + 0.55 * smoothstep(0.0, 0.10, near0)));
            line = min(line, smoothstep(-0.5, 2.0, near0 * size / px));
        }
        if (bBelow >= 0.0) break;
    }
    vec3  T0 = palOf(0.0), T1 = fullOf(palOf(1.0)), T2 = fullOf(palOf(2.0)), T3 = fullOf(palOf(3.0)), T4 = palOf(4.0), deepC = mix(T4, T2, 0.35);
    float r0 = length(p), far = 0.85 * exp(-r0 / 0.05);
    if (bBelow < 0.0) { matFinish(mix(mix(T0, T1, 0.7) * soft, deepC, smoothstep(0.05, 0.0, r0))); return; }
    // from here on in units of the shelf's reach
    float q1 = px / (bSize * bReach), F = bF.x / bReach, grad = max(length(bF.yz), 0.5), rim = (1.0 - F) / grad, l = length(bQ) / bReach;
    float ct = cos(bTurn), st = sin(bTurn);
    mat2  M = mat2(ct, st, -st, ct);
    vec2  way = bF.yz / grad, side = vec2(-way.y, way.x);
    float th = atan(bDir.x * bQ.y - bDir.y * bQ.x, dot(bQ, bDir));
    // the zones: a group of five of unequal breadth comes again and again, and wanders outward
    float groups = mix(1.35, 2.15, fineP), G = groups * F - 0.045 * sceneTime - 0.035 * audioAdvance + 7.0 * bWho + 60.0, id = floor(G), u = G - id;
    vec2  z = u < 0.34 ? vec2(0.0, 0.34) : u < 0.46 ? vec2(0.34, 0.12) : u < 0.74 ? vec2(0.46, 0.28) : u < 0.82 ? vec2(0.74, 0.08) : vec2(0.82, 0.18);
    float y = (u - z.x) / z.y, wide = z.y / groups / grad, edge = min(y, 1.0 - y) * wide;           // the way to the zone's border
    bool  first = fract(bWho * 7.0) < 0.55;
    vec3  A = first ? T1 : T2, B = first ? T2 : T1, C;
    float plush = 0.0, odd = hash11(id + 91.0 * bWho);
    if (u < 0.34) { C = A; plush = 1.0; }
    else if (u < 0.46) C = mix(A, T0, 0.60);
    else if (u < 0.74) C = mix(B, T4, 0.06);
    else if (u < 0.82) C = odd < 0.55 ? T3 : T4;
    else C = mix(A, B, 0.22);
    float glow = (0.036 + 0.018 * clamp(audioSwell, 0.0, 1.0)) * (1.0 + 0.55 * bF.w), lip = smoothstep(glow + q1, glow - q1, rim), show = smoothstep(3.0, 8.0, wide / q1);
    C = mix(C, fract(bWho * 23.0) < 0.24 ? mix(T3, T4, 0.12) : mix(T4, B, 0.46), lip);
    C = matGrain(C, 0.5 + 0.4 * bQ + bWho, 3.5, 0.13);
    // each zone is a soft roll of its own; between two of them a groove; fine pleats run from the foot to the lip
    float many = 72.0, hair = 2.0 * fract((many * th + 2.0 * sin(3.0 * F + 9.0 * bWho)) / TAU) - 1.0, fine = smoothstep(5.0, 11.0, TAU * l / many / q1) * smoothstep(0.0, 0.18, min(y, 1.0 - y)) * (u >= 0.46 && u < 0.74 ? 1.0 : 0.0) * (1.0 - lip);
    float ruf = (0.75 + 0.35 * clamp(audioBassSlow, 0.0, 1.0)) * mix(0.55, 1.0, ruffleP) * smoothstep(0.10, 0.8, l), roll = cos(6.0 * th + 6.28 * bWho + 1.2 * l * bReach) + 0.55 * cos(11.0 * th + 40.0 * bWho - 1.6 * l * bReach);
    vec2  slope = way * (0.30 - (y - 0.5) * 1.15 * show * (1.0 - lip)) - side * (0.44 * ruf * roll + 0.62 * fine * hair);
    float lx = clamp(rim / glow, 0.0, 1.0) * 2.0 - 1.0;
    slope = mix(slope, way * (0.10 + 1.25 * lx / sqrt(max(1.0 - 0.86 * lx * lx, 0.1))) - side * 0.35 * ruf * roll, lip);
    vec3  nn = matNormal(M * slope);
    vec3  satin = 0.62 * matGloss(C, nn, 0.22) + 0.62 * matSatin(C, M * way, nn, 2.2), velvet = C * (0.42 + 0.90 * max(dot(nn, vec3(-0.4243, 0.5657, 0.7071)), 0.0)) + mix(C, T4, 0.25) * 0.8 * pow(1.0 - nn.z, 1.5);
    vec3  lit = mix(mix(satin, velvet, plush), matGloss(C, nn, 0.12), lip);
    lit *= mix(1.0, 0.42 + 0.58 * smoothstep(0.0, min(0.020, 0.4 * wide), edge), show * (1.0 - lip)) * (1.0 - 0.42 * fine * smoothstep(0.55, 1.0, abs(hair)));
    lit *= mix(1.0, 0.55 + 0.45 * smoothstep(glow, glow + 0.05, rim), 1.0 - lip);
    lit *= 0.50 + 0.50 * smoothstep(0.0, 0.40, l);                                                    // the foot lies in the hollow
    lit *= soft * line * smoothstep(0.0, 2.0 * q1, rim);
    // far down everything dissolves into the light that comes from there
    lit = mix(mix(A, B, 0.4) * 0.55, lit, smoothstep(14.0, 34.0, 1.0 / q1));
    lit = mix(lit, deepC, smoothstep(0.05, 0.0, r0)) + deepC * far * 0.45;
    matFinish(1.38 * lit);
}
