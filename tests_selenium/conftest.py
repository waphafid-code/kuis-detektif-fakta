"""Fixture bersama: server statis lokal + Chrome headless (Selenium).

Menjalankan:  pip install selenium pytest chromedriver-py
              pytest tests_selenium -v
Variabel lingkungan opsional:
  QM_BASE_URL   alamat aplikasi (default: server lokal otomatis dari folder proyek)
  QM_HEADED=1   tampilkan jendela Chrome (untuk demo di depan dosen)
  QM_CHROME     path biner Chrome; QM_CHROMEDRIVER  path chromedriver
"""
import functools, http.server, os, socketserver, threading
import pytest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.support import expected_conditions as EC

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@pytest.fixture(scope="session")
def base_url():
    env = os.environ.get("QM_BASE_URL")
    if env:
        yield env.rstrip("/")
        return
    handler = functools.partial(_Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def _make_driver():
    o = Options()
    if not os.environ.get("QM_HEADED"):
        o.add_argument("--headless=new")
    for a in ("--no-sandbox", "--disable-dev-shm-usage", "--window-size=1366,900"):
        o.add_argument(a)
    if os.environ.get("QM_CHROME"):
        o.binary_location = os.environ["QM_CHROME"]
    drv_path = os.environ.get("QM_CHROMEDRIVER")
    if not drv_path:
        try:
            from chromedriver_py import binary_path
            drv_path = binary_path
        except Exception:
            drv_path = None
    return webdriver.Chrome(service=Service(drv_path) if drv_path else Service(), options=o)


@pytest.fixture()
def driver(base_url):
    d = _make_driver()
    d.get(base_url + "/index.html")
    WebDriverWait(d, 20).until(lambda x: x.execute_script("return typeof initiateQuiz==='function' && !!window.STUDENT_ROSTER"))
    yield d
    d.quit()


def body_text(d):
    return d.execute_script("return document.body.innerText")


def start_quiz(d, cls="X E 2", name=None, module=None):
    """Mulai kuis lewat UI nyata (pilih kelas, nama, klik Mulai). Opsi dipilih berdasarkan value."""
    Select(d.find_element(By.ID, "input-class")).select_by_value(cls)
    WebDriverWait(d, 10).until(lambda x: not x.find_element(By.ID, "input-name").get_attribute("disabled"))
    if name is None:
        name = d.execute_script("return window.STUDENT_ROSTER[arguments[0]][0]", cls)
    Select(d.find_element(By.ID, "input-name")).select_by_value(name)
    if module:
        Select(d.find_element(By.ID, "input-module")).select_by_value(module)
    d.find_element(By.ID, "btn-start-quiz").click()
    return name


def _has_option(d, sel_id, text):
    return d.execute_script("return Array.from(document.getElementById(arguments[0]).options).some(o=>o.text.trim()===arguments[1])", sel_id, text)
