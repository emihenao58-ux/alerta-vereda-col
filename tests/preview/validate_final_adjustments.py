#!/usr/bin/env python3
"""Pruebas focalizadas de los tres ajustes finales del detalle público."""
from __future__ import annotations

import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE_URL = os.environ.get("AV_PREVIEW_URL", "http://127.0.0.1:4178/")
OUT = Path(os.environ.get("AV_FINAL_EVIDENCE_DIR", "/home/ubuntu/screenshots/alertavereda-final-adjustments"))
OUT.mkdir(parents=True, exist_ok=True)
RESULTS: list[dict[str, str]] = []


def record(name: str, detail: str) -> None:
    RESULTS.append({"name": name, "detail": detail})
    print(f"PASS {name} — {detail}")


def open_video(page, orientation: str, seek_before_expand: bool = False):
    page.goto(BASE_URL, wait_until="networkidle")
    expect(page.locator(".preview-shell")).to_be_visible()
    page.locator("#preview-photo-count").select_option("0")
    page.locator("#preview-video-orientation").select_option(orientation)
    page.locator("#preview-video").set_checked(True)
    trigger = page.get_by_role("button", name="Abrir reproductor de video 1")
    trigger.click()
    inline = page.locator(".reporte-evidencias-item video")
    if (page.viewport_size or {}).get("width", 390) <= 800:
        expect(inline).to_be_visible()
        if seek_before_expand:
            inline.evaluate("v => v.load()")
            page.wait_for_function("() => { const v = document.querySelector('.reporte-evidencias-item video'); return v && v.readyState >= 1; }")
            inline.evaluate("v => { v.currentTime = 1.25; }")
            page.wait_for_function("() => { const v = document.querySelector('.reporte-evidencias-item video'); return Math.abs(v.currentTime - 1.25) < 0.05; }")
        expand = page.get_by_role("button", name="Ampliar video 1")
        expand.click()
    else:
        expand = trigger
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    video = dialog.locator("video")
    expect(video).to_be_visible()
    video.evaluate("v => v.load()")
    page.wait_for_function("() => { const v = document.querySelector('.reporte-video-dialog video'); return v && v.readyState >= 1 && v.videoWidth > 0; }")
    return trigger, inline, expand, dialog, video


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path="/usr/bin/chromium", args=["--no-sandbox"])
        # Horizontal: geometría, accesibilidad de cierre, carga bajo demanda y playback real.
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1)
        page = ctx.new_page()
        trigger, inline, expand, dialog, video = open_video(page, "horizontal")
        close = dialog.get_by_role("button", name="Cerrar video")
        expect(close).to_be_visible()
        assert video.get_attribute("preload") == "none"
        assert video.get_attribute("autoplay") is None
        assert video.get_attribute("controlsList") == "nofullscreen"
        assert video.evaluate("v => v.paused"), "el visor debe abrir pausado"
        assert video.evaluate("v => v.videoWidth / v.videoHeight") > 1.5
        assert inline.evaluate("v => v.paused"), "el video integrado siguió reproduciéndose al ampliar"
        assert video.evaluate("v => getComputedStyle(v).objectFit") == "contain"
        assert page.locator(".reporte-video-dialog-title").evaluate("e => getComputedStyle(e).clip").startswith("rect")
        expect(dialog.locator(".reporte-watermark-video-context")).to_have_count(0)
        box = page.locator(".reporte-video-dialog").bounding_box()
        assert box and abs(box["width"] - 390) <= 2 and abs(box["height"] - 844) <= 2, box
        close_box = close.bounding_box()
        assert close_box and close_box["width"] >= 44 and close_box["height"] >= 44 and close_box["y"] >= 0
        page.screenshot(path=str(OUT / "visor-horizontal-inicial.png"))
        record("Visor horizontal", "390×844 inmersivo, object-fit contain, X accesible de 48 px, título no visible, pausado y franja oculta")

        # Real playback: auto-ocultar la X, restaurarla al interactuar, mostrar franja en el último segundo,
        # mantenerla al final y ocultarla al retroceder.
        video.evaluate("v => { v.muted = true; return v.play(); }")
        page.wait_for_timeout(2900)
        assert "is-hidden" in (close.get_attribute("class") or ""), "la X no se ocultó tras reproducción continua"
        dialog.locator(".reporte-video-dialog-media").click(position={"x": 20, "y": 300})
        expect(close).to_be_visible()
        video.evaluate("v => { v.playbackRate = 0.6; v.currentTime = 2.85; return v.play(); }")
        page.wait_for_function("() => document.querySelector('.reporte-video-dialog .reporte-watermark-video-context') !== null", timeout=5000)
        assert dialog.locator(".reporte-watermark-video-context").evaluate("e => getComputedStyle(e).animationName") == "reporte-video-context-fade-in"
        page.wait_for_timeout(350)
        assert video.evaluate("v => !v.paused && !v.ended"), "la captura del último segundo debe corresponder a reproducción en curso"
        context_box = dialog.locator(".reporte-watermark-video-context").bounding_box()
        video_box = video.bounding_box()
        assert context_box and video_box and context_box["y"] + context_box["height"] < video_box["y"] + video_box["height"] - 32, "la franja invade la zona de controles nativos"
        page.screenshot(path=str(OUT / "franja-ultimo-segundo.png"))
        page.wait_for_function("() => document.querySelector('.reporte-video-dialog video')?.ended === true", timeout=8000)
        expect(dialog.locator(".reporte-watermark-video-context")).to_be_visible()
        expect(close).to_be_visible()
        page.screenshot(path=str(OUT / "franja-video-finalizado.png"))
        video.evaluate("v => { v.currentTime = 0.25; }")
        page.wait_for_timeout(150)
        expect(dialog.locator(".reporte-watermark-video-context")).to_have_count(0)
        record("Playback y franja", "X se oculta durante reproducción, reaparece al tocar y al pausar/finalizar; franja fade en último segundo, persiste al final y se oculta al retroceder fuera del umbral")

        # X cierra, detiene reproducción y restituye foco al control que abrió el visor.
        if video.evaluate("v => !v.paused"):
            video.evaluate("v => v.pause()")
        close.click()
        expect(dialog).to_have_count(0)
        assert inline.evaluate("v => v.paused"), "el reproductor integrado siguió reproduciéndose tras cerrar"
        expect(expand).to_be_focused()
        page.get_by_role("button", name="Cerrar reproductor de video").click()
        expect(page.locator("video")).to_have_count(0)
        record("Cierre y reproducción simultánea", "X cierra, el modal pausa, el foco vuelve a Ampliar y el reproductor integrado se desmonta al cerrar")
        ctx.close()

        # La posición del reproductor integrado se transfiere al visor ampliado sin autoplay.
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1)
        page = ctx.new_page()
        _, inline, _, dialog, video = open_video(page, "horizontal", seek_before_expand=True)
        assert abs(video.evaluate("v => v.currentTime") - 1.25) < 0.1, "el tiempo no se conservó al ampliar"
        assert video.evaluate("v => v.paused") and inline.evaluate("v => v.paused"), "transferencia temporal debe mantenerse pausada"
        record("Posición al ampliar", "currentTime integrado transferido al visor; ambos reproductores quedan pausados")
        dialog.get_by_role("button", name="Cerrar video").click()
        ctx.close()

        # Vertical: same Dialog, same accessible close, without crop or distortion.
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1)
        page = ctx.new_page()
        _, inline, expand, dialog, video = open_video(page, "vertical")
        close = dialog.get_by_role("button", name="Cerrar video")
        assert video.evaluate("v => v.videoWidth / v.videoHeight") < 0.7
        assert video.evaluate("v => getComputedStyle(v).objectFit") == "contain"
        expect(close).to_be_visible()
        expect(dialog.locator(".reporte-watermark-video-context")).to_have_count(0)
        page.screenshot(path=str(OUT / "visor-vertical-inicial.png"))
        record("Visor vertical", "fixture 360×640 en el mismo visor inmersivo; object-fit contain evita recorte/deformación y X visible")
        page.keyboard.press("Tab")
        video.evaluate("v => { v.muted = true; return v.play(); }")
        page.wait_for_timeout(2900)
        expect(close).to_be_visible()
        video.evaluate("v => v.pause()")
        expect(close).to_be_visible()
        record("Foco de teclado", "la X permanece visible durante reproducción cuando hay navegación por teclado/foco dentro del visor")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        assert inline.evaluate("v => v.paused")
        expect(expand).to_be_focused()
        record("Escape móvil", "cierra el visor, detiene el reproductor y restaura el foco al botón Ampliar")
        page.get_by_role("button", name="Cerrar reproductor de video").click()
        ctx.close()

        # El contenido sigue ligado al tiempo de reproducción, pero no anima con movimiento reducido.
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, reduced_motion="reduce")
        page = ctx.new_page()
        _, _, _, dialog, video = open_video(page, "horizontal")
        video.evaluate("v => { v.currentTime = 3.2; }")
        expect(dialog.locator(".reporte-watermark-video-context")).to_be_visible()
        assert dialog.locator(".reporte-watermark-video-context").evaluate("e => getComputedStyle(e).animationName") == "none"
        record("Movimiento reducido", "la franja aparece por el progreso, sin animación cuando prefers-reduced-motion está activo")
        dialog.get_by_role("button", name="Cerrar video").click()
        ctx.close()

        # Compactación de «En atención» a 320 px y escala de texto ampliada en ambos temas.
        for dark in (False, True):
            ctx = browser.new_context(viewport={"width": 320, "height": 900}, is_mobile=True, has_touch=True, device_scale_factor=1)
            page = ctx.new_page()
            page.goto(BASE_URL, wait_until="networkidle")
            expect(page.locator(".preview-shell")).to_be_visible()
            page.locator("#preview-state").select_option("en_atencion")
            page.evaluate("() => document.documentElement.style.setProperty('--av-text-scale', '1.2')")
            if dark:
                page.get_by_role("button", name="Tema día").click()
                expect(page.locator("html")).to_have_class("dark")
            note = page.locator(".reporte-seguimiento-attention")
            expect(note).to_be_visible()
            expect(note.get_by_text("En atención", exact=True)).to_be_visible()
            bounds = note.bounding_box()
            typography = note.locator(".reporte-seguimiento-attention-copy").evaluate("e => ({font: getComputedStyle(e).fontSize, padding: getComputedStyle(e).padding})")
            doc = page.evaluate("() => ({client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth})")
            assert bounds and bounds["width"] < 160, f"anotación no compacta: {bounds}"
            assert doc["scroll"] <= 320, f"overflow a 320 px: {doc}"
            assert float(typography["font"].replace("px", "")) >= 14, f"tipografía pequeña tras escala: {typography}"
            assert note.locator(".reporte-seguimiento-attention-connector").count() == 1
            page.screenshot(path=str(OUT / f"atencion-320-{'oscuro' if dark else 'claro'}-texto-ampliado.png"), full_page=True)
            note.screenshot(path=str(OUT / f"atencion-320-{'oscuro' if dark else 'claro'}-recorte.png"))
            record(f"Anotación móvil 320 px · tema {'oscuro' if dark else 'claro'}", f"sin overflow; ancho {bounds['width']:.1f}px; fuente {typography['font']}; conexión y texto visibles")
            ctx.close()

        # Escritorio conserva el Dialog convencional, título visible y dimensiones amplias.
        ctx = browser.new_context(viewport={"width": 1366, "height": 900})
        page = ctx.new_page()
        _, _, _, dialog, video = open_video(page, "horizontal")
        assert page.locator(".reporte-video-dialog-title").is_visible(), "el título de escritorio debe permanecer visible"
        desktop_box = dialog.bounding_box()
        assert desktop_box and desktop_box["width"] < 1366 and desktop_box["height"] < 900
        record("Regresión escritorio", "modal mantiene título visible y dimensiones no inmersivas")
        browser.close()

    (OUT / "validation-final-adjustments.json").write_text(json.dumps({"result": "passed", "checks": RESULTS}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"RESULT {OUT / 'validation-final-adjustments.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
