param(
    [int]$ParentPid = 0
)

$ErrorActionPreference = 'Continue'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# Note: Do NOT use Register-ObjectEvent on a System.Timers.Timer here — it stalls
# WinRT GlobalSystemMediaTransportControlsSessionManager.RequestAsync() inside PowerShell.
# Parent crashes close stdin pipe automatically, exiting ReadLine() below with $null.
$script:parentStartTicks = [int64]0
if ($ParentPid -gt 0) {
    try {
        $script:parentStartTicks = [System.Diagnostics.Process]::GetProcessById($ParentPid).StartTime.ToUniversalTime().Ticks
    } catch {
        [Environment]::Exit(0)
    }
}

# Load Win32 interop ONCE at startup (Fullscreen + Taskbar)
if (-not ('FloatBar.HelperNative' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace FloatBar {
    public enum AccentState {
        ACCENT_DISABLED = 0,
        ACCENT_ENABLE_GRADIENT = 1,
        ACCENT_ENABLE_TRANSPARENTGRADIENT = 2,
        ACCENT_ENABLE_BLURBEHIND = 3,
        ACCENT_ENABLE_ACRYLICBLURBEHIND = 4,
        ACCENT_INVALID_STATE = 5
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct AccentPolicy {
        public AccentState AccentState;
        public uint AccentFlags;
        public uint GradientColor;
        public uint AnimationId;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct WindowCompositionAttributeData {
        public int Attribute;
        public IntPtr Data;
        public int SizeOfData;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO {
        public uint cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    public static class HelperNative {
        private const int WCA_ACCENT_POLICY = 19;
        private const uint MONITOR_DEFAULTTONEAREST = 2;

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WindowCompositionAttributeData data);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

        [DllImport("user32.dll")]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool SetWindowText(IntPtr hWnd, string lpString);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        public static bool StripWindowFrame(long hwndVal) {
            if (hwndVal == 0) return false;
            IntPtr hWnd = new IntPtr(hwndVal);
            const int GWL_STYLE = -16;
            const long WS_CAPTION = 0x00C00000L;
            const long WS_THICKFRAME = 0x00040000L;
            const long WS_BORDER = 0x00800000L;
            const long WS_DLGFRAME = 0x00400000L;
            const long WS_SYSMENU = 0x00080000L;
            const uint SWP_NOMOVE = 0x0002;
            const uint SWP_NOSIZE = 0x0001;
            const uint SWP_NOZORDER = 0x0004;
            const uint SWP_NOACTIVATE = 0x0010;
            const uint SWP_FRAMECHANGED = 0x0020;

            long style = GetWindowLongPtr64(hWnd, GWL_STYLE).ToInt64();
            long clean = style & ~(WS_CAPTION | WS_THICKFRAME | WS_BORDER | WS_DLGFRAME | WS_SYSMENU);
            if (clean != style) {
                SetWindowLongPtr64(hWnd, GWL_STYLE, new IntPtr(clean));
            }
            SetWindowText(hWnd, "");
            SetWindowPos(hWnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            return true;
        }

        public static List<IntPtr> GetTaskbarWindows() {
            var handles = new List<IntPtr>();
            IntPtr primary = FindWindow("Shell_TrayWnd", null);
            if (primary != IntPtr.Zero) {
                handles.Add(primary);
            }
            EnumWindows((hWnd, lParam) => {
                var sb = new StringBuilder(64);
                int len = GetClassName(hWnd, sb, sb.Capacity);
                if (len > 0 && sb.ToString() == "Shell_SecondaryTrayWnd") {
                    handles.Add(hWnd);
                }
                return true;
            }, IntPtr.Zero);
            return handles;
        }

        public static int ApplyTaskbarMode(AccentState state, uint flags, uint gradientColor) {
            var handles = GetTaskbarWindows();
            int updated = 0;

            var accent = new AccentPolicy {
                AccentState = state,
                AccentFlags = flags,
                GradientColor = gradientColor,
                AnimationId = 0
            };

            int accentSize = Marshal.SizeOf(accent);
            IntPtr accentPtr = Marshal.AllocHGlobal(accentSize);
            try {
                Marshal.StructureToPtr(accent, accentPtr, false);
                var data = new WindowCompositionAttributeData {
                    Attribute = WCA_ACCENT_POLICY,
                    Data = accentPtr,
                    SizeOfData = accentSize
                };
                foreach (var hWnd in handles) {
                    if (SetWindowCompositionAttribute(hWnd, ref data) != 0) {
                        updated++;
                    }
                }
            } finally {
                Marshal.FreeHGlobal(accentPtr);
            }
            return updated;
        }

        public static bool IsFullscreenActive() {
            IntPtr hWnd = GetForegroundWindow();
            if (hWnd == IntPtr.Zero || IsIconic(hWnd) || !IsWindowVisible(hWnd)) {
                return false;
            }

            var sb = new StringBuilder(128);
            int classLen = GetClassName(hWnd, sb, sb.Capacity);
            string className = classLen > 0 ? sb.ToString() : string.Empty;
            if (string.IsNullOrEmpty(className)) {
                return false;
            }

            if (className == "Progman" ||
                className == "WorkerW" ||
                className == "Shell_TrayWnd" ||
                className == "Shell_SecondaryTrayWnd" ||
                className == "NotifyIconOverflowWindow") {
                return false;
            }

            RECT winRect;
            if (!GetWindowRect(hWnd, out winRect)) {
                return false;
            }
            int winWidth = winRect.Right - winRect.Left;
            int winHeight = winRect.Bottom - winRect.Top;
            if (winWidth <= 0 || winHeight <= 0) {
                return false;
            }

            IntPtr hMonitor = MonitorFromWindow(hWnd, MONITOR_DEFAULTTONEAREST);
            if (hMonitor != IntPtr.Zero) {
                var mi = new MONITORINFO { cbSize = (uint)Marshal.SizeOf(typeof(MONITORINFO)) };
                if (GetMonitorInfo(hMonitor, ref mi)) {
                    int monWidth = mi.rcMonitor.Right - mi.rcMonitor.Left;
                    int monHeight = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                    if (className == "Windows.UI.Core.CoreWindow" &&
                        (winWidth < monWidth || winHeight < monHeight)) {
                        return false;
                    }
                    return winRect.Left <= mi.rcMonitor.Left &&
                           winRect.Top <= mi.rcMonitor.Top &&
                           winRect.Right >= mi.rcMonitor.Right &&
                           winRect.Bottom >= mi.rcMonitor.Bottom;
                }
            }

            int screenWidth = GetSystemMetrics(0);
            int screenHeight = GetSystemMetrics(1);
            if (screenWidth <= 0 || screenHeight <= 0) {
                return false;
            }
            if (className == "Windows.UI.Core.CoreWindow" &&
                (winWidth < screenWidth || winHeight < screenHeight)) {
                return false;
            }
            return winRect.Left <= 0 &&
                   winRect.Top <= 0 &&
                   winRect.Right >= screenWidth &&
                   winRect.Bottom >= screenHeight;
        }
    }
}
"@
}

# Load WinRT SMTC assemblies ONCE at startup
$script:winRtReady = $false
$script:asTaskGeneric = $null
$script:mediaManager = $null
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $script:asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and
        $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    $script:asStreamForRead = ([System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsStreamForRead' -and
        $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IInputStream'
    })[0]
    $script:winRtReady = ($null -ne $script:asTaskGeneric) -and ($null -ne $script:asStreamForRead)
} catch {
    $script:winRtReady = $false
}

function Await-WinRt($WinRtTask, $ResultType, $TimeoutMs = 900) {
    $asTask = $script:asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    if (-not $netTask.Wait($TimeoutMs)) {
        return $null
    }
    return $netTask.Result
}

$script:lastThumbKey = ''
$script:lastThumbUri = $null

function Get-MediaSession {
    if (-not $script:winRtReady) { return $null }
    if (-not $script:mediaManager) {
        $script:mediaManager = Await-WinRt `
            ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) `
            ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    }
    if (-not $script:mediaManager) { return $null }
    try {
        $sessions = $script:mediaManager.GetSessions()
        $playingSession = $null
        $fallbackSession = $null
        if ($sessions) {
            foreach ($s in $sessions) {
                if (-not $s) { continue }
                try {
                    $pb = $s.GetPlaybackInfo()
                    $statusStr = if ($pb) { "$($pb.PlaybackStatus)" } else { '' }
                    if ($statusStr -eq 'Playing' -or ($pb -and [int]$pb.PlaybackStatus -eq 4)) {
                        $playingSession = $s
                        break
                    }
                    if (-not $fallbackSession) { $fallbackSession = $s }
                } catch {}
            }
        }
        if ($playingSession) { return $playingSession }
        $current = $script:mediaManager.GetCurrentSession()
        if ($current) { return $current }
        return $fallbackSession
    } catch {
        $script:mediaManager = $null
        return $null
    }
}

function Handle-Battery {
    $bat = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $bat) {
        return @{
            hasBattery  = $false
            percent     = 100
            charging    = $true
            wattage     = $null
            minutesLeft = $null
        }
    }

    $statusCode = [int]$bat.BatteryStatus
    $charging = ($statusCode -in @(2, 6, 7, 8, 9))
    $percent = [int]$bat.EstimatedChargeRemaining
    $minutesLeft = $null
    if (-not $charging -and $bat.EstimatedRunTime -and $bat.EstimatedRunTime -lt 60000) {
        $minutesLeft = [int]$bat.EstimatedRunTime
    }

    $wattage = $null
    try {
        $ws = Get-CimInstance -Namespace root\wmi -ClassName BatteryStatus -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($ws) {
            if ($ws.Charging -and $ws.ChargeRate -gt 0) {
                $wattage = [math]::Round($ws.ChargeRate / 1000.0, 1)
                $charging = $true
            } elseif ($ws.Discharging -and $ws.DischargeRate -gt 0) {
                $wattage = [math]::Round($ws.DischargeRate / 1000.0, 1)
                $charging = $false
            }
        }
    } catch {
        $wattage = $null
    }

    return @{
        hasBattery  = $true
        percent     = $percent
        charging    = $charging
        wattage     = $wattage
        minutesLeft = $minutesLeft
    }
}

function Handle-MediaGet {
    $empty = @{
        available = $false
        title     = ''
        artist    = ''
        isPlaying = $false
        app       = ''
        thumbnail = $null
    }
    $session = Get-MediaSession
    if (-not $session) { return $empty }

    $props = Await-WinRt ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) 900
    $playback = $session.GetPlaybackInfo()
    $statusStr = if ($playback) { "$($playback.PlaybackStatus)" } else { '' }
    $isPlaying = ($statusStr -eq 'Playing' -or ($playback -and [int]$playback.PlaybackStatus -eq 4))
    $title = if ($props -and $props.Title) { [string]$props.Title } else { '' }
    $artist = if ($props -and $props.Artist) { [string]$props.Artist } else { '' }
    $app = if ($session.SourceAppUserModelId) { [string]$session.SourceAppUserModelId } else { '' }
    $thumbKey = "$app::$title::$artist"
    $thumbnail = $null

    if ($title.Length -gt 0 -and $thumbKey -eq $script:lastThumbKey -and $null -ne $script:lastThumbUri) {
        $thumbnail = $script:lastThumbUri
    } elseif ($props -and $props.Thumbnail) {
        $stream = $null
        $netStream = $null
        $ms = $null
        try {
            $stream = Await-WinRt ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]) 650
            $maxBytes = 409600
            if ($stream) {
                $netStream = $script:asStreamForRead.Invoke($null, @($stream))
                $ms = New-Object System.IO.MemoryStream
                $netStream.CopyTo($ms)
                $bytes = $ms.ToArray()
                if ($bytes.Length -gt 0 -and $bytes.Length -le $maxBytes) {
                    $contentType = 'image/png'
                    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) { $contentType = 'image/jpeg' }
                    elseif ($bytes.Length -ge 4 -and $bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49) { $contentType = 'image/webp' }
                    $thumbnail = "data:$contentType;base64," + [Convert]::ToBase64String($bytes)
                    $script:lastThumbKey = $thumbKey
                    $script:lastThumbUri = $thumbnail
                }
            }
        } catch {
            $thumbnail = $null
        } finally {
            if ($ms) { try { $ms.Dispose() } catch {} }
            if ($netStream) { try { $netStream.Dispose() } catch {} }
            if ($stream) { try { $stream.Dispose() } catch {} }
        }
    } else {
        $script:lastThumbKey = $thumbKey
        $script:lastThumbUri = $null
    }

    return @{
        available = $true
        title     = $title
        artist    = $artist
        isPlaying = [bool]$isPlaying
        app       = $app
        thumbnail = $thumbnail
    }
}

function Handle-MediaCtrl($action) {
    $session = Get-MediaSession
    if (-not $session) {
        return @{ ok = $false; action = [string]$action }
    }
    $res = $false
    switch ([string]$action) {
        'toggle' { $res = Await-WinRt ($session.TryTogglePlayPauseAsync()) ([bool]) }
        'next'   { $res = Await-WinRt ($session.TrySkipNextAsync()) ([bool]) }
        'prev'   { $res = Await-WinRt ($session.TrySkipPreviousAsync()) ([bool]) }
        default  { return @{ ok = $false; action = [string]$action } }
    }
    return @{ ok = [bool]$res; action = [string]$action }
}

function Handle-Taskbar($mode) {
    $m = ([string]$mode).ToLower()
    switch ($m) {
        'default' {
            $state = [FloatBar.AccentState]::ACCENT_DISABLED
            $flags = [uint32]0
            $color = [uint32]0x00000000
        }
        'clear' {
            $state = [FloatBar.AccentState]::ACCENT_ENABLE_TRANSPARENTGRADIENT
            $flags = [uint32]0
            $color = [uint32]0x00000000
        }
        'blur' {
            $state = [FloatBar.AccentState]::ACCENT_ENABLE_BLURBEHIND
            $flags = [uint32]0
            $color = [uint32]0x33181e2c
        }
        'acrylic' {
            $state = [FloatBar.AccentState]::ACCENT_ENABLE_ACRYLICBLURBEHIND
            $flags = [uint32]0
            $color = [uint32]0x770c1018
        }
        default {
            throw "Invalid taskbar mode: $mode"
        }
    }
    $count = [FloatBar.HelperNative]::ApplyTaskbarMode($state, $flags, $color)
    return @{ ok = $true; mode = $m; updated = $count }
}

# Main stdio JSON-line loop
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $trimmed = $line.Trim()
    if ($trimmed.Length -eq 0) { continue }

    $reqId = $null
    $resp = $null
    try {
        $req = $trimmed | ConvertFrom-Json
        $reqId = $req.id
        $cmd = [string]$req.cmd
        $arg = $req.arg

        switch ($cmd) {
            'ping'       { $data = @{ pong = $true } }
            'battery'    { $data = Handle-Battery }
            'fullscreen' { $data = @{ fullscreen = [bool]([FloatBar.HelperNative]::IsFullscreenActive()) } }
            'media_get'  { $data = Handle-MediaGet }
            'media_ctrl' { $data = Handle-MediaCtrl $arg }
            'taskbar'     { $data = Handle-Taskbar $arg }
            'strip_frame' { $data = @{ stripped = [bool]([FloatBar.HelperNative]::StripWindowFrame([int64]$arg)) } }
            default       { throw "Unknown command: $cmd" }
        }

        $resp = @{ id = $reqId; ok = $true; data = $data; error = $null }
    } catch {
        $resp = @{ id = $reqId; ok = $false; data = $null; error = [string]$_.Exception.Message }
    }

    $json = $resp | ConvertTo-Json -Compress -Depth 6
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
}
