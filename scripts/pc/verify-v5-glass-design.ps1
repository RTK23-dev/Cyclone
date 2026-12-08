# Match the approved Glass World visual shell, and optionally verify the exact bytes
# actually served by the installed Windows runtime against those just built.
[CmdletBinding(DefaultParameterSetName='Bundle')]
param(
    [Parameter(Mandatory, ParameterSetName='Bundle')][string]$BundleDir,
    [Parameter(Mandatory, ParameterSetName='Served')][uri]$BaseUri,
    [Parameter(ParameterSetName='Served')][object]$ExpectedManifest
)
$ErrorActionPreference = 'Stop'
if ($PSCmdlet.ParameterSetName -eq 'Bundle') {
    $root = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $BundleDir).Path)
    $prefix = $root.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    $index = [IO.File]::ReadAllText((Join-Path $root 'index.html'))
} else {
    if (!$BaseUri.IsLoopback -or $BaseUri.Scheme -ne 'http' -or
        $BaseUri.AbsolutePath -ne '/glass/' -or $BaseUri.UserInfo -or $BaseUri.Query -or $BaseUri.Fragment) {
        throw 'Pass only the local installed Glass URL, e.g. http://127.0.0.1:8799/glass/.'
    }
    $index = (Invoke-WebRequest -UseBasicParsing -Uri $BaseUri -TimeoutSec 10 -MaximumRedirection 0).Content
}
$paths = [regex]::Matches($index, '(?:src|href)="(?<ref>(?:/glass/|\./)?assets/[A-Za-z0-9._-]+\.(?:js|css))"') |
    ForEach-Object { $_.Groups['ref'].Value -replace '^(?:/glass/|\./)', '' } |
    Sort-Object -Unique
if (!($paths | Where-Object { $_ -like '*.js' }) -or !($paths | Where-Object { $_ -like '*.css' })) {
    throw 'V5 Glass design gate: index does not reference a packaged script and stylesheet.'
}
$activates = $false
$theme = $false
$files = @{}
foreach($path in $paths) {
    if ($PSCmdlet.ParameterSetName -eq 'Bundle') {
        $full = [IO.Path]::GetFullPath((Join-Path $root $path))
        if (!$full.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Asset outside bundle.' }
        $bytes = [IO.File]::ReadAllBytes($full)
    } else {
        $uri = [uri]::new($BaseUri, $path)
        $response = Invoke-WebRequest -UseBasicParsing -Uri $uri -TimeoutSec 10 -MaximumRedirection 0
        $bytes = $response.RawContentStream.ToArray()
    }
    $asset = [Text.Encoding]::UTF8.GetString($bytes)
    $files[$path] = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
    if ($path -like '*.js' -and $asset -match '\.dataset\.glassWorld\s*=\s*["'']on["'']') {
        $activates = $true
    }
    if ($path -like '*.css' -and $asset -match '\[data-glass-world\s*=\s*["'']?on["'']?\]' -and
        $asset.Contains('--gw-canvas-top:') -and $asset.Contains('--gw-surface:') -and
        $asset -match '\[data-theme\s*=\s*["'']?light["'']?\]') {
        $theme = $true
    }
}
if (!$activates -or !$theme) {
    throw 'V5 Glass design gate: expected active Glass World and its dark/light tokens. Do not package the prior alpha.157 skin.'
}
if ($ExpectedManifest) {
    if ($ExpectedManifest.Count -ne $files.Count) { throw 'Installed Glass asset count differs from the checked build.' }
    foreach ($path in $files.Keys) {
        if (!$ExpectedManifest.ContainsKey($path) -or $ExpectedManifest[$path] -ne $files[$path]) {
            throw "Installed Glass asset differs from the checked build: $path"
        }
    }
}
return $files
