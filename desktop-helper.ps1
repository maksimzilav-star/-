# Помощник Украшалки: раз в секунду печатает JSON с положением значков рабочего стола
# и признаком "на экране что-то на весь экран". Только читает, ничего не меняет
# (кроме опускания окна Украшалки под остальные окна, если передан -Hwnd).
param([long]$Hwnd = 0, [int]$Bottom = 0, [int]$Interval = 1000)
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Ukr {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public int dwFlags; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, int f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool i, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr VirtualAllocEx(IntPtr p, IntPtr a, uint s, int t, int pr);
  [DllImport("kernel32.dll")] static extern bool VirtualFreeEx(IntPtr p, IntPtr a, uint s, int t);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr p, IntPtr a, byte[] b, int n, out IntPtr rd);
  [DllImport("kernel32.dll")] static extern bool WriteProcessMemory(IntPtr p, IntPtr a, byte[] b, int n, out IntPtr wr);
  static IntPtr listView = IntPtr.Zero;
  public static void Init() { SetProcessDPIAware(); }
  static IntPtr FindListView() {
    IntPtr prog = FindWindow("Progman", null);
    IntPtr def = FindWindowEx(prog, IntPtr.Zero, "SHELLDLL_DefView", null);
    if (def == IntPtr.Zero) {
      IntPtr found = IntPtr.Zero;
      EnumWindows((h, l) => {
        IntPtr d = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (d != IntPtr.Zero) { found = d; return false; }
        return true;
      }, IntPtr.Zero);
      def = found;
    }
    if (def == IntPtr.Zero) return IntPtr.Zero;
    return FindWindowEx(def, IntPtr.Zero, "SysListView32", null);
  }
  // Возвращает "x,y,w,h;x,y,w,h" в экранных пикселях, либо "" если значков нет/скрыты
  public static string Icons() {
    if (listView == IntPtr.Zero || !IsWindowVisible(listView)) listView = FindListView();
    if (listView == IntPtr.Zero || !IsWindowVisible(listView)) return "";
    int count = (int)SendMessage(listView, 0x1004, IntPtr.Zero, IntPtr.Zero);
    if (count <= 0 || count > 600) return "";
    int pid; GetWindowThreadProcessId(listView, out pid);
    IntPtr proc = OpenProcess(0x0008 | 0x0010 | 0x0020, false, pid); // VM_OPERATION|VM_READ|VM_WRITE
    if (proc == IntPtr.Zero) return "";
    RECT lv; GetWindowRect(listView, out lv);
    var sb = new StringBuilder();
    IntPtr mem = VirtualAllocEx(proc, IntPtr.Zero, 16, 0x3000, 0x04);
    try {
      if (mem == IntPtr.Zero) return "";
      for (int i = 0; i < count; i++) {
        byte[] r = new byte[16];
        BitConverter.GetBytes(1).CopyTo(r, 0); // LVIR_ICON
        IntPtr n;
        WriteProcessMemory(proc, mem, r, 16, out n);
        SendMessage(listView, 0x1000 + 14, (IntPtr)i, mem); // LVM_GETITEMRECT
        ReadProcessMemory(proc, mem, r, 16, out n);
        int L = BitConverter.ToInt32(r, 0) + lv.L, T = BitConverter.ToInt32(r, 4) + lv.T;
        int Rr = BitConverter.ToInt32(r, 8) + lv.L, B = BitConverter.ToInt32(r, 12) + lv.T;
        if (Rr - L < 8 || B - T < 8) continue;
        if (sb.Length > 0) sb.Append(';');
        sb.Append(L).Append(',').Append(T).Append(',').Append(Rr - L).Append(',').Append(B - T);
      }
    } finally {
      if (mem != IntPtr.Zero) VirtualFreeEx(proc, mem, 0, 0x8000);
      CloseHandle(proc);
    }
    return sb.ToString();
  }
  public static bool Fullscreen() {
    IntPtr fg = GetForegroundWindow();
    if (fg == IntPtr.Zero) return false;
    var cls = new StringBuilder(64); GetClassName(fg, cls, 64);
    string c = cls.ToString();
    if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "SHELLDLL_DefView") return false;
    RECT r; if (!GetWindowRect(fg, out r)) return false;
    IntPtr mon = MonitorFromWindow(fg, 1);
    var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    if (!GetMonitorInfo(mon, ref mi)) return false;
    return r.L <= mi.rcMonitor.L && r.T <= mi.rcMonitor.T && r.R >= mi.rcMonitor.R && r.B >= mi.rcMonitor.B;
  }
  public static void ToBottom(long h) {
    if (h == 0) return;
    SetWindowPos((IntPtr)h, (IntPtr)1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200); // NOSIZE|NOMOVE|NOACTIVATE|NOOWNERZORDER, HWND_BOTTOM
  }
}
"@
[Ukr]::Init()
while ($true) {
  $ic = ''; $fs = $false
  try { $ic = [Ukr]::Icons() } catch {}
  try { $fs = [Ukr]::Fullscreen() } catch {}
  if ($Bottom -eq 1 -and $Hwnd -ne 0) { try { [Ukr]::ToBottom($Hwnd) } catch {} }
  $o = '{"icons":"' + $ic + '","fs":' + $(if ($fs) { 'true' } else { 'false' }) + '}'
  [Console]::Out.WriteLine($o); [Console]::Out.Flush()
  Start-Sleep -Milliseconds $Interval
}
