import contextlib
import io
import unittest

from cyclone_device_gateway.terminal.app import TerminalIO
from cyclone_device_gateway.terminal.banner import Overview, render


class TerminalOutputEncodingTest(unittest.TestCase):
    @staticmethod
    def show(encoding: str) -> str:
        data = io.BytesIO()
        with io.TextIOWrapper(data, encoding=encoding, errors="strict", write_through=True) as stream:
            with contextlib.redirect_stdout(stream):
                output = TerminalIO()
                for line in render(Overview(version="5.0.0-alpha.2"), color=False):
                    output.out(line)
                output.out("Pixel 😀")
            return data.getvalue().decode(encoding)

    def test_windows_legacy_pipe_keeps_useful_banner_text(self):
        for encoding in ("cp1252", "ascii"):
            with self.subTest(encoding=encoding):
                shown = self.show(encoding)
                self.assertIn("pair in Glass -> Devices", shown)
                self.assertIn("Pixel ?", shown)
                self.assertIn("Cyclone is running", shown)

    def test_utf8_still_shows_ordinary_unicode(self):
        shown = self.show("utf-8")
        self.assertIn("pair in Glass → Devices", shown)
        self.assertIn("Pixel 😀", shown)

    def test_injected_writer_still_gets_original_string(self):
        lines = []
        TerminalIO(out=lines.append).out("→")
        self.assertEqual(lines, ["→"])


if __name__ == "__main__":
    unittest.main()
