import io
import os
import tarfile
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(ROOT, "build")
DATA = os.path.join(BUILD, "data")
CTRL = os.path.join(BUILD, "control")
OUT = os.path.join(ROOT, "luci-app-net-traffic-limit_1.0.2-1_all.ipk")

EXEC = {
    "./usr/sbin/net-traffic-limit",
    "./etc/init.d/net-traffic-limit",
    "./etc/uci-defaults/90_luci-app-net-traffic-limit",
    "./postinst",
    "./prerm",
}


def maprel(rel):
    if rel == "./htdocs" or rel.startswith("./htdocs/"):
        return "./www" + rel[len("./htdocs"):]
    return rel


def add_bytes(t, name, data, mode=0o644):
    ti = tarfile.TarInfo(name)
    ti.size = len(data)
    ti.mode = mode
    ti.mtime = int(time.time())
    ti.uid = 0
    ti.gid = 0
    ti.uname = "root"
    ti.gname = "root"
    t.addfile(ti, io.BytesIO(data))


def make_tar(srcdir, out):
    with tarfile.open(out, "w:gz", format=tarfile.GNU_FORMAT) as t:
        for base, dirs, files in os.walk(srcdir):
            dirs.sort()
            for d in sorted(dirs):
                p = os.path.join(base, d)
                rel = maprel("./" + os.path.relpath(p, srcdir).replace("\\", "/") + "/")
                ti = tarfile.TarInfo(rel)
                ti.type = tarfile.DIRTYPE
                ti.mode = 0o755
                ti.mtime = int(time.time())
                ti.uid = 0
                ti.gid = 0
                ti.uname = "root"
                ti.gname = "root"
                t.addfile(ti)
            for f in sorted(files):
                p = os.path.join(base, f)
                rel = maprel("./" + os.path.relpath(p, srcdir).replace("\\", "/"))
                with open(p, "rb") as fh:
                    payload = fh.read()
                if rel in ("./control", "./postinst", "./prerm"):
                    payload = payload.rstrip(b"\n") + b"\n"
                ti = tarfile.TarInfo(rel)
                ti.size = len(payload)
                ti.mode = 0o755 if rel in EXEC else 0o644
                ti.mtime = int(time.time())
                ti.uid = 0
                ti.gid = 0
                ti.uname = "root"
                ti.gname = "root"
                t.addfile(ti, io.BytesIO(payload))


def main():
    for sub in ("data", "control"):
        if not os.path.isdir(os.path.join(BUILD, sub)):
            raise SystemExit("missing build/%s" % sub)

    ctrl_tar = os.path.join(BUILD, "control.tar.gz")
    data_tar = os.path.join(BUILD, "data.tar.gz")
    make_tar(CTRL, ctrl_tar)
    make_tar(DATA, data_tar)

    with tarfile.open(OUT, "w:gz", format=tarfile.GNU_FORMAT) as t:
        add_bytes(t, "./debian-binary", b"2.0\n")
        add_bytes(t, "./data.tar.gz", open(data_tar, "rb").read())
        add_bytes(t, "./control.tar.gz", open(ctrl_tar, "rb").read())

    print("built", OUT, os.path.getsize(OUT))

    tgz = os.path.join(ROOT, "luci-app-net-traffic-limit.tar.gz")
    make_tar(DATA, tgz)
    print("built", tgz, os.path.getsize(tgz))


if __name__ == "__main__":
    main()