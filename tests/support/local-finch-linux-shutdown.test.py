"""Exercise the local relay streams, PID namespace constraint and reaping."""

import os
from pathlib import Path
import platform
import runpy
import select
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest


launcher = runpy.run_path(
    Path(__file__).resolve().parents[2] / "apps/execution-host/src/creative-flow-finch-linux.py"
)
finish_author = launcher["finish_author"]


class RelayTest(unittest.TestCase):
    def receive(self, connection, peer, length, now=None):
        data = bytearray()
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            ready, writable, _ = select.select([peer, *connection.readers()], connection.writers(), [], 0.1)
            connection.transfer(ready, writable, time.monotonic() if now is None else now)
            if peer in ready:
                fragment = peer.recv(65536)
                data.extend(fragment)
                if (length == 0 and not fragment) or (length and len(data) >= length):
                    return bytes(data)
        self.fail("relay did not finish transferring the designated fixture bytes")

    def dispatch(self, connection, author, supervisor, now):
        request = b"POST /v1/finch-private/dispatch HTTP/1.1\r\nContent-Length: 2\r\n\r\n{}"
        author.sendall(request)
        self.assertEqual(self.receive(connection, supervisor, len(request), now), request)

    def test_silent_dispatch_uses_response_window_then_returns_to_ordinary_idle(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor, front, back:
            connection = launcher["RelayConnection"](front, back, False)
            started = int(connection.last_activity) + 1
            self.dispatch(connection, author, supervisor, started)
            self.assertTrue(connection.transfer([], [], started + 30))
            self.assertTrue(connection.transfer([], [], started + 119))
            response = b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}"
            supervisor.sendall(response)
            self.assertEqual(self.receive(connection, author, len(response), started + 119), response)
            self.assertFalse(connection.transfer([], [], started + 149))

    def test_response_at_expiry_is_not_forwarded(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor, front, back:
            connection = launcher["RelayConnection"](front, back, False)
            started = int(connection.last_activity) + 1
            self.dispatch(connection, author, supervisor, started)
            supervisor.sendall(b"late response")
            ready, _, _ = select.select(connection.readers(), [], [], 2)
            self.assertEqual(ready, [back])
            self.assertFalse(connection.transfer(ready, [], started + 120))
            self.assertEqual(connection.writers(), [])

    def test_unused_connection_retains_short_idle_limit(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor, front, back:
            connection = launcher["RelayConnection"](front, back, False)
            self.assertTrue(connection.transfer([], [], connection.last_activity + 29))
            self.assertFalse(connection.transfer([], [], connection.last_activity + 30))

    def test_upstream_connect_retains_two_second_limit(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor, front, back:
            connection = launcher["RelayConnection"](front, back, True)
            self.assertTrue(connection.transfer([], [], connection.last_activity + 1))
            self.assertFalse(connection.transfer([], [], connection.last_activity + 2))

    def test_stop_cleanup_closes_both_ends_of_a_waiting_dispatch(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor, front, back:
            connection = launcher["RelayConnection"](front, back, False)
            started = int(connection.last_activity) + 1
            self.dispatch(connection, author, supervisor, started)
            self.assertTrue(connection.transfer([], [], started + 31))
            # The relay's Stop finally closes connections before waiting for the author to exit.
            connection.close()
            self.assertEqual([front.fileno(), back.fileno()], [-1, -1])
            for peer in (author, supervisor):
                peer.settimeout(1)
                self.assertEqual(peer.recv(1), b"")

    def assert_exchange(self, connection, author, supervisor):
        request = b"POST /v1/runtime/hello HTTP/1.1\r\nContent-Length: 3\r\n\r\nreq"
        response = b"HTTP/1.1 403 Forbidden\r\nContent-Length: 3\r\n\r\nend"
        try:
            author.sendall(request)
            self.assertEqual(self.receive(connection, supervisor, len(request)), request)
            author.shutdown(socket.SHUT_WR)
            self.assertEqual(self.receive(connection, supervisor, 0), b"")
            supervisor.sendall(response)
            self.assertEqual(self.receive(connection, author, len(response)), response)
            supervisor.shutdown(socket.SHUT_WR)
            self.assertEqual(self.receive(connection, author, 0), b"")
            self.assertFalse(connection.transfer([], [], time.monotonic()))
        finally:
            connection.close()

    def test_select_streams_forward_both_directions_and_eof(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor:
            self.assert_exchange(launcher["RelayConnection"](front, back, False), author, supervisor)

    def test_write_deadline_limits_backpressure(self):
        author, front = socket.socketpair()
        back, supervisor = socket.socketpair()
        with author, supervisor, front, back:
            connection = launcher["RelayConnection"](front, back, False)
            author.sendall(b"fixture")
            ready, _, _ = select.select(connection.readers(), [], [], 2)
            self.assertIn(front, ready)
            now = time.monotonic()
            self.assertTrue(connection.transfer(ready, [], now))
            self.assertNotIn(front, connection.readers())
            self.assertFalse(connection.transfer([], [], now + 2))

    @unittest.skipUnless(platform.system() == "Linux", "requires the Linux fixture's Unix listener")
    def test_private_unix_target(self):
        with tempfile.TemporaryDirectory() as root, socket.socket(socket.AF_UNIX) as listener:
            path = str(Path(root) / "relay.sock")
            listener.bind(path)
            listener.listen(1)
            listener.settimeout(2)
            author, front = socket.socketpair()
            with author, front:
                connection = launcher["connect_relay"](front, path)
                self.assertIsNotNone(connection)
                with listener.accept()[0] as supervisor:
                    self.assert_exchange(connection, author, supervisor)


def namespace_thread_control():
    def thread():
        worker = threading.Thread(target=lambda: None)
        worker.start()
        worker.join()

    thread()
    launcher["namespaces"]()
    try:
        thread()
    except RuntimeError:
        pass
    else:
        raise AssertionError("a relay thread unexpectedly started across the PID namespace transition")
    pid = os.fork()
    if pid == 0:
        try:
            if os.getpid() != 1:
                os._exit(1)
            thread()
        except RuntimeError:
            os._exit(1)
        os._exit(0)
    if os.waitpid(pid, 0)[1] != 0:
        raise RuntimeError("thread startup failed inside the author PID namespace")


@unittest.skipUnless(platform.system() == "Linux", "Linux PID namespaces required")
class NamespaceTest(unittest.TestCase):
    def test_threads_before_namespace_transition_and_inside_the_author(self):
        subprocess.run(
            [sys.executable, "-I", "-B", __file__, "--namespace-thread-control"], check=True, timeout=15,
        )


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
    if sys.argv[1:] == ["--namespace-thread-control"]:
        namespace_thread_control()
    else:
        unittest.main()
