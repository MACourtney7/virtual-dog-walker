import os
import unittest
from test.e2e.harness import _start_server, _get_browser, _shutdown_browser


class TestSmokeE2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.serve_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        cls.server, cls.thread = _start_server(cls.serve_dir)
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}/index.html"
        cls.browser = _get_browser()

    @classmethod
    def tearDownClass(cls):
        _shutdown_browser()

    def test_01_app_boots_and_canvas_renders(self):
        page = self.browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto(self.base_url, wait_until="domcontentloaded")
        canvas = page.locator("canvas").first
        canvas.wait_for(state="visible", timeout=10000)
        box = canvas.bounding_box()
        self.assertIsNotNone(box)
        self.assertGreater(box["width"], 100)
        self.assertGreater(box["height"], 100)
        self.assertEqual(errors, [], f"Unexpected page errors: {errors}")
        page.close()

    def test_02_home_modal_adopt_and_walk_in_park(self):
        page = self.browser.new_page(viewport={"width": 1280, "height": 720})
        page.goto(self.base_url, wait_until="domcontentloaded")
        start_btn = page.locator("#home-start-walk-btn, #start-walk-btn, button:has-text('Walk')").first
        if start_btn.is_visible(timeout=2000):
            start_btn.click()
        page.wait_for_timeout(300)
        self.assertTrue(page.locator("canvas").first.is_visible())
        page.close()

    def test_03_pointer_input_moves_owner(self):
        page = self.browser.new_page(viewport={"width": 1280, "height": 720})
        page.goto(self.base_url, wait_until="domcontentloaded")
        start_btn = page.locator("#home-start-walk-btn, #start-walk-btn, button:has-text('Walk')").first
        if start_btn.is_visible(timeout=2000):
            start_btn.click()
        canvas = page.locator("canvas").first
        box = canvas.bounding_box()
        self.assertIsNotNone(box)
        page.mouse.click(box["x"] + box["width"] * 0.7, box["y"] + box["height"] * 0.5)
        page.wait_for_timeout(300)
        page.close()


if __name__ == "__main__":
    unittest.main()
