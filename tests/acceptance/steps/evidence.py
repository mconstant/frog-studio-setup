import json
import os
import subprocess
import threading
import zipfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

from behave import given, when, then

ROOT = Path(__file__).resolve().parents[3]


@given("the optional tutor suite is enabled")
def enable(context):
    configure(context, "on")


@given("the optional tutor suite is enabled with video off")
def no_video(context):
    configure(context, "on")
    context.env["FROG_TUTOR_VIDEO"] = "off"


@given("the optional tutor suite is disabled")
def disable(context):
    configure(context, "off")
    context.env["CHROME_BINARY"] = "/nonexistent/acceptance-test-browser"


def configure(context, suite):
    private = os.environ.get("FROG_TUTOR_ACCEPTANCE_STORE")
    if private:
        context.store = Path(private)
        context.store.mkdir(mode=0o700, parents=True, exist_ok=True)
    else:
        directory = TemporaryDirectory()
        context.add_cleanup(directory.cleanup)
        context.store = Path(directory.name)
    context.before = set(context.store.iterdir())
    context.env = {**os.environ, "FROG_TUTOR_BROWSER": suite, "FROG_TUTOR_EVIDENCE": str(context.store)}
    context.env.pop("FROG_TUTOR_VIDEO", None)


@when("a learner retries the groove and downloads the persisted review brief")
@when("the test runner receives a tutorial request")
def exercise(context):
    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    handler = partial(QuietHandler, directory=ROOT / "docs")
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        thread.start()
        try:
            context.process = subprocess.run(
                ["node", "tests/tutor.cjs", f"http://127.0.0.1:{server.server_port}/"],
                cwd=ROOT, capture_output=True, text=True, env=context.env, timeout=60,
            )
        finally:
            server.shutdown()
            thread.join()
    assert context.process.stdout, context.process.stderr
    context.report = json.loads(context.process.stdout)


def files(context):
    assert context.process.returncode == 0, context.process.stderr
    report = context.report
    assert report["status"] == "passed" and report["journey"] == "groove-retry-and-review"
    run = Path(report["directory"])
    assert run.parent == context.store and not run.stat().st_mode & 0o077
    assert json.loads((run / "result.json").read_text()) == report
    assert (run / "tutor.png").read_bytes().startswith(b"\x89PNG")
    with zipfile.ZipFile(run / "trace.zip") as artifact:
        assert "trace.trace" in artifact.namelist() and artifact.testzip() is None
    return run


@then("the saved journey has a decodable video, screenshot and trace")
def recorded(context):
    run = files(context)
    assert context.report["video"]["status"] == "verified"
    assert context.report["video"]["width"] > 0 and context.report["video"]["height"] > 0
    assert (run / "tutor.webm").stat().st_size > 0


@then("the saved journey has a screenshot and trace and reports video disabled")
def omitted(context):
    assert list(files(context).glob("*.webm")) == []
    assert context.report["video"] == {"status": "disabled"}


@then("it reports the suite disabled without launching the browser or writing evidence")
def stopped(context):
    assert context.process.returncode != 0
    assert context.report == {"status": "disabled", "video": {"status": "not_applicable"}}
    assert set(context.store.iterdir()) == context.before
