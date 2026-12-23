# verify.ps1 — the project's verification loop as a committed tool.
#
#   .\Tools\verify.ps1 -Smoke                 # run every preset 9 s, grep the log
#   .\Tools\verify.ps1 -Roundtrip             # PresetEditor --roundtrip per preset
#   .\Tools\verify.ps1 -Transcheck            # sweep all FxPlain styles
#   .\Tools\verify.ps1 -Scenes Physarum,JellyBody   # probe single visuals
#       (Scene3D names need -Geom to match: points|cubes|ribbon|grid|quads;
#        2D Scene effects are detected automatically)
#
# Probes run the Release exe offline (-w WAV) with recording (-r) and drop a
# late frame as Tools\probe_<name>.jpg for visual review.  A synthetic
# broadband WAV (kicks + sawtooth chords + hats) is generated on first use.

param(
    [string[]] $Scenes = @(),
    [string]   $Geom = "points",
    [int]      $StateBytes = 0,
    [switch]   $Smoke,
    [switch]   $Roundtrip,
    [switch]   $Transcheck,
    [int]      $Seconds = 16,
    # Where the background photos come from. Overridable so a quantitative
    # scan can pin ONE image and get comparable numbers between runs.
    [string]   $ImageDir = "..\Images"
)

$root = Split-Path $PSScriptRoot -Parent
$rel  = Join-Path $root "Release"
$cfgD = Join-Path $root "Presets"
$wav  = Join-Path $PSScriptRoot "broadband120.wav"
# The presets as they are (a fixed list once missed some): every
# Presets\*.xml with a ConfigurationName, without the rig table, the Test* benches and ZZMesh.
$presets = Get-ChildItem (Join-Path $root "Presets") -Filter *.xml | ForEach-Object {
    $m = Select-String -Path $_.FullName -Pattern 'ConfigurationName="([^"]+)"' | Select-Object -First 1
    if ($m) { $m.Matches[0].Groups[1].Value }
} | Where-Object { $_ -notlike 'Test*' -and $_ -ne 'ZZMesh' } | Sort-Object

if (-not (Test-Path (Join-Path $rel "Kaleidoscope.exe"))) {
    Write-Host "Release\Kaleidoscope.exe fehlt - erst bauen."; exit 1
}

function Make-Wav {
    if (Test-Path $wav) { return }
    Write-Host "[verify] generating broadband test WAV..."
    Add-Type -TypeDefinition @"
using System; using System.IO;
public static class BroadSynth {
  public static void Make(string path) {
    int sr = 48000; double dur = 30.0; int n = (int)(sr * dur);
    double[] buf = new double[n]; Random rng = new Random(7);
    for (double t0 = 0; t0 < dur - 0.01; t0 += 0.5) {
      int s0 = (int)(t0*sr); int len = (int)(0.3*sr);
      for (int i=0; i<len && s0+i<n; i++) {
        double t = (double)i/sr;
        buf[s0+i] += 0.7 * Math.Sin(2*Math.PI*55*t) * Math.Exp(-t/0.09); } }
    for (double t0 = 0.25; t0 < dur - 0.01; t0 += 0.5) {
      int s0 = (int)(t0*sr); int len = (int)(0.03*sr);
      for (int i=0; i<len && s0+i<n; i++) {
        double t = (double)i/sr;
        buf[s0+i] += 0.15 * (rng.NextDouble()*2-1) * Math.Exp(-t/0.008)
                   * Math.Sin(2*Math.PI*8000*t); } }
    double[] f0 = { 110, 165, 220, 277 };
    for (int i=0; i<n; i++) {
      double t = (double)i/sr;
      double trem = 0.75 + 0.25 * Math.Sin(2*Math.PI*0.23*t);
      double s = 0;
      for (int v=0; v<f0.Length; v++)
        for (int h=1; h<=12; h++)
          s += Math.Sin(2*Math.PI*f0[v]*h*t + v) / (h*1.35);
      buf[i] += 0.055 * s * trem + 0.02 * (rng.NextDouble()*2-1); }
    using (var bw = new BinaryWriter(File.Create(path))) {
      int dataLen = n*2;
      bw.Write(System.Text.Encoding.ASCII.GetBytes("RIFF")); bw.Write(36+dataLen);
      bw.Write(System.Text.Encoding.ASCII.GetBytes("WAVEfmt "));
      bw.Write(16); bw.Write((short)1); bw.Write((short)1);
      bw.Write(sr); bw.Write(sr*2); bw.Write((short)2); bw.Write((short)16);
      bw.Write(System.Text.Encoding.ASCII.GetBytes("data")); bw.Write(dataLen);
      for (int i=0; i<n; i++) {
        double v = Math.Max(-0.98, Math.Min(0.98, buf[i]));
        bw.Write((short)(v*32767)); } } } }
"@
    [BroadSynth]::Make($wav)
}

$env:KALEIDO_NO_ACTIVATE = "1" # test runs stay out of sight and take no focus
function Run-One([string]$name, [string]$args2, [int]$secs) {
    Remove-Item (Join-Path $rel "kaleidoscope.log") -Force -ErrorAction SilentlyContinue
    $p = Start-Process -FilePath (Join-Path $rel "Kaleidoscope.exe") `
         -ArgumentList $args2.Split(' ') -WorkingDirectory $rel -PassThru
    Start-Sleep -Seconds $secs
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force } else { Write-Host "$name : CRASHED" }
    Start-Sleep -Seconds 1
    $err = @(Select-String -Path (Join-Path $rel "kaleidoscope.log") `
             -Pattern 'OpenGL ERROR','FAILED','FATAL' -CaseSensitive)
    Write-Host "$name : errors=$($err.Count)"
    if ($err.Count -gt 0) { $err | Select-Object -First 5 | ForEach-Object { Write-Host "    $($_.Line)" } }
    return $err.Count
}

$fail = 0

if ($Smoke) {
    Make-Wav
    foreach ($c in $presets) { $fail += Run-One $c "-c $c -w `"$wav`" -l" 9 }
}

if ($Roundtrip) {
    $ed = Join-Path $root "PresetEditor\build\Release\PresetEditor.exe"
    if (-not (Test-Path $ed)) { Write-Host "PresetEditor.exe fehlt"; $fail++ }
    else { foreach ($p in $presets) {
        & $ed --roundtrip (Join-Path $cfgD "$p.xml") (Join-Path $env:TEMP "rt_$p.xml")
        if ($LASTEXITCODE -ne 0) { Write-Host "$p : roundtrip FAILED"; $fail++ }
        else { Write-Host "$p : roundtrip ok" } } }
}

if ($Transcheck) {
    $ed = Join-Path $root "PresetEditor\build\Release\PresetEditor.exe"
    & $ed --transcheck
    if ($LASTEXITCODE -ne 0) { $fail++ }
}

foreach ($s in $Scenes) {
    Make-Wav
    $is3D  = Test-Path (Join-Path $root "Scene3D\$s.frag")
    $dir   = if ($is3D) { "Scene3D" } else { "Scene2D" }
    $cfg   = Join-Path $cfgD "_verify.xml"

    # Prefer the scene's REAL, already-registered <TextureShader> block from
    # Komplett.xml (with its own <float>/<int>/<expr> children) over a bare
    # synthetic tag -- a scene whose custom preset uniforms (e.g. a camera
    # distance with no safe GLSL-side fallback) default to 0 when unset can
    # render pure black in a probe despite being correctly wired up, which
    # cost real debugging time chasing a non-existent shader bug.
    # Komplett.xml contains BOTH "..\Scene3D\X.frag" and "..\\Scene3D\\X.frag"
    # (200 of 641 entries use the doubled form; the loader accepts either).  A
    # literal compare therefore missed every doubled entry and silently fell
    # through to the synthetic tag below -- which defaults to geom="points".
    # Probing e.g. a geom="cubes" scene as points renders a pure black frame,
    # i.e. exactly the "false black screen" this block exists to prevent.
    # Collapse runs of backslashes on both sides before comparing.
    $needle = ("..\$dir\$s.frag" -replace '\\+', '\')
    $srcNode = $null
    try {
        [xml]$komplett = Get-Content (Join-Path $cfgD "Komplett.xml") -Raw
        $srcNode = $komplett.configuration.TextureShader |
                   Where-Object { ($_.file -replace '\\+', '\') -eq $needle } |
                   Select-Object -First 1
    } catch {
        # A parse failure here means EVERY probe silently degrades to the
        # synthetic tag (geom="points"), which for tessellation/geometry-stage
        # scenes produces hundreds of phantom GL errors per probe. Say so.
        Write-Host "verify: WARNUNG - Komplett.xml nicht parsebar ($_), Probe faellt auf synthetischen Tag zurueck"
    }

    if ($srcNode) {
        $srcNode.SetAttribute("probability", "1.0")
        $srcNode.SetAttribute("minTimeSolo", "100")
        $srcNode.SetAttribute("maxTimeSolo", "120")
        $srcNode.SetAttribute("minTimeInterpolation", "20")
        $srcNode.SetAttribute("maxTimeInterpolation", "30")
        if ($StateBytes -gt 0) { $srcNode.SetAttribute("stateBytes", "$StateBytes") }
        $body = $srcNode.OuterXml
    } else {
        $sbAttr = if ($StateBytes -gt 0) { " stateBytes=`"$StateBytes`"" } else { "" }
        $attrs = if ($is3D) { "type=`"scene3d`" geom=`"$Geom`"$sbAttr" } else { "type=`"normal`"" }
        $body = '<TextureShader file="..\\' + $dir + '\\' + $s + '.frag" ' + $attrs + ' probability="1.0" complexity="1" minTimeSolo="100" maxTimeSolo="120" minTimeInterpolation="20" maxTimeInterpolation="30">' + "`n  </TextureShader>"
    }

    # -c matches the root element's ConfigurationName attribute, NOT the file
    # name. With the old ConfigurationName="verify" the lookup for "-c _verify"
    # failed every time and the app fell back to m_configurationList[0] --
    # which happened to be this very file only because "_" sorts before every
    # letter. Name the config exactly as it is requested so the probe no
    # longer depends on that accident.
    $xml = '<configuration ImageDirectory="' + $ImageDir + '" ConfigurationName="_verify">' + "`n" +
           $body + "`n" +
           '  <CombineShader file="..\\FX\\FxPlain.frag" type="normal" probability="1.0" complexity="1" minTimeSolo="100" maxTimeSolo="120" minTimeInterpolation="20" maxTimeInterpolation="30">' + "`n" +
           "  </CombineShader>`n</configuration>"
    [IO.File]::WriteAllText($cfg, $xml)
    # Recording folders are named by wall-clock second; if this run's own
    # folder doesn't appear (recorder not flushed yet, slow shader compile
    # eating the window, ...), "newest folder" silently falls back to the
    # PREVIOUS scene's -- two adjacent scenes then get byte-identical probes
    # that read as a real (and misleading) bug in whichever one runs second.
    # Snapshotting what already exists and requiring the picked folder to be
    # new turns that into a clean "no probe" instead of a false frame.
    $before = @(Get-ChildItem (Join-Path $rel "recordings") -Directory -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
    $fail += Run-One $s "-c _verify -w `"$wav`" -r -l" $Seconds
    $d = Get-ChildItem (Join-Path $rel "recordings") -Directory -ErrorAction SilentlyContinue |
         Where-Object { $before -notcontains $_.Name } | Sort-Object Name | Select-Object -Last 1
    if (-not $d) { Write-Host "$s : NO NEW RECORDING (stale-folder guard) -- probe skipped" }
    if ($d) {
        $jpgs = @(Get-ChildItem $d.FullName -Filter *.jpg | Sort-Object Name)
        if ($jpgs.Count -gt 0) {
            $f = [Math]::Max(0, $jpgs.Count - 5)
            Copy-Item $jpgs[$f].FullName (Join-Path $PSScriptRoot "probe_$s.jpg") -Force
            Write-Host "$s : $($jpgs.Count) frames -> Tools\probe_$s.jpg"
        }
    }
    Remove-Item $cfg -Force -ErrorAction SilentlyContinue
}

if ($fail -gt 0) { Write-Host "VERIFY: $fail FEHLER"; exit 1 }
Write-Host "VERIFY: alles ok"
