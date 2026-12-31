$ErrorActionPreference = 'Stop'

if (-not ('FloatBar.FullscreenNative' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace FloatBar {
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

    public static class FullscreenNative {
        private const uint MONITOR_DEFAULTTONEAREST = 2;

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

        [DllImport("user32.dll")]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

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

                    // Ignore tiny/overlay CoreWindow surfaces (e.g., hidden/small shell hosts)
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

try {
    $isFs = [FloatBar.FullscreenNative]::IsFullscreenActive()
    @{ fullscreen = [bool]$isFs } | ConvertTo-Json -Compress
} catch {
    '{"fullscreen":false}'
}
