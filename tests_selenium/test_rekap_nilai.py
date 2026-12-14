"""Tombol & modal Rekap Nilai Final tampil, dan model data mengikuti urutan absen."""
from selenium.webdriver.common.by import By


def test_modal_opens_with_four_formats(driver):
    driver.execute_script("openRekapModal()")
    m = driver.find_element(By.ID, "rekap-modal")
    kinds = sorted(b.get_attribute("data-k") for b in m.find_elements(By.CSS_SELECTOR, "button[data-k]"))
    assert kinds == ["csv", "html", "pdf", "xlsx"]
    opts = driver.execute_script("return Array.from(document.getElementById('rekap-class').options).map(o=>o.value)")
    assert opts[0] == "all" and "X E 1" in opts and not any("DEMO" in o for o in opts)


def test_order_follows_roster_and_blank_means_not_done(driver):
    res = driver.execute_script("""
      const roster=window.STUDENT_ROSTER;
      const d=RekapNilai.buildRekapData([], roster, {classes:['X E 3']});
      const rows=d.classes[0].rows;
      return {same: rows.map(r=>r.name).join('|')===roster['X E 3'].join('|'),
              firstNo: rows[0].no, allBlank: rows.every(r=>r.final===null)};""")
    assert res == {"same": True, "firstNo": 1, "allBlank": True}
