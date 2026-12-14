"""Where the native preview container goes (R6b fix). Pure functions, no Win32 calls, so they can be tested directly.

The page measures its picture region AFTER layout (getBoundingClientRect, CSS px relative to the web contents) and sends it with
window.devicePixelRatio (Chromium's real scale for that window, page zoom included). The origin is the screen position of the web contents
itself (the Chrome render widget), NOT the owner's client area: on Windows the Electron menu bar sits inside the client area above the web
contents, so client-origin placement put the container one menu bar too high and over the toolbar (measured at 250%: 65 px).
No rule depends on a particular resolution or scale."""


def place(web, layout, fallback_scale):
    """web: [x, y, w, h] screen rect of the web contents in physical px. layout: dict sent by the page.
    Returns (rect, info): rect = [x, y, w, h] physical px for the container; info explains the numbers (logged with every placement)."""
    s = layout.get('dpr')
    if not isinstance(s, (int, float)) or not 0.25 <= s <= 8:
        s = fallback_scale
    wx, wy, ww, wh = web
    rc = layout.get('rectCss')
    if isinstance(rc, (list, tuple)) and len(rc) == 4:
        l, t, w, h = rc
        x0, y0, x1, y1 = round(l * s), round(t * s), round((l + w) * s), round((t + h) * s)
    else:
        # Older page without rectCss: the insets are relative to the web contents, so they are still applied from the web contents origin.
        l, t, r, b = layout.get('insetsCss', [0, 0, 0, 0])
        x0, y0, x1, y1 = round(l * s), round(t * s), ww - round(r * s), wh - round(b * s)
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(ww, x1), min(wh, y1)
    info = {'origin': [wx, wy], 'scale': s, 'web': list(web)}
    bc = layout.get('baseRectCss')
    if isinstance(bc, (list, tuple)) and len(bc) == 2 and all(isinstance(n, (int, float)) and 0 < n < 40000 for n in bc):
        info['basePx'] = [round(bc[0] * s), round(bc[1] * s)]   # the creating-state size of the picture; the game scales its content by (window width / this)
    # Safety check: never above the bottom edge of the toolbar (or any other page control the page reports above the picture).
    g = layout.get('guardCss')
    if isinstance(g, (int, float)) and g > 0:
        gy = -(-g * s // 1)  # ceil
        gy = int(gy)
        if y0 < gy:
            info['overlapPx'] = gy - y0
            y0 = gy
    return [wx + x0, wy + y0, max(1, x1 - x0), max(1, y1 - y0)], info
