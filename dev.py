"""Open the local browser, backend, and Android Studio emulator on Windows."""

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener


ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
ANDROID = ROOT / "android"
TOOLS = ROOT.parent / ".local" / "PuppleTrouble"
LOGS = BACKEND / ".data"
URL = "http://127.0.0.1:8000"
APP = "com.puppletrouble.app"
LOCAL_HTTP = build_opener(ProxyHandler({}))


def backend_ready():
    try:
        with LOCAL_HTTP.open(f"{URL}/health", timeout=1) as response:
            health = json.load(response)
        with LOCAL_HTTP.open(f"{URL}/", timeout=1) as response:
            return health == {"status": "ok", "database": "ok"} and b'id="source-panel"' in response.read()
    except (URLError, OSError, ValueError):
        return False


def start_backend():
    if backend_ready():
        return
    LOGS.mkdir(parents=True, exist_ok=True)
    log_path = LOGS / "dev-backend.log"
    with log_path.open("wb") as output:
        server = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1",
             "--port", "8000", "--reload", "--reload-dir", "app"],
            cwd=BACKEND, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    deadline = time.monotonic() + 35
    while not backend_ready():
        if server.poll() is not None or time.monotonic() >= deadline:
            raise RuntimeError(f"FastAPI did not start. See {log_path}.")
        time.sleep(1)


def find_emulator(adb, avd):
    devices = subprocess.check_output([adb, "devices"], text=True, timeout=10)
    for serial in re.findall(r"^(emulator-\d+)\s+device\b", devices, re.MULTILINE):
        response = subprocess.run([adb, "-s", serial, "emu", "avd", "name"],
                                  capture_output=True, text=True, timeout=5)
        if response.returncode == 0 and avd in response.stdout.splitlines():
            return serial
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--avd", default="Pixel_6_Pro", help="Name of an installed virtual device")
    parser.add_argument("--offline", action="store_true", help="Use Gradle's cached dependencies")
    args = parser.parse_args()

    start_backend()
    print(f"FastAPI and SQLite are ready at {URL}/health", flush=True)
    os.startfile(URL + "/")

    sdk = Path(os.environ.get("ANDROID_HOME") or Path(os.environ["LOCALAPPDATA"]) / "Android" / "Sdk")
    os.environ["ANDROID_HOME"] = str(sdk)
    adb = sdk / "platform-tools" / "adb.exe"
    emulator = sdk / "emulator" / "emulator.exe"
    if not adb.is_file() or not emulator.is_file():
        raise RuntimeError("Set ANDROID_HOME to an SDK containing Platform-Tools and Android Emulator.")
    if not os.environ.get("JAVA_HOME"):
        jdk = next((path for path in (TOOLS / "jdk-17").glob("*") if (path / "bin" / "java.exe").is_file()), None)
        if jdk:
            os.environ["JAVA_HOME"] = str(jdk)
    gradle_cache = TOOLS / "gradle-user-home"
    if gradle_cache.is_dir() and not os.environ.get("GRADLE_USER_HOME"):
        os.environ["GRADLE_USER_HOME"] = str(gradle_cache)

    if find_emulator(adb, args.avd) is None:
        installed = subprocess.check_output([emulator, "-list-avds"], text=True).splitlines()
        if args.avd not in installed:
            raise RuntimeError(f"Create {args.avd!r} in Device Manager or pass --avd with an installed device.")
        LOGS.mkdir(parents=True, exist_ok=True)
        with (LOGS / "dev-emulator.log").open("wb") as output:
            subprocess.Popen([emulator, "-avd", args.avd, "-no-boot-anim", "-no-snapshot", "-gpu", "swiftshader"], stdin=subprocess.DEVNULL,
                             stdout=output, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)

    gradle = ["cmd.exe", "/d", "/c", "gradlew.bat", ":app:assembleDebug"]
    if args.offline:
        gradle.append("--offline")
    subprocess.run(gradle, cwd=ANDROID, check=True)

    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        serial = find_emulator(adb, args.avd)
        if serial and subprocess.check_output([adb, "-s", serial, "shell", "getprop", "sys.boot_completed"],
                                               text=True, timeout=10).strip() == "1":
            break
        time.sleep(2)
    else:
        raise RuntimeError(f"Android virtual device {args.avd!r} did not finish booting.")

    apk = ANDROID / "app" / "build" / "outputs" / "apk" / "debug" / "app-debug.apk"
    subprocess.run([adb, "-s", serial, "install", "-r", apk], check=True)
    subprocess.run([adb, "-s", serial, "shell", "am", "start", "-W", "-n",
                    f"{APP}/.MainActivity"], check=True, timeout=45)
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        windows = subprocess.check_output([adb, "-s", serial, "shell", "dumpsys", "window"],
                                          timeout=10)
        if re.search(rb"mCurrentFocus=.*\b" + re.escape(APP.encode()) + rb"/", windows):
            print(f"Studio is open in the browser and in {args.avd} ({serial}).")
            return
        time.sleep(1)
    raise RuntimeError(f"The app did not reach the foreground on {serial}.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
