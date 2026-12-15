# SPDX-FileCopyrightText: The Klimpi Authors
# SPDX-License-Identifier: AGPL-3.0-or-later

[CmdletBinding()]
param(
    [ValidateSet('dev', 'install', 'browsers', 'lint', 'typecheck', 'test', 'mobile', 'arch', 'storybook', 'build', 'deploy')]
    [string]$Task = 'dev',
    [string]$ListenAddress = '0.0.0.0',
    [ValidateRange(1024, 65535)]
    [int]$Port = 5173,
    [string]$Locale = 'zh'
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$nodeVersion = (Get-Content -LiteralPath (Join-Path $projectRoot '.node-version') -Raw).Trim()
$nodeDirectory = Join-Path $projectRoot ".local/node-v$nodeVersion-win-x64"
$previousPath = $env:Path
$previousBrowsersPath = $env:PLAYWRIGHT_BROWSERS_PATH
$previousLocation = Get-Location

function Invoke-ProjectNpm {
    param([string[]]$NpmArguments)
    & npm.cmd @NpmArguments
    if ($LASTEXITCODE -ne 0) {
        throw "npm $($NpmArguments -join ' ') failed (exit $LASTEXITCODE)."
    }
}

try {
    Set-Location -LiteralPath $projectRoot
    if (Test-Path -LiteralPath (Join-Path $nodeDirectory 'node.exe')) {
        $env:Path = "$nodeDirectory;$env:Path"
    }
    if (-not $env:PLAYWRIGHT_BROWSERS_PATH) {
        $env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $projectRoot '.local/browsers'
    }
    $actualVersion = [version]((& node --version).TrimStart('v'))
    if (-not (($actualVersion.Major -eq 24 -and $actualVersion -ge [version]'24.15.0') -or $actualVersion.Major -ge 26)) {
        throw "Node $actualVersion is too old. Install Node $nodeVersion; see DEVELOPMENT.md."
    }
    Write-Host "Klimpi: Node $actualVersion, task $Task"

    switch ($Task) {
        'install' { Invoke-ProjectNpm -NpmArguments @('ci', '--no-audit', '--no-fund') }
        'browsers' {
            & npx.cmd --no-install playwright install chromium firefox
            if ($LASTEXITCODE -ne 0) { throw "Browser installation failed (exit $LASTEXITCODE)." }
        }
        'dev' { Invoke-ProjectNpm -NpmArguments @('run', 'dev', '--', '--host', $ListenAddress, '--port', "$Port", '--strictPort') }
        'deploy' {
            & node dev/deploy-lan.mjs
            if ($LASTEXITCODE -ne 0) { throw "Klimpi LAN deployment failed (exit $LASTEXITCODE)." }
        }
        'mobile' {
            # Finish message generation before starting a reader of its generated tree.
            Invoke-ProjectNpm -NpmArguments @('run', 'messages')
            & npx.cmd --no-install vitest run --project browser-mobile
            if ($LASTEXITCODE -ne 0) { throw "Mobile tests failed (exit $LASTEXITCODE)." }
        }
        'build' {
            $settings = Get-Content -LiteralPath 'project.inlang/settings.json' -Raw | ConvertFrom-Json
            if ($Locale -notin $settings.locales) { throw "Unknown locale: $Locale" }
            $previousLocale = $env:KLIMPI_LOCALE
            $previousRootOnly = $env:KLIMPI_ROOT_ONLY
            try {
                $env:KLIMPI_LOCALE = $Locale
                $env:KLIMPI_ROOT_ONLY = $null
                # The upstream postbuild uses POSIX assignments. Restore messages below
                # instead, and prerender just one language for a practical local build.
                Invoke-ProjectNpm -NpmArguments @('--ignore-scripts', 'run', 'build')
            }
            finally {
                $env:KLIMPI_LOCALE = $previousLocale
                $env:KLIMPI_ROOT_ONLY = $previousRootOnly
                Invoke-ProjectNpm -NpmArguments @('run', 'messages')
            }
        }
        default { Invoke-ProjectNpm -NpmArguments @('run', $Task) }
    }
}
finally {
    $env:Path = $previousPath
    $env:PLAYWRIGHT_BROWSERS_PATH = $previousBrowsersPath
    Set-Location -LiteralPath $previousLocation.Path
}
