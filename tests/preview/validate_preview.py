#!/usr/bin/env python3
"""Valida el laboratorio de detalle de reportes con Chromium/Playwright ya disponible.

Uso: python3 tests/preview/validate_preview.py
No instala paquetes, no accede a servicios de datos y no escribe en IndexedDB.
"""
from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import Browser, Page, expect, sync_playwright

BASE_URL = os.environ.get("AV_PREVIEW_URL", "http://127.0.0.1:4178/")
OUTPUT_DIR = Path(os.environ.get("AV_PREVIEW_EVIDENCE_DIR", "/home/ubuntu/screenshots/alertavereda-detail-matrix"))
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

SCENARIOS = [
    ("sin-evidencias", 0, False),
    ("una-foto-horizontal", 1, False),
    ("dos-fotos", 2, False),
    ("tres-fotos", 3, False),
    ("solo-video", 0, True),
    ("una-foto-video", 1, True),
    ("dos-fotos-video", 2, True),
    ("tres-fotos-video", 3, True),
]
VIEWPORTS = [
    ("escritorio", {"width": 1366, "height": 1000}, False),
    ("movil-320", {"width": 320, "height": 900}, True),
]

RESULTS: dict[str, object] = {
    "preview": BASE_URL,
    "matrix": [],
    "checks": [],
    "failures": [],
}
PAGE_ERRORS: list[str] = []
EXTERNAL_REQUESTS: list[str] = []


def record_check(name: str, detail: str = "") -> None:
    RESULTS["checks"].append({"name": name, "detail": detail})
    print(f"PASS {name}" + (f" — {detail}" if detail else ""))


def track_page(page: Page) -> None:
    page.on("pageerror", lambda error: PAGE_ERRORS.append(str(error)))
    origin = urlparse(BASE_URL)

    def track_request(request) -> None:
        parsed = urlparse(request.url)
        if parsed.scheme in ("http", "https") and (parsed.scheme, parsed.netloc) != (origin.scheme, origin.netloc):
            EXTERNAL_REQUESTS.append(request.url)

    page.on("request", track_request)


def open_preview(page: Page, url: str = BASE_URL) -> None:
    page.goto(url, wait_until="networkidle", timeout=30_000)
    expect(page.locator(".preview-shell")).to_be_visible(timeout=20_000)
    expect(page.locator(".report-detail-page")).to_be_visible(timeout=20_000)
    page.evaluate("() => document.fonts?.ready")


def check_isolation(page: Page, label: str) -> dict:
    state = page.evaluate("() => window.__AV_PREVIEW_ISOLATION__ ?? null")
    assert state is not None, f"{label}: falta el registro de aislamiento"
    assert state["supabaseCalls"] == 0, f"{label}: llamadas al stub Supabase = {state['supabaseCalls']}"
    assert state["cspViolations"] == [], f"{label}: violaciones CSP = {state['cspViolations']}"
    assert state["externalAttempts"] == [], f"{label}: intentos externos = {state['externalAttempts']}"
    return state


def check_fail_closed_stub_calls(page: Page, label: str, expected_calls: int) -> dict:
    """Comprueba intentos esperados al stub local; no permite conexiones a servicios reales."""
    state = page.evaluate("() => window.__AV_PREVIEW_ISOLATION__ ?? null")
    assert state is not None, f"{label}: falta el registro de aislamiento"
    assert state["supabaseCalls"] == expected_calls, (
        f"{label}: se esperaban {expected_calls} intentos al stub; registrados {state['supabaseCalls']}"
    )
    assert state["cspViolations"] == [], f"{label}: violaciones CSP = {state['cspViolations']}"
    assert state["externalAttempts"] == [], f"{label}: intentos externos = {state['externalAttempts']}"
    assert page.locator("html").get_attribute("data-preview-isolation") == "blocked-attempt", (
        f"{label}: el stub no dejó constancia de que bloqueó el acceso"
    )
    return state


def set_theme(page: Page, dark: bool) -> None:
    button = page.locator(".preview-theme-toggle")
    current = button.get_attribute("aria-pressed") == "true"
    if current != dark:
        button.click()
    expect(button).to_have_attribute("aria-pressed", "true" if dark else "false")
    page.wait_for_function(
        "value => document.documentElement.classList.contains('dark') === value", arg=dark
    )


def set_media_scenario(page: Page, photos: int, video: bool) -> None:
    page.locator("#preview-photo-count").select_option(str(photos))
    page.locator("#preview-video").set_checked(video)
    expected = photos + int(video)
    expect(page.locator(".reporte-evidencias-item")).to_have_count(expected, timeout=10_000)
    if expected == 0:
        expect(page.locator(".report-detail-fallback-media")).to_be_visible()
    if expected == 1:
        expect(page.locator(".reporte-evidencias-carousel")).to_have_count(0)
    if expected > 1:
        expect(page.locator(".reporte-evidencias-carousel")).to_have_count(1)
        expect(page.locator(".reporte-evidencias-carousel-position")).to_have_text(f"Evidencia 1 de {expected}")


def verify_overflow(page: Page, width: int, label: str) -> None:
    dimensions = page.evaluate("() => ({viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth})")
    assert dimensions["viewport"] == width, f"{label}: viewport esperado {width}; obtenido {dimensions['viewport']}"
    assert dimensions["document"] <= width, f"{label}: overflow horizontal ({dimensions['document']} > {width})"


def assert_exact_visible_datetime(locator, expected_text: str, label: str) -> None:
    assert locator.is_visible(), f"{label}: fecha/hora no visible"
    actual_text = " ".join(locator.inner_text().replace("\xa0", " ").split())
    assert actual_text == expected_text, f"{label}: texto esperado {expected_text!r}; obtenido {actual_text!r}"


def run_matrix(browser: Browser) -> None:
    for device, viewport, mobile in VIEWPORTS:
        context = browser.new_context(
            viewport=viewport,
            is_mobile=mobile,
            has_touch=mobile,
            device_scale_factor=1,
        )
        page = context.new_page()
        track_page(page)
        open_preview(page)
        for dark in (False, True):
            set_theme(page, dark)
            theme = "noche" if dark else "dia"
            for name, photos, video in SCENARIOS:
                set_media_scenario(page, photos, video)
                if name == "tres-fotos" and device == "escritorio":
                    track = page.locator('.reporte-evidencias-track[data-count="3"]')
                    expect(track).to_have_class(re.compile("has-oriented-three-photo-layout"))
                    expect(track.locator('[data-photo-orientation="vertical"]')).to_have_count(1)
                    expect(track.locator('[data-photo-orientation="horizontal"]')).to_have_count(2)
                    record_check("Mosaico por orientación", f"{device}/{theme}: 1 fotografía vertical y 2 horizontales")
                verify_overflow(page, viewport["width"], f"{device}/{theme}/{name}")
                if video:
                    assert page.locator("video").count() == 0, "el reproductor no debe montarse sin acción explícita"
                if mobile and photos + int(video) > 1:
                    expect(page.get_by_role("button", name="Evidencia anterior")).to_be_disabled()
                    expect(page.get_by_role("button", name="Evidencia siguiente")).to_be_enabled()
                screenshot = OUTPUT_DIR / f"{name}-{device}-{theme}.png"
                page.locator(".report-detail-page").screenshot(path=str(screenshot), animations="disabled")
                check_isolation(page, f"matriz/{device}/{theme}/{name}")
                RESULTS["matrix"].append({
                    "scenario": name,
                    "photos": photos,
                    "video": video,
                    "device": device,
                    "viewport": viewport,
                    "theme": theme,
                    "screenshot": str(screenshot),
                })
        context.close()
    assert len(RESULTS["matrix"]) == 32, f"matriz incompleta: {len(RESULTS['matrix'])}/32"
    record_check("Matriz visual 8×2×2", f"32 capturas en {OUTPUT_DIR}")


def run_timezone_and_states(browser: Browser) -> None:
    context = browser.new_context(viewport={"width": 1366, "height": 1000})
    page = context.new_page()
    track_page(page)
    open_preview(page)

    # El caso aprobado que originó el ajuste debe reflejar hora colombiana, no UTC.
    facts = page.locator(".report-detail-facts").inner_text()
    assert "1:30" in facts, f"la fecha del detalle no muestra 1:30 p. m. de Colombia: {facts}"
    assert "6:30" not in facts, f"la fecha del detalle parece seguir en UTC: {facts}"
    record_check("Zona horaria del detalle", facts.replace("\n", " · "))

    page.locator("#preview-dates").select_option("seguimiento")
    page.locator("#preview-state").select_option("en_revision")
    expect(page.locator(".reporte-seguimiento-steps > li")).to_have_count(4)
    review_date = page.locator(".reporte-seguimiento-steps > li").nth(1).locator(".reporte-seguimiento-date")
    expect(review_date).to_have_count(0)
    expect(page.locator(".reporte-seguimiento-steps > li").nth(2)).to_have_attribute("aria-label", re.compile("sin transición acreditada"))
    record_check("Seguimiento en revisión", "4 hitos; fecha y hora ocultas en revisión, transición de verificación no acreditada")

    page.locator("#preview-state").select_option("verificado_activo")
    verified_current = page.locator(".reporte-seguimiento-steps > li").nth(2)
    expect(verified_current).to_have_attribute("aria-current", "step")
    expect(verified_current.locator(".reporte-seguimiento-date")).to_contain_text("26 nov.")
    record_check("Verificación acreditada", "fecha sintética verificable visible en escritorio y hito correcto marcado actual")

    page.locator("#preview-state").select_option("en_atencion")
    expect(page.locator(".reporte-seguimiento-steps > li")).to_have_count(4)
    atencion_actual = page.get_by_label("Estado actual: En atención")
    expect(atencion_actual).to_contain_text("En atención")
    expect(atencion_actual.locator("time")).to_contain_text("27 nov.")
    expect(page.locator(".reporte-seguimiento-steps > li").nth(2)).not_to_have_attribute("aria-current", "step")
    expect(page.locator(".reporte-seguimiento-steps > li").nth(3)).not_to_have_attribute("aria-current", "step")
    expect(page.locator(".reporte-seguimiento-track")).to_have_class(re.compile("has-attention"))
    record_check("Estado En atención", "4 hitos; anotación actual con fecha sintética acreditada, sin marcar verificación como actual")
    attention_desktop = OUTPUT_DIR / "seguimiento-en-atencion-escritorio.png"
    page.locator(".report-detail-page").screenshot(path=str(attention_desktop), animations="disabled")
    record_check("Captura de En atención escritorio", str(attention_desktop))
    set_theme(page, True)
    attention_night = OUTPUT_DIR / "seguimiento-en-atencion-escritorio-noche.png"
    page.locator(".report-detail-page").screenshot(path=str(attention_night), animations="disabled")
    record_check("Captura nocturna de En atención", str(attention_night))
    set_theme(page, False)
    page.locator("#preview-dates").select_option("evento")
    expect(page.get_by_label("Estado actual: En atención").locator("time")).to_have_count(0)
    expect(page.locator(".reporte-seguimiento-steps > li").nth(2).locator(".reporte-seguimiento-date")).to_have_count(0)
    record_check("Fechas ausentes", "sin fecha inventada de verificación ni atención cuando la fixture no las aporta")
    page.locator("#preview-dates").select_option("seguimiento")

    page.locator("#preview-state").select_option("verificado_solucionado")
    page.locator("#preview-attention").set_checked(False)
    expect(page.locator(".reporte-seguimiento-steps > li")).to_have_count(4)
    expect(page.locator(".reporte-seguimiento-attention")).to_have_count(0)
    page.locator("#preview-attention").set_checked(True)
    expect(page.get_by_label("Anotación histórica acreditada: En atención")).to_contain_text("En atención")
    page.locator("#preview-category").select_option("aviso")
    expect(page.locator(".reporte-seguimiento-steps > li").nth(3)).to_contain_text("Culminado")
    record_check("Solución y atención histórica", "4 hitos; atención acreditada fuera de la secuencia; etiqueta Culminado")
    attention_history = OUTPUT_DIR / "seguimiento-atencion-historica-escritorio.png"
    page.locator(".report-detail-page").screenshot(path=str(attention_history), animations="disabled")
    record_check("Captura de atención histórica acreditada", str(attention_history))
    page.locator("#preview-dates").select_option("cierre")
    expect(page.locator(".reporte-seguimiento-steps > li").nth(3).locator(".reporte-seguimiento-date")).to_contain_text("28 nov.")
    record_check("Fecha de cierre disponible", "el hito final presenta el cierre únicamente cuando la fixture lo aporta")

    page.locator("#preview-state").select_option("cerrado_sin_solucion")
    expect(page.locator(".reporte-seguimiento-steps > li")).to_have_count(4)
    expect(page.locator(".reporte-seguimiento-note")).to_contain_text("no acredita que el reporte haya sido solucionado")
    record_check("Cierre sin solución", "no presentado como hito de solución")

    page.locator("#preview-state").select_option("no_clasificado")
    expect(page.locator(".reporte-seguimiento-note")).to_contain_text("no se puede ubicar")
    record_check("Estado no clasificable", "aviso de estado no ubicable")

    for dates in ("evento", "reporte", "ninguna"):
        page.locator("#preview-dates").select_option(dates)
        if dates == "ninguna":
            expect(page.locator(".report-detail-facts")).not_to_contain_text("Fecha del evento")
            expect(page.locator(".report-detail-facts")).not_to_contain_text("Fecha del reporte")
        elif dates == "evento":
            expect(page.locator(".report-detail-facts")).to_contain_text("Fecha del evento")
        else:
            expect(page.locator(".report-detail-facts")).to_contain_text("Fecha del reporte")
    record_check("Disponibilidad de fechas", "evento, reporte y ausencia comprobados")

    page.locator("#preview-dates").select_option("seguimiento")
    page.locator("#preview-state").select_option("en_atencion")
    page.set_viewport_size({"width": 320, "height": 900})
    attention_mobile = page.get_by_label("Estado actual: En atención")
    expect(attention_mobile.locator(".reporte-seguimiento-date-mobile")).to_be_visible()
    expect(attention_mobile.locator(".reporte-seguimiento-date-mobile")).to_contain_text("27/11/2026")
    mobile_date_parts = attention_mobile.locator(".reporte-seguimiento-date-mobile > span").evaluate_all(
        "items => items.map(item => ({ text: item.textContent, top: item.getBoundingClientRect().top }))"
    )
    assert len(mobile_date_parts) == 2 and mobile_date_parts[1]["top"] > mobile_date_parts[0]["top"], (
        f"la fecha y la hora de atención no están en líneas separadas: {mobile_date_parts}"
    )
    verify_overflow(page, 320, "seguimiento móvil En atención")
    attention_mobile_path = OUTPUT_DIR / "seguimiento-en-atencion-movil-320.png"
    page.locator(".report-detail-page").screenshot(path=str(attention_mobile_path), animations="disabled")
    record_check("Captura de En atención móvil", str(attention_mobile_path))

    context.close()


def run_complete_followup_scenario(browser: Browser) -> None:
    expected = [
        (0, "25 nov. 2026 · 2:20 p. m.", "25/11/2026 2:20 p. m.", "2026-11-25T14:20:00-05:00", "25/11/2026", "2:20 p. m."),
        (2, "26 nov. 2026 · 9:10 a. m.", "26/11/2026 9:10 a. m.", "2026-11-26T09:10:00-05:00", "26/11/2026", "9:10 a. m."),
        (None, "27 nov. 2026 · 11:30 a. m.", "27/11/2026 11:30 a. m.", "2026-11-27T11:30:00-05:00", "27/11/2026", "11:30 a. m."),
        (3, "28 nov. 2026 · 4:10 p. m.", "28/11/2026 4:10 p. m.", "2026-11-28T16:10:00-05:00", "28/11/2026", "4:10 p. m."),
    ]

    for device, viewport, mobile in (
        ("escritorio", {"width": 1366, "height": 1000}, False),
        ("movil-390", {"width": 390, "height": 900}, True),
    ):
        context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-dates").select_option("completo")
        page.locator("#preview-state").select_option("en_revision")
        review_step = page.locator(".reporte-seguimiento-steps > li").nth(1)
        expect(review_step.locator(".reporte-seguimiento-date")).to_have_count(0)
        page.locator("#preview-state").select_option("verificado_solucionado")
        page.locator("#preview-attention").set_checked(True)

        steps = page.locator(".reporte-seguimiento-steps > li")
        expect(steps).to_have_count(4)
        expect(steps.nth(1).locator(".reporte-seguimiento-date")).to_have_count(0)
        attention = page.get_by_label("Anotación histórica acreditada: En atención")
        expect(attention).to_contain_text("En atención")

        for step_index, desktop_text, mobile_text, timestamp, mobile_date, mobile_time in expected:
            time_locator = (
                attention.locator("time")
                if step_index is None
                else steps.nth(step_index).locator("time")
            )
            assert time_locator.get_attribute("datetime") == timestamp, (
                f"{device}: datetime ISO incorrecto para {timestamp}"
            )
            visible_text = mobile_text if mobile else desktop_text
            visible_locator = (
                time_locator.locator(".reporte-seguimiento-date-mobile")
                if mobile
                else time_locator
            )
            assert_exact_visible_datetime(visible_locator, visible_text, f"{device}/{timestamp}")
            if mobile:
                parts = time_locator.locator(".reporte-seguimiento-date-mobile > span").all_text_contents()
                normalized_parts = [" ".join(part.replace("\xa0", " ").split()) for part in parts]
                assert normalized_parts == [mobile_date, mobile_time], (
                    f"{device}: fecha/hora móvil esperadas {[mobile_date, mobile_time]!r}; obtenidas {normalized_parts!r}"
                )

        if mobile:
            verify_overflow(page, viewport["width"], "seguimiento completo móvil")
        screenshot = OUTPUT_DIR / f"seguimiento-completo-solucionado-atencion-historica-{device}.png"
        page.locator(".report-detail-page").screenshot(path=str(screenshot), animations="disabled")
        check_isolation(page, f"seguimiento completo/{device}")
        record_check(
            f"Seguimiento completo {device}",
            f"reporte, verificación, atención histórica y solución muestran fecha/hora exactas; En revisión permanece sin fecha · {screenshot}",
        )
        context.close()


def run_mobile_video_expansion_control(browser: Browser) -> None:
    context = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1
    )
    page = context.new_page()
    track_page(page)
    video_requests: list[str] = []
    page.on("request", lambda request: video_requests.append(request.url) if ".mp4" in request.url else None)
    open_preview(page)
    set_media_scenario(page, 0, True)
    trigger = page.get_by_role("button", name=re.compile("Abrir reproductor de video 1"))
    expect(page.locator("video")).to_have_count(0)
    assert not video_requests, f"el MP4 se solicitó antes de abrir el reproductor: {video_requests}"
    trigger.click()

    inline_video = page.locator(".reporte-evidencias-item video")
    expect(inline_video).to_be_visible()
    assert inline_video.evaluate("video => video.controlsList.contains('nofullscreen')"), (
        "el reproductor móvil conserva fullscreen nativo además del control Ampliar"
    )
    assert inline_video.evaluate("video => video.playsInline"), "el video debe permanecer integrado en móvil"
    assert inline_video.get_attribute("preload") == "none"
    assert inline_video.get_attribute("autoplay") is None
    assert inline_video.evaluate("video => video.paused")
    expect(page.locator(".reporte-evidencias-item .reporte-watermark-video-brand")).to_be_visible()
    expand = page.get_by_role("button", name="Ampliar video 1")
    expect(expand).to_be_visible()
    expect(page.get_by_role("button", name="Ampliar video 1")).to_have_count(1)
    assert not video_requests, f"el MP4 se solicitó sin reproducirlo: {video_requests}"

    expand.click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    close = dialog.get_by_role("button", name="Cerrar video")
    expect(close).to_be_visible()
    close_box = close.bounding_box()
    assert close_box and close_box["width"] >= 44 and close_box["height"] >= 44, (
        f"el control X no cumple tamaño táctil mínimo de 44 px: {close_box}"
    )
    expanded_video = dialog.locator("video")
    expect(expanded_video).to_be_visible()
    assert expanded_video.evaluate("video => video.controlsList.contains('nofullscreen')"), (
        "el visor ampliado conserva un segundo control nativo de fullscreen"
    )
    assert expanded_video.evaluate("video => video.paused"), "el visor ampliado no debe iniciar autoplay"
    expect(dialog.locator(".reporte-watermark-video-brand")).to_be_visible()
    expect(dialog.locator(".reporte-watermark-video-context")).to_have_count(0)
    screenshot = OUTPUT_DIR / "video-ampliado-movil-x-cierre.png"
    dialog.screenshot(path=str(screenshot), animations="disabled")
    close.click()
    expect(dialog).to_have_count(0)
    expect(expand).to_be_focused()
    assert inline_video.evaluate("video => video.paused"), "cerrar el visor debe dejar pausado el reproductor en línea"

    expand.click()
    expect(dialog).to_be_visible()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(expand).to_be_focused()
    assert not video_requests, f"el MP4 se solicitó sin orden explícita de reproducir: {video_requests}"
    check_isolation(page, "video ampliado móvil")
    record_check(
        "Ampliación móvil única con X visible",
        f"controlsList=nofullscreen y playsInline; visor existente con cierre táctil X, Escape y foco restaurado; carga bajo demanda y marca de agua preservadas · {screenshot}",
    )
    context.close()


def run_classification_and_complement(browser: Browser) -> None:
    context = browser.new_context(viewport={"width": 1366, "height": 1000})
    page = context.new_page()
    track_page(page)
    open_preview(page)
    page.locator("#preview-category").select_option("servicio")
    page.locator("#preview-level-2").select_option("agua")
    expect(page.locator("#preview-level-3")).to_be_enabled()
    page.locator("#preview-depth").select_option("1")
    expect(page.locator(".report-detail-classification > li")).to_have_count(1)
    page.locator("#preview-depth").select_option("2")
    expect(page.locator(".report-detail-classification > li")).to_have_count(2)
    page.locator("#preview-depth").select_option("3")
    expect(page.locator(".report-detail-classification > li")).to_have_count(3)
    record_check("Clasificación de 1, 2 y 3 niveles", "cantidad de niveles mostrados coincide con el selector")

    complement = page.locator("#preview-complement")
    complement.select_option("comunidad")
    details = page.locator(".reporte-informacion-complementaria")
    expect(details).to_be_visible()
    trigger = details.get_by_role("button")
    expect(trigger).to_have_attribute("aria-expanded", "false")
    trigger.click()
    expect(trigger).to_have_attribute("aria-expanded", "true")
    expect(details).to_contain_text("Comunidad")
    trigger.click()
    expect(trigger).to_have_attribute("aria-expanded", "false")
    complement.select_option("desconocida")
    expect(page.locator(".reporte-informacion-complementaria")).to_have_count(0)
    complement.select_option("ninguna")
    expect(page.locator(".reporte-informacion-complementaria")).to_have_count(0)
    record_check("Complemento opcional", "cerrado por defecto, expande/colapsa y se omite sin campos válidos")

    for value, expected_text in (("institucional", "Entidad institucional de prueba"), ("nombre", "Nombre sintético autorizado")):
        page.locator("#preview-complement").select_option(value)
        details = page.locator(".reporte-informacion-complementaria")
        trigger = details.get_by_role("button")
        if trigger.get_attribute("aria-expanded") != "true":
            trigger.click()
        expect(details).to_contain_text(expected_text)
    record_check("Atribuciones sintéticas", "comunidad, nombre e institución solo cuando el fixture las aporta")
    context.close()


def run_carousel_and_focus(browser: Browser) -> None:
    context = browser.new_context(
        viewport={"width": 320, "height": 900}, is_mobile=True, has_touch=True, device_scale_factor=1
    )
    page = context.new_page()
    track_page(page)
    open_preview(page)
    set_media_scenario(page, 3, False)
    labels = page.locator(".reporte-evidencias-item-label")
    expect(labels).to_have_count(3)
    for index in range(3):
        expect(labels.nth(index)).to_be_hidden()
    expect(page.locator(".reporte-evidencias-slide img[alt]")).to_have_count(3)
    expect(page.get_by_role("button", name=re.compile("Abrir fotografía ampliada"))).to_have_count(3)
    expect(page.locator(".reporte-evidencias-helper")).to_contain_text("Toca la imagen")
    controls = page.locator(".reporte-evidencias-carousel-controls")
    media_box = page.locator(".reporte-evidencias-carousel .overflow-hidden").bounding_box()
    controls_box = controls.bounding_box()
    assert media_box is not None and controls_box is not None, "faltan límites geométricos del carrusel móvil"
    assert controls.evaluate("element => getComputedStyle(element).position") == "static", "los controles deben permanecer en el flujo normal"
    spacing = controls_box["y"] - (media_box["y"] + media_box["height"])
    assert 12 <= spacing <= 16, f"separación evidencia-controles fuera del objetivo 12–16 px: {spacing:.1f}px"
    position_box = page.locator(".reporte-evidencias-carousel-position").bounding_box()
    assert position_box is not None and abs(
        (position_box["x"] + position_box["width"] / 2)
        - (controls_box["x"] + controls_box["width"] / 2)
    ) <= 4, f"el contador no está centrado entre los controles: {position_box}, {controls_box}"
    for button in (page.get_by_role("button", name="Evidencia anterior"), page.get_by_role("button", name="Evidencia siguiente")):
        button_box = button.bounding_box()
        assert button_box and button_box["width"] >= 44 and button_box["height"] >= 44, f"control táctil menor de 44 px: {button_box}"
    previous = page.get_by_role("button", name="Evidencia anterior")
    next_button = page.get_by_role("button", name="Evidencia siguiente")
    position = page.locator(".reporte-evidencias-carousel-position")
    expect(previous).to_be_disabled()
    expect(next_button).to_be_enabled()
    next_button.click()
    expect(position).to_have_text("Evidencia 2 de 3")
    next_button.focus()
    page.keyboard.press("ArrowRight")
    expect(position).to_have_text("Evidencia 3 de 3")
    expect(next_button).to_be_disabled()
    previous.click()
    expect(position).to_have_text("Evidencia 2 de 3")
    record_check("Carrusel y teclado", "controles anterior/siguiente, flecha derecha y límites primera/última")

    # Toca y arrastra con eventos de entrada táctil de Chromium DevTools en viewport móvil real.
    box = page.locator(".reporte-evidencias-carousel .overflow-hidden").bounding_box()
    assert box is not None, "no se encontró el viewport del carrusel"
    start_x = round(box["x"] + box["width"] * 0.82)
    end_x = round(box["x"] + box["width"] * 0.18)
    y = round(box["y"] + box["height"] * 0.5)
    cdp = context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": start_x, "y": y, "id": 1, "radiusX": 2, "radiusY": 2, "force": 1}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": round(start_x - (start_x - end_x) * 0.5), "y": y, "id": 1, "radiusX": 2, "radiusY": 2, "force": 1}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": end_x, "y": y, "id": 1, "radiusX": 2, "radiusY": 2, "force": 1}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    expect(position).to_have_text("Evidencia 3 de 3", timeout=5_000)
    record_check("Gesto móvil", "deslizamiento táctil cambia de evidencia en viewport de 320 px")
    verify_overflow(page, 320, "gesto móvil")
    previous.click()
    expect(position).to_have_text("Evidencia 2 de 3")
    previous.click()
    expect(position).to_have_text("Evidencia 1 de 3")
    page.wait_for_function(
        """() => {
          const viewport = document.querySelector('.reporte-evidencias-carousel .overflow-hidden');
          const track = document.querySelector('.reporte-evidencias-track');
          return viewport && track && Math.abs(
            track.getBoundingClientRect().left - viewport.getBoundingClientRect().left
          ) < 1;
        }""",
        timeout=5_000,
    )
    carousel_viewport = page.locator(".reporte-evidencias-carousel .overflow-hidden").bounding_box()
    second_slide = page.locator(".reporte-evidencias-slide").nth(1).bounding_box()
    assert carousel_viewport and second_slide and second_slide["x"] >= carousel_viewport["x"] + carousel_viewport["width"] - 1, (
        f"la siguiente evidencia debe permanecer fuera del viewport: {carousel_viewport}, {second_slide}"
    )
    page.locator(".report-detail-page").evaluate("element => element.style.setProperty('--av-text-scale', '1.25')")
    verify_overflow(page, 320, "texto ampliado 125 %")
    screenshot = OUTPUT_DIR / "seguimiento-movil-texto-125.png"
    page.locator(".report-detail-page").screenshot(path=str(screenshot), animations="disabled")
    record_check("Texto ampliado móvil", f"sin desbordamiento horizontal a 320 px; evidencia {screenshot}")

    # El modal público devuelve el foco a la foto que lo abrió al cerrar con Escape.
    page.locator("#preview-photo-count").select_option("1")
    trigger = page.get_by_role("button", name=re.compile("Abrir fotografía ampliada"))
    trigger.click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    close_button = dialog.get_by_role("button", name=re.compile("Cerrar"))
    expect(close_button).to_be_focused()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    record_check("Visor público", "abre modal, enfoca cierre, Escape cierra y restaura foco al disparador")
    context.close()


def run_media_errors_and_lazy_video(browser: Browser) -> None:
    image_context = browser.new_context(viewport={"width": 1000, "height": 850})
    image_page = image_context.new_page()
    track_page(image_page)
    image_page.route("**/evidencia-horizontal-*", lambda route: route.fulfill(status=404, content_type="text/plain", body="synthetic local 404"))
    open_preview(image_page)
    image_page.locator("#preview-photo-count").select_option("1")
    image_page.locator("#preview-video").set_checked(False)
    expect(image_page.get_by_role("status").filter(has_text="No se pudo cargar la fotografía 1")).to_be_visible()
    record_check("Error de carga de fotografía", "fallo sintético local muestra recuperación accesible")
    image_context.close()

    video_context = browser.new_context(viewport={"width": 1000, "height": 850})
    video_page = video_context.new_page()
    track_page(video_page)
    video_requests: list[str] = []
    video_page.on("request", lambda request: video_requests.append(request.url) if ".mp4" in request.url else None)
    open_preview(video_page)
    set_media_scenario(video_page, 0, True)
    assert video_page.locator("video").count() == 0, "video montado antes de acción explícita"
    time.sleep(0.15)
    assert not video_requests, f"el recurso de video se solicitó antes de abrirlo: {video_requests}"
    trigger = video_page.get_by_role("button", name=re.compile("Abrir reproductor de video 1"))
    trigger.click()
    dialog = video_page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    video = video_page.locator("video")
    expect(video).to_be_visible()
    assert video.get_attribute("preload") == "none", "preload debe permanecer none"
    assert video.get_attribute("autoplay") is None, "no debe configurarse autoplay"
    assert video.evaluate("element => element.paused"), "el video no debe iniciar reproducción automática"
    expect(dialog.locator(".reporte-watermark-video-brand")).to_be_visible()
    expect(dialog.locator(".reporte-watermark-video-context")).to_have_count(0)
    time.sleep(0.15)
    assert not video_requests, f"el video se solicitó solo por montar el reproductor: {video_requests}"
    video_page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    record_check("Video bajo demanda escritorio", "modal amplio; Escape restaura foco; pausado, sin autoplay, preload=none y sin solicitar MP4")
    video_context.close()

    mobile_video_context = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=1
    )
    mobile_video_page = mobile_video_context.new_page()
    track_page(mobile_video_page)
    mobile_video_requests: list[str] = []
    mobile_video_page.on("request", lambda request: mobile_video_requests.append(request.url) if ".mp4" in request.url else None)
    open_preview(mobile_video_page)
    set_media_scenario(mobile_video_page, 0, True)
    mobile_trigger = mobile_video_page.get_by_role("button", name=re.compile("Abrir reproductor de video 1"))
    assert mobile_video_page.locator("video").count() == 0
    mobile_trigger.click()
    inline_video = mobile_video_page.locator(".reporte-evidencias-item video")
    expect(inline_video).to_be_visible()
    assert inline_video.get_attribute("preload") == "none"
    assert inline_video.get_attribute("autoplay") is None
    assert inline_video.evaluate("element => element.paused")
    expect(mobile_video_page.locator(".reporte-evidencias-item .reporte-watermark-video-brand")).to_be_visible()
    expect(mobile_video_page.locator(".reporte-evidencias-item .reporte-watermark-video-context")).to_have_count(0)
    expand = mobile_video_page.get_by_role("button", name="Ampliar video 1")
    expand.click()
    mobile_dialog = mobile_video_page.get_by_role("dialog")
    expect(mobile_dialog).to_be_visible()
    expect(mobile_dialog.locator("video")).to_be_visible()
    expect(mobile_dialog.locator(".reporte-watermark-video-brand")).to_be_visible()
    expect(mobile_dialog.locator(".reporte-watermark-video-context")).to_have_count(0)
    assert inline_video.evaluate("element => element.paused"), "al ampliar, el reproductor integrado debe detenerse"
    mobile_video_page.keyboard.press("Escape")
    expect(mobile_dialog).to_have_count(0)
    expect(expand).to_be_focused()
    mobile_video_page.get_by_role("button", name="Cerrar reproductor de video").click()
    expect(mobile_video_page.locator("video")).to_have_count(0)
    assert not mobile_video_requests, f"se solicitó el MP4 sin reproducirlo: {mobile_video_requests}"
    record_check("Video móvil y marca de agua", "reproductor integrado expandible; cierre/Escape restaura foco, permanece pausado y no muestra la franja contextual inicial")
    mobile_video_context.close()

    failed_video_context = browser.new_context(viewport={"width": 1000, "height": 850})
    failed_video_page = failed_video_context.new_page()
    track_page(failed_video_page)
    failed_video_attempts = 0

    def fail_synthetic_video(route) -> None:
        nonlocal failed_video_attempts
        failed_video_attempts += 1
        route.fulfill(status=404, content_type="video/mp4", body="synthetic local 404")

    failed_video_page.route("**/*.mp4", fail_synthetic_video)
    open_preview(failed_video_page)
    set_media_scenario(failed_video_page, 0, True)
    failed_video_page.get_by_role("button", name=re.compile("Abrir reproductor de video 1")).click()
    failed_video = failed_video_page.locator("video")
    failed_video.evaluate("element => element.load()")
    expect(failed_video_page.get_by_role("alert")).to_contain_text("No se pudo cargar el video 1", timeout=10_000)
    retry = failed_video_page.get_by_role("button", name="Volver a intentar")
    expect(retry).to_be_visible()
    retry.click()
    retried_video = failed_video_page.locator("video")
    expect(retried_video).to_be_visible()
    retried_video.evaluate("element => element.load()")
    expect(failed_video_page.get_by_role("alert")).to_contain_text("No se pudo cargar el video 1", timeout=10_000)
    assert failed_video_attempts >= 2, f"el control de reintento no solicitó de nuevo el recurso: {failed_video_attempts} intento(s)"
    record_check("Error y reintento de video", "404 local muestra alerta y el reintento vuelve a crear el elemento y solicitar el medio")
    failed_video_context.close()


def run_warning_and_contexts(browser: Browser) -> None:
    context = browser.new_context(viewport={"width": 1000, "height": 850})
    page = context.new_page()
    track_page(page)
    open_preview(page)
    set_media_scenario(page, 1, False)
    page.locator("#preview-category").select_option("emergencia")
    page.locator("#preview-state").select_option("en_revision")
    expect(page.get_by_role("note").filter(has_text="Emergencia no verificada")).to_be_visible()
    trigger = page.get_by_role("button", name=re.compile("Leer advertencia antes de ver la fotografía"))
    trigger.focus()
    page.keyboard.press("Enter")
    warning = page.get_by_role("dialog", name="Emergencia aún no verificada")
    expect(warning).to_be_visible()
    expect(warning).to_have_attribute("aria-modal", "true")
    expect(warning).to_have_attribute("aria-labelledby", re.compile(r".+"))
    expect(warning).to_have_attribute("aria-describedby", re.compile(r".+"))
    close_warning = warning.get_by_role("button", name="Cerrar advertencia")
    view_image = warning.get_by_role("button", name="Ver imagen")
    back = warning.get_by_role("button", name="Volver")
    expect(close_warning).to_be_focused()
    expect(view_image).to_be_disabled()
    expect(page.get_by_role("img", name="Evidencia protegida")).to_be_visible()
    page.keyboard.press("Tab")
    expect(back).to_be_focused()
    page.keyboard.press("Tab")
    expect(close_warning).to_be_focused()
    page.keyboard.press("Shift+Tab")
    expect(back).to_be_focused()
    warning_screenshot = OUTPUT_DIR / "av08-emergency-warning-focus.png"
    page.screenshot(path=str(warning_screenshot), full_page=True, animations="disabled")
    page.keyboard.press("Escape")
    expect(warning).to_have_count(0)
    expect(trigger).to_be_focused()
    expect(page.get_by_role("img", name="Evidencia protegida")).to_be_visible()

    page.keyboard.press("Enter")
    expect(warning).to_be_visible()
    expect(close_warning).to_be_focused()
    back.click()
    expect(warning).to_have_count(0)
    expect(trigger).to_be_focused()
    expect(page.get_by_role("img", name="Evidencia protegida")).to_be_visible()

    page.keyboard.press("Enter")
    expect(warning).to_be_visible()
    close_warning.click()
    expect(warning).to_have_count(0)
    expect(trigger).to_be_focused()
    expect(page.get_by_role("img", name="Evidencia protegida")).to_be_visible()
    check_isolation(page, "advertencia de Emergencias")
    record_check(
        "AV-08 diálogo de Emergencias accesible",
        f"foco inicial y Tab/Shift+Tab contenidos, Escape/X/Volver restauran foco; Ver imagen sigue deshabilitado y el placeholder protegido no se revela · {warning_screenshot}",
    )
    context.close()

    admin_context = browser.new_context(viewport={"width": 1000, "height": 850})
    admin_page = admin_context.new_page()
    track_page(admin_page)
    open_preview(admin_page)
    admin_page.locator("#preview-context").select_option("superadmin")
    expect(admin_page.locator(".preview-context-note")).to_contain_text("solo actualiza esta fixture en memoria")
    expect(admin_page.locator("#preview-admin-scenario")).to_have_value("reporte-pendiente")
    expect(admin_page.get_by_role("button", name="Verificar reporte")).to_be_visible()
    rejection_button = admin_page.get_by_role("button", name="Rechazar reporte")
    expect(rejection_button).to_be_enabled()
    rejection_button.click()
    expect(admin_page.get_by_role("group", name="Formulario de rechazo")).to_be_visible()
    expect(admin_page.locator(".report-detail-current-state")).to_be_visible()
    expect(admin_page.locator(".reporte-seguimiento")).to_have_count(0)
    expect(admin_page.get_by_role("button", name=re.compile("Descargar reporte en PDF"))).to_have_count(0)
    admin_alt = admin_page.locator(".reporte-evidencia-photo").get_attribute("alt") or ""
    assert "rechazado" not in admin_alt.lower(), f"alt administrativo no neutral: {admin_alt}"
    assert admin_page.locator("#preview-context").is_enabled()
    check_isolation(admin_page, "superadmin sintético")
    record_check("Contexto Superadmin", "reporte pendiente con acciones no confirmadas; sin PDF administrativo y alt neutral")
    admin_context.close()

    idb_guard = """
      (() => {
        window.__avPreviewIndexedDbOpenCalls = 0;
        if (window.IDBFactory?.prototype) {
          window.IDBFactory.prototype.open = function() {
            window.__avPreviewIndexedDbOpenCalls += 1;
            throw new Error('La validación aislada bloquea IndexedDB real');
          };
        }
      })();
    """
    local_context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    local_context.add_init_script(idb_guard)
    local_page = local_context.new_page()
    track_page(local_page)
    open_preview(local_page)
    local_page.locator("#preview-context").select_option("local")
    expect(local_page.locator(".preview-context-note")).to_contain_text("no utiliza IndexedDB")
    expect(local_page.locator("#reporte-detalle-local-title")).to_be_visible()
    expect(local_page.locator(".mis-reportes-local-photos")).to_contain_text("Otras fotografías procesadas (1)")
    expect(local_page.locator(".reporte-seguimiento")).to_have_count(0)
    idb_calls = local_page.evaluate("() => window.__avPreviewIndexedDbOpenCalls")
    assert idb_calls == 0, f"IndexedDB abierta {idb_calls} veces"
    check_isolation(local_page, "fixture local")
    # Abrir el visor local preexistente y cerrar con Escape, verificando que no se sustituye.
    local_trigger = local_page.get_by_role("button", name="Ampliar fotografía 1")
    local_trigger.click()
    expect(local_page.get_by_role("dialog")).to_be_visible()
    local_page.keyboard.press("Escape")
    expect(local_page.get_by_role("dialog")).to_have_count(0)
    record_check("Contexto local/visor", "2 archivos PNG sintéticos en memoria, sin IndexedDB y con visor local existente")
    local_context.close()


def run_transitability_and_impacts_preview(browser: Browser) -> None:
    transitability_cases = [
        ("habilitada", "Habilitada"),
        ("precaucion", "Precaución"),
        ("cerrada", "Cerrada"),
        ("sin_confirmar", "Estado sin confirmar"),
    ]
    for value, label in transitability_cases:
        context = browser.new_context(viewport={"width": 1366, "height": 1000})
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-context").select_option("superadmin")
        radios = page.locator('input[name="preview-via-condition"]')
        expect(radios).to_have_count(4)
        assert radios.evaluate_all("elements => elements.every(element => element.required && !element.checked)"), (
            "la condición vial debe comenzar vacía y requerir una elección"
        )
        verify_button = page.get_by_role("button", name="Verificar reporte")
        expect(verify_button).to_be_disabled()
        radio = page.locator(f"#preview-via-condition-{value}")
        radio_label = radio.locator("xpath=..")
        if value == "habilitada":
            radio.focus()
            page.keyboard.press("Space")
            outline = radio_label.evaluate("element => getComputedStyle(element).outlineStyle")
            assert outline == "solid", f"foco de teclado no visible: {outline}"
        else:
            radio.check()
        expect(verify_button).to_be_enabled()
        option_box = radio_label.bounding_box()
        assert option_box and option_box["height"] >= 44, f"área táctil vial menor de 44 px: {option_box}"
        page.once("dialog", lambda dialog: dialog.accept())
        verify_button.click()
        condition = page.locator(".report-detail-via-condition")
        expect(condition).to_be_visible()
        expect(condition).to_contain_text(label)
        expect(condition).to_have_attribute("data-transitabilidad", value)
        expect(condition.locator("svg")).to_be_visible()
        expect(page.locator(".reporte-severidad-chip")).to_have_count(0)
        expect(page.locator(".report-detail-confirmed-impacts")).to_have_count(0)
        check_isolation(page, f"transitabilidad explícita/{value}")
        if value == "sin_confirmar":
            image = OUTPUT_DIR / "transitabilidad-preview-escritorio.png"
            page.screenshot(path=str(image), full_page=True, animations="disabled")
        page.locator("#preview-context").select_option("publico")
        expect(page.locator(".report-detail-via-condition")).to_contain_text(label)
        record_check(
            f"Transitabilidad {label}",
            "radio exclusivo sin default; foco visible y área táctil; estado explícito conservado en Público con icono; «Sin confirmar» no se clasifica como condición operativa",
        )
        context.close()

    historic_context = browser.new_context(viewport={"width": 1366, "height": 1000})
    historic_page = historic_context.new_page()
    track_page(historic_page)
    open_preview(historic_page)
    historic_page.locator("#preview-context").select_option("superadmin")
    expect(historic_page.locator(".report-detail-via-history")).to_have_count(0)
    historic_page.locator("#preview-via-historical").check()
    expect(historic_page.locator(".report-detail-via-history")).to_contain_text(
        "Afectada · antecedente histórico"
    )
    historic_page.locator("#preview-via-condition-sin_confirmar").check()
    historic_page.once("dialog", lambda dialog: dialog.accept())
    historic_page.get_by_role("button", name="Verificar reporte").click()
    expect(historic_page.locator(".report-detail-via-condition")).to_contain_text(
        "Estado sin confirmar"
    )
    expect(historic_page.locator(".report-detail-via-history")).to_be_visible()
    historic_page.locator("#preview-context").select_option("publico")
    expect(historic_page.locator(".report-detail-via-condition")).to_contain_text(
        "Estado sin confirmar"
    )
    expect(historic_page.locator(".report-detail-via-history")).to_contain_text(
        "Afectada · antecedente histórico"
    )
    historic_screenshot = OUTPUT_DIR / "via-afectada-antecedente-historico.png"
    historic_page.locator(".report-detail-page").screenshot(
        path=str(historic_screenshot), animations="disabled"
    )
    check_isolation(historic_page, "antecedente Afectada histórico")
    record_check(
        "Afectada histórica separada",
        f"se muestra como antecedente; «Estado sin confirmar» aparece aparte y no se confunde con la condición vial actual · {historic_screenshot}",
    )
    historic_context.close()

    expected_impacts = [
        "Daños materiales",
        "Personas heridas",
        "Personas desaparecidas",
        "Personas fallecidas",
        "Personas en situación de riesgo",
        "Afectaciones ambientales",
    ]
    for device, viewport, mobile in (
        ("escritorio", {"width": 1366, "height": 1000}, False),
        ("movil-320", {"width": 320, "height": 900}, True),
    ):
        context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-context").select_option("superadmin")
        page.locator("#preview-category").select_option("emergencia")
        checkboxes = page.locator(".report-detail-admin-affects-option input[type=checkbox]")
        special_checkboxes = page.locator(
            ".report-detail-admin-affects-special-option input[type=checkbox]"
        )
        expect(checkboxes).to_have_count(6)
        expect(special_checkboxes).to_have_count(2)
        expect(page.locator(".report-detail-admin-affects-option svg")).to_have_count(6)
        expect(page.get_by_text("Estado de la emergencia · control temporal")).to_have_count(0)
        labels = page.locator(".report-detail-admin-affects-option").evaluate_all(
            "elements => elements.map(element => element.innerText.trim())"
        )
        assert labels == expected_impacts, labels
        assert checkboxes.evaluate_all(
            "elements => elements.every(element => !element.checked)"
        ), "afectaciones sin confirmar marcadas inicialmente"
        assert special_checkboxes.evaluate_all(
            "elements => elements.every(element => !element.checked)"
        ), "estados especiales de afectaciones marcados inicialmente"
        if mobile:
            set_theme(page, True)
        option_box = page.locator(".report-detail-admin-affects-option").first.bounding_box()
        assert option_box and option_box["height"] >= 44, f"área táctil de afectación menor de 44 px: {option_box}"
        page.locator("#preview-affect-personas_heridas").set_checked(True)
        page.locator("#preview-affect-afectaciones_ambientales").set_checked(True)
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="Verificar reporte").click()

        section = page.locator(".report-detail-confirmed-impacts")
        expect(section).to_be_visible()
        expect(section).to_contain_text("Personas heridas")
        expect(section).to_contain_text("Afectaciones ambientales")
        expect(section.locator("li")).to_have_count(2)
        expect(section.locator("li svg")).to_have_count(2)
        assert not re.search(r"\b\d+\b", section.inner_text()), "la presentación no debe inventar cantidades"
        ordered_classes = page.evaluate(
            """() => {
              const container = document.querySelector('.report-detail-info');
              return [...container.querySelectorAll(':scope > .report-detail-facts, :scope > .report-detail-confirmed-impacts, :scope > .report-detail-description')]
                .map(element => element.classList[0]);
            }"""
        )
        assert (
            ordered_classes.index("report-detail-facts")
            < ordered_classes.index("report-detail-confirmed-impacts")
            < ordered_classes.index("report-detail-description")
        ), ordered_classes
        columns = section.locator("ul").evaluate(
            "element => getComputedStyle(element).gridTemplateColumns.split(' ').length"
        )
        assert columns == (1 if mobile else 2), f"columnas {device}: {columns}"
        expect(page.locator(".reporte-severidad-chip")).to_have_count(0)
        if mobile:
            verify_overflow(page, viewport["width"], "afectaciones múltiples en móvil estrecho")
            image = OUTPUT_DIR / "afectaciones-preview-movil.png"
        else:
            image = OUTPUT_DIR / "afectaciones-preview-escritorio.png"
        page.screenshot(path=str(image), full_page=True, animations="disabled")
        check_isolation(page, f"afectaciones confirmadas/{device}")
        page.locator("#preview-context").select_option("publico")
        expect(page.locator(".report-detail-confirmed-impacts li")).to_have_count(2)
        expect(page.locator(".report-detail-confirmed-impacts li svg")).to_have_count(2)
        record_check(
            f"Afectaciones múltiples {device}",
            f"seis opciones con iconos; dos selecciones simultáneas, iconos públicos, sección y {columns} columna(s); sin cantidades; conserva datos al alternar vista; captura {image}",
        )
        context.close()

    for scenario_name, selected_ids in (
        ("individual", ["personas_desaparecidas"]),
        (
            "todas",
            [
                "danos_materiales",
                "personas_heridas",
                "personas_desaparecidas",
                "personas_fallecidas",
                "personas_en_riesgo",
                "afectaciones_ambientales",
            ],
        ),
    ):
        context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-context").select_option("superadmin")
        page.locator("#preview-category").select_option("emergencia")
        expect(page.locator(".report-detail-admin-affects-option input:checked")).to_have_count(0)
        for value in selected_ids:
            page.locator(f"#preview-affect-{value}").check()
        expect(page.locator(".report-detail-admin-affects-option input:checked")).to_have_count(
            len(selected_ids)
        )
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="Verificar reporte").click()
        section = page.locator(".report-detail-confirmed-impacts")
        expect(section.locator("li")).to_have_count(len(selected_ids))
        expect(section.locator("li svg")).to_have_count(len(selected_ids))
        page.locator("#preview-context").select_option("publico")
        expect(page.locator(".report-detail-confirmed-impacts li")).to_have_count(len(selected_ids))
        check_isolation(page, f"afectaciones {scenario_name}")
        record_check(
            f"Emergencia {scenario_name}",
            f"selección sin defaults; {len(selected_ids)} afectación(es) e iconos idénticos en las vistas administrativa y pública",
        )
        context.close()

    empty_context = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
    )
    empty_page = empty_context.new_page()
    track_page(empty_page)
    open_preview(empty_page)
    empty_page.locator("#preview-context").select_option("superadmin")
    empty_page.locator("#preview-category").select_option("emergencia")
    expect(empty_page.locator(".report-detail-admin-affects-option input:checked")).to_have_count(0)
    empty_page.once("dialog", lambda dialog: dialog.accept())
    empty_page.get_by_role("button", name="Verificar reporte").click()
    empty_section = empty_page.locator(".report-detail-confirmed-impacts")
    expect(empty_section).to_be_visible()
    expect(empty_section).to_contain_text("Sin información confirmada.")
    expect(empty_section.locator("ul")).to_have_count(0)
    check_isolation(empty_page, "afectaciones sin información confirmada")
    record_check(
        "Afectaciones sin selección",
        "se presenta falta de información confirmada, nunca ausencia de afectaciones",
    )
    empty_context.close()

    for special_value, special_label in (
        ("sin_afectaciones", "Sin afectaciones"),
        ("afectaciones_sin_confirmar", "Afectaciones sin confirmar"),
    ):
        context = browser.new_context(viewport={"width": 1366, "height": 1000})
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-context").select_option("superadmin")
        page.locator("#preview-category").select_option("emergencia")
        specials = page.locator(".report-detail-admin-affects-special-option")
        expect(specials).to_have_count(2)
        target = page.locator(f"#preview-affect-{special_value}")
        other_value = (
            "afectaciones_sin_confirmar"
            if special_value == "sin_afectaciones"
            else "sin_afectaciones"
        )
        other = page.locator(f"#preview-affect-{other_value}")
        target.check()
        expect(specials.locator("input:checked")).to_have_count(1)
        expect(page.locator(".report-detail-admin-affects-option input:checked")).to_have_count(0)
        other.check()
        expect(target).not_to_be_checked()
        expect(other).to_be_checked()
        expect(specials.locator("input:checked")).to_have_count(1)
        other.uncheck()
        target.check()
        concrete = page.locator("#preview-affect-personas_heridas")
        concrete.check()
        expect(specials.locator("input:checked")).to_have_count(0)
        concrete.uncheck()
        target.check()
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="Verificar reporte").click()
        section = page.locator(".report-detail-confirmed-impacts")
        expect(section).to_contain_text(special_label)
        expect(section.locator(f'[data-affect-state="{special_value}"]')).to_be_visible()
        expect(section.locator("ul, li")).to_have_count(0)
        page.locator("#preview-context").select_option("publico")
        expect(section).to_contain_text(special_label)
        expect(section.locator(f'[data-affect-state="{special_value}"] svg')).to_be_visible()
        check_isolation(page, f"afectación especial simulada/{special_value}")
        record_check(
            f"Estado especial de Emergencias · {special_label}",
            "dos estados mutuamente excluyentes; seleccionar una afectación concreta los desmarca; la vista pública conserva solo el estado escogido, sin lista inventada",
        )
        context.close()


def run_service_scenarios(browser: Browser) -> None:
    type_cases = [
        ("agua", "Agua"),
        ("energia", "Electricidad"),
        ("senal", "Señal o comunicación"),
        ("gas", "Gas"),
        ("recoleccion_basura", "Recolección de basura"),
        ("otro_servicio", "Otro servicio"),
    ]
    type_context = browser.new_context(viewport={"width": 1366, "height": 1000})
    type_page = type_context.new_page()
    track_page(type_page)
    open_preview(type_page)
    type_page.locator("#preview-context").select_option("superadmin")
    type_page.locator("#preview-category").select_option("servicio")
    expect(type_page.locator("#preview-level-2")).to_be_enabled()
    admin_card = type_page.locator(".report-detail-admin-actions")
    expect(admin_card.get_by_text(re.compile("Tipo de servicio"))).to_have_count(0)
    for value, label in type_cases:
        type_page.locator("#preview-level-2").select_option(value)
        expect(type_page.locator("#reporte-detalle-admin-title")).to_contain_text(label)
        type_page.locator("#preview-context").select_option("publico")
        expect(type_page.locator(".report-detail-classification")).to_contain_text(label)
        expect(type_page.locator(".report-detail-service-condition")).to_have_count(0)
        type_page.locator("#preview-context").select_option("superadmin")
        expect(type_page.locator("#preview-level-2")).to_have_value(value)
        check_isolation(type_page, f"tipo Servicio original/{value}")
        record_check(
            f"Fixture de tipo de servicio {label}",
            "código válido del catálogo público; visible en clasificación administrativa y pública, sin selector de reclasificación en la tarjeta",
        )
    type_context.close()

    status_cases = [
        ("Normal", "agua", "Agua", "escritorio"),
        ("Intermitente", "energia", "Electricidad", "escritorio"),
        ("Interrumpido", "gas", "Gas", "movil-320"),
        ("sin_confirmar", "recoleccion_basura", "Recolección de basura", "escritorio"),
    ]
    for status, service_type, type_label, device in status_cases:
        mobile = device == "movil-320"
        viewport = {"width": 320, "height": 900} if mobile else {"width": 1366, "height": 1000}
        context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-context").select_option("superadmin")
        page.locator("#preview-category").select_option("servicio")
        page.locator("#preview-level-2").select_option(service_type)
        radios = page.locator('input[name="preview-service-condition"]')
        expect(radios).to_have_count(4)
        assert radios.evaluate_all("elements => elements.every(element => element.required && !element.checked)"), (
            "la condición de Servicio debe comenzar sin selección"
        )
        verify_button = page.get_by_role("button", name="Verificar reporte")
        expect(verify_button).to_be_disabled()
        if mobile:
            set_theme(page, True)
        radio = page.locator(f"#preview-service-condition-{status.lower()}")
        radio_label = radio.locator("xpath=..")
        if status == "Normal":
            radio.focus()
            page.keyboard.press("Space")
            outline = radio_label.evaluate("element => getComputedStyle(element).outlineStyle")
            assert outline == "solid", f"foco de teclado de Servicio no visible: {outline}"
        else:
            radio.check()
        expect(verify_button).to_be_enabled()
        assert radios.evaluate_all("elements => elements.filter(element => element.checked).length") == 1
        option_box = radio_label.bounding_box()
        assert option_box and option_box["height"] >= 44, f"área táctil de Servicio menor de 44 px: {option_box}"
        page.once("dialog", lambda dialog: dialog.accept())
        verify_button.click()

        condition = page.locator(".report-detail-service-condition")
        expect(condition).to_be_visible()
        expected_label = "Estado sin confirmar" if status == "sin_confirmar" else status
        expect(condition).to_have_text(expected_label)
        expect(condition).to_have_attribute("data-condicion", status)
        expect(condition.locator("svg")).to_be_visible()
        badges = page.locator(".report-detail-state-badges > *")
        expect(badges).to_have_count(2)
        expect(page.locator(".report-detail-classification")).to_contain_text(type_label)
        check_isolation(page, f"estado Servicio/{status}")

        page.locator("#preview-context").select_option("publico")
        expect(page.locator(".report-detail-service-condition")).to_contain_text(expected_label)
        expect(page.locator(".report-detail-classification")).to_contain_text(type_label)
        page.locator("#preview-context").select_option("superadmin")
        expect(page.locator(".report-detail-service-condition")).to_contain_text(expected_label)
        if mobile:
            verify_overflow(page, viewport["width"], "condición de Servicio móvil estrecho")
        screenshot = OUTPUT_DIR / f"servicio-{status.lower()}-{device}-{'noche' if mobile else 'dia'}.png"
        page.locator(".report-detail-page").screenshot(path=str(screenshot), animations="disabled")
        check_isolation(page, f"estado Servicio conservado/{status}/{device}")
        record_check(
            f"Estado de servicio {status} · {device}",
            f"radio exclusivo sin default; icono/etiqueta compacta independiente del estado general; tipo {type_label} se conserva entre vistas; captura {screenshot}",
        )
        context.close()


def run_public_category_feature_controls(browser: Browser) -> None:
    context = browser.new_context(viewport={"width": 1366, "height": 1000})
    page = context.new_page()
    track_page(page)
    open_preview(page)
    expect(page.locator("#preview-context")).to_have_value("publico")
    expect(page.locator("#preview-admin-scenario")).to_have_count(0)
    expect(page.locator(".report-detail-admin-actions")).to_have_count(0)
    category = page.locator("#preview-category")

    category.select_option("emergencia")
    affectations = page.locator("#preview-public-feature-affectations")
    expect(affectations).to_be_visible()
    impact_group = affectations.locator(".preview-public-feature-options").first
    impact_checks = impact_group.locator('input[type="checkbox"]')
    special_group = affectations.locator(".preview-public-feature-special-options")
    special_checks = special_group.locator('input[type="checkbox"]')
    expect(impact_checks).to_have_count(6)
    expect(special_checks).to_have_count(2)
    assert impact_checks.evaluate_all("elements => elements.every(element => !element.checked)"), (
        "las afectaciones públicas deben iniciar sin selecciones"
    )
    assert special_checks.evaluate_all("elements => elements.every(element => !element.checked)"), (
        "los estados especiales de afectaciones deben iniciar sin selección"
    )
    impacts_section = page.locator(".report-detail-confirmed-impacts")
    expect(impacts_section).to_be_visible()
    expect(impacts_section).to_contain_text("Sin información confirmada")
    expect(impacts_section.locator("li")).to_have_count(0)
    page.locator("#preview-public-affect-personas_heridas").check()
    expect(impacts_section.locator("li")).to_have_count(1)
    expect(impacts_section).to_contain_text("Personas heridas")
    page.locator("#preview-public-affect-afectaciones_ambientales").check()
    expect(impacts_section.locator("li")).to_have_count(2)
    impact_values = (
        "danos_materiales",
        "personas_heridas",
        "personas_desaparecidas",
        "personas_fallecidas",
        "personas_en_riesgo",
        "afectaciones_ambientales",
    )
    for value in impact_values:
        page.locator(f"#preview-public-affect-{value}").check()
    expect(impacts_section.locator("li")).to_have_count(6)
    expect(impacts_section.locator("li svg")).to_have_count(6)
    for value in impact_values:
        page.locator(f"#preview-public-affect-{value}").uncheck()
    expect(impacts_section.locator("li")).to_have_count(0)
    expect(impacts_section).to_contain_text("Sin información confirmada")
    no_impacts = page.locator("#preview-public-affect-sin_afectaciones")
    impacts_unknown = page.locator("#preview-public-affect-afectaciones_sin_confirmar")
    no_impacts.check()
    expect(special_group.locator("input:checked")).to_have_count(1)
    expect(impact_group.locator("input:checked")).to_have_count(0)
    expect(impacts_section).to_contain_text("Sin afectaciones")
    expect(impacts_section.locator('[data-affect-state="sin_afectaciones"]')).to_be_visible()
    expect(impacts_section.locator("ul")).to_have_count(0)
    impacts_unknown.check()
    expect(no_impacts).not_to_be_checked()
    expect(impacts_unknown).to_be_checked()
    expect(impact_group.locator("input:checked")).to_have_count(0)
    expect(impacts_section).to_contain_text("Afectaciones sin confirmar")
    expect(
        impacts_section.locator('[data-affect-state="afectaciones_sin_confirmar"]')
    ).to_be_visible()
    expect(impacts_section.locator("ul")).to_have_count(0)
    page.locator("#preview-public-affect-personas_heridas").check()
    expect(special_group.locator("input:checked")).to_have_count(0)
    expect(impacts_section.locator("li")).to_have_count(1)
    page.locator("#preview-public-affect-personas_heridas").uncheck()
    expect(impacts_section).to_contain_text("Sin información confirmada")
    impacts_unknown.check()
    impacts_unknown.uncheck()
    expect(special_group.locator("input:checked")).to_have_count(0)
    expect(impacts_section).to_contain_text("Sin información confirmada")
    expect(page.locator("#preview-context")).to_have_value("publico")
    expect(page.locator("#preview-admin-scenario")).to_have_count(0)
    check_isolation(page, "controles públicos de Emergencias")
    record_check(
        "Configuración pública de Emergencias",
        "ninguna, una, varias, las seis y dos estados especiales se reflejan al instante; selección especial exclusiva, lista concreta incompatible y vacío sigue siendo incertidumbre",
    )

    category.select_option("via")
    via_group = page.locator("#preview-public-feature-via-condition")
    expect(via_group).to_be_visible()
    via_radios = via_group.locator('input[type="radio"]')
    expect(via_radios).to_have_count(4)
    assert via_radios.evaluate_all("elements => elements.every(element => !element.checked)"), (
        "la condición vial pública debe iniciar sin una clasificación automática"
    )
    via_cases = (
        ("habilitada", "Habilitada"),
        ("precaucion", "Precaución"),
        ("cerrada", "Cerrada"),
        ("sin_confirmar", "Estado sin confirmar"),
    )
    for value, label in via_cases:
        page.locator(f"#preview-public-via-condition-{value}").check()
        expect(via_group.locator('input[type="radio"]:checked')).to_have_count(1)
        expect(page.locator(".report-detail-via-condition")).to_contain_text(label)
        expect(page.locator(".report-detail-via-condition")).to_have_attribute(
            "data-transitabilidad", value
        )
        expect(page.locator(".report-detail-via-condition svg")).to_be_visible()
        expect(page.locator(".report-detail-state-badges")).to_contain_text("Verificado y activo")

    historical_control = page.locator("#preview-via-historical")
    expect(historical_control).to_be_visible()
    expect(historical_control).not_to_be_checked()
    page.locator("#preview-public-via-condition-habilitada").check()
    historical_control.check()
    history_badge = page.locator(".report-detail-via-history")
    expect(history_badge).to_contain_text("Afectada · antecedente histórico")
    expect(page.locator(".report-detail-via-condition")).to_contain_text("Habilitada")
    page.locator("#preview-public-via-condition-sin_confirmar").check()
    expect(page.locator(".report-detail-via-condition")).to_contain_text("Estado sin confirmar")
    expect(history_badge).to_be_visible()
    check_isolation(page, "controles públicos de Vías")
    record_check(
        "Configuración pública de Vías",
        "cuatro condiciones actualizan el detalle; Sin confirmar usa icono neutro sin atribuir transitabilidad; Afectada permanece histórica",
    )

    category.select_option("servicio")
    service_group = page.locator("#preview-public-feature-service-condition")
    expect(service_group).to_be_visible()
    service_radios = service_group.locator('input[type="radio"]')
    expect(service_radios).to_have_count(4)
    assert service_radios.evaluate_all("elements => elements.every(element => !element.checked)"), (
        "el estado de Servicio público debe iniciar sin selección"
    )
    for value, label in (
        ("Normal", "Normal"),
        ("Intermitente", "Intermitente"),
        ("Interrumpido", "Interrumpido"),
        ("sin_confirmar", "Estado sin confirmar"),
    ):
        page.locator(f"#preview-public-service-condition-{value.lower()}").check()
        condition = page.locator(".report-detail-service-condition")
        expect(condition).to_be_visible()
        expect(condition).to_contain_text(label)
        expect(condition).to_have_attribute("data-condicion", value)
        expect(condition.locator("svg")).to_be_visible()
        expect(page.locator(".report-detail-state-badges")).to_contain_text("Verificado y activo")
        check_isolation(page, f"estado público de Servicio/{value}")
    record_check(
        "Configuración pública de Servicios",
        "Normal, Intermitente, Interrumpido y Estado sin confirmar aparecen inmediatamente; el cuarto valor sigue siendo de preview",
    )

    category.select_option("aviso")
    expect(page.locator(".preview-public-feature-fieldset")).to_have_count(0)
    expect(page.locator("#preview-via-historical")).to_have_count(0)
    expect(page.locator(".report-detail-confirmed-impacts")).to_have_count(0)
    expect(page.locator(".report-detail-via-condition")).to_have_count(0)
    expect(page.locator(".report-detail-service-condition")).to_have_count(0)
    check_isolation(page, "Avisos sin controles adicionales")
    record_check("Avisos sin controles adicionales", "no se presentan selectores específicos de categoría")

    page.locator("#preview-context").select_option("superadmin")
    expect(page.locator(".preview-public-feature-fieldset")).to_have_count(0)
    expect(page.locator(".report-detail-admin-actions")).to_be_visible()
    check_isolation(page, "controles exclusivos de configuración pública del laboratorio")
    record_check(
        "Configuración Pública aislada en Superadmin",
        "los controles exclusivos del escenario Público no se montan en Superadmin; la tarjeta administrativa de Avisos permanece visible",
    )
    context.close()

    mobile_context = browser.new_context(
        viewport={"width": 320, "height": 900}, is_mobile=True, has_touch=True
    )
    mobile_page = mobile_context.new_page()
    track_page(mobile_page)
    open_preview(mobile_page)
    set_theme(mobile_page, True)
    mobile_category = mobile_page.locator("#preview-category")

    mobile_category.select_option("emergencia")
    mobile_affectations = mobile_page.locator("#preview-public-feature-affectations")
    expect(mobile_affectations).to_be_visible()
    touch_target = mobile_page.locator("#preview-public-affect-danos_materiales").locator("xpath=..")
    touch_box = touch_target.bounding_box()
    assert touch_box and touch_box["height"] >= 44, f"área táctil de Emergencias menor de 44 px: {touch_box}"
    touch_target.locator("input").check()
    expect(mobile_page.locator(".report-detail-confirmed-impacts li")).to_have_count(1)
    special_touch_target = mobile_page.locator(
        "#preview-public-affect-afectaciones_sin_confirmar"
    ).locator("xpath=..")
    special_box = special_touch_target.bounding_box()
    assert special_box and special_box["height"] >= 44, (
        f"área táctil de estado especial menor de 44 px: {special_box}"
    )
    special_touch_target.locator("input").check()
    expect(mobile_page.locator(".report-detail-confirmed-impacts")).to_contain_text(
        "Afectaciones sin confirmar"
    )
    expect(
        mobile_page.locator("#preview-public-affect-danos_materiales")
    ).not_to_be_checked()
    verify_overflow(mobile_page, 320, "controles públicos de Emergencias móvil")

    mobile_category.select_option("via")
    via_radio = mobile_page.locator("#preview-public-via-condition-habilitada")
    expect(via_radio).to_be_visible()
    via_touch_target = via_radio.locator("xpath=..")
    via_box = via_touch_target.bounding_box()
    assert via_box and via_box["height"] >= 44, f"área táctil de Vías menor de 44 px: {via_box}"
    via_radio.check()
    expect(mobile_page.locator(".report-detail-via-condition")).to_contain_text("Habilitada")
    mobile_page.locator("#preview-public-via-condition-sin_confirmar").check()
    expect(mobile_page.locator(".report-detail-via-condition")).to_contain_text(
        "Estado sin confirmar"
    )
    verify_overflow(mobile_page, 320, "controles públicos de Vías móvil")

    mobile_category.select_option("servicio")
    service_radio = mobile_page.locator("#preview-public-service-condition-normal")
    expect(service_radio).to_be_visible()
    service_touch_target = service_radio.locator("xpath=..")
    service_box = service_touch_target.bounding_box()
    assert service_box and service_box["height"] >= 44, f"área táctil de Servicios menor de 44 px: {service_box}"
    service_radio.check()
    expect(mobile_page.locator(".report-detail-service-condition")).to_contain_text("Normal")
    mobile_page.locator("#preview-public-service-condition-sin_confirmar").check()
    expect(mobile_page.locator(".report-detail-service-condition")).to_contain_text(
        "Estado sin confirmar"
    )
    verify_overflow(mobile_page, 320, "controles públicos de Servicios móvil")

    mobile_category.select_option("aviso")
    expect(mobile_page.locator(".preview-public-feature-fieldset")).to_have_count(0)
    verify_overflow(mobile_page, 320, "Avisos sin controles específicos en móvil")
    check_isolation(mobile_page, "controles públicos móvil/320 px")
    record_check(
        "Controles públicos responsive",
        "estados explícitos de Emergencias, Vías y Servicios caben en 320 px con objetivos táctiles de al menos 44 px; Avisos sin controles",
    )
    mobile_context.close()


def run_real_admin_verification_guards(browser: Browser) -> None:
    categories = (
        ("emergencia", "Emergencias"),
        ("via", "Vías"),
        ("servicio", "Servicios"),
    )
    devices = (
        ("escritorio", {"width": 1366, "height": 1000}, False),
        ("movil-320", {"width": 320, "height": 900}, True),
    )

    for category, label in categories:
        for device, viewport, mobile in devices:
            for dark in (False, True):
                context = browser.new_context(
                    viewport=viewport, is_mobile=mobile, has_touch=mobile
                )
                page = context.new_page()
                track_page(page)
                open_preview(page, BASE_URL + "?adminBridge=off")
                page.locator("#preview-context").select_option("superadmin")
                page.locator("#preview-category").select_option(category)
                page.evaluate(
                    "() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))"
                )
                set_theme(page, dark)

                card = page.locator(".report-detail-admin-actions")
                expect(card).to_be_visible()
                expect(card.get_by_label("Nivel")).to_have_count(0)
                expect(card.get_by_text("Estado de la emergencia · control temporal")).to_have_count(0)
                verify_button = card.get_by_role("button", name="Verificar reporte")
                expect(verify_button).to_be_disabled()
                expect(verify_button).to_have_attribute(
                    "aria-describedby", "report-detail-verification-blocked-help"
                )

                if category == "emergencia":
                    concrete = card.locator(
                        ".report-detail-admin-affects-option input[type=checkbox]"
                    )
                    special = card.locator(
                        ".report-detail-admin-affects-special-option input[type=checkbox]"
                    )
                    concrete_checked = card.locator(
                        ".report-detail-admin-affects-option input[type=checkbox]:checked"
                    )
                    special_checked = card.locator(
                        ".report-detail-admin-affects-special-option input[type=checkbox]:checked"
                    )
                    expect(concrete).to_have_count(6)
                    expect(special).to_have_count(2)
                    assert concrete.evaluate_all(
                        "elements => elements.every(element => !element.checked)"
                    ), "las afectaciones reales simuladas deben iniciar vacías"
                    assert special.evaluate_all(
                        "elements => elements.every(element => !element.checked)"
                    ), "los estados especiales deben iniciar vacíos"
                    card.locator("#preview-affect-danos_materiales").check()
                    card.locator("#preview-affect-personas_heridas").check()
                    card.locator("#preview-affect-sin_afectaciones").check()
                    expect(concrete_checked).to_have_count(0)
                    expect(special_checked).to_have_count(1)
                    card.locator("#preview-affect-personas_fallecidas").check()
                    expect(special_checked).to_have_count(0)
                    expect(concrete_checked).to_have_count(1)
                elif category == "via":
                    radios = card.locator('input[name="preview-via-condition"]')
                    expect(radios).to_have_count(4)
                    assert radios.evaluate_all(
                        "elements => elements.every(element => element.required && !element.checked)"
                    ), "la transitabilidad debe iniciar sin valor seleccionado"
                    card.locator("#preview-via-condition-cerrada").check()
                else:
                    radios = card.locator('input[name="preview-service-condition"]')
                    expect(radios).to_have_count(4)
                    assert radios.evaluate_all(
                        "elements => elements.every(element => element.required && !element.checked)"
                    ), "el estado del Servicio debe iniciar sin valor seleccionado"
                    card.locator("#preview-service-condition-intermitente").check()
                    expect(card.get_by_text(
                        "La clasificación original del Servicio no está disponible en este detalle; no se muestra ni se infiere."
                    )).to_be_visible()
                    expect(card.get_by_label("Tipo de servicio")).to_have_count(0)

                expect(verify_button).to_be_disabled()
                if mobile:
                    verify_overflow(page, viewport["width"], f"revisión real de {label}/{device}/{dark}")

                if (device == "escritorio" and not dark) or (
                    category == "emergencia" and device == "movil-320" and dark
                ):
                    screenshot = OUTPUT_DIR / (
                        f"superadmin-real-{category}-{device}-{'noche' if dark else 'dia'}.png"
                    )
                    card.screenshot(path=str(screenshot), animations="disabled")
                else:
                    screenshot = None

                confirmations: list[str] = []
                page.once(
                    "dialog",
                    lambda dialog: (confirmations.append(dialog.message), dialog.dismiss()),
                )
                verify_button.evaluate(
                    "button => { button.disabled = false; button.click(); }"
                )
                assert confirmations == [], (
                    f"{label}: activación programática no debe abrir confirmación ni llegar a la mutación; "
                    f"confirmaciones={confirmations}"
                )
                check_isolation(page, f"verificación bloqueada/{category}/{device}/{dark}")
                record_check(
                    f"Bloqueo de verificación {label} · {device} · {'noche' if dark else 'día'}",
                    "controles explícitos sin valores iniciales; verificación deshabilitada aun tras seleccionar; clic programático sin confirmación ni llamadas al stub"
                    + (f"; captura {screenshot}" if screenshot else ""),
                )
                context.close()

    notice_context = browser.new_context(viewport={"width": 1366, "height": 1000})
    notice_page = notice_context.new_page()
    track_page(notice_page)
    open_preview(notice_page, BASE_URL + "?adminBridge=off")
    notice_page.locator("#preview-context").select_option("superadmin")
    notice_page.locator("#preview-category").select_option("aviso")
    notice_card = notice_page.locator(".report-detail-admin-actions")
    expect(notice_card.locator("fieldset")).to_have_count(0)
    notice_verify = notice_card.get_by_role("button", name="Verificar reporte")
    expect(notice_verify).to_be_enabled()
    notice_dialogs: list[str] = []
    notice_page.once(
        "dialog",
        lambda dialog: (notice_dialogs.append(dialog.message), dialog.accept()),
    )
    notice_verify.click()
    assert notice_dialogs and "verificar y publicar" in notice_dialogs[0], notice_dialogs
    check_fail_closed_stub_calls(notice_page, "verificación de Avisos", 1)

    notice_card.get_by_role("button", name="Rechazar reporte").click()
    rejection = notice_page.get_by_role("group", name="Formulario de rechazo")
    reason = notice_page.get_by_label("Motivo del rechazo")
    confirm_rejection = notice_page.get_by_role("button", name="Confirmar rechazo")
    expect(rejection).to_be_visible()
    expect(confirm_rejection).to_be_disabled()
    reason.fill("   ")
    expect(confirm_rejection).to_be_disabled()
    reason.fill(" Motivo sintético validado ")
    expect(confirm_rejection).to_be_enabled()
    rejection_dialogs: list[str] = []
    notice_page.once(
        "dialog",
        lambda dialog: (rejection_dialogs.append(dialog.message), dialog.accept()),
    )
    confirm_rejection.click()
    assert rejection_dialogs and "rechazar este reporte" in rejection_dialogs[0], rejection_dialogs
    expect(rejection).to_be_visible()
    check_fail_closed_stub_calls(notice_page, "rechazo validado", 2)
    notice_page.get_by_role("button", name="Cancelar").click()
    expect(rejection).to_have_count(0)
    expect(notice_card.get_by_role("button", name="Rechazar reporte")).to_be_focused()
    expect(notice_page.get_by_label("Motivo del rechazo")).to_have_count(0)
    check_fail_closed_stub_calls(notice_page, "rechazo cancelado", 2)
    record_check(
        "Avisos y rechazo en modo real simulado",
        "Avisos y rechazo recorren sus adaptadores solo hasta el stub local fail-closed; el rechazo exige texto distinto de espacios y Cancelar limpia/restaura foco; cero conexiones externas",
    )
    notice_context.close()


def run_admin_action_scenarios(browser: Browser) -> None:
    admin_context = browser.new_context(viewport={"width": 1366, "height": 1000})
    admin_page = admin_context.new_page()
    track_page(admin_page)
    open_preview(admin_page)
    admin_page.locator("#preview-context").select_option("superadmin")
    expect(admin_page.locator("#preview-admin-scenario")).to_have_value("reporte-pendiente")
    expect(admin_page.get_by_role("button", name="Verificar reporte")).to_be_visible()
    expect(admin_page.get_by_role("button", name="Rechazar reporte")).to_be_visible()
    expect(admin_page.locator(".report-detail-admin-rejection-form")).to_have_count(0)
    initial_buttons = admin_page.locator(".report-detail-admin-button-row > button").evaluate_all(
        "elements => elements.map(element => { const style = getComputedStyle(element); return [element.getBoundingClientRect().height, style.fontSize, style.borderRadius, style.padding, style.borderWidth]; })"
    )
    assert len(initial_buttons) == 2 and initial_buttons[0] == initial_buttons[1], initial_buttons
    expect(admin_page.locator(".report-detail-admin-demo-note")).to_contain_text("no realizan escrituras")
    verify_button = admin_page.get_by_role("button", name="Verificar reporte")
    expect(verify_button).to_be_disabled()
    admin_page.locator("#preview-via-condition-habilitada").check()
    expect(verify_button).to_be_enabled()
    pending_confirmation: list[str] = []
    admin_page.once("dialog", lambda dialog: (pending_confirmation.append(dialog.message), dialog.dismiss()))
    verify_button.click()
    assert pending_confirmation and pending_confirmation[0].startswith("DEMO:"), pending_confirmation
    check_isolation(admin_page, "verificación pendiente con confirmación descartada")
    record_check(
        "Verificación de reporte pendiente",
        "tras seleccionar una condición vial, el botón abre la confirmación DEMO; sin llamadas a Supabase",
    )

    for device, viewport, mobile in (
        ("escritorio", {"width": 1366, "height": 1000}, False),
        ("movil-320", {"width": 320, "height": 900}, True),
    ):
        for dark in (False, True):
            context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
            page = context.new_page()
            track_page(page)
            open_preview(page)
            page.locator("#preview-context").select_option("superadmin")
            set_theme(page, dark)
            card = page.locator(".report-detail-admin-actions")
            expect(card.get_by_role("button")).to_have_count(2)
            reject_button = card.get_by_role("button", name="Rechazar reporte")
            reject_button.click()
            rejection_form = page.locator(".report-detail-admin-rejection-form")
            expect(rejection_form).to_be_visible()
            expect(card.get_by_role("button", name="Verificar reporte")).to_have_count(0)
            reason = page.get_by_label("Motivo del rechazo")
            expect(reason).to_be_visible()
            assert reason.evaluate("element => element.required") is True
            confirm_button = page.get_by_role("button", name="Confirmar rechazo")
            expect(confirm_button).to_be_disabled()
            reason.fill("   ")
            expect(confirm_button).to_be_disabled()
            if mobile:
                verify_overflow(page, viewport["width"], f"formulario de rechazo/{device}/{dark}")
            form_screenshot = OUTPUT_DIR / f"superadmin-rechazo-abierto-{device}-{'noche' if dark else 'dia'}.png"
            card.screenshot(path=str(form_screenshot), animations="disabled")

            page.get_by_role("button", name="Cancelar").click()
            expect(rejection_form).to_have_count(0)
            expect(card.get_by_role("button", name="Rechazar reporte")).to_be_visible()
            expect(card.get_by_role("button", name="Rechazar reporte")).to_be_focused()
            check_isolation(page, f"rechazo cancelado/{device}/{dark}")

            card.get_by_role("button", name="Rechazar reporte").click()
            reason = page.get_by_label("Motivo del rechazo")
            expect(reason).to_have_value("")
            confirm_button = page.get_by_role("button", name="Confirmar rechazo")
            expect(confirm_button).to_be_disabled()
            reason.fill("  Motivo sintético de prueba  ")
            expect(confirm_button).to_be_enabled()
            rejection_confirmation: list[str] = []
            page.once("dialog", lambda dialog: (rejection_confirmation.append(dialog.message), dialog.accept()))
            confirm_button.click()
            assert rejection_confirmation and rejection_confirmation[0].startswith("DEMO:"), rejection_confirmation
            expect(rejection_form).to_be_visible()
            expect(reason).to_have_value("  Motivo sintético de prueba  ")
            expect(confirm_button).to_be_enabled()
            expect(page.locator("#preview-admin-scenario")).to_have_value("reporte-pendiente")
            check_isolation(page, f"confirmación de rechazo interceptada por stub aislado/{device}/{dark}")
            record_check(
                f"Formulario de rechazo {device} {'noche' if dark else 'día'}",
                f"motivo obligatorio; solo espacios no habilitan confirmar; Cancelar cierra, limpia y restaura foco; sin escrituras; captura {form_screenshot}",
            )
            context.close()

    for device, viewport, mobile in (
        ("escritorio", {"width": 1366, "height": 1000}, False),
        ("movil-390", {"width": 390, "height": 844}, True),
    ):
        context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
        page = context.new_page()
        track_page(page)
        open_preview(page)
        page.locator("#preview-context").select_option("superadmin")
        page.locator("#preview-admin-scenario").select_option("publicacion-activa")
        attention_button = page.get_by_role("button", name="Marcar en atención")
        expect(attention_button).to_be_visible()
        background = attention_button.evaluate("element => getComputedStyle(element).backgroundColor")
        assert background != "rgb(47, 93, 69)", f"el botón DEMO debería distinguirse del verde primario: {background}"
        card_screenshot = OUTPUT_DIR / f"superadmin-publicacion-activa-{device}.png"
        page.locator(".report-detail-admin-actions").screenshot(path=str(card_screenshot), animations="disabled")

        cancelled: list[str] = []
        page.once("dialog", lambda dialog: (cancelled.append(dialog.message), dialog.dismiss()))
        attention_button.click()
        assert cancelled and cancelled[0].startswith("DEMO:"), cancelled
        expect(page.locator("#preview-admin-scenario")).to_have_value("publicacion-activa")
        expect(page.get_by_role("button", name="Marcar en atención")).to_be_visible()

        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="Marcar en atención").click()
        expect(page.locator("#preview-admin-scenario")).to_have_value("publicacion-en-atencion")
        expect(page.locator(".report-detail-admin-status-copy")).to_contain_text("En atención")
        expect(page.get_by_role("button", name="Marcar en atención")).to_have_count(0)
        steps = page.locator(".reporte-seguimiento-steps > li")
        expect(steps).to_have_count(4)
        expect(steps.nth(1).locator(".reporte-seguimiento-date")).to_have_count(0)
        verified = steps.nth(2).locator("time")
        assert verified.get_attribute("datetime") == "2026-11-26T09:10:00-05:00"
        attention = page.get_by_label("Estado actual: En atención")
        expect(attention.locator("time")).to_have_attribute("datetime", "2026-11-27T11:30:00-05:00")
        expect(attention.locator("time")).to_contain_text("27 nov. 2026")
        expect(attention.locator("time")).to_contain_text("11:30")
        if mobile:
            verify_overflow(page, viewport["width"], "acciones Superadmin móvil")
        card_screenshot = OUTPUT_DIR / f"superadmin-publicacion-en-atencion-{device}.png"
        page.locator(".report-detail-admin-actions").screenshot(path=str(card_screenshot), animations="disabled")
        detail_screenshot = OUTPUT_DIR / f"superadmin-publicacion-en-atencion-detalle-{device}.png"
        page.locator(".report-detail-page").screenshot(path=str(detail_screenshot), animations="disabled")
        check_isolation(page, f"simulación En atención/{device}")
        record_check(
            f"Simulación En atención {device}",
            f"confirmación DEMO, estado y selector actualizados, botón oculto, verificación conservada, atención 27/11/2026 11:30, revisión sin fecha; detalle {detail_screenshot}",
        )
        context.close()

    for scenario in (
        "publicacion-solucionada",
        "publicacion-cerrada-sin-solucion",
        "publicacion-retirada",
        "reporte-rechazado",
    ):
        admin_page.locator("#preview-admin-scenario").select_option(scenario)
        expect(admin_page.locator(".report-detail-admin-actions")).to_have_count(0)
        expect(admin_page.get_by_role("button", name="Marcar en atención")).to_have_count(0)
        check_isolation(admin_page, scenario)
    expect(admin_page.locator(".report-detail-page")).to_contain_text("Motivo del rechazo")
    record_check(
        "Sin acción En atención en estados no elegibles",
        "no aparece en publicación solucionada, cerrada sin solución, retirada sintética ni reporte rechazado",
    )
    admin_context.close()

    disabled_context = browser.new_context(viewport={"width": 1100, "height": 900})
    disabled_page = disabled_context.new_page()
    track_page(disabled_page)
    open_preview(disabled_page, BASE_URL + "?adminBridge=off")
    disabled_page.locator("#preview-context").select_option("superadmin")
    disabled_page.locator("#preview-admin-scenario").select_option("publicacion-activa")
    expect(disabled_page.get_by_role("button", name="Marcar solucionado")).to_be_visible()
    expect(disabled_page.get_by_role("button", name="Cerrar sin solución")).to_be_visible()
    expect(disabled_page.get_by_role("button", name="Retirar publicación")).to_be_visible()
    expect(disabled_page.get_by_role("button", name="Marcar en atención")).to_have_count(0)

    solve_dialog: list[str] = []
    disabled_page.once("dialog", lambda dialog: (solve_dialog.append(dialog.message), dialog.dismiss()))
    disabled_page.get_by_role("button", name="Marcar solucionado").click()
    assert solve_dialog and "marcar esta publicación como solucionada" in solve_dialog[0]
    check_isolation(disabled_page, "cierre solucionado cancelado")

    disabled_page.get_by_role("button", name="Cerrar sin solución").click()
    disabled_page.locator("#publication-close-reason").fill("Motivo sintético no confirmado")
    close_dialog: list[str] = []
    disabled_page.once("dialog", lambda dialog: (close_dialog.append(dialog.message), dialog.dismiss()))
    disabled_page.get_by_role("button", name="Confirmar operación").click()
    assert close_dialog and "cerrar sin solución" in close_dialog[0]
    expect(disabled_page.locator("#publication-close-reason")).to_be_visible()
    disabled_page.get_by_role("button", name="Cancelar").click()

    disabled_page.get_by_role("button", name="Retirar publicación").click()
    disabled_page.locator("#publication-close-reason").fill("Retiro sintético no confirmado")
    retire_dialog: list[str] = []
    disabled_page.once("dialog", lambda dialog: (retire_dialog.append(dialog.message), dialog.dismiss()))
    disabled_page.get_by_role("button", name="Confirmar operación").click()
    assert retire_dialog and "retirar" in retire_dialog[0]
    assert disabled_page.evaluate("() => window.__AV_PREVIEW_ISOLATION__?.supabaseCalls") == 0
    check_isolation(disabled_page, "acciones existentes inspeccionadas sin confirmar")
    record_check(
        "Acciones administrativas existentes preservadas",
        "solucionar directamente sigue disponible; cierres/retiros solo se inspeccionan y se cancelan; cero RPC/Supabase",
    )
    disabled_context.close()


def run_external_block_probe(browser: Browser) -> None:
    context = browser.new_context(viewport={"width": 1000, "height": 800})
    page = context.new_page()
    track_page(page)
    open_preview(page)
    result = page.evaluate("""async () => {
      try {
        await fetch('https://example.invalid/alertavereda-isolation-probe');
        return { blocked: false };
      } catch (error) {
        return { blocked: true, message: String(error) };
      }
    }""")
    assert result["blocked"], f"fetch HTTPS externo inesperadamente permitido: {result}"
    state = page.evaluate("() => window.__AV_PREVIEW_ISOLATION__")
    assert any("example.invalid" in item for item in state["externalAttempts"]), state
    assert state["supabaseCalls"] == 0 and state["cspViolations"] == [], state
    assert EXTERNAL_REQUESTS == [], f"el navegador transmitió una solicitud externa: {EXTERNAL_REQUESTS}"
    record_check("Bloqueo de host externo", "fetch HTTPS a example.invalid interceptado antes de transmitir; data/blob locales permitidos")
    context.close()


def run_pdf_download(browser: Browser, context_name: str) -> None:
    viewport = {"width": 1100, "height": 900}
    if context_name == "local":
        context = browser.new_context(viewport=viewport, accept_downloads=True)
    else:
        context = browser.new_context(viewport=viewport, accept_downloads=True)
    page = context.new_page()
    track_page(page)
    open_preview(page)
    if context_name == "local":
        page.locator("#preview-context").select_option("local")
        expect(page.locator(".mis-reportes-local-photos")).to_contain_text("Otras fotografías procesadas (1)")
    else:
        actions = page.locator(".reporte-pdf-actions--compact")
        expect(actions).to_be_visible()
        expect(actions.locator(".reporte-pdf-actions-copy")).to_have_count(0)
        expect(actions.locator(".reporte-pdf-actions-buttons button")).to_have_count(2)
        share = actions.get_by_role("button", name="Compartir enlace")
        expect(share).to_be_visible()
        expect(page.locator(".report-detail-page").get_by_text(re.compile("Severidad", re.I))).to_have_count(0)
        before_share = page.url
        share.click()
        assert page.url == before_share, "el botón de compartir provisional no debe navegar ni publicar"
        record_check("Acciones públicas compactas", "solo compartir provisional y descarga; sin texto/sección de Severidad ni navegación")
    button = page.get_by_role("button", name=re.compile("Descargar reporte en PDF"))
    expect(button).to_be_visible()
    with page.expect_download(timeout=45_000) as download_info:
        button.click()
    download = download_info.value
    target = OUTPUT_DIR / f"pdf-{context_name}-synthetic.pdf"
    download.save_as(str(target))
    header = target.read_bytes()[:8]
    assert header.startswith(b"%PDF"), f"archivo no PDF: {header!r}"
    assert target.stat().st_size > 1000, f"PDF inesperadamente pequeño ({target.stat().st_size} bytes)"
    record_check(f"Descarga PDF {context_name}", f"{target} · {target.stat().st_size} bytes · cabecera {header!r}")
    context.close()


def main() -> int:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path="/usr/bin/chromium", args=["--no-sandbox"])
            if os.environ.get("AV_PREVIEW_FOCUSED_ONLY") == "1":
                run_transitability_and_impacts_preview(browser)
                run_service_scenarios(browser)
                run_public_category_feature_controls(browser)
                run_real_admin_verification_guards(browser)
                run_admin_action_scenarios(browser)
                run_warning_and_contexts(browser)
                run_external_block_probe(browser)
            else:
                run_matrix(browser)
                run_timezone_and_states(browser)
                run_complete_followup_scenario(browser)
                run_classification_and_complement(browser)
                run_carousel_and_focus(browser)
                run_media_errors_and_lazy_video(browser)
                run_mobile_video_expansion_control(browser)
                run_transitability_and_impacts_preview(browser)
                run_service_scenarios(browser)
                run_public_category_feature_controls(browser)
                run_real_admin_verification_guards(browser)
                run_admin_action_scenarios(browser)
                run_warning_and_contexts(browser)
                run_external_block_probe(browser)
                run_pdf_download(browser, "publico")
                run_pdf_download(browser, "local")
            browser.close()

        assert EXTERNAL_REQUESTS == [], f"solicitudes HTTP externas observadas: {EXTERNAL_REQUESTS}"
        assert PAGE_ERRORS == [], f"errores JavaScript en páginas: {PAGE_ERRORS}"
        record_check("Aislamiento de red y errores JS", "sin peticiones HTTP externas ni errores de página")
        RESULTS["external_requests"] = EXTERNAL_REQUESTS
        RESULTS["page_errors"] = PAGE_ERRORS
        RESULTS["result"] = "passed"
        result_path = OUTPUT_DIR / "validation-results.json"
        result_path.write_text(json.dumps(RESULTS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"\nRESULTADO: PASS · {len(RESULTS['checks'])} grupos de comprobaciones")
        print(f"JSON: {result_path}")
        return 0
    except Exception as error:
        RESULTS["result"] = "failed"
        RESULTS["error"] = f"{type(error).__name__}: {error}"
        RESULTS["external_requests"] = EXTERNAL_REQUESTS
        RESULTS["page_errors"] = PAGE_ERRORS
        result_path = OUTPUT_DIR / "validation-results.json"
        result_path.write_text(json.dumps(RESULTS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"\nRESULTADO: FAIL · {type(error).__name__}: {error}")
        print(f"JSON parcial: {result_path}")
        raise


if __name__ == "__main__":
    raise SystemExit(main())
