param(
    [ValidateSet('get', 'toggle', 'next', 'prev')]
    [string]$Action = 'get'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Write-EmptyMedia {
    '{"available":false,"title":"","artist":"","isPlaying":false,"app":"","thumbnail":null}'
}

try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and
        $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]

    function Await-WinRt($WinRtTask, $ResultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(1800) | Out-Null
        return $netTask.Result
    }

    $manager = Await-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    if (-not $manager) {
        if ($Action -eq 'get') { Write-EmptyMedia } else { '{"ok":false}' }
        exit 0
    }

    $session = $manager.GetCurrentSession()
    if (-not $session) {
        if ($Action -eq 'get') { Write-EmptyMedia } else { '{"ok":false}' }
        exit 0
    }

    switch ($Action) {
        'get' {
            $props = Await-WinRt ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $playback = $session.GetPlaybackInfo()
            $isPlaying = ($playback -and $playback.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
            $title = if ($props -and $props.Title) { [string]$props.Title } else { '' }
            $artist = if ($props -and $props.Artist) { [string]$props.Artist } else { '' }
            $app = if ($session.SourceAppUserModelId) { [string]$session.SourceAppUserModelId } else { '' }
            $thumbnail = $null

            if ($props -and $props.Thumbnail) {
                $stream = $null
                $netStream = $null
                $ms = $null
                try {
                    $stream = Await-WinRt ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
                    $maxBytes = 409600
                    if ($stream -and $stream.Size -gt 0 -and $stream.Size -le $maxBytes) {
                        $contentType = if ($stream.ContentType) { [string]$stream.ContentType } else { 'image/png' }
                        if (-not $contentType.StartsWith('image/')) { $contentType = 'image/png' }
                        $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
                        $ms = New-Object System.IO.MemoryStream
                        $netStream.CopyTo($ms)
                        $bytes = $ms.ToArray()
                        if ($bytes.Length -gt 0 -and $bytes.Length -le $maxBytes) {
                            $thumbnail = "data:$contentType;base64," + [Convert]::ToBase64String($bytes)
                        }
                    }
                } catch {
                    $thumbnail = $null
                } finally {
                    if ($ms) { $ms.Dispose() }
                    if ($netStream) { $netStream.Dispose() }
                    if ($stream) { $stream.Dispose() }
                }
            }

            @{
                available = $true
                title     = $title
                artist    = $artist
                isPlaying = [bool]$isPlaying
                app       = $app
                thumbnail = $thumbnail
            } | ConvertTo-Json -Compress
        }
        'toggle' {
            $res = Await-WinRt ($session.TryTogglePlayPauseAsync()) ([bool])
            @{ ok = [bool]$res; action = 'toggle' } | ConvertTo-Json -Compress
        }
        'next' {
            $res = Await-WinRt ($session.TrySkipNextAsync()) ([bool])
            @{ ok = [bool]$res; action = 'next' } | ConvertTo-Json -Compress
        }
        'prev' {
            $res = Await-WinRt ($session.TrySkipPreviousAsync()) ([bool])
            @{ ok = [bool]$res; action = 'prev' } | ConvertTo-Json -Compress
        }
    }
} catch {
    if ($Action -eq 'get') {
        Write-EmptyMedia
    } else {
        @{ ok = $false; action = $Action } | ConvertTo-Json -Compress
    }
}
