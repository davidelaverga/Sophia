"""Exercise the local relay's real pidfd wait and escalation."""

import os
from pathlib import Path
import runpy
import select
import signal
import unittest


finish_author = runpy.run_path(Path(__file__).with_name("local-finch-linux.py"))["finish_author"]


@unittest.skipUnless(hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"), "Linux pidfd required")
class ShutdownTest(unittest.TestCase):
    def finish(self, handler):
        read_fd, write_fd = os.pipe()
        pid = os.fork()
        if pid == 0:
            os.close(read_fd)
            signal.signal(signal.SIGTERM, handler)
            os.write(write_fd, b"ready")
            os.close(write_fd)
            while True:
                signal.pause()
        os.close(write_fd)
        try:
            fd = os.pidfd_open(pid)
            try:
                self.assertTrue(select.select([read_fd], [], [], 5)[0])
                self.assertEqual(os.read(read_fd, 5), b"ready")
                result = finish_author(pid, fd, None, requested=True)
                with self.assertRaises(ChildProcessError):
                    os.waitpid(pid, os.WNOHANG)
                return result
            finally:
                os.close(fd)
        finally:
            os.close(read_fd)
            try:
                if os.waitpid(pid, os.WNOHANG)[0] == 0:
                    os.kill(pid, signal.SIGKILL)
                    os.waitpid(pid, 0)
            except ChildProcessError:
                pass

    def test_author_completes_after_term(self):
        result = self.finish(lambda _signum, _frame: os._exit(23))
        self.assertEqual(result, {"termSent": True, "killSent": False, "exitCode": 23, "signal": None})

    def test_author_ignores_term_and_is_killed_and_reaped(self):
        result = self.finish(signal.SIG_IGN)
        self.assertEqual(result, {"termSent": True, "killSent": True, "exitCode": None, "signal": signal.SIGKILL})


if __name__ == "__main__":
    unittest.main()
