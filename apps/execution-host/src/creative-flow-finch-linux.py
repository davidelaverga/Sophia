"""Private CF-I18 fixture launcher. Only the native author runs under this policy."""

import ctypes
import errno
import fcntl
import hashlib
import json
import os
import platform
import resource
import select
import signal
import socket
import stat
import struct
import sys
import time

LIBC = ctypes.CDLL(None, use_errno=True)
CLONE_NEWUSER = 0x10000000
CLONE_NEWPID = 0x20000000
CLONE_NEWNET = 0x40000000
CLONE_NEWIPC = 0x08000000
READ_FILE = 1 << 2
READ_DIR = 1 << 3
EXECUTE = 1
WRITE_FILE = 1 << 1
TRUNCATE = 1 << 14
OPENSSL_CONFIG_PATH = "/etc/ssl/openssl.cnf"
OPENSSL_CONFIG_MAX_BYTES = 256_000
RELAY_IDLE_SECONDS = 30
RELAY_RESPONSE_IDLE_SECONDS = 120


def require(condition):
    if not condition:
        raise RuntimeError("local Finch Linux policy refused")


def call(result):
    if result < 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code))
    return result


def syscall(number, *args):
    return call(LIBC.syscall(ctypes.c_long(number), *args))


def prctl(option, arg):
    return call(LIBC.prctl(option, arg, 0, 0, 0))


def landlock_abi():
    require(platform.system() == "Linux" and platform.machine() == "x86_64")
    require(os.getuid() != 0 and os.getuid() == os.geteuid() and os.getgid() == os.getegid())
    require(hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal") and os.execve in os.supports_fd)
    abi = syscall(444, ctypes.c_void_p(), ctypes.c_size_t(0), ctypes.c_uint(1))
    require(abi >= 4)
    return abi


def namespaces():
    uid, gid = os.getuid(), os.getgid()
    call(LIBC.unshare(CLONE_NEWUSER | CLONE_NEWPID | CLONE_NEWNET | CLONE_NEWIPC))
    for name, value in (("setgroups", "deny"), ("uid_map", f"10000 {uid} 1"), ("gid_map", f"10000 {gid} 1")):
        with open("/proc/self/" + name, "w", encoding="ascii") as file:
            file.write(value)
    require(os.getuid() == 10000 and os.getgid() == 10000)
    require({interface for _, interface in socket.if_nameindex()} == {"lo"})
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as control:
        request = struct.pack("16sH22x", b"lo", 0)
        flags = struct.unpack_from("H", fcntl.ioctl(control, 0x8913, request), 16)[0]
        fcntl.ioctl(control, 0x8914, struct.pack("16sH22x", b"lo", flags | 1))


class Ruleset(ctypes.Structure):
    _fields_ = [("fs", ctypes.c_uint64), ("net", ctypes.c_uint64)]


class Beneath(ctypes.Structure):
    _pack_ = 1
    _fields_ = [("access", ctypes.c_uint64), ("fd", ctypes.c_int32)]


class NetPort(ctypes.Structure):
    _fields_ = [("access", ctypes.c_uint64), ("port", ctypes.c_uint64)]


def verify_routes():
    require({interface for _, interface in socket.if_nameindex()} == {"lo"})
    with open("/proc/net/route", encoding="ascii") as routes:
        require(all(words[0] == "lo" and words[1] != "00000000"
                    for words in map(str.split, list(routes)[1:])))
    try:
        with open("/proc/net/ipv6_route", encoding="ascii") as routes:
            require(all(words[-1] == "lo" for words in map(str.split, routes)))
    except FileNotFoundError:
        pass  # IPv6 may be absent. The process has no IPv6 socket access either way.


def require_inode(fd, pin, owner, forbidden_mode):
    metadata = os.fstat(fd)
    require(stat.S_ISREG(metadata.st_mode) and metadata.st_uid == owner and metadata.st_nlink == 1
            and not metadata.st_mode & forbidden_mode
            and str(metadata.st_dev) == pin["dev"] and str(metadata.st_ino) == pin["ino"])
    return metadata


def openssl_config_digest(file):
    content = file.read(OPENSSL_CONFIG_MAX_BYTES + 1)
    require(0 < len(content) <= OPENSSL_CONFIG_MAX_BYTES)
    return hashlib.sha256(content).hexdigest()


def verified_openssl_config(pin):
    require(pin["path"] == OPENSSL_CONFIG_PATH)
    for path in ("/etc", "/etc/ssl"):
        metadata = os.lstat(path)
        require(stat.S_ISDIR(metadata.st_mode) and metadata.st_uid == 0 and not metadata.st_mode & 0o022)
    fd = os.open(OPENSSL_CONFIG_PATH, os.O_PATH | os.O_CLOEXEC | os.O_NOFOLLOW)
    try:
        require_inode(fd, pin, 0, 0o022)
        reading = os.open(OPENSSL_CONFIG_PATH, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(reading, "rb") as file:
            require_inode(file.fileno(), pin, 0, 0o022)
            require(openssl_config_digest(file) == pin["sha256"])
        return fd
    except (OSError, RuntimeError, KeyError):
        os.close(fd)
        raise


def allow_path(rules, fd, access):
    syscall(445, ctypes.c_int(rules), ctypes.c_int(1),
            ctypes.byref(Beneath(access, fd)), ctypes.c_uint(0))


def filesystem_and_port(spec, abi, openssl_fd):
    # ABI 4 includes TRUNCATE. On ABI 5 and later, also handle device IOCTL.
    fs = (1 << (16 if abi >= 5 else 15)) - 1
    read = READ_FILE | READ_DIR
    # Regular files/directories and their links may be maintained in scratch.
    # No execution, device creation, Unix sockets or device IOCTL is granted there.
    write = fs & ~(EXECUTE | (1 << 6) | (1 << 9) | (1 << 11) | (1 << 15))
    attrs = Ruleset(fs, 3)  # Handle TCP bind and connect.
    rules = syscall(444, ctypes.byref(attrs), ctypes.c_size_t(ctypes.sizeof(attrs)), ctypes.c_uint(0))
    try:
        paths = (
            [(spec["node"], READ_FILE | EXECUTE)]
            + [(p, read) for p in spec["inputDirs"]]
            + [(p, READ_FILE) for p in spec["inputFiles"]]
            + [(p, write) for p in spec["writeDirs"]]
            + [("/usr/lib/x86_64-linux-gnu", read | EXECUTE), ("/etc/ld.so.cache", READ_FILE),
               ("/dev/null", READ_FILE | WRITE_FILE), ("/dev/urandom", READ_FILE),
               ("/proc/cpuinfo", READ_FILE), ("/proc/meminfo", READ_FILE)]
        )
        for path, access in paths:
            fd = os.open(os.path.realpath(path), os.O_PATH | os.O_CLOEXEC | os.O_NOFOLLOW)
            try:
                allow_path(rules, fd, access)
            finally:
                os.close(fd)
        allow_path(rules, openssl_fd, READ_FILE)
        profile_root = spec["profileRoot"]
        fd = os.open(profile_root["path"], os.O_PATH | os.O_CLOEXEC | os.O_NOFOLLOW)
        try:
            require_inode(fd, profile_root, os.getuid(), 0o077)
            allow_path(rules, fd, WRITE_FILE | TRUNCATE)
        finally:
            os.close(fd)
        syscall(445, ctypes.c_int(rules), ctypes.c_int(2),
                ctypes.byref(NetPort(2, spec["port"])), ctypes.c_uint(0))
        syscall(446, ctypes.c_int(rules), ctypes.c_uint(0))
    finally:
        os.close(rules)


class Filter(ctypes.Structure):
    _fields_ = [("code", ctypes.c_ushort), ("jt", ctypes.c_ubyte),
                ("jf", ctypes.c_ubyte), ("k", ctypes.c_uint)]


class Program(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ushort), ("filter", ctypes.POINTER(Filter))]


# No listen/bind/accept, namespace or mount changes, handle-based file access,
# cross-process memory/FD operations, io_uring, kernel instrumentation, or
# metadata changes that Landlock does not mediate.
DENIED = (
    43, 49, 50, 90, 91, 92, 93, 94, 101, 132, 155, 161, 165, 166, 167, 168,
    175, 176, 188, 189, 190, 197, 198, 199, 235, 246, 248, 249, 250, 253, 254, 255, 260, 261, 268, 272, 280,
    288, 294, 298, 300, 301, 303, 304, 308, 310, 311, 312, 313, 317, 321, 323, 424, 425,
    426, 427, 428, 429, 430, 431, 432, 433, 434, 438, 440, 442, 448, 452,
)


def install_seccomp():
    deny = (0x06, 0, 0, 0x00050000 | errno.EPERM)
    allow = (0x06, 0, 0, 0x7FFF0000)
    kill = (0x06, 0, 0, 0x80000000)
    # x86_64 only. Reject the alternate x32 syscall namespace.
    code = [(0x20, 0, 0, 4), (0x15, 1, 0, 0xC000003E), kill,
            (0x20, 0, 0, 0), (0x45, 0, 1, 0x40000000), kill]
    # socket(AF_INET, SOCK_STREAM plus CLOEXEC/NONBLOCK, protocol 0 or TCP).
    # AF_UNIX stream socketpair stays available for process-local libuv channels.
    socket_rule = [(0x20, 0, 0, 16), (0x15, 1, 0, 2), deny,
                   (0x20, 0, 0, 24), (0x54, 0, 0, 0xFFF7F7FF),
                   (0x15, 1, 0, 1), deny, (0x20, 0, 0, 32),
                   (0x15, 1, 0, 0), (0x15, 0, 1, 6), allow, deny]
    code += [(0x15, 0, len(socket_rule), 41), *socket_rule]
    pair_rule = [(0x20, 0, 0, 16), (0x15, 1, 0, 1), deny,
                 (0x20, 0, 0, 24), (0x54, 0, 0, 0xFFF7F7FF),
                 (0x15, 1, 0, 1), deny, (0x20, 0, 0, 32),
                 (0x15, 1, 0, 0), deny, allow]
    code += [(0x15, 0, len(pair_rule), 53), *pair_rule]
    # clone3 uses a pointer for flags, so return ENOSYS to let libc use legacy clone.
    code += [(0x15, 0, 1, 435), (0x06, 0, 0, 0x00050000 | errno.ENOSYS)]
    clone_rule = [(0x20, 0, 0, 16), (0x45, 0, 1, 0x7E020080), deny, allow]
    code += [(0x15, 0, len(clone_rule), 56), *clone_rule]
    for number in DENIED:
        code += [(0x15, 0, 1, number), deny]
    code.append(allow)
    filters = (Filter * len(code))(*(Filter(*instruction) for instruction in code))
    syscall(317, ctypes.c_uint(1), ctypes.c_uint(0), ctypes.byref(Program(len(code), filters)))


def without_capabilities():
    # cap_user_header_t followed by two cap_user_data_t words (Linux v3).
    header = (ctypes.c_uint32 * 2)(0x20080522, 0)
    data = (ctypes.c_uint32 * 6)()
    prctl(47, 4)  # PR_CAP_AMBIENT_CLEAR_ALL
    syscall(126, ctypes.byref(header), ctypes.byref(data))


def denied(operation):
    try:
        operation()
    except OSError as error:
        require(error.errno in {errno.EACCES, errno.EPERM})
    else:
        raise RuntimeError("local Finch Linux negative control unexpectedly allowed")


def verify_policy(spec, work_path):
    with open(spec["inputProbe"], "rb") as file:
        require(bool(file.read(1)))
    with open(work_path, "xb") as file:
        file.write(b"CF-I18")
    denied(lambda: os.close(os.open(spec["siblingProbe"], os.O_RDONLY)))
    denied(lambda: os.close(os.open(spec["siblingProbe"], os.O_WRONLY)))
    denied(lambda: os.close(os.open(spec["inputProbe"], os.O_WRONLY)))
    with open(OPENSSL_CONFIG_PATH, "rb") as file:
        require(openssl_config_digest(file) == spec["opensslConfig"]["sha256"])
    denied(lambda: os.close(os.open(OPENSSL_CONFIG_PATH, os.O_WRONLY)))
    with open(spec["profileRoot"]["path"], "wb") as file:
        file.write(b"[]\n")
    denied(lambda: os.close(os.open(os.path.join(os.path.dirname(spec["profileRoot"]["path"]), "package.json"),
                                  os.O_WRONLY)))
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as allowed:
        allowed.settimeout(1)
        allowed.connect(("127.0.0.1", spec["port"]))
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as excluded:
        denied(lambda: excluded.connect(("127.0.0.1", spec["deniedPort"])))


def process_stat(pid):
    with open(f"/proc/{pid}/stat", encoding="ascii") as file:
        return file.read().rsplit(")", 1)[1].split()[19]


def run_author(spec, abi, listener, excluded, parent_fd, read_fd, write_fd, openssl_fd):
    listener.close()
    excluded.close()
    os.close(read_fd)
    os.close(3)
    os.close(4)  # Both receipt channels belong to the trusted relay.
    signal.signal(signal.SIGTERM, signal.SIG_DFL)
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    prctl(1, signal.SIGKILL)  # PR_SET_PDEATHSIG
    poll = select.poll()
    poll.register(parent_fd, select.POLLIN)
    require(not poll.poll(0) and os.getpid() == 1)
    os.close(parent_fd)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    fd_limit = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
    node = os.open(spec["node"], os.O_PATH | os.O_CLOEXEC | os.O_NOFOLLOW)
    os.close(0)
    require(os.open("/dev/null", os.O_RDONLY) == 0)
    os.chdir(spec["cwd"])
    without_capabilities()
    prctl(38, 1)  # PR_SET_NO_NEW_PRIVS
    try:
        filesystem_and_port(spec, abi, openssl_fd)
    finally:
        os.close(openssl_fd)
    install_seccomp()
    verify_policy(spec, spec["writeProbe"])
    descendant = os.fork()
    if descendant == 0:
        os.close(write_fd)
        try:
            verify_policy(spec, spec["writeProbe"] + "-descendant")
        except (OSError, RuntimeError):
            os._exit(78)
        os._exit(0)
    _, status = os.waitpid(descendant, 0)
    require(status == 0)
    os.write(write_fd, b"ready")
    os.close(write_fd)
    os.closerange(3, node)
    os.closerange(node + 1, fd_limit)
    os.execve(node, [spec["node"], *spec["args"]], os.environ)


class RelayConnection:
    def __init__(self, client, target, connecting):
        self.sockets = (client, target)
        for endpoint in self.sockets:
            endpoint.setblocking(False)
        self.pending = [b"", b""]
        self.write_deadline = [None, None]
        self.read_eof = [False, False]
        self.last_activity = time.monotonic()
        self.response_deadline = None
        self.connect_deadline = self.last_activity + 2 if connecting else None

    def readers(self):
        if self.connect_deadline is not None:
            return []
        return [s for i, s in enumerate(self.sockets) if not self.read_eof[i] and not self.pending[1 - i]]

    def writers(self):
        if self.connect_deadline is not None:
            return [self.sockets[1]]
        return [s for i, s in enumerate(self.sockets) if self.pending[i]]

    def transfer(self, readable, writable, now):
        if any(deadline is not None and now >= deadline
               for deadline in [self.connect_deadline, *self.write_deadline]):
            return False
        # A forwarded request can wait for one non-streaming funded response. The
        # trusted supervisor and sender still enforce the request's own deadline.
        deadline = self.response_deadline
        if deadline is None:
            deadline = self.last_activity + RELAY_IDLE_SECONDS
        if now >= deadline:
            return False
        if self.connect_deadline is not None:
            if self.sockets[1] not in writable:
                return True
            if self.sockets[1].getsockopt(socket.SOL_SOCKET, socket.SO_ERROR):
                return False
            self.connect_deadline = None
            self.last_activity = now
        try:
            for i, endpoint in enumerate(self.sockets):
                if endpoint in writable and self.pending[i]:
                    sent = endpoint.send(self.pending[i])
                    self.pending[i] = self.pending[i][sent:]
                    if not self.pending[i]:
                        self.write_deadline[i] = None
                    if sent:
                        self.last_activity = now
                        if i == 1:
                            self.response_deadline = now + RELAY_RESPONSE_IDLE_SECONDS
                if endpoint in readable:
                    data = endpoint.recv(65536)
                    self.last_activity = now
                    if i == 1:
                        self.response_deadline = None
                    if data:
                        self.pending[1 - i] = data
                        self.write_deadline[1 - i] = now + 2
                    else:
                        self.read_eof[i] = True
                        self.sockets[1 - i].shutdown(socket.SHUT_WR)
        except BlockingIOError:
            pass
        except OSError:
            return False
        return not all(self.read_eof)

    def close(self):
        for endpoint in self.sockets:
            endpoint.close()


def connect_relay(client, unix_path):
    target = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        target.setblocking(False)
        result = target.connect_ex(unix_path)
        if result in (0, errno.EINPROGRESS):
            return RelayConnection(client, target, result != 0)
    except OSError:
        pass
    target.close()
    client.close()
    return None


def accept_control(listener):
    with socket.create_connection(listener.getsockname(), timeout=1) as client:
        listener.settimeout(1)
        with listener.accept()[0] as peer:
            peer.settimeout(1)
            client.sendall(b"I")
            require(peer.recv(1) == b"I")
    listener.setblocking(False)


def extra_accepts(listener):
    count = 0
    while True:
        try:
            connection, _ = listener.accept()
        except BlockingIOError:
            return count
        connection.close()
        count += 1


def send_to_author(child_fd, signum):
    try:
        signal.pidfd_send_signal(child_fd, signum)
    except ProcessLookupError:
        return False
    return True


def finish_author(pid, child_fd, status, requested):
    term_sent = False
    kill_sent = False
    if status is None:
        dead, status = os.waitpid(pid, os.WNOHANG)
        if not dead:
            ready = select.poll()
            ready.register(child_fd, select.POLLIN)
            if requested:
                term_sent = send_to_author(child_fd, signal.SIGTERM)
            if not term_sent or not ready.poll(1500):
                kill_sent = send_to_author(child_fd, signal.SIGKILL)
            _, status = os.waitpid(pid, 0)
    return {
        "termSent": term_sent, "killSent": kill_sent,
        "exitCode": os.WEXITSTATUS(status) if os.WIFEXITED(status) else None,
        "signal": os.WTERMSIG(status) if os.WIFSIGNALED(status) else None,
    }


def relay(spec, abi):
    require(os.getppid() == spec["parentPid"])
    prctl(1, signal.SIGKILL)
    require(os.getppid() == spec["parentPid"])
    openssl_fd = verified_openssl_config(spec["opensslConfig"])
    namespaces()
    verify_routes()
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", spec["port"]))
    listener.listen(32)
    listener.setblocking(False)
    excluded = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    excluded.bind(("127.0.0.1", 0))
    excluded.listen(8)
    spec["deniedPort"] = excluded.getsockname()[1]
    accept_control(excluded)
    requested = False

    def stop(_signum, _frame):
        nonlocal requested
        requested = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    parent_fd = os.pidfd_open(os.getpid())
    read_fd, write_fd = os.pipe()
    require(not requested)
    pid = os.fork()
    if pid == 0:
        try:
            run_author(spec, abi, listener, excluded, parent_fd, read_fd, write_fd, openssl_fd)
        except (OSError, RuntimeError) as error:
            message = f"author policy or exec refused ({getattr(error, 'errno', None)})"
            os.write(2, message.encode("ascii") + b"\n")
        os._exit(78)
    os.close(openssl_fd)
    os.close(parent_fd)
    os.close(write_fd)
    child_fd = os.pidfd_open(pid)
    status = None
    ticks = None
    unexpected = 0
    connections = []
    stage = "author-readiness"
    failure = None
    try:
        ticks = process_stat(pid)
        deadline = time.monotonic() + 15
        while not requested:
            if select.select([read_fd], [], [], 0.1)[0]:
                require(os.read(read_fd, 5) == b"ready")
                break
            require(time.monotonic() < deadline)
        if requested:
            return 0
        stage = "policy-receipt"
        unexpected += extra_accepts(excluded)
        require(unexpected == 0)
        receipt = {"pid": pid, "startTicks": ticks, "landlockAbi": abi,
                   "generation": spec["generation"], "checksPassed": True,
                   "descendantChecksPassed": True, "onlyLoopbackRoutes": True,
                   "opensslConfigSha256": spec["opensslConfig"]["sha256"],
                   "deniedLocalPort": spec["deniedPort"], "sameNamespaceControlAccepted": True,
                   "unexpectedListenerAccepts": unexpected}
        os.write(3, json.dumps(receipt).encode("ascii") + b"\n")
        os.close(3)
        stage = "forwarding"
        # CLONE_NEWPID affects children only. Linux refuses CLONE_THREAD from this
        # relay because its own PID namespace differs from the one for its children.
        while not requested:
            readers = [listener, excluded, child_fd]
            writers = []
            for connection in connections:
                readers.extend(connection.readers())
                writers.extend(connection.writers())
            ready, writable, _ = select.select(readers, writers, [], 0.1)
            if excluded in ready:
                unexpected += extra_accepts(excluded)
                require(unexpected == 0)
            if child_fd in ready:
                _, status = os.waitpid(pid, 0)
                return os.waitstatus_to_exitcode(status)
            if requested:
                break
            now = time.monotonic()
            for connection in connections[:]:
                if not connection.transfer(ready, writable, now):
                    connections.remove(connection)
                    connection.close()
            if listener in ready:
                try:
                    client, _ = listener.accept()
                except (BlockingIOError, ConnectionAbortedError):
                    continue
                if len(connections) == 32:
                    client.close()
                else:
                    connection = connect_relay(client, spec["unixPath"])
                    if connection is not None:
                        connections.append(connection)
        return 0
    except (OSError, RuntimeError, ValueError) as error:
        failure = {"stage": stage, "errno": getattr(error, "errno", None)}
        raise
    finally:
        os.close(read_fd)
        listener.close()
        for connection in connections:
            connection.close()
        try:
            termination = finish_author(pid, child_fd, status, requested)
            unexpected += extra_accepts(excluded)
            os.write(4, json.dumps({
                **termination, "pid": pid, "startTicks": ticks,
                "generation": spec["generation"], "stopRequested": requested,
                "unexpectedListenerAccepts": unexpected,
                "relayFailure": failure,
            }).encode("ascii") + b"\n")
            require(unexpected == 0)
        finally:
            excluded.close()
            os.close(child_fd)
            os.close(4)


if __name__ == "__main__":
    try:
        abi = landlock_abi()
        if sys.argv[1:] == ["--abi"]:
            print(abi)
        else:
            require(sys.argv[1:] == ["--launch"])
            spec = json.loads(sys.stdin.buffer.readline(32768))
            sys.exit(relay(spec, abi))
    except (OSError, RuntimeError, ValueError, KeyError) as error:
        print(f"local Finch confinement refused ({getattr(error, 'errno', None)})", file=sys.stderr)
        sys.exit(78)
