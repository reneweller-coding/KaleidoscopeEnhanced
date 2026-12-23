<#
.SYNOPSIS
    Packs Models/ into the downloadable 3D model pack.

.DESCRIPTION
    The 3D models are optional extra content, not part of the repository: at
    over two gigabytes they outweigh everything else many times over, and git
    keeps blobs forever, so committing them could not be undone. They are
    published as GitHub release assets instead -- a release asset may be up to
    2 GiB and does not count toward the repository's size.

    A released program keeps needing the pack it was built with, so a new cut
    of the packs gets a NEW tag and the old release stays.  Create it with
    --latest=false: the program's update check asks GitHub for the latest
    release and must find the program there, not a pack.

    The engine treats them as optional: Configuration.cpp skips any
    geom="mesh" scene whose model file is missing, and reports the count once
    at startup. A plain install therefore works, with fewer scenes.

    The pack is split by THEME rather than shipped as one archive. Each part
    is a few hundred MB, which is far friendlier to download and lets someone
    take just the ships, or just the non-space content. Unpacking any subset
    into Models/ enables exactly the scenes that subset covers.

.PARAMETER OutDir
    Where to write the archives. Defaults to dist\.

.PARAMETER Single
    Write ONE archive containing everything instead of the themed split.

.EXAMPLE
    .\Tools\make_model_pack.ps1
    .\Tools\make_model_pack.ps1 -Single -OutDir C:\temp
#>
[CmdletBinding()]
param(
    [string] $OutDir = "",
    [switch] $Single
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$models = Join-Path $root "Models"
if (-not $OutDir) { $OutDir = Join-Path $root "dist" }

if (-not (Test-Path $models)) { throw "No Models folder at $models" }
$all = Get-ChildItem (Join-Path $models "*.glb")
if ($all.Count -eq 0) { throw "Models folder is empty - nothing to pack." }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Which theme a model belongs to is decided by the scenes that USE it, so the
# split cannot drift out of step with the catalogue: parse Komplett.xml and
# group by the shader family each model appears under.
$cat = Get-Content (Join-Path $root "Presets\Komplett.xml") -Raw
$themeOf = @{}
# The craft of Tools/shipyard say themselves what they are: a scene of another family (Hologram, Condensation) may
# show one first, and the first scene would decide.
$stationNames = '^(Station|Capital|Spindle|Refinery|Shipyard|Depot|Relay|Rock|Farm|Belt|Dock|Promenade|Ladder|Field|Harbour|Bridge|Lounge|Comet|Ring|Wreckage|Gate|Medusa|Relic|Festival|Telescope|Beacon|NightLine|Canopy|Crew|Worksite|Glass|EngineHall|Cylinder|Crater|Crawler|Chart|Overgrown|Fair|Forge|Base|Rubble|Tunnel|Bar|Sleepers|Sealed|ColdHold|Cabin)'
$craft = Get-Content (Join-Path $root "Tools\shipyard\yard.tsv") -Encoding UTF8 |
    Where-Object { $_ -and $_ -notmatch '^#' } | ForEach-Object { ($_ -split "`t")[0] }
foreach ($c in $craft) {
    if ($cat -match "Models\\+$c\.glb") { $themeOf[$c] = if ($c -cmatch $stationNames) { 'stations' } else { 'ships' } }
}
foreach ($m in [regex]::Matches($cat, '<TextureShader[^>]*?Scene3D\\+(?<fam>\w+)\.frag[^>]*?>')) {
    $fam = $m.Groups['fam'].Value
    $theme = switch -Regex ($fam) {
        'Ship(Flyby|Docking)|AtmosphericEntry|Spaceship|Hologram' { 'ships' }
        'Station$'                                               { 'stations' }
        # Fleet flies space craft too, even though its scenes are formations
        # rather than single hulls.
        'Fleet'                                                  { 'ships' }
        default                                                  { 'objects' }
    }
    # \w, not [A-Za-z0-9]: the light variants for instancing are called Foo_lod, and until models-v3 they were left out
    # of every pack -- ten scenes of the catalogue never appeared on a machine that got its models from there.
    foreach ($mm in [regex]::Matches($m.Value, 'Models\\+(?<n>\w+)\.glb')) {
        $n = $mm.Groups['n'].Value
        if ($craft -ccontains $n) { continue }
        # A model used by several families lands in the first one that claims
        # it; stations pulled into docking scenes stay with the stations.
        if (-not $themeOf.ContainsKey($n)) { $themeOf[$n] = $theme }
        elseif ($themeOf[$n] -eq 'ships' -and $theme -eq 'stations') { $themeOf[$n] = 'stations' }
    }
}

# Every model a scene asks for has to be on disk and in one of the packs, or that scene is skipped for everyone but us.
$wanted = [regex]::Matches($cat, 'Models\\+([^"\\]+?)\.glb') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
$onDisk = $all | ForEach-Object BaseName
$lost = $wanted | Where-Object { $onDisk -notcontains $_ -or -not $themeOf.ContainsKey($_) }
if ($lost) { throw "Models the catalogue needs, but no pack would hold: $($lost -join ', ')" }

function New-Pack([string]$name, $files) {
    if ($files.Count -eq 0) { return }
    $zip = Join-Path $OutDir "KaleidoscopeModels-$name.zip"
    if (Test-Path $zip) { Remove-Item $zip -Force }
    Compress-Archive -Path $files.FullName -DestinationPath $zip -CompressionLevel Optimal
    $mb = (Get-Item $zip).Length / 1MB
    "{0,-46} {1,4} Modelle  {2,7:N0} MB" -f (Split-Path $zip -Leaf), $files.Count, $mb
}

Write-Output "Packing $($all.Count) models from $models"
Write-Output ""
if ($Single) {
    New-Pack "all" $all
} else {
    foreach ($t in @('ships', 'stations', 'objects')) {
        New-Pack $t ($all | Where-Object { $themeOf[$_.BaseName] -eq $t })
    }
    $orphans = $all | Where-Object { -not $themeOf.ContainsKey($_.BaseName) }
    if ($orphans) {
        Write-Output ""
        Write-Output "Not referenced by any scene, left out of the packs:"
        $orphans | ForEach-Object { "  $($_.BaseName)" }
    }
}

Write-Output ""
Write-Output "Upload with (a release asset may be up to 2 GiB):"
Write-Output "  gh release upload <tag> $OutDir\KaleidoscopeModels-*.zip"
Write-Output "Users unpack any subset into the program's Models folder."
