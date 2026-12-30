# Installs Pebble Sky on Windows, or updates it to the latest release:
#   irm https://raw.githubusercontent.com/adiG792/pebble-sky/main/install.ps1 | iex
#
# It downloads the installer from the release page, compares it with the
# release's checksum and runs it for this user. It needs no administrator.
# To choose a version or not to open the app afterwards, set these first:
#   $env:PEBBLE_SKY_VERSION = "0.11.0"
#   $env:PEBBLE_SKY_NO_OPEN = "1"

# In a function, so half a download of this script does nothing.
function Install-PebbleSky {
  $ErrorActionPreference = "Stop"
  # Windows PowerShell draws the progress so slowly that a download takes minutes.
  $ProgressPreference = "SilentlyContinue"
  [Net.ServicePointManager]::SecurityProtocol =
    [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $repo = "adiG792/pebble-sky"
  $page = "https://github.com/$repo/releases"

  if ([Environment]::OSVersion.Version.Major -lt 10) {
    throw "Pebble Sky needs Windows 10 or 11."
  }
  $version = "$env:PEBBLE_SKY_VERSION".TrimStart("v")
  if (-not $version) {
    $release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -UseBasicParsing
    $version = "$($release.tag_name)".TrimStart("v")
  }
  if ($version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Couldn't find the latest version. Download it from $page."
  }

  $file = "Pebble-Sky-$version-win-x64-Setup.exe"
  $work = Join-Path ([IO.Path]::GetTempPath()) ("pebble-sky-" + [Guid]::NewGuid())
  New-Item -ItemType Directory $work | Out-Null
  try {
    $setup = Join-Path $work $file
    Write-Host "Downloading Pebble Sky $version..."
    Invoke-WebRequest "$page/download/v$version/$file" -OutFile $setup -UseBasicParsing
    $sums = Join-Path $work "SHA256SUMS.txt"
    Invoke-WebRequest "$page/download/v$version/SHA256SUMS.txt" -OutFile $sums -UseBasicParsing
    $line = Get-Content $sums | Where-Object { ($_ -split '\s+\*?', 2)[1] -eq $file }
    $expected = ("$line" -split '\s+')[0]
    $actual = (Get-FileHash $setup -Algorithm SHA256).Hash
    if (-not $expected -or $expected -ne $actual) {
      throw "The download doesn't match its checksum, so nothing was installed. Try again."
    }
    # The installer has no questions. Quietly, it doesn't open the app either.
    $quiet = [bool]$env:PEBBLE_SKY_NO_OPEN
    $done = if ($quiet) { Start-Process $setup "/S" -Wait -PassThru } else { Start-Process $setup -Wait -PassThru }
    if ($done.ExitCode -ne 0) { throw "The installer stopped with code $($done.ExitCode)." }
    Write-Host "Pebble Sky $version is installed."
  }
  finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Install-PebbleSky
