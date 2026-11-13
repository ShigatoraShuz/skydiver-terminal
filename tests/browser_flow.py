import csv
import json
import os
import re
from copy import deepcopy
from pathlib import Path

from playwright.sync_api import Error, Page, Route, expect, sync_playwright

BASE_URL = os.environ.get("TERMINAL_BASE_URL", "http://127.0.0.1:5173")
OUTPUT = Path(__file__).resolve().parents[1] / "test-results"
OUTPUT.mkdir(exist_ok=True)
BASE_SCENARIO = json.loads(
    (OUTPUT.parent / "frontend/src/data/scenarios.v1.json").read_text(encoding="utf-8")
)["base"]


def setup(page: Page) -> None:
    page.get_by_role("link", name="Setup", exact=True).click()
    expect(page.get_by_role("heading", name="Scenario setup")).to_be_visible()


def choose(page: Page, title: str) -> None:
    page.get_by_role("complementary").filter(has_text="Select an example").get_by_role("button", name=title).click()


def submit(page: Page) -> dict:
    with page.expect_response(lambda response: response.url.endswith("/api/simulations")) as result:
        page.get_by_role("button", name="Run this scenario").click()
    response = result.value
    assert response.ok, response.text()
    expect(page.get_by_role("heading", name="Descent simulator")).to_be_visible()
    expect(page.locator("canvas[data-ready=true]")).to_be_visible()
    return response.json()


def landed(page: Page, hard: bool) -> None:
    page.get_by_label("Playback speed").select_option("30")
    name = "Hard ground contact" if hard else "Ground contact"
    expect(page.get_by_test_id("phase")).to_have_text(name, timeout=12000)
    expect(page.get_by_role("button", name="Replay descent")).to_be_visible()
    assert page.get_by_label("Playback position").evaluate("(el) => Math.abs(+el.value - +el.max) < 1e-8")


def lab_value(page: Page, index: int):
    return page.get_by_label(re.compile(rf"^Value {index} \("))


def open_lab(page: Page) -> None:
    page.get_by_role("button", name="Experiment Lab", exact=True).click()
    expect(page.get_by_role("heading", name="Experiment Lab")).to_be_visible()


def sweep(page: Page, completed: int) -> tuple[list[dict], list[dict]]:
    traffic = []
    payloads = []
    responses = []

    def requested(request):
        if request.url.endswith("/api/simulations"):
            traffic.append("request")
            payloads.append(request.post_data_json)

    def responded(response):
        if response.url.endswith("/api/simulations"):
            traffic.append("response")
            responses.append(response)

    page.on("request", requested)
    page.on("response", responded)
    try:
        page.get_by_role("button", name="Run experiment").click()
        expect(page.locator(".experiment-progress")).to_have_text(f"{completed} of 3 values completed.")
        assert traffic == ["request", "response"] * 3
        return payloads, [response.json() for response in responses]
    finally:
        page.remove_listener("request", requested)
        page.remove_listener("response", responded)


def check_overlay(page: Page, results: list[dict]) -> None:
    page.get_by_label("Chart metric").select_option("accelerationMps2")
    curves = page.locator(".experiment-plot .recharts-line-curve")
    expect(curves).to_have_count(3)
    paths = [
        [(float(x), float(y)) for x, y in re.findall(r"[ML](-?[\d.]+),(-?[\d.]+)", curve.get_attribute("d") or "")]
        for curve in curves.all()
    ]
    assert all(len(path) > 3 for path in paths)
    assert len({curve.get_attribute("stroke") for curve in curves.all()}) == 3
    assert len({curve.get_attribute("stroke-dasharray") for curve in curves.all()}) == 3
    start_x = paths[0][0][0]
    end_x = max(path[-1][0] for path in paths)
    longest = max(result["summary"]["durationS"] for result in results)
    for path, result in zip(paths, results):
        assert abs((path[-1][0] - start_x) / (end_x - start_x) - result["summary"]["durationS"] / longest) < 0.001
        jump_times = [
            (x1 - start_x) * longest / (end_x - start_x)
            for (x1, y1), (x2, y2) in zip(path, path[1:])
            if x1 == x2 and abs(y1 - y2) > 1
        ]
        for event in result["events"]:
            before = event["accelerationBeforeMps2"]
            after = event["accelerationAfterMps2"]
            if after is not None and abs(before - after) >= 2:
                assert any(abs(time - event["timeS"]) < 0.005 for time in jump_times), event
    expect(page.get_by_role("region", name="Acceleration vs. time")).to_be_visible()


def experiment_lab(page: Page) -> None:
    open_lab(page)
    expect(page.get_by_label("Base scenario")).to_have_value("preset-reference")
    expect(page.get_by_label("Input to vary")).to_have_value("dragAreaM2")
    for i, value in enumerate(("2.5", "5.0", "10.0"), 1):
        expect(lab_value(page, i)).to_have_value(value)

    rejected_requests = []

    def count_rejected(request):
        if request.url.endswith("/api/simulations"):
            rejected_requests.append(request)

    page.on("request", count_rejected)
    try:
        lab_value(page, 2).fill("")
        page.get_by_role("button", name="Run experiment").click()
        expect(page.get_by_role("alert")).to_contain_text("Enter a finite number for value 2")
        lab_value(page, 2).press_sequentially("1e309")
        page.get_by_role("button", name="Run experiment").click()
        expect(page.get_by_role("alert")).to_contain_text("Enter a finite number for value 2")
        lab_value(page, 2).fill("2.5")
        page.get_by_role("button", name="Run experiment").click()
        expect(page.get_by_role("alert")).to_contain_text("distinct test values")
        assert not rejected_requests
    finally:
        page.remove_listener("request", count_rejected)
    lab_value(page, 2).fill("5.0")
    payloads, results = sweep(page, 3)
    for value, speed, opening, payload, result in zip(
        (2.5, 5, 10), (21.92, 15.50, 10.96), (-39.24, -88.29, -186.39), payloads, results,
    ):
        expected = deepcopy(BASE_SCENARIO)
        expected["canopy"]["dragAreaM2"] = value
        assert payload == expected
        assert abs(result["summary"]["contactSpeedMps"] - speed) < 0.006
        assert abs(result["summary"]["openingAccelerationMps2"] - opening) < 0.006
    expect(page.get_by_label("Chart metric")).to_have_value("velocityMps")
    check_overlay(page, results)
    page.get_by_label("Chart metric").select_option("altitudeM")
    expect(page.get_by_role("region", name="Altitude vs. time")).to_be_visible()
    page.get_by_label("Chart metric").select_option("velocityMps")
    page.screenshot(path=OUTPUT / "experiment-lab.png", full_page=True)

    with page.expect_download() as pending:
        page.get_by_role("button", name="Download CSV").click()
    download = pending.value
    assert download.suggested_filename == "terminal-experiment.csv"
    with download.path().open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    assert len(rows) == 3
    for row, value, result in zip(rows, (2.5, 5, 10), results):
        assert row["base_scenario"] == "Classroom reference"
        assert row["input"] == "Canopy drag area" and row["unit"] == "m²"
        assert float(row["tested_value"]) == value and row["status"] == "Completed"
        for column, key in (
            ("deployment_time_s", "deploymentTimeS"), ("descent_time_s", "durationS"),
            ("vertical_contact_speed_mps", "contactSpeedMps"), ("opening_acceleration_mps2", "openingAccelerationMps2"),
            ("forward_glide_m", "forwardGlideM"), ("sideways_drift_m", "sideDriftM"),
        ):
            assert float(row[column]) == result["summary"][key]
    print("Experiment baseline, sequential requests, overlay endpoints, event jumps, and unrounded CSV passed")

    lab_value(page, 2).fill("0.1")
    _, partial = sweep(page, 2)
    assert "canopy.dragAreaM2" == partial[1]["error"]["field"]
    table = page.get_by_role("region", name="Experiment results table")
    expect(table.get_by_text("Canopy drag area must exceed body drag area.")).to_be_visible()
    expect(page.locator(".experiment-plot .recharts-line-curve")).to_have_count(2)
    expect(page.get_by_role("button", name="Download CSV")).to_be_enabled()

    base = page.get_by_label("Base scenario")
    base.select_option("preset-no-deployment")
    expect(page.get_by_label("Input to vary")).to_have_value("massKg")
    expect(page.locator("option[value='dragAreaM2']")).to_have_count(0)
    base.select_option("preset-wind-gust")
    expect(page.locator("option[value='crosswindMps']")).to_have_count(1)
    page.get_by_label("Input to vary").select_option("verticalWindMps")
    expect(lab_value(page, 1)).to_have_value("3")
    lab_value(page, 2).fill("5")
    lab_value(page, 3).fill("7")
    _, gust_results = sweep(page, 3)
    assert all({"GUST_START", "GUST_END"} <= {event["kind"] for event in result["events"]} for result in gust_results)
    check_overlay(page, gust_results)
    print("Wind sweep preserved acceleration jumps at gust onset and end")
    edited = base.locator("option").filter(has_text="Classroom reference · edited")
    base.select_option(edited.get_attribute("value"))
    page.get_by_label("Input to vary").select_option("initialAltitudeM")
    expect(lab_value(page, 1)).to_have_value("3000")
    expect(lab_value(page, 2)).to_have_value("")
    lab_value(page, 2).fill("2500")
    lab_value(page, 3).fill("3500")
    payloads, _ = sweep(page, 3)
    for payload, altitude in zip(payloads, (3000, 2500, 3500)):
        expected = deepcopy(BASE_SCENARIO)
        expected["skydiver"]["massKg"] = 95
        expected["initialAltitudeM"] = altitude
        assert payload == expected
    lab_value(page, 3).fill("3600")
    setup(page)
    page.get_by_role("link", name="Compare", exact=True).click()
    expect(page.locator(".plot-area .recharts-line-curve")).to_have_count(6)
    expect(page.get_by_label("Run A").locator("option")).to_have_count(7)
    open_lab(page)
    expect(lab_value(page, 3)).to_have_value("3600")
    expect(table.get_by_role("rowheader", name="3500", exact=True)).to_be_visible()
    print("Partial failure, eligible inputs, edited base, and session state passed")

    base.select_option("preset-reference")
    page.get_by_label("Input to vary").select_option("dragAreaM2")
    routed = []
    held = []

    def hold_second(route: Route):
        routed.append(route.request.post_data_json)
        if len(routed) == 1:
            route.continue_()
        else:
            held.append(route)

    pattern = "**/api/simulations"
    page.route(pattern, hold_second)
    try:
        page.get_by_role("button", name="Run experiment").click()
        expect(table.get_by_text("Completed", exact=True)).to_have_count(1)
        expect(table.get_by_text("Running", exact=True)).to_have_count(1)
        expect(base).to_be_disabled()
        expect(page.get_by_role("button", name="Download CSV")).to_be_disabled()
        page.get_by_role("button", name="Cancel", exact=True).click()
        expect(table.get_by_text("Cancelled", exact=True)).to_have_count(2)
        expect(table.get_by_text("Completed", exact=True)).to_have_count(1)
        expect(page.get_by_role("button", name="Download CSV")).to_be_enabled()
        expect(base).to_be_enabled()
        assert len(routed) == 2
    finally:
        for route in held:
            try:
                route.abort()
            except Error:
                pass
        page.unroute(pattern, hold_second)
    print("Cancellation preserved the first result and stopped the third request")


def desktop(page: Page) -> None:
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    canvas = page.locator("canvas[data-ready=true]")
    expect(canvas).to_be_visible()
    expect(page.get_by_test_id("phase")).to_have_text("Ready")
    assert canvas.evaluate("(el) => el.getContext('2d').getImageData(100, 100, 1, 1).data[3]") == 255
    page.screenshot(path=OUTPUT / "desktop.png", full_page=True)

    page.get_by_role("button", name="Play preview").click()
    expect(page.get_by_role("button", name="Pause")).to_be_visible()
    page.get_by_role("button", name="Pause").click()
    expect(page.get_by_role("button", name="Pause")).to_have_count(0)
    page.get_by_role("button", name="Deployment").click()
    expect(page.get_by_test_id("phase")).to_have_text("Parachute opening")
    expect(page.get_by_test_id("elapsed")).to_have_text("40.20 s")
    assert page.get_by_label("Playback position").evaluate("(el) => +el.value") > 40
    page.get_by_label("Playback position").press("Home")
    expect(page.get_by_test_id("phase")).to_have_text("Ready")
    page.get_by_role("button", name="Deployment").click()
    page.get_by_role("button", name="Resume").click()
    landed(page, False)
    page.get_by_role("button", name="Replay descent").click()
    expect(page.get_by_role("button", name="Pause")).to_be_visible()
    page.get_by_role("button", name="Reset playback").click()
    expect(page.get_by_test_id("phase")).to_have_text("Ready")
    print("Classroom reference, pause, deployment seek, replay and reset passed")

    for title, hard, speed, glide, drift in (
        ("Higher canopy drag", False, 10.96, 420, 0),
        ("Wider glide", False, 10.96, 1500, 0),
        ("Late deployment", True, 41.76, 3.5, 0),
        ("No deployment", True, 49.01, 0, 0),
        ("Wind gust", False, 21.92, 420, 270),
    ):
        setup(page)
        choose(page, title)
        data = submit(page)
        assert abs(data["summary"]["contactSpeedMps"] - speed) < 0.006
        assert abs(data["summary"]["forwardGlideM"] - glide) < 0.001
        assert abs(data["summary"]["sideDriftM"] - drift) < 0.001
        if title == "Wind gust":
            page.get_by_role("button", name="Wind gust").click()
            expect(page.get_by_test_id("phase")).to_have_text("Gust active")
            page.screenshot(path=OUTPUT / "wind-gust.png", full_page=True)
            still = canvas.evaluate("(el) => el.toDataURL()")
            page.get_by_role("button", name="Resume").click()
            expect(page.get_by_test_id("elapsed")).not_to_have_text("55.00 s")
            assert canvas.evaluate("(el) => el.toDataURL()") != still
        landed(page, hard)
        if hard:
            expect(page.get_by_text("Possible injury", exact=True)).to_be_visible()
        if drift:
            expect(page.get_by_test_id("side-drift")).to_have_text("270 m")
        print(title + " reached its expected outcome")

    setup(page)
    choose(page, "Classroom reference")
    mass = page.get_by_label("Total mass (kg)", exact=True)
    mass.fill("0")
    page.get_by_role("button", name="Run this scenario").click()
    expect(page.get_by_role("alert")).to_contain_text("Total mass must be")
    expect(mass).to_have_attribute("aria-invalid", "true")
    mass.fill("95")
    edited = submit(page)
    assert abs(edited["summary"]["contactSpeedMps"] - 24.67) < 0.006
    landed(page, False)

    page.get_by_role("link", name="Compare", exact=True).click()
    expect(page.get_by_role("heading", name="Compare descents")).to_be_visible()
    expect(page.get_by_label("Run B")).not_to_have_value("")
    expect(page.locator(".plot-area .recharts-line-curve")).to_have_count(6)
    expect(page.get_by_role("table")).to_contain_text("24.67")
    page.screenshot(path=OUTPUT / "comparison.png", full_page=True)
    page.get_by_role("button", name="Scenario outcomes").click()
    expect(page.get_by_role("table").get_by_text("270", exact=True)).to_be_visible()
    expect(page.get_by_role("row").filter(has_text="No deployment")).to_contain_text("Hard contact")
    experiment_lab(page)
    page.get_by_role("link", name="Learn", exact=True).click()
    expect(page.get_by_role("heading", name="How each input affects the run")).to_be_visible()
    page.get_by_role("link", name="About", exact=True).click()
    expect(page.get_by_role("heading", name="About Terminal")).to_be_visible()
    print("Edited input, field validation, two-run charts, outcome table, Learn and About passed")


def mobile(page: Page) -> None:
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")
    expect(page.locator("canvas[data-ready=true]")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=OUTPUT / "mobile.png", full_page=True)
    setup(page)
    choose(page, "Wind gust")
    expect(page.get_by_label("Crosswind (m/s)", exact=True)).to_have_value("18")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    submit(page)
    page.get_by_role("button", name="Wind gust").click()
    expect(page.get_by_test_id("phase")).to_have_text("Gust active")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".metric").evaluate_all("(items) => items.every(el => el.scrollWidth <= el.clientWidth)")
    page.screenshot(path=OUTPUT / "mobile-gust.png", full_page=True)
    page.get_by_role("link", name="Compare", exact=True).click()
    open_lab(page)
    lab_value(page, 1).focus()
    page.keyboard.press("Tab")
    expect(lab_value(page, 2)).to_be_focused()
    page.get_by_role("button", name="Run experiment").press("Enter")
    expect(page.locator(".experiment-progress")).to_have_text("3 of 3 values completed.")
    expect(page.locator(".experiment-plot .recharts-line-curve")).to_have_count(3)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=OUTPUT / "experiment-lab-mobile.png", full_page=True)
    print("Mobile canvas, gust readouts and keyboard-operated Experiment Lab passed")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        desktop_page = browser.new_page(viewport={"width": 1440, "height": 936})
        errors = []
        desktop_page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            desktop(desktop_page)
            mobile(browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True))
            assert not errors, errors
        finally:
            browser.close()

