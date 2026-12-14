"""Uji ujung-ke-ujung Mode Susulan (nilai maksimal 80) di browser sungguhan."""
import time, pytest
from selenium.webdriver.support.ui import WebDriverWait
from conftest import start_quiz

MOD = "modul_jaringan_keamanan"
CLS = "X E 6"

FIND_FRESH = """
const mod=arguments[0], cls=arguments[1];
const recs=(typeof loadRecords==='function'?loadRecords():[]);
return window.STUDENT_ROSTER[cls].find(n=>!recs.some(r=>r&&r.name===n&&(r.class||'').replace(/\\s/g,'')===cls.replace(/\\s/g,'')&&(r.moduleId||'modul_detektif_fakta')===mod))||null;
"""

FINISH = """
const done=arguments[arguments.length-1];
earnedPointsTotal=arguments[0]; totalPossiblePoints=100;
finishQuiz().then(()=>done(window.lastQuizResult && window.lastQuizResult.record)).catch(e=>done({error:String(e)}));
"""


def set_susulan(d, on):
    d.execute_script("localStorage.setItem('quizmaster_susulan_mode', arguments[0])", "enabled" if on else "disabled")


def run_attempt(d, base_url, on, points):
    d.get(base_url + "/index.html")
    WebDriverWait(d, 20).until(lambda x: x.execute_script("return typeof initiateQuiz==='function' && !!window.STUDENT_ROSTER"))
    set_susulan(d, on)
    name = d.execute_script(FIND_FRESH, MOD, CLS)
    assert name, "tidak ada siswa tanpa nilai untuk diuji"
    d.set_script_timeout(30)
    start_quiz(d, CLS, name, MOD)
    WebDriverWait(d, 15).until(lambda x: x.execute_script("return typeof quizStartTime!=='undefined' && quizStartTime>0 && Array.isArray(quizData) && quizData.length>0"))
    time.sleep(2.5)  # anti-cheat mendiskualifikasi penyelesaian < 1 detik
    return d.execute_async_script(FINISH, points)


@pytest.mark.parametrize("points,expected", [(100, 80), (90, 80), (80, 80), (60, 60)])
def test_susulan_on_caps_first_attempt_at_80(driver, base_url, points, expected):
    rec = run_attempt(driver, base_url, True, points)
    assert "error" not in rec, rec
    assert not rec.get("isCheated"), rec.get("statusNote")
    assert rec["score"] == expected
    assert rec.get("isSusulan") is True
    if points > 80:
        assert rec.get("rawScoreBeforeCap") == points


def test_susulan_off_keeps_full_score(driver, base_url):
    rec = run_attempt(driver, base_url, False, 100)
    assert "error" not in rec, rec
    assert not rec.get("isCheated"), rec.get("statusNote")
    assert rec["score"] == 100
    assert not rec.get("isSusulan")


def test_susulan_opens_locked_class_and_remedial(driver, base_url):
    d = driver
    d.execute_script("""
      const s=loadAccessSettings(); s.classOverrides['X E 6']=false; s.manualOpenedClasses['X E 6']=false;
      localStorage.setItem(ACCESS_SETTINGS_KEY, JSON.stringify(s));
      localStorage.setItem('quizmaster_remedial_enabled','disabled');
      localStorage.setItem('quizmaster_susulan_mode','disabled');""")
    off = d.execute_script("return [checkClassAccess('X E 6','modul_jaringan_keamanan').allowed, loadRemedialSetting()]")
    d.execute_script("localStorage.setItem('quizmaster_susulan_mode','enabled')")
    on = d.execute_script("return [checkClassAccess('X E 6','modul_jaringan_keamanan').allowed, loadRemedialSetting()]")
    assert off == [False, False]
    assert on == [True, True]
