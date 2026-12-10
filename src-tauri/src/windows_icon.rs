use std::{cell::RefCell, ffi::c_void, ptr::null};
use tauri::{App, Manager, Runtime, WindowEvent};
use windows_sys::Win32::{
    Foundation::HWND,
    System::LibraryLoader::GetModuleHandleW,
    UI::{
        HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi},
        WindowsAndMessaging::{
            DestroyIcon, LoadImageW, SendMessageW, ICON_BIG, ICON_SMALL, IMAGE_ICON, SM_CXICON,
            SM_CXSMICON, SM_CYICON, SM_CYSMICON, WM_SETICON,
        },
    },
};

// Tauri's Windows build embeds the full ICO under RT_GROUP_ICON resource 32512.
// Its pinned codegen uses only the first (16 px) ICO member for the window icon.
const APP_ICON_RESOURCE: u16 = 32512;

// Opaque HICON stored as an integer for Tauri's Send event callback.
struct OwnedIcon(isize);

impl Drop for OwnedIcon {
    fn drop(&mut self) {
        // LoadImageW without LR_SHARED returns an owned HICON.
        unsafe { DestroyIcon(self.0 as *mut c_void) };
    }
}

fn load_icon(width: i32, height: i32) -> Option<OwnedIcon> {
    if width <= 0 || height <= 0 {
        return None;
    }
    // Null module name resolves the running CEL executable. Passing a resource
    // ID (MAKEINTRESOURCE) lets Windows choose the appropriate embedded frame.
    let module = unsafe { GetModuleHandleW(null()) };
    if module.is_null() {
        return None;
    }
    let icon = unsafe {
        LoadImageW(
            module,
            APP_ICON_RESOURCE as usize as *const u16,
            IMAGE_ICON,
            width,
            height,
            0,
        )
    };
    (!icon.is_null()).then(|| OwnedIcon(icon as isize))
}

fn apply_icons(hwnd: HWND, dpi: u32) -> Option<(OwnedIcon, OwnedIcon)> {
    if dpi == 0 {
        return None;
    }
    let small = load_icon(
        unsafe { GetSystemMetricsForDpi(SM_CXSMICON, dpi) },
        unsafe { GetSystemMetricsForDpi(SM_CYSMICON, dpi) },
    )?;
    let large = load_icon(
        unsafe { GetSystemMetricsForDpi(SM_CXICON, dpi) },
        unsafe { GetSystemMetricsForDpi(SM_CYICON, dpi) },
    )?;
    // Both handles are ready before replacing the previous pair. WM_SETICON
    // borrows these handles; the event listener owns them until replacement
    // or window destruction. Never destroy an icon previously owned by Tao.
    unsafe {
        SendMessageW(hwnd, WM_SETICON, ICON_SMALL as usize, small.0);
        SendMessageW(hwnd, WM_SETICON, ICON_BIG as usize, large.0);
    }
    Some((small, large))
}

pub fn install<R: Runtime>(app: &App<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd.0;
    let dpi = unsafe { GetDpiForWindow(hwnd) };

    // Native window callbacks execute on the Windows event loop. Store IDs
    // rather than raw pointers in the Send callback; convert only when using
    // the still-local HWND/HICON on that event loop.
    let hwnd_id = hwnd as isize;
    let icons = apply_icons(hwnd, dpi);
    let current = RefCell::new((icons.as_ref().map(|_| dpi).unwrap_or(0), icons));
    window.on_window_event(move |event| match event {
        WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
            let dpi = (scale_factor * 96.0).round() as u32;
            if current.borrow().0 != dpi {
                if let Some(next) = apply_icons(hwnd_id as HWND, dpi) {
                    // Drop the old pair only after both HWND icons are updated.
                    current.replace((dpi, Some(next)));
                }
            }
        }
        WindowEvent::Destroyed => {
            current.replace((0, None));
        }
        _ => {}
    });
}
