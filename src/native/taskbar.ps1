param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('default', 'clear', 'blur', 'acrylic')]
    [string]$Mode
)

$ErrorActionPreference = 'Stop'

if (-not ('FloatBar.TaskbarNative' -as [type])) {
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

    public static class TaskbarNative {
        private const int WCA_ACCENT_POLICY = 19;

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WindowCompositionAttributeData data);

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

        public static int ApplyMode(AccentState state, uint flags, uint gradientColor) {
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
                    int res = SetWindowCompositionAttribute(hWnd, ref data);
                    if (res != 0) {
                        updated++;
                    }
                }
            } finally {
                Marshal.FreeHGlobal(accentPtr);
            }

            return updated;
        }
    }
}
"@
}

switch ($Mode) {
    'default' {
        $state = [FloatBar.AccentState]::ACCENT_DISABLED
        $flags = [uint32]0
        $color = [uint32]0x00000000
    }
    'clear' {
        $state = [FloatBar.AccentState]::ACCENT_ENABLE_TRANSPARENTGRADIENT
        $flags = [uint32]2
        $color = [uint32]0x01000000
    }
    'blur' {
        $state = [FloatBar.AccentState]::ACCENT_ENABLE_BLURBEHIND
        $flags = [uint32]2
        $color = [uint32]0x6612141a
    }
    'acrylic' {
        $state = [FloatBar.AccentState]::ACCENT_ENABLE_ACRYLICBLURBEHIND
        $flags = [uint32]2
        $color = [uint32]0x5512141a
    }
}

$count = [FloatBar.TaskbarNative]::ApplyMode($state, $flags, $color)
@{ ok = $true; mode = $Mode; updated = $count } | ConvertTo-Json -Compress
